import { execFileSync } from 'node:child_process'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import ffmpegPath from 'ffmpeg-static'
import { beforeEach, expect, test, vi } from 'vitest'
import { encodeMp3, parseProgress } from '../src/ffmpeg'
import { stalledWav, tempDir, wav } from './helpers'

const tags = { title: 'Песня = "Song"', artist: 'A & B', durationSeconds: 1 }
let dir: string
let file: string

beforeEach(async () => {
    dir = await tempDir()
    file = join(dir, 'song.mp3')
})

test('parses progress lines', () => {
    expect(parseProgress('out_time_us=1500000', 3)).toBe(50)
    expect(parseProgress('out_time_us=9000000', 3)).toBe(100)
    expect(parseProgress('out_time_us=N/A', 3)).toBeUndefined()
    expect(parseProgress('out_time_us=1500000', 0)).toBeUndefined()
    expect(parseProgress('speed=30x', 3)).toBeUndefined()
    expect(parseProgress('progress=continue', 3)).toBeUndefined()
    expect(parseProgress('progress=end', 3)).toBe(100)
})

test('encodes a stream to a tagged MP3', async () => {
    const seen: number[] = []
    await encodeMp3(wav(), tags, file, { onProgress: (percent) => seen.push(percent) })

    const metadata = execFileSync(ffmpegPath!, ['-loglevel', 'error', '-i', file, '-f', 'ffmetadata', 'pipe:1'], { encoding: 'utf8' })
    expect(metadata).toContain('title=Песня \\= "Song"')
    expect(metadata).toContain('artist=A & B')
    expect(seen.at(-1)).toBe(100)
    expect(await readdir(dir)).toEqual(['song.mp3'])
})

test('a failure keeps the previous file and reports what ffmpeg said', async () => {
    await writeFile(file, 'old')
    const onProgress = vi.fn()
    const encoding = encodeMp3(Readable.from([Buffer.from('not audio')]), tags, file, { onProgress })
    await expect(encoding).rejects.toThrow(/^ffmpeg failed: .*Invalid data/s)
    expect(onProgress).not.toHaveBeenCalled()
    expect(await readdir(dir)).toEqual(['song.mp3'])
    expect(await readFile(file, 'utf8')).toBe('old')
})

test('an error thrown by the progress callback fails only this encode', async () => {
    const onProgress = () => {
        throw new Error('message not found')
    }
    await expect(encodeMp3(wav(), tags, file, { onProgress })).rejects.toThrow('message not found')
    expect(await readdir(dir)).toEqual([])
})

test('a broken download rejects with its own error', async () => {
    const audio = stalledWav()
    setTimeout(() => audio.destroy(new Error('YouTube hung up')), 100)
    await expect(encodeMp3(audio, tags, file)).rejects.toThrow('YouTube hung up')
    expect(await readdir(dir)).toEqual([])
})

test('an abort rejects with the reason of the signal and closes the download', async () => {
    const audio = stalledWav()
    await expect(encodeMp3(audio, tags, file, { signal: AbortSignal.timeout(100) })).rejects.toThrow(
        expect.objectContaining({ name: 'TimeoutError' }),
    )
    expect(audio.destroyed).toBe(true)
    expect(await readdir(dir)).toEqual([])
})
