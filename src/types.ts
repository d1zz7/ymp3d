export interface Ymp3Options {
    /** Proxy for every request, e.g. `http://user:pass@host:8000`. */
    proxy?: string
}

export interface DownloadOptions {
    /** Target folder, created when missing. Defaults to the current one. */
    outputDir?: string
    /** Skip tracks that `outputDir` already has. Defaults to `false`. */
    skipExisting?: boolean
    /** Cancels the download and removes the unfinished file. */
    signal?: AbortSignal
    /** Progress of this call only. The `track:progress` event mixes all calls of the instance. */
    onProgress?: (progress: TrackProgress) => void
}

export interface BatchOptions extends DownloadOptions {
    /** Tracks downloaded at the same time. Defaults to `3`. */
    concurrency?: number
}

export interface Track {
    id: string
    url: string
    title: string
    /** Taken from a title like `Artist - Title`, else the channel name. */
    artist: string
    durationSeconds: number
}

export type DownloadResult =
    | { skipped: false; url: string; filePath: string; track: Track }
    | { skipped: true; url: string; filePath: string }

export interface FailedDownload {
    url: string
    error: Error
}

export interface BatchReport {
    succeeded: DownloadResult[]
    failed: FailedDownload[]
}

export interface PlaylistReport extends BatchReport {
    title: string | undefined
}

export interface TrackEvent {
    url: string
    /** Zero-based position in the batch. */
    index: number
    /** Tracks of the batch that are already over: saved, skipped or failed. */
    completed: number
    total: number
}

export interface TrackProgress extends TrackEvent {
    track: Track
    percent: number
}

export interface Ymp3Events {
    'track:start': [TrackEvent & { track: Track; filePath: string }]
    'track:progress': [TrackProgress]
    /** Also fires for skipped tracks, see `result.skipped`. */
    'track:finish': [TrackEvent & { result: DownloadResult }]
    'track:fail': [TrackEvent & { error: Error }]
    /** @deprecated Only `Download()` emits it. */
    start: [commandLine: string]
    /** @deprecated Only `Download()` emits it. */
    progress: [{ videoId: string; percent: number }]
    /** @deprecated Only `Download()` emits it. */
    finish: [fileName: string]
    /** @deprecated Only `Download()` emits it. */
    error: [Error]
}

/** What the deprecated `Download()` resolves with. */
export interface LegacyVideoInfo {
    id: string
    seconds: number
    thumbnail: string
    name: string
    title: string
    artist: string
}
