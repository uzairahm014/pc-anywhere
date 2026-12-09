// Checks the counter endpoints against a scratch namespace, so the live numbers stay clean.
// Run: node scripts/check-counters.mjs
import { build } from 'esbuild'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const stamp = Date.now().toString(36)
process.env.PCA_COUNTER_NS = `pcanywhere-selftest-${stamp}`

const out = mkdtempSync(path.join(tmpdir(), 'pca-api-'))
await build({
  entryPoints: ['api/installs.ts', 'api/download.ts', 'api/stats.ts'],
  outdir: out,
  bundle: true,
  platform: 'node',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  logLevel: 'error',
})

const load = (name) => import(pathToFileURL(path.join(out, `${name}.mjs`)).href).then((m) => m.default)

function call(handler, { method = 'GET', url = '/', headers = {}, body } = {}) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200,
      headers: {},
      setHeader(k, v) {
        this.headers[k.toLowerCase()] = v
      },
      status(code) {
        this.statusCode = code
        return this
      },
      json(value) {
        this.body = value
        resolve(this)
        return this
      },
      end(value) {
        if (value !== undefined) this.body = value
        resolve(this)
      },
    }
    const req = { method, url, headers: { 'x-forwarded-for': '203.0.113.7', ...headers }, body }
    Promise.resolve(handler(req, res)).catch((err) => {
      res.statusCode = 500
      res.body = String(err)
      resolve(res)
    })
  })
}

const results = []
const check = (name, ok, detail) => {
  results.push({ name, ok })
  console.log(`${ok ? '✔' : '✖'} ${name}${detail ? ` — ${detail}` : ''}`)
}

const installs = await load('installs')
const download = await load('download')
const stats = await load('stats')

const pcA = 'a'.repeat(24)
const first = await call(installs, { method: 'POST', body: { version: '1.0.0', platform: 'win32', id: pcA } })
check('first install counts', first.statusCode === 200 && first.body.counted === true && first.body.installs === 1, JSON.stringify(first.body))

const again = await call(installs, { method: 'POST', body: { version: '1.0.0', id: pcA } })
check('same PC does not count twice', again.statusCode === 200 && again.body.counted === false && again.body.installs === 1, JSON.stringify(again.body))

const bad = await call(installs, { method: 'POST', body: { version: '1.0.0' } })
check('a ping without an id is refused', bad.statusCode === 400, String(bad.statusCode))

for (const id of ['b', 'c']) await call(installs, { method: 'POST', body: { id: id.repeat(24) } })
const tooMany = await call(installs, { method: 'POST', body: { id: 'd'.repeat(24) } })
check('a fourth new PC from one address in a day is refused', tooMany.statusCode === 429, String(tooMany.statusCode))

const varied = await call(installs, { method: 'POST', body: { id: pcA }, headers: { 'x-forwarded-for': '198.51.100.9' } })
check('a known PC is not refused from another address', varied.statusCode === 200 && varied.body.counted === false, JSON.stringify(varied.body))

const file = 'PC-Anywhere-1.0.0-Setup.exe'
const d1 = await call(download, { url: `/api/download?file=${file}`, headers: { 'sec-fetch-mode': 'navigate' } })
const d2 = await call(download, { url: `/api/download?file=${file}`, headers: { 'sec-fetch-mode': 'navigate' } })
check('the first download redirects', d1.statusCode === 302 && d1.headers.location === `/downloads/${file}`, d1.headers.location)
check('the second click from the same visitor also redirects', d2.statusCode === 302)
const prefetch = await call(download, { url: `/api/download?file=${file}`, headers: { 'sec-purpose': 'prefetch' } })
check('a prefetch still redirects', prefetch.statusCode === 302)

const unknown = await call(download, { url: '/api/download?file=../../etc/passwd' })
check('an unknown file is refused', unknown.statusCode === 404, String(unknown.statusCode))

const final = await call(stats, { url: '/api/stats' })
const counted = final.body
check('three new PCs are counted', counted.installs === 3, `installs=${counted.installs}`)
check('one visitor counts one download', counted.siteDownloads === 1, `siteDownloads=${counted.siteDownloads}`)

const failed = results.filter((r) => !r.ok)
console.log(`\n${results.length - failed.length}/${results.length} checks passed`)
process.exit(failed.length === 0 ? 0 : 1)
