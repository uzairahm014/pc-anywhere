// Minimal ZIP reader (stored + deflate, ZIP64 aware) built on node:zlib.
// A dependency with a dual ESM/CJS export map cannot be resolved inside a packaged
// single-file executable, so extraction is implemented here instead.
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { createInflateRaw } from 'node:zlib'
import { pipeline } from 'node:stream/promises'

const EOCD = 0x06054b50
const EOCD64_LOCATOR = 0x07064b50
const EOCD64 = 0x06064b50
const CENTRAL = 0x02014b50
const LOCAL = 0x04034b50

export type ZipEntry = {
  name: string
  directory: boolean
  method: number
  compressedSize: number
  size: number
  localOffset: number
}

async function readTail(file: string, length: number): Promise<Buffer> {
  const handle = await fsp.open(file, 'r')
  try {
    const { size } = await handle.stat()
    const start = Math.max(0, size - length)
    const buffer = Buffer.alloc(Math.min(length, size))
    await handle.read(buffer, 0, buffer.length, start)
    return Buffer.concat([buffer.subarray(0, Math.min(buffer.length, size))])
  } finally {
    await handle.close()
  }
}

function findSignature(buffer: Buffer, signature: number, fromEnd = true): number {
  if (fromEnd) {
    for (let i = buffer.length - 4; i >= 0; i -= 1) {
      if (buffer.readUInt32LE(i) === signature) return i
    }
  } else {
    for (let i = 0; i + 4 <= buffer.length; i += 1) {
      if (buffer.readUInt32LE(i) === signature) return i
    }
  }
  return -1
}

export async function listZipEntries(file: string): Promise<ZipEntry[]> {
  const tail = await readTail(file, 66 * 1024)
  let eocd = findSignature(tail, EOCD)
  if (eocd < 0) throw new Error('not a ZIP archive')
  let count = tail.readUInt16LE(eocd + 10)
  let cdSize = tail.readUInt32LE(eocd + 12)
  let cdOffset = tail.readUInt32LE(eocd + 16)

  if (count === 0xffff || cdOffset === 0xffffffff) {
    const locator = findSignature(tail, EOCD64_LOCATOR)
    if (locator >= 0) {
      const z64Offset = Number(tail.readBigUInt64LE(locator + 8))
      const handle = await fsp.open(file, 'r')
      try {
        const header = Buffer.alloc(56)
        await handle.read(header, 0, 56, z64Offset)
        if (header.readUInt32LE(0) !== EOCD64) throw new Error('damaged ZIP64 directory')
        count = Number(header.readBigUInt64LE(32))
        cdSize = Number(header.readBigUInt64LE(40))
        cdOffset = Number(header.readBigUInt64LE(48))
      } finally {
        await handle.close()
      }
    }
  }

  const handle = await fsp.open(file, 'r')
  try {
    const directory = Buffer.alloc(cdSize)
    await handle.read(directory, 0, cdSize, cdOffset)
    const entries: ZipEntry[] = []
    let cursor = 0
    for (let index = 0; index < count; index += 1) {
      if (cursor + 46 > directory.length || directory.readUInt32LE(cursor) !== CENTRAL) break
      const flags = directory.readUInt16LE(cursor + 8)
      const method = directory.readUInt16LE(cursor + 10)
      let compressedSize = directory.readUInt32LE(cursor + 20)
      let size = directory.readUInt32LE(cursor + 24)
      const nameLength = directory.readUInt16LE(cursor + 28)
      const extraLength = directory.readUInt16LE(cursor + 30)
      const commentLength = directory.readUInt16LE(cursor + 32)
      let localOffset = directory.readUInt32LE(cursor + 42)
      const nameStart = cursor + 46
      const utf8 = (flags & 0x0800) !== 0
      const name = directory.subarray(nameStart, nameStart + nameLength).toString(utf8 ? 'utf8' : 'latin1')
      const extra = directory.subarray(nameStart + nameLength, nameStart + nameLength + extraLength)

      // ZIP64 extended information
      if (size === 0xffffffff || compressedSize === 0xffffffff || localOffset === 0xffffffff) {
        let p = 0
        while (p + 4 <= extra.length) {
          const id = extra.readUInt16LE(p)
          const len = extra.readUInt16LE(p + 2)
          if (id === 0x0001) {
            let q = p + 4
            if (size === 0xffffffff && q + 8 <= p + 4 + len) { size = Number(extra.readBigUInt64LE(q)); q += 8 }
            if (compressedSize === 0xffffffff && q + 8 <= p + 4 + len) { compressedSize = Number(extra.readBigUInt64LE(q)); q += 8 }
            if (localOffset === 0xffffffff && q + 8 <= p + 4 + len) { localOffset = Number(extra.readBigUInt64LE(q)) }
            break
          }
          p += 4 + len
        }
      }

      entries.push({ name, directory: name.endsWith('/'), method, compressedSize, size, localOffset })
      cursor = nameStart + nameLength + extraLength + commentLength
    }
    return entries
  } finally {
    await handle.close()
  }
}

async function entryDataOffset(file: string, entry: ZipEntry): Promise<number> {
  const handle = await fsp.open(file, 'r')
  try {
    const header = Buffer.alloc(30)
    await handle.read(header, 0, 30, entry.localOffset)
    if (header.readUInt32LE(0) !== LOCAL) throw new Error(`damaged local header for ${entry.name}`)
    const nameLength = header.readUInt16LE(26)
    const extraLength = header.readUInt16LE(28)
    return entry.localOffset + 30 + nameLength + extraLength
  } finally {
    await handle.close()
  }
}

/** Extracts an archive into `destination`. Returns the number of files written. */
export async function extractZip(file: string, destination: string): Promise<number> {
  const root = path.resolve(destination)
  const entries = await listZipEntries(file)
  let written = 0
  for (const entry of entries) {
    const target = path.resolve(root, entry.name)
    const relative = path.relative(root, target)
    if (relative.startsWith('..') || path.isAbsolute(relative)) continue // zip-slip guard
    if (entry.directory) {
      await fsp.mkdir(target, { recursive: true })
      continue
    }
    if (entry.method !== 0 && entry.method !== 8) continue // unsupported compression
    await fsp.mkdir(path.dirname(target), { recursive: true })
    const start = await entryDataOffset(file, entry)
    const source = fs.createReadStream(file, { start, end: start + entry.compressedSize - 1 })
    if (entry.method === 0) {
      await pipeline(source, fs.createWriteStream(target))
    } else {
      await pipeline(source, createInflateRaw(), fs.createWriteStream(target))
    }
    written += 1
  }
  return written
}
