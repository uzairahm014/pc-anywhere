import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { extractZip } from './zip.js'
import { listDrives, resolveInsideRoots } from './util.js'

export type FileEntry = {
  name: string
  path: string
  dir: boolean
  size: number
  mtime: number
  ext: string
}

export type ListResult = {
  path: string
  parent: string | null
  entries: FileEntry[]
  roots: string[]
  freeBytes: number | null
}

export class FileService {
  constructor(private roots: string[] = listDrives()) {}

  refreshRoots(): string[] {
    this.roots = listDrives()
    return this.roots
  }

  get allowedRoots(): string[] {
    return this.roots
  }

  resolve(input: string): string {
    const resolved = resolveInsideRoots(input, this.roots)
    if (!resolved) throw new Error('path is outside the allowed drives')
    return resolved
  }

  async list(input: string): Promise<ListResult> {
    const target = this.resolve(input)
    const stat = await fsp.stat(target)
    if (!stat.isDirectory()) throw new Error('not a folder')
    const names = await fsp.readdir(target, { withFileTypes: true })
    const entries: FileEntry[] = []
    for (const dirent of names) {
      const full = path.join(target, dirent.name)
      try {
        const st = await fsp.stat(full)
        entries.push({
          name: dirent.name,
          path: full,
          dir: st.isDirectory(),
          size: st.size,
          mtime: st.mtimeMs,
          ext: st.isDirectory() ? '' : path.extname(dirent.name).toLowerCase(),
        })
      } catch {
        /* permission denied entries are skipped, not hidden as fake rows */
      }
    }
    entries.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1))
    const parentDir = path.dirname(target)
    const parent = parentDir === target ? null : parentDir
    return { path: target, parent, entries, roots: this.roots, freeBytes: null }
  }

  async stat(input: string): Promise<FileEntry> {
    const target = this.resolve(input)
    const st = await fsp.stat(target)
    return {
      name: path.basename(target),
      path: target,
      dir: st.isDirectory(),
      size: st.size,
      mtime: st.mtimeMs,
      ext: st.isDirectory() ? '' : path.extname(target).toLowerCase(),
    }
  }

  async mkdir(dir: string): Promise<FileEntry> {
    const target = this.resolve(dir)
    await fsp.mkdir(target, { recursive: true })
    return this.stat(target)
  }

  async rename(from: string, to: string): Promise<FileEntry> {
    const src = this.resolve(from)
    const dst = this.resolve(to)
    await fsp.rename(src, dst)
    return this.stat(dst)
  }

  async move(from: string, toDir: string): Promise<FileEntry> {
    const src = this.resolve(from)
    const dst = path.join(this.resolve(toDir), path.basename(src))
    await fsp.rename(src, dst)
    return this.stat(dst)
  }

  async copy(from: string, toDir: string): Promise<FileEntry> {
    const src = this.resolve(from)
    const dst = path.join(this.resolve(toDir), path.basename(src))
    await fsp.cp(src, dst, { recursive: true, errorOnExist: false, force: false })
    return this.stat(dst)
  }

  async remove(targets: string[]): Promise<{ removed: string[]; failed: Array<{ path: string; error: string }> }> {
    const removed: string[] = []
    const failed: Array<{ path: string; error: string }> = []
    for (const item of targets) {
      try {
        const target = this.resolve(item)
        // Never let a client delete a drive root.
        if (this.roots.some((r) => path.resolve(r).toLowerCase() === target.toLowerCase())) {
          throw new Error('refusing to delete a drive root')
        }
        await fsp.rm(target, { recursive: true, force: false })
        removed.push(target)
      } catch (err) {
        failed.push({ path: item, error: (err as Error).message })
      }
    }
    return { removed, failed }
  }

  async unzip(archivePath: string, destination: string | null): Promise<{ extracted: number; destination: string }> {
    const archive = this.resolve(archivePath)
    const dest = destination ? this.resolve(destination) : path.join(path.dirname(archive), path.basename(archive, path.extname(archive)))
    await fsp.mkdir(dest, { recursive: true })
    const extracted = await extractZip(archive, dest)
    return { extracted, destination: dest }
  }

  createWriteStream(filePath: string): fs.WriteStream {
    return fs.createWriteStream(this.resolve(filePath))
  }

  createReadStream(filePath: string): { stream: fs.ReadStream; size: number } {
    const target = this.resolve(filePath)
    const size = fs.statSync(target).size
    return { stream: fs.createReadStream(target), size }
  }

  exists(input: string): boolean {
    try {
      return fs.existsSync(this.resolve(input))
    } catch {
      return false
    }
  }
}
