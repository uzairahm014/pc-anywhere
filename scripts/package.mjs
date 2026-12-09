// Packages the release: a release ZIP with binaries, installer and docs, plus SHA-256 checksums.
// Copies the two Windows artifacts into the website's public downloads folder.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const version = '1.0.0'
const hostRelease = path.join(root, 'host', 'release')
const stage = path.join(hostRelease, 'release-stage')
const downloads = path.join(root, 'web', 'public', 'downloads')

const setup = path.join(hostRelease, `PC-Anywhere-${version}-Setup.exe`)
const portable = path.join(hostRelease, `PC-Anywhere-${version}-windows-x64.zip`)

function fail(message) {
  console.error(`error: ${message}`)
  process.exit(1)
}

for (const file of [setup, portable]) {
  if (!fs.existsSync(file)) fail(`missing ${path.relative(root, file)} — run scripts/build-installer.ps1 first`)
}

await fsp.rm(stage, { recursive: true, force: true })
await fsp.mkdir(stage, { recursive: true })

// Payload inside the release ZIP: what someone needs to install and read.
const files = [
  [path.join(hostRelease, 'PCAnywhere.exe'), 'PCAnywhere.exe'],
  [path.join(hostRelease, 'PCAnywhere.Helper.exe'), 'PCAnywhere.Helper.exe'],
  [path.join(root, 'host', 'installer', 'install.ps1'), 'install.ps1'],
  [path.join(root, 'host', 'installer', 'uninstall.ps1'), 'uninstall.ps1'],
  [path.join(root, 'host', 'installer', 'README.txt'), 'README.txt'],
  [path.join(root, 'README.md'), 'README.md'],
  [setup, path.basename(setup)],
  [portable, path.basename(portable)],
]
for (const [source, name] of files) {
  if (!fs.existsSync(source)) fail(`missing ${source}`)
  await fsp.copyFile(source, path.join(stage, name))
}

const docs = path.join(root, 'docs')
for (const entry of await fsp.readdir(docs)) {
  if (entry.endsWith('.md')) await fsp.copyFile(path.join(docs, entry), path.join(stage, entry))
}

const releaseZip = path.join(hostRelease, `PC-Anywhere-${version}-release.zip`)
await fsp.rm(releaseZip, { force: true })
// bsdtar ships with Windows 10+ (System32, not Git Bash's GNU tar) and writes a real ZIP
// when the extension is .zip. -a picks the format from the file name.
const bsdtar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
execFileSync(bsdtar, ['-a', '-c', '-f', releaseZip, '-C', stage, '.'], { stdio: 'inherit' })

const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
const lines = [setup, portable, releaseZip].map((file) => `${sha256(file)}  ${path.basename(file)}`)
const sums = path.join(hostRelease, 'SHA256SUMS.txt')
await fsp.writeFile(sums, `${lines.join('\n')}\n`, 'utf8')
await fsp.copyFile(sums, path.join(stage, 'SHA256SUMS.txt'))

await fsp.mkdir(downloads, { recursive: true })
for (const file of [setup, portable, sums]) {
  await fsp.copyFile(file, path.join(downloads, path.basename(file)))
}

console.log('release artifacts:')
for (const file of [setup, portable, releaseZip]) {
  console.log(`  ${path.basename(file)}  ${(fs.statSync(file).size / 1048576).toFixed(1)} MB  ${sha256(file).slice(0, 16)}…`)
}
console.log(`  checksums -> ${path.relative(root, sums)}`)
console.log(`  website    -> ${path.relative(root, downloads)}`)
