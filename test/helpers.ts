import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { onTestFinished } from 'vitest'

const RATE = 44100

/** An empty folder that is gone after the test. */
export async function tempDir(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), 'ymp3d-'))
    onTestFinished(() => rm(dir, { recursive: true, force: true }))
    return dir
}

/** Silent 16-bit mono WAV bytes, a stand-in for what YouTube streams. */
export function wavBytes(seconds: number): Buffer {
    const size = RATE * 2 * seconds
    const header = Buffer.alloc(44)
    header.write('RIFF', 0)
    header.writeUInt32LE(36 + size, 4)
    header.write('WAVEfmt ', 8)
    header.writeUInt32LE(16, 16)
    header.writeUInt16LE(1, 20)
    header.writeUInt16LE(1, 22)
    header.writeUInt32LE(RATE, 24)
    header.writeUInt32LE(RATE * 2, 28)
    header.writeUInt16LE(2, 32)
    header.writeUInt16LE(16, 34)
    header.write('data', 36)
    header.writeUInt32LE(size, 40)
    return Buffer.concat([header, Buffer.alloc(size)])
}

export function wav(seconds = 1): Readable {
    return Readable.from([wavBytes(seconds)])
}

/** Sends one second of audio, then stays open like a stalled download. */
export function stalledWav(): Readable {
    const stream = new Readable({ read() {} })
    stream.push(wavBytes(1))
    return stream
}
