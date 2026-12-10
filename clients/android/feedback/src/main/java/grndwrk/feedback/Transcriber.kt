package grndwrk.feedback

import android.content.Context
import android.content.Intent
import android.media.AudioFormat
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
import android.os.Build
import android.os.Bundle
import android.os.ParcelFileDescriptor
import android.speech.RecognitionListener
import android.speech.RecognitionSupport
import android.speech.RecognitionSupportCallback
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.util.Locale
import kotlin.coroutines.resume
import kotlin.math.abs

/**
 * A meeting recorded on the phone, transcribed on the phone with Android's own
 * speech recognition (`SpeechRecognizer`, fed the recording through
 * `EXTRA_AUDIO_SOURCE`, Android 13 and later), on the device when the phone has
 * an on-device recognizer, as Speak prefers it too.
 *
 * The recording is decoded to plain 16-bit sound, cut into pieces of 20 to 30
 * seconds at the quietest moment in each, so no word is cut in two, and each
 * piece is recognized on its own. Each piece's text is one line of the
 * transcript, at the piece's offset from the start.
 */
internal object Transcriber {
  /** Whether this phone can transcribe a recording at all: Android 13 or later, with speech recognition. */
  fun possible(context: Context): Boolean = Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isRecognitionAvailable(context)

  /** Whether it can do it on the phone, without sending the sound anywhere. */
  fun onDevice(context: Context): Boolean = Build.VERSION.SDK_INT >= 33 && SpeechRecognizer.isOnDeviceRecognitionAvailable(context)

  data class Line(val t: Long, val text: String)

  /** The language is not on the phone for listening on the device: it was asked to download it. */
  class Missing(words: String) : Exception(words) {
    val words: String = words
  }

  /** Decoded sound: 16-bit mono samples in a file, and how many a second. */
  class Pcm(val file: File, val rate: Int, val samples: Long)

  /** The recording as 16-bit mono samples, in a file beside it. Throws Why when it cannot be read (cut off when the app was closed). */
  suspend fun decode(m4a: File, out: File): Pcm = withContext(Dispatchers.IO) {
    val ex = MediaExtractor()
    try {
      ex.setDataSource(m4a.path)
      val track = (0 until ex.trackCount).firstOrNull { ex.getTrackFormat(it).getString(MediaFormat.KEY_MIME)?.startsWith("audio/") == true }
        ?: throw Why("The recording holds no sound.")
      ex.selectTrack(track)
      val format = ex.getTrackFormat(track)
      val codec = MediaCodec.createDecoderByType(format.getString(MediaFormat.KEY_MIME)!!)
      codec.configure(format, null, null, 0)
      codec.start()
      var rate = format.getInteger(MediaFormat.KEY_SAMPLE_RATE)
      var channels = format.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
      var samples = 0L
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      BufferedOutputStream(FileOutputStream(out)).use { sink ->
        while (true) {
          if (!inputDone) {
            val i = codec.dequeueInputBuffer(10_000)
            if (i >= 0) {
              val buf = codec.getInputBuffer(i)!!
              val n = ex.readSampleData(buf, 0)
              if (n < 0) {
                codec.queueInputBuffer(i, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
                inputDone = true
              } else {
                codec.queueInputBuffer(i, 0, n, ex.sampleTime, 0)
                ex.advance()
              }
            }
          }
          val o = codec.dequeueOutputBuffer(info, 10_000)
          if (o == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
            rate = codec.outputFormat.getInteger(MediaFormat.KEY_SAMPLE_RATE)
            channels = codec.outputFormat.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
          } else if (o >= 0) {
            val buf = codec.getOutputBuffer(o)!!
            buf.position(info.offset)
            buf.limit(info.offset + info.size)
            val shorts = buf.order(java.nio.ByteOrder.LITTLE_ENDIAN).asShortBuffer()
            val frame = ShortArray(shorts.remaining())
            shorts.get(frame)
            // Mono: the channels averaged.
            var k = 0
            while (k + channels - 1 < frame.size) {
              var sum = 0
              for (c in 0 until channels) sum += frame[k + c]
              val v = sum / channels
              sink.write(v and 0xff)
              sink.write((v shr 8) and 0xff)
              samples++
              k += channels
            }
            codec.releaseOutputBuffer(o, false)
            if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) break
          }
        }
      }
      codec.stop()
      codec.release()
      if (samples == 0L) throw Why("The recording holds no sound.")
      Pcm(out, rate, samples)
    } catch (e: Why) {
      throw e
    } catch (e: Exception) {
      gwLog.error("The recording could not be read: ${e.message}")
      throw Why("The recording could not be read. It may have been cut off when the app closed.")
    } finally {
      ex.release()
    }
  }

