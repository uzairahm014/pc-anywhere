/**
 * Tells IndexNow (Bing, Yandex, Seznam and others) that the site changed, so the pages
 * are crawled in minutes instead of weeks. Google does not use IndexNow; it finds the
 * site through the sitemap.
 *
 * Run after a deploy:  node scripts/ping-indexnow.mjs
 */
import fs from 'node:fs'
import path from 'node:path'

const SITE = 'https://pcanywhere.vercel.app'
const KEY = '8f3c1d92a74b4e6b9c05d2f17a8e436b'
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..')

const keyFile = path.join(root, 'web', 'public', `${KEY}.txt`)
if (!fs.existsSync(keyFile)) {
  fs.writeFileSync(keyFile, KEY, 'utf8')
  console.log(`wrote ${keyFile}`)
}

const body = {
  host: new URL(SITE).host,
  key: KEY,
  keyLocation: `${SITE}/${KEY}.txt`,
  urlList: ['/', '/download', '/setup', '/pair'].map((p) => `${SITE}${p}`),
}

const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'content-type': 'application/json; charset=utf-8' },
  body: JSON.stringify(body),
})

console.log(`IndexNow ${res.status} ${res.statusText} for ${body.urlList.length} URLs`)
if (!res.ok) console.log(await res.text())
