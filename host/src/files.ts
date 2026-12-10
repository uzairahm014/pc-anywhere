import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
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

  /**
   * The newest files in the folders a person uses, so the phone can skip the folder walk.
   * Only the home folders are read, two levels deep: a full disk scan would be slow and noisy.
   */
  async recent(limit = 12): Promise<FileEntry[]> {
    const home = os.homedir()
    const starts = ['Desktop', 'Downloads', 'Documents', 'Pictures', 'Videos', 'Music']
      .map((name) => path.join(home, name))
      .filter((dir) => fs.existsSync(dir))
    const files: FileEntry[] = []
    const walk = async (dir: string, level: number): Promise<void> => {
      if (level > 2 || files.length > 4000) return
      let names
      try {
        names = await fsp.readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const dirent of names) {
        if (files.length > 4000) return
        if (dirent.name.startsWith('.')) continue
        const full = path.join(dir, dirent.name)
        if (dirent.isSymbolicLink()) continue
        if (dirent.isDirectory()) {
          await walk(full, level + 1)
          continue
        }
        try {
          const st = await fsp.stat(full)
          files.push({
            name: dirent.name,
            path: full,
            dir: false,
            size: st.size,
            mtime: st.mtimeMs,
            ext: path.extname(dirent.name).toLowerCase(),
          })
        } catch {
          /* a file that vanished during the scan is skipped */
        }
      }
    }
    for (const start of starts) await walk(start, 0)
    return files.sort((a, b) => b.mtime - a.mtime).slice(0, Math.max(1, Math.min(limit, 50)))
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
