import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { mkdir, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { parseVideoId } from '@distube/ytdl-core'
import { buildArgs, encodeMp3 } from './ffmpeg'
import { fileName, idSuffix } from './filename'
import { runQueue } from './queue'
import type {
    BatchOptions,
    BatchReport,
    DownloadOptions,
    DownloadResult,
    LegacyVideoInfo,
    PlaylistReport,
    Track,
    TrackEvent,
    Ymp3Events,
    Ymp3Options,
} from './types'
import { toTags, YouTubeClient } from './youtube'

/** Shared by all tracks of one call, so each event carries the current count. */
type Batch = Pick<TrackEvent, 'completed' | 'total'>

export class Ymp3 extends EventEmitter<Ymp3Events> {
    readonly #youtube: YouTubeClient

    constructor(options: Ymp3Options = {}) {
        super()
        this.#youtube = new YouTubeClient(options.proxy)
    }

    /** Downloads one video. Rejects when it fails or `signal` aborts. */
    downloadTrack(url: string, options: DownloadOptions = {}): Promise<DownloadResult> {
        return this.#run(url, 0, { completed: 0, total: 1 }, options)
    }

    /** Downloads several videos, each once. Failed and aborted ones end up in `failed`. */
    downloadTracks(urls: readonly string[], options: BatchOptions = {}): Promise<BatchReport> {
        // Two links to one video would write the same file at the same time.
        const byId = new Map<string, string>()
        for (const url of urls) {
            const id = parseVideoId(url) ?? url
            if (!byId.has(id)) byId.set(id, url)
        }
        const unique = [...byId.values()]
        const batch = { completed: 0, total: unique.length }
        return runQueue(unique, options.concurrency ?? 3, (url, index) => this.#run(url, index, batch, options))
    }

    /** Downloads a playlist or a channel's uploads. Rejects only when the list itself cannot be read. */
    async downloadPlaylist(url: string, options: BatchOptions = {}): Promise<PlaylistReport> {
        const { title, videos } = await this.#youtube.getPlaylist(url, options.signal)
        const report = await this.downloadTracks(videos.map((video) => video.url), options)
        return { title, ...report }
    }

    /**
     * Resolves when the conversion starts; `finish` fires when the file is ready.
     * @deprecated Use `downloadTrack()`.
     */
    async Download(url: string, outputPath = ''): Promise<LegacyVideoInfo> {
        const info = await this.#youtube.getInfo(url)
        const { id, title: name, lengthSeconds, thumbnails } = info.videoDetails
        const { title, artist } = toTags(name, '')
        const tags = { title, artist, durationSeconds: lengthSeconds }
        const filePath = outputPath || fileName(name, '.mp3')

        this.emit('start', ['ffmpeg', ...buildArgs(tags, filePath)].join(' '))
        encodeMp3(this.#youtube.openAudio(info), tags, filePath, {
            onProgress: (percent) => this.emit('progress', { videoId: id, percent }),
        }).then(
            () => this.emit('finish', filePath),
            (error) => this.emit('error', error),
        )
        return { id, seconds: lengthSeconds, thumbnail: thumbnails[0]?.url ?? '', name, title, artist }
    }

    async #run(url: string, index: number, batch: Batch, options: DownloadOptions): Promise<DownloadResult> {
        const event = (): TrackEvent => ({ url, index, ...batch })
        let result: DownloadResult
        try {
            result = await this.#download(url, event, options)
        } catch (cause) {
            // `controller.abort('reason')` makes the cause a plain string.
            const error = cause instanceof Error ? cause : new Error(String(cause))
            batch.completed++
            this.emit('track:fail', { ...event(), error })
            throw error
        }
        batch.completed++
        this.emit('track:finish', { ...event(), result })
        return result
    }

    async #download(
        url: string,
        event: () => TrackEvent,
        { outputDir = '.', skipExisting, signal, onProgress }: DownloadOptions,
    ): Promise<DownloadResult> {
        signal?.throwIfAborted()
        const dir = resolve(outputDir)
        await mkdir(dir, { recursive: true })

        const knownId = parseVideoId(url)
        if (skipExisting && knownId) {
            const existing = (await readdir(dir)).find((name) => name.endsWith(idSuffix(knownId)))
            if (existing) return { skipped: true, url, filePath: join(dir, existing) }
        }

        const info = await this.#youtube.getInfo(url, signal)
        const { id, url: videoUrl, title, author, lengthSeconds } = info.videoDetails
        const track: Track = { id, url: videoUrl, ...toTags(title, author.name), durationSeconds: lengthSeconds }
        const filePath = join(dir, fileName(title, ` ${idSuffix(id)}`))

        this.emit('track:start', { ...event(), track, filePath })
        await encodeMp3(this.#youtube.openAudio(info, signal), track, filePath, {
            signal,
            onProgress: (percent) => {
                const progress = { ...event(), track, percent }
                this.emit('track:progress', progress)
                onProgress?.(progress)
            },
        }).catch((error: NodeJS.ErrnoException) => {
            // Windows cannot replace a file that is being read. The one in place is this same track, whole.
            if (error.syscall !== 'rename' || !existsSync(filePath)) throw error
        })
        return { skipped: false, url, filePath, track }
    }
}
