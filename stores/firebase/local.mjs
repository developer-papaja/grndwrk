// @ts-check
/**
 * The store's function on this machine, over the Firestore emulator, to try
 * it without a Firebase project. Store keys only (no Firebase Auth), no
 * Storage (files over 900 KB are refused), and only on 127.0.0.1.
 *
 *   java -jar ~/.cache/firebase/emulators/cloud-firestore-emulator-*.jar --host=127.0.0.1 --port=8080
 *   FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 GCLOUD_PROJECT=demo-grndwrk node local.mjs 8090
 *
 * A map is then at http://127.0.0.1:8090/<map>/, and members.mjs works the
 * same with those two variables set.
 */
import { createServer } from 'node:http'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { firebaseBackend } from './adapter.mjs'
import { storeFunction } from './functions.mjs'

if (!process.env.FIRESTORE_EMULATOR_HOST) {
  console.error('Set FIRESTORE_EMULATOR_HOST (and GCLOUD_PROJECT): this runs only against the emulator.')
  process.exit(1)
}
const port = Number(process.argv[2] ?? 8090)
initializeApp({ projectId: process.env.GCLOUD_PROJECT || 'demo-grndwrk' })

const handle = storeFunction({
  backend: firebaseBackend(getFirestore(), () => {
    throw new Error('No Storage on this machine: files over 900 KB are not kept')
  }),
  // Store keys only: there is no Firebase Auth here.
  verify: async () => null,
})

createServer(async (req, res) => {
  const chunks = []
  for await (const c of req) chunks.push(c)
  const headers = new Headers()
  for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
  const body = req.method === 'PUT' ? new Uint8Array(Buffer.concat(chunks)) : undefined
  const answer = await handle(new Request(`http://store${req.url}`, { method: req.method, headers, body }))
  res.statusCode = answer.status
  answer.headers.forEach((value, key) => {
    res.setHeader(key, value)
  })
  res.end(Buffer.from(await answer.arrayBuffer()))
}).listen(port, '127.0.0.1', () => console.log(`The store runs at http://127.0.0.1:${port}/<map>/ over the Firestore emulator at ${process.env.FIRESTORE_EMULATOR_HOST}`))
