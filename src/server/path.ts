import { delimiter, isAbsolute } from 'node:path'

/**
 * The folders of a PATH grndwrk looks programs up in: absolute ones only, and
 * never a package's `node_modules` (npx may put the project's
 * node_modules/.bin first, where any dependency can ship a `claude`, `ffmpeg`
 * or `whisper-cli`).
 */
export function pathPlaces(path: string): string[] {
  return path.split(delimiter).filter((place) => place && isAbsolute(place) && !place.split(/[\\/]/).includes('node_modules'))
}

