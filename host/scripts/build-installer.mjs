// Builds one Windows installer, PCAnywhere-Setup-1.0.0.exe.
//
// installer/Setup.cs is the setup program. The host, the helper and the two PowerShell scripts
// are compiled into it as resources with csc.exe, which ships with Windows. Nothing else is
// needed, and no build tool has to be installed.
import { execFileSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const hostDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const releaseDir = path.join(hostDir, 'release')
const version = '1.0.0'
const setupName = `PCAnywhere-Setup-${version}.exe`
const setupPath = path.join(releaseDir, setupName)
const csc = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe')

const payload = [
  [path.join(releaseDir, 'PCAnywhere.exe'), 'PCAnywhere.exe'],
  [path.join(releaseDir, 'PCAnywhere.Helper.exe'), 'PCAnywhere.Helper.exe'],
  [path.join(hostDir, 'installer', 'install.ps1'), 'install.ps1'],
  [path.join(hostDir, 'installer', 'uninstall.ps1'), 'uninstall.ps1'],
  [path.join(hostDir, 'installer', 'README.txt'), 'README.txt'],
]

for (const [from] of payload) {
  if (!fs.existsSync(from)) {
    console.error(`error: ${path.relative(hostDir, from)} is missing. Run npm run build:exe first.`)
    process.exit(1)
  }
}
if (!fs.existsSync(csc)) {
  console.error(`error: no C# compiler at ${csc}`)
  process.exit(1)
}

fs.rmSync(setupPath, { force: true })
const args = ['/nologo', '/target:winexe', `/out:${setupPath}`, '/optimize+']
for (const [from, name] of payload) args.push(`/resource:${from},${name}`)
args.push(path.join(hostDir, 'installer', 'Setup.cs'))

console.log(`csc -> release/${setupName}`)
execFileSync(csc, args, { stdio: 'inherit', cwd: hostDir })

const bytes = fs.readFileSync(setupPath)
const hash = crypto.createHash('sha256').update(bytes).digest('hex')
fs.writeFileSync(path.join(releaseDir, 'SHA256SUMS.txt'), `${hash}  ${setupName}\n`, 'utf8')
console.log(`ok: ${setupName} ${(bytes.length / 1048576).toFixed(1)} MB`)
console.log(`sha256: ${hash}`)