  /** How loud each tenth of a second is: the mean of its samples. */
  suspend fun loudness(pcm: Pcm): FloatArray = withContext(Dispatchers.IO) {
    val window = maxOf(1, pcm.rate / 10)
    val count = ((pcm.samples + window - 1) / window).toInt()
    val out = FloatArray(count)
    val bytes = ByteArray(window * 2)
    pcm.file.inputStream().buffered().use { input ->
      for (w in 0 until count) {
        val n = input.read(bytes)
        if (n <= 0) break
        var sum = 0L
        var i = 0
        while (i + 1 < n) {
          sum += abs(((bytes[i].toInt() and 0xff) or (bytes[i + 1].toInt() shl 8)).toShort().toInt())
          i += 2
        }
        out[w] = sum.toFloat() / maxOf(1, n / 2)
      }
    }
    out
  }

  /**
   * Where to cut, in tenths of a second: each piece between `min` and `max` windows long,
   * cut at the quietest window in that stretch. The last piece is what is left, at most `max`.
   */
  fun cuts(energy: FloatArray, min: Int = 200, max: Int = 300): List<Int> {
    val out = mutableListOf<Int>()
    var start = 0
    while (energy.size - start > max) {
      var best = start + min
      for (i in start + min until start + max) if (energy[i] < energy[best]) best = i
      out += best
      start = best
    }
    return out
  }

  /** The pieces as [from, to) in tenths of a second. */
  fun pieces(windows: Int, cuts: List<Int>): List<Pair<Int, Int>> {
    val bounds = listOf(0) + cuts + windows
    return bounds.zipWithNext().filter { it.second > it.first }
  }

  /**
   * The whole recording as lines, each at its piece's offset in ms, and the language it was heard in.
   * `locale` null detects it first among `candidates` (Detect by itself). `onDevice` false sends the
   * sound to the phone's speech service, which the person agreed to first. Throws Why.
   */
  suspend fun transcribe(context: Context, m4a: File, locale: Locale?, candidates: List<Locale>, onDevice: Boolean, progress: (Int, Int) -> Unit = { _, _ -> }): Pair<List<Line>, Locale> {
    // Throws Why, or Missing when the language must be downloaded first.
    if (Build.VERSION.SDK_INT < 33) throw Why("This phone cannot transcribe a recording: that needs Android 13 or later.")
    val pcm = decode(m4a, File(m4a.parentFile, "sound.pcm"))
    try {
      val energy = loudness(pcm)
      val parts = pieces(energy.size, cuts(energy))
      val window = maxOf(1, pcm.rate / 10)
      val lines = mutableListOf<Line>()
      val piece = File(m4a.parentFile, "piece.pcm")
      try {
        val language = locale ?: detect(context, pcm, piece, window, candidates, onDevice)
        parts.forEachIndexed { n, (from, to) ->
          progress(n + 1, parts.size)
          copy(pcm.file, piece, from.toLong() * window * 2, minOf(to.toLong() * window, pcm.samples) * 2)
          val seconds = (to - from) / 10
          val text = recognize(context, piece, pcm.rate, language, onDevice, (seconds * 3 + 30) * 1000L).text
          if (text.isNotBlank()) lines += Line(from * 100L, text.trim())
        }
        return lines to language
      } finally {
        piece.delete()
      }
    } finally {
      pcm.file.delete()
    }
  }

