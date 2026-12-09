// Packages dist/index.js into one Windows executable with @yao-pkg/pkg.
// The C# helper stays a separate file next to it, because pkg cannot embed a native exe
// that the host launches as a child process.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const hostDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const releaseDir = path.join(hostDir, 'release')
const entry = path.join(hostDir, 'dist', 'index.js')
const output = path.join(releaseDir, 'PCAnywhere.exe')

if (!fs.existsSync(entry)) {
  console.error('error: dist/index.js is missing. Run npm run build first.')
  process.exit(1)
}

fs.mkdirSync(releaseDir, { recursive: true })

const pkgBin = path.join(hostDir, 'node_modules', '@yao-pkg', 'pkg', 'lib-es5', 'bin.js')
const pkgArgs = [pkgBin, entry, '--targets', 'node22-win-x64', '--output', output, '--compress', 'GZip']

console.log(`pkg -> ${path.relative(hostDir, output)}`)
execFileSync(process.execPath, pkgArgs, { cwd: hostDir, stdio: 'inherit' })

const helper = path.join(hostDir, 'helper', 'PCAnywhere.Helper.exe')
if (fs.existsSync(helper)) {
  fs.copyFileSync(helper, path.join(releaseDir, 'PCAnywhere.Helper.exe'))
  console.log('helper copied next to the host exe')
} else {
  console.warn('warning: helper/PCAnywhere.Helper.exe is missing. Compile it with csc.exe first.')
}

const size = fs.statSync(output).size
console.log(`ok: PCAnywhere.exe ${(size / 1048576).toFixed(1)} MB`)
