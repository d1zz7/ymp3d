import type { Readable } from 'node:stream'
import { type PlaylistInfo, Quality, type VideoInfo, Ytdl } from '@distube/ytdl-core'
import { fetch as undiciFetch, ProxyAgent } from 'undici'
import type { Track } from './types'

export class YouTubeClient {
    readonly #yt: Ytdl

    constructor(proxy?: string) {
        this.#yt = new Ytdl(proxy ? { fetch: proxiedFetch(proxy) } : {})
    }

    async getInfo(url: string, signal?: AbortSignal): Promise<VideoInfo> {
        const info = await this.#yt.getInfo(url, { signal })
        // A live stream has no end, so its download would never finish.
        if (info.videoDetails.isLive) throw new Error('Live streams are not supported')
        return info
    }

    openAudio(info: VideoInfo, signal?: AbortSignal): Readable {
        return this.#yt.download(info, {
            quality: Quality.HighestAudio,
            filter: [{ hasAudio: true, hasVideo: false }, { hasAudio: true }],
            signal,
        })
    }

    getPlaylist(url: string, signal?: AbortSignal): Promise<PlaylistInfo> {
        return this.#yt.getPlaylist(url, { signal })
    }
}

export function toTags(videoTitle: string, channel: string): Pick<Track, 'title' | 'artist'> {
    // YouTube's own music channels are named `Artist - Topic`. Their titles are bare song names, dashes included.
    const topicArtist = /^(.+) - Topic$/.exec(channel)?.[1]
    if (topicArtist) return { title: videoTitle, artist: topicArtist }

    const [, artist = channel, title = videoTitle] = /^(.+?)\s+[-–—]\s+(.+)$/.exec(videoTitle) ?? []
    return { title, artist }
}

function proxiedFetch(proxy: string): typeof fetch {
    const dispatcher = new ProxyAgent(proxy)
    // Node's own fetch takes no proxy; undici's does, but the two are typed apart.
    return ((input: string | URL, init?: RequestInit) =>
        undiciFetch(input, { ...init, dispatcher } as Parameters<typeof undiciFetch>[1])) as unknown as typeof fetch
}