  /**
   * Which of `candidates` the meeting is spoken in, from its first 20 seconds. Android 14 and later ask the
   * recognizer to detect it among them; when it does not say, or is unsure, and on Android 13, the first
   * 20 seconds are transcribed in each of the first three and the recognizer's confidence picks (LanguagePick).
   */
  private suspend fun detect(context: Context, pcm: Pcm, probe: File, window: Int, candidates: List<Locale>, onDevice: Boolean): Locale {
    val first = candidates.firstOrNull() ?: Dictation.fallback
    if (candidates.size < 2) return first
    copy(pcm.file, probe, 0, minOf(200L * window, pcm.samples) * 2)
    val tags = candidates.map { it.toLanguageTag() }
    val timeout = 90_000L
    if (Build.VERSION.SDK_INT >= 34) {
      val heard = try { recognize(context, probe, pcm.rate, first, onDevice, timeout, detectAmong = tags, mayDownload = false) } catch (_: Why) { null }
      LanguagePick.detected(heard?.detected, heard?.level ?: 0, tags)?.let {
        gwLog.info("The recognizer detected $it")
        return Locale.forLanguageTag(it)
      }
    }
    val tries = tags.take(LanguagePick.MAX_TRIES).map { tag ->
      val heard = try { recognize(context, probe, pcm.rate, Locale.forLanguageTag(tag), onDevice, timeout, mayDownload = false) } catch (_: Why) { null }
      LanguagePick.Try(tag, heard?.text ?: "", heard?.confidence ?: emptyList())
    }
    val picked = LanguagePick.byConfidence(tries)
    gwLog.info("Picked ${picked ?: first.toLanguageTag()} by confidence: ${tries.joinToString { "${it.tag} ${it.confidence}" }}")
    return picked?.let { Locale.forLanguageTag(it) } ?: first
  }

  private suspend fun copy(from: File, to: File, start: Long, end: Long) = withContext(Dispatchers.IO) {
    RandomAccessFile(from, "r").use { r ->
      r.seek(start)
      FileOutputStream(to).use { out ->
        val buf = ByteArray(64 * 1024)
        var left = end - start
        while (left > 0) {
          val n = r.read(buf, 0, minOf(buf.size.toLong(), left).toInt())
          if (n <= 0) break
          out.write(buf, 0, n)
          left -= n
        }
      }
    }
  }

  /** What the recognizer heard in one piece: its words, its confidence in each part (0 to 1), and the language it detected when asked. */
  class Heard(val text: String, val confidence: List<Float>, val detected: String?, val level: Int)

  /**
   * One piece, through the recognizer, as one text. Segmented, so a pause does not end it before the piece does.
   * `detectAmong` (Android 14 and later) also asks it which of those languages it is.
   */
  private suspend fun recognize(
    context: Context, piece: File, rate: Int, locale: Locale, onDevice: Boolean, timeout: Long,
    detectAmong: List<String>? = null, mayDownload: Boolean = true,
  ): Heard {
    // The recognizer service sometimes drops a new session made right after the one before ended
    // (Android's error 11): tried again twice, a moment later.
    var tries = 0
    while (true) {
      try {
        return recognizeOnce(context, piece, rate, locale, onDevice, timeout, detectAmong, mayDownload)
      } catch (e: Disconnected) {
        if (++tries > 2) throw Why(words(SpeechRecognizer.ERROR_SERVER_DISCONNECTED, locale))
        kotlinx.coroutines.delay(1000L * tries)
      }
    }
  }

  private class Disconnected : Exception()

