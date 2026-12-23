import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'
import ffmpegPath from 'ffmpeg-static'
import type { Track } from './types'

export type Tags = Pick<Track, 'title' | 'artist' | 'durationSeconds'>

export interface EncodeOptions {
    signal?: AbortSignal
    onProgress?: (percent: number) => void
}

const NOT_FOUND =
    'ffmpeg was not found. Allow the install script of ffmpeg-static ' +
    '(npm 12+: `npm install-scripts approve ffmpeg-static && npm rebuild ffmpeg-static`), ' +
    'install ffmpeg, or point FFMPEG_BIN at it.'

export function buildArgs({ title, artist }: Tags, outputPath: string): string[] {
    return [
        '-hide_banner', '-loglevel', 'error', '-nostats', '-progress', 'pipe:1',
        '-i', 'pipe:0', '-map_metadata', '-1', '-vn',
        '-c:a', 'libmp3lame', '-b:a', '192k',
        '-metadata', `title=${title}`, '-metadata', `artist=${artist}`,
        '-f', 'mp3', '-y', outputPath,
    ]
}

/** Percent done from one line of ffmpeg's `-progress` output, `undefined` for lines about anything else. */
export function parseProgress(line: string, durationSeconds: number): number | undefined {
    // The last timestamp falls a little short of the duration YouTube rounds up.
    if (line === 'progress=end') return 100
    const microseconds = /^out_time_us=(\d+)$/.exec(line)?.[1]
    if (!microseconds || !durationSeconds) return undefined
    return Math.min(100, Number(microseconds) / 1e4 / durationSeconds)
}

/** Encodes `audio` to a tagged MP3. `filePath` appears only when the whole track is done. */
export async function encodeMp3(audio: Readable, tags: Tags, filePath: string, options: EncodeOptions = {}): Promise<void> {
    // Absolute, so ffmpeg never reads a name as an option or a protocol.
    // Random, because two calls may be encoding the same track at once.
    const partPath = `${resolve(filePath)}.${randomBytes(4).toString('hex')}.part`
    try {
        await runFfmpeg(audio, tags, partPath, options)
        await rename(partPath, filePath)
    } catch (error) {
        await rm(partPath, { force: true })
        throw error
    }
}

async function runFfmpeg(audio: Readable, tags: Tags, outputPath: string, { signal, onProgress }: EncodeOptions) {
    // ffmpeg-static names its binary even when the package manager blocked the download.
    const command = ffmpegPath && existsSync(ffmpegPath) ? ffmpegPath : 'ffmpeg'
    const child = spawn(command, buildArgs(tags, outputPath), { signal, windowsHide: true })

    let failure: Error | undefined
    const fail = (error: Error) => {
        failure ??= error
        child.kill()
    }
    audio.on('error', fail)
    child.on('error', (error: NodeJS.ErrnoException) =>
        fail(error.code === 'ENOENT' ? new Error(NOT_FOUND, { cause: error }) : error),
    )
    // Breaks when ffmpeg quits early; the exit code and stderr then say why.
    child.stdin.on('error', () => {})

    let stderr = ''
    child.stderr.on('data', (chunk) => (stderr += chunk))
    createInterface({ input: child.stdout }).on('line', (line) => {
        const percent = parseProgress(line, tags.durationSeconds)
        if (percent === undefined) return
        try {
            onProgress?.(percent)
        } catch (error) {
            // Left alone, an error in the caller's callback would end the whole process.
            fail(error as Error)
        }
    })

    audio.pipe(child.stdin)
    const code = await new Promise<number | null>((done) => child.on('close', done))
    audio.destroy()

    signal?.throwIfAborted()
    if (failure) throw failure
    if (code !== 0) throw new Error(`ffmpeg failed: ${stderr.trim() || `exit code ${code}`}`)
}
