import { open, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import type { Readable } from 'node:stream'
import { beforeEach, expect, test, vi } from 'vitest'
import { type TrackProgress, Ymp3 } from '../src'
import { stalledWav, tempDir, wav } from './helpers'

const A = 'aaaaaaaaaaa'
const B = 'bbbbbbbbbbb'
const MISSING = 'mmmmmmmmmmm'
const LIVE = 'lllllllllll'

const youtube = vi.hoisted(() => ({
    getInfo: vi.fn(),
    download: vi.fn(),
    getPlaylist: vi.fn(),
}))
vi.mock('@distube/ytdl-core', async (original) => ({
    ...(await original<typeof import('@distube/ytdl-core')>()),
    Ytdl: class {
        getInfo = youtube.getInfo
        download = youtube.download
        getPlaylist = youtube.getPlaylist
    },
}))

let dir: string
let ymp3: Ymp3

beforeEach(async () => {
    dir = join(await tempDir(), 'new', 'folder')
    ymp3 = new Ymp3()
    youtube.getInfo.mockReset().mockImplementation(async (url: string) => {
        const id = url.slice(-11)
        if (id === MISSING) throw new Error('not found')
        const videoDetails = {
            id,
            url: `https://www.youtube.com/watch?v=${id}`,
            title: 'Jay-Z - 99 Problems',
            author: { name: 'Channel' },
            lengthSeconds: 1,
            thumbnails: [{ url: 'thumb.jpg' }],
            isLive: id === LIVE,
        }
        return { videoDetails }
    })
    youtube.download.mockReset().mockImplementation((): Readable => wav())
    youtube.getPlaylist.mockReset()
})

test('downloads a track into a new folder and reports it', async () => {
    const events: string[] = []
    ymp3.on('track:start', ({ track }) => events.push(`start ${track.artist}`))
    ymp3.on('track:progress', ({ percent }) => events.push(`progress ${percent}`))
    ymp3.on('track:finish', ({ completed, total }) => events.push(`finish ${completed}/${total}`))

    const result = await ymp3.downloadTrack(`https://youtu.be/${A}`, { outputDir: dir })

    expect(result).toEqual({
        skipped: false,
        url: `https://youtu.be/${A}`,
        filePath: join(dir, `Jay-Z - 99 Problems [${A}].mp3`),
        track: {
            id: A,
            url: `https://www.youtube.com/watch?v=${A}`,
            title: '99 Problems',
            artist: 'Jay-Z',
            durationSeconds: 1,
        },
    })
    expect(await readdir(dir)).toEqual([`Jay-Z - 99 Problems [${A}].mp3`])
    expect(events[0]).toBe('start Jay-Z')
    expect(events.slice(-2)).toEqual(['progress 100', 'finish 1/1'])
})

test('two users can download the same video at once, each with their own progress', async () => {
    const seen: TrackProgress[][] = [[], []]
    const results = await Promise.all(
        seen.map((mine, user) =>
            ymp3.downloadTrack(user ? A : `https://youtu.be/${A}`, { outputDir: dir, onProgress: (p) => mine.push(p) }),
        ),
    )

    expect(results[0]!.filePath).toBe(results[1]!.filePath)
    expect(await readdir(dir)).toHaveLength(1)
    expect(seen.map((mine) => mine.at(-1)?.percent)).toEqual([100, 100])
    expect(new Set(seen[0]!.map((p) => p.url))).toEqual(new Set([`https://youtu.be/${A}`]))
    expect(new Set(seen[1]!.map((p) => p.url))).toEqual(new Set([A]))
})

test('a repeated download works while the file is being read', async () => {
    const { filePath } = await ymp3.downloadTrack(A, { outputDir: dir })
    const reader = await open(filePath)
    try {
        await expect(ymp3.downloadTrack(A, { outputDir: dir })).resolves.toMatchObject({ filePath })
    } finally {
        await reader.close()
    }
    expect(await readdir(dir)).toHaveLength(1)
})

test('batch progress counts finished, skipped and failed tracks', async () => {
    await ymp3.downloadTrack(A, { outputDir: dir })
    const seen: TrackProgress[] = []
    await ymp3.downloadTracks([A, MISSING, B], {
        outputDir: dir,
        concurrency: 1,
        skipExisting: true,
        onProgress: (progress) => seen.push(progress),
    })
    expect(seen.at(-1)).toMatchObject({ index: 2, completed: 2, total: 3, percent: 100, track: { id: B } })
})

test('skipExisting finds the file by ID without asking YouTube', async () => {
    const first = await ymp3.downloadTrack(A, { outputDir: dir })
    const again = await ymp3.downloadTrack(`https://youtu.be/${A}`, { outputDir: dir, skipExisting: true })

    expect(again).toEqual({ skipped: true, url: `https://youtu.be/${A}`, filePath: first.filePath })
    expect(youtube.getInfo).toHaveBeenCalledTimes(1)
})

test('a batch downloads each video once and collects failures', async () => {
    const failed: string[] = []
    ymp3.on('track:fail', ({ index, total, error }) => failed.push(`${index}/${total} ${error.message}`))

    const report = await ymp3.downloadTracks([A, MISSING, `https://youtu.be/${A}`, LIVE, B], { outputDir: dir })

    expect(report.succeeded.map((result) => result.url)).toEqual([A, B])
    expect(report.failed.map(({ url, error }) => [url, error.message])).toEqual([
        [MISSING, 'not found'],
        [LIVE, 'Live streams are not supported'],
    ])
    expect(failed.sort()).toEqual(['1/4 not found', '2/4 Live streams are not supported'])
})

test('a playlist downloads all its videos', async () => {
    youtube.getPlaylist.mockResolvedValue({ title: 'Mix', videos: [{ url: A }, { url: B }] })
    const report = await ymp3.downloadPlaylist('PLx', { outputDir: dir })

    expect(report).toMatchObject({ title: 'Mix', failed: [] })
    expect(await readdir(dir)).toHaveLength(2)
})

test('an abort fails the running and the waiting tracks and leaves no files', async () => {
    youtube.download.mockImplementation(stalledWav)
    const controller = new AbortController()
    ymp3.on('track:start', () => setTimeout(() => controller.abort('stop'), 100))

    const report = await ymp3.downloadTracks([A, B], { outputDir: dir, concurrency: 1, signal: controller.signal })

    expect(report.succeeded).toEqual([])
    expect(report.failed.map(({ url, error }) => [url, error])).toEqual([[A, new Error('stop')], [B, new Error('stop')]])
    expect(youtube.getInfo).toHaveBeenCalledTimes(1)
    expect(await readdir(dir)).toEqual([])
})

test('Download() behaves as in 1.x', async () => {
    const file = join(await tempDir(), 'my.mp3')
    const events: unknown[] = []
    ymp3.on('start', (commandLine) => events.push(commandLine.split(' ')[0]))
    ymp3.on('progress', (progress) => events.push(progress))
    const finished = new Promise((done) => ymp3.on('finish', done))

    const info = await ymp3.Download(A, file)
    events.push('resolved')

    expect(info).toEqual({
        id: A,
        seconds: 1,
        thumbnail: 'thumb.jpg',
        name: 'Jay-Z - 99 Problems',
        title: '99 Problems',
        artist: 'Jay-Z',
    })
    expect(await finished).toBe(file)
    expect(events.slice(0, 2)).toEqual(['ffmpeg', 'resolved'])
    expect(events.at(-1)).toEqual({ videoId: A, percent: 100 })
})

test('Download() reports a failed conversion through the error event', async () => {
    youtube.download.mockImplementation(() => stalledWav().destroy(new Error('YouTube hung up')))
    const failed = new Promise((done) => ymp3.on('error', done))
    await ymp3.Download(A, join(await tempDir(), 'my.mp3'))
    expect(await failed).toEqual(new Error('YouTube hung up'))
})