  private suspend fun recognizeOnce(
    context: Context, piece: File, rate: Int, locale: Locale, onDevice: Boolean, timeout: Long,
    detectAmong: List<String>?, mayDownload: Boolean,
  ): Heard {
    if (Build.VERSION.SDK_INT < 33) return Heard("", emptyList(), null, 0)
    val fd = ParcelFileDescriptor.open(piece, ParcelFileDescriptor.MODE_READ_ONLY)
    var recognizer: SpeechRecognizer? = null
    try {
      val result = withTimeoutOrNull(timeout) {
        suspendCancellableCoroutine<Result<Heard>> { done ->
          val r = if (onDevice) SpeechRecognizer.createOnDeviceSpeechRecognizer(context) else SpeechRecognizer.createSpeechRecognizer(context)
          recognizer = r
          val heard = mutableListOf<String>()
          val scores = mutableListOf<Float>()
          var detected: String? = null
          var level = 0
          var finished = false
          fun finish(value: Result<Heard>) {
            if (finished) return
            finished = true
            done.resume(value)
          }
          fun said() = Result.success(Heard(heard.joinToString(" "), scores.toList(), detected, level))
          fun take(b: Bundle?) {
            val text = b?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() } ?: return
            heard += text
            b.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES)?.firstOrNull()?.let { scores += it }
          }
          r.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) {}
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
            override fun onPartialResults(partialResults: Bundle?) {}
            override fun onSegmentResults(segmentResults: Bundle) { take(segmentResults) }
            override fun onEndOfSegmentedSession() { finish(said()) }
            override fun onResults(results: Bundle?) {
              take(results)
              finish(said())
            }
            // Android 14 and later, when asked: the most sure answer it gave is kept.
            override fun onLanguageDetection(results: Bundle) {
              val tag = results.getString(SpeechRecognizer.DETECTED_LANGUAGE)?.takeIf { it.isNotBlank() } ?: return
              val sure = results.getInt(SpeechRecognizer.LANGUAGE_DETECTION_CONFIDENCE_LEVEL, 0)
              if (detected == null || sure >= level) {
                detected = tag
                level = sure
              }
            }
            override fun onError(error: Int) {
              gwLog.info("Transcribing a piece stopped with Android's error $error")
              // Nothing said in this piece: not an error for a meeting.
              if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) return finish(said())
              if (error == SpeechRecognizer.ERROR_SERVER_DISCONNECTED && heard.isEmpty()) return finish(Result.failure(Disconnected()))
              // On the phone, the language is not downloaded yet: ask the phone to fetch it, to try again later.
              if (mayDownload && onDevice && (error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE || error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED) && download(context, locale)) {
                val name = locale.getDisplayName(locale).replaceFirstChar { it.titlecase(locale) }
                return finish(Result.failure(Missing("Speech in $name is not on this phone yet. It is downloading now, for transcribing on the phone: try again in a few minutes.")))
              }
              finish(Result.failure(Why(words(error, locale))))
            }
          })
          val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale.toLanguageTag())
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE, fd)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_CHANNEL_COUNT, 1)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_ENCODING, AudioFormat.ENCODING_PCM_16BIT)
            putExtra(RecognizerIntent.EXTRA_AUDIO_SOURCE_SAMPLING_RATE, rate)
            putExtra(RecognizerIntent.EXTRA_SEGMENTED_SESSION, RecognizerIntent.EXTRA_AUDIO_SOURCE)
            putExtra(RecognizerIntent.EXTRA_CONFIDENCE_SCORES, true)
            if (detectAmong != null && Build.VERSION.SDK_INT >= 34) {
              putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION, true)
              putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_DETECTION_ALLOWED_LANGUAGES, ArrayList(detectAmong))
            }
          }
          try {
            r.startListening(intent)
          } catch (e: Exception) {
            finish(Result.failure(Why("The phone's speech recognition could not start: ${e.message}")))
          }
        }
      } ?: throw Why("The phone's speech recognition gave no answer in time.")
      return result.getOrThrow()
    } finally {
      try { recognizer?.destroy() } catch (_: Exception) {}
      fd.close()
    }
  }

  /** Ask the phone's on-device recognizer to download a language. True when it took the ask. */
  private fun download(context: Context, locale: Locale): Boolean {
    if (Build.VERSION.SDK_INT < 33) return false
    return try {
      val r = SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
      r.triggerModelDownload(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE, locale.toLanguageTag()))
      Env.main.postDelayed({ try { r.destroy() } catch (_: Exception) {} }, 5000)
      gwLog.info("Asked the phone to download ${locale.toLanguageTag()} for speech on the device")
      true
    } catch (e: Exception) {
      gwLog.error("The phone would not download ${locale.toLanguageTag()}: ${e.message}")
      false
    }
  }

  private fun words(error: Int, locale: Locale): String {
    val name = locale.getDisplayName(locale).replaceFirstChar { it.titlecase(locale) }
    return when (error) {
      SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED, SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE ->
        "Speech in $name is not on this phone. Pick another language in the menu, or add $name in the phone's speech settings."
      SpeechRecognizer.ERROR_NETWORK, SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> "Speech in $name needs the internet here, and none was reached."
      SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> "Something else is listening. Try again in a moment."
      SpeechRecognizer.ERROR_CANNOT_LISTEN_TO_DOWNLOAD_EVENTS, SpeechRecognizer.ERROR_CLIENT ->
        "The phone's speech recognition cannot transcribe a recording (Android's error $error). Send it to your Mac's Whisper instead."
      else -> "Transcribing did not work here (Android's error $error)."
    }
  }

  /**
   * The languages to transcribe in: the person's own first, then the ones the phone's recognizer
   * has on the device or can add (Android 13 and later asks it). Called back on the main thread.
   */
  fun languages(context: Context, done: (List<Locale>) -> Unit) {
    val own = Dictation.languages
    if (Build.VERSION.SDK_INT < 33 || !SpeechRecognizer.isRecognitionAvailable(context)) return done(own)
    val r = try {
      if (onDevice(context)) SpeechRecognizer.createOnDeviceSpeechRecognizer(context) else SpeechRecognizer.createSpeechRecognizer(context)
    } catch (_: Exception) {
      return done(own)
    }
    var answered = false
    fun answer(list: List<Locale>) {
      if (answered) return
      answered = true
      try { r.destroy() } catch (_: Exception) {}
      val seen = mutableSetOf<String>()
      done((own + list).filter { seen.add(it.toLanguageTag()) }.take(40))
    }
    Env.main.postDelayed({ answer(emptyList()) }, 4000)
    try {
      r.checkRecognitionSupport(
        Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH),
        context.mainExecutor,
        object : RecognitionSupportCallback {
          override fun onSupportResult(support: RecognitionSupport) {
            val tags = support.installedOnDeviceLanguages + support.supportedOnDeviceLanguages + (if (onDevice(context)) emptyList() else support.onlineLanguages)
            // Kept, so the default language is one the recognizer offers (Dictation.fallback).
            Dictation.offered = (tags + support.onlineLanguages).toSet()
            answer(tags.map { Locale.forLanguageTag(it) })
          }
          override fun onError(error: Int) { answer(emptyList()) }
        },
      )
    } catch (_: Exception) {
      answer(emptyList())
    }
  }
}

/**
 * Picking the language a meeting is spoken in, for Detect by itself. Pure, so it is unit-tested
 * (PhoneWorkTest); iOS picks by the same rules.
 */
internal object LanguagePick {
  /** Kept as the meeting's language (and the choice) while it is to be detected. */
  const val DETECT = "detect"

  /** Without the recognizer's own detection, at most this many languages are tried on the first 20 seconds. */
  const val MAX_TRIES = 3

  /** The languages it may be: the last one used first, then the phone's own, one per language (sv-SE and sv-FI are one), at most `max`. */
  fun candidates(own: List<String>, last: String?, max: Int = Int.MAX_VALUE): List<String> {
    val seen = mutableSetOf<String>()
    return (listOfNotNull(last?.takeIf { it.isNotBlank() && it != DETECT }) + own)
      .filter { it.isNotBlank() && it != DETECT && seen.add(primary(it)) }
      .take(max)
  }

  /**
   * The recognizer's own answer (Android 14 and later): its language, as the candidate of the same language
   * when there is one (the region the phone uses), or null when it said nothing or is not confident
   * (Android's LANGUAGE_DETECTION_CONFIDENCE_LEVEL: 0 unknown, 1 not confident, 2 confident, 3 highly).
   */
  fun detected(tag: String?, level: Int, candidates: List<String>): String? {
    val t = tag?.trim()?.replace('_', '-')?.takeIf { it.isNotEmpty() } ?: return null
    if (level < 2) return null
    return candidates.firstOrNull { it.equals(t, ignoreCase = true) } ?: candidates.firstOrNull { primary(it) == primary(t) } ?: t
  }

  /** What one language heard in the first 20 seconds: its words and the recognizer's confidence per part (0 to 1, negative when unknown). */
  data class Try(val tag: String, val text: String, val confidence: List<Float>)

  /**
   * The language the recognizer was most confident in, by the mean of its scores; without scores, the one
   * that heard the most words. Ties go to the earlier one (the last used, then the phone's own order).
   * Null when nothing was heard in any.
   */
  fun byConfidence(tries: List<Try>): String? {
    val heard = tries.filter { it.text.isNotBlank() }
    if (heard.isEmpty()) return null
    fun mean(t: Try): Float? = t.confidence.filter { it in 0f..1f }.takeIf { it.isNotEmpty() }?.average()?.toFloat()
    fun words(t: Try) = t.text.trim().split(Regex("\\s+")).size
    val scored = heard.all { mean(it) != null }
    var best = heard.first()
    for (t in heard.drop(1)) {
      val better = if (scored) mean(t)!! > mean(best)!! || (mean(t)!! == mean(best)!! && words(t) > words(best)) else words(t) > words(best)
      if (better) best = t
    }
    return best.tag
  }

  private fun primary(tag: String) = tag.lowercase().replace('_', '-').substringBefore('-')
}
