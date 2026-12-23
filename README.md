# ymp3d

Downloads YouTube videos, lists of links and whole playlists as tagged MP3 files.

Audio goes straight from YouTube through ffmpeg into the MP3, with no intermediate files.
Built on [@distube/ytdl-core](https://github.com/distubejs/ytdl-core) and [ffmpeg-static](https://github.com/eugeneware/ffmpeg-static).

## Install

```bash
npm install ymp3d
```

Needs Node.js 22.22.2+, 24.15+ or 26+.

`ffmpeg-static` downloads ffmpeg in an install script. npm 12+ and pnpm 10+ block such scripts, so allow it once. For npm:

```bash
npm install-scripts approve ffmpeg-static
npm rebuild ffmpeg-static
```

Without that binary ymp3d uses `ffmpeg` from your `PATH`. Set `FFMPEG_BIN` to use another one.

## Usage

```js
import { Ymp3 } from 'ymp3d' // or: const Ymp3 = require('ymp3d')

const ymp3 = new Ymp3()

// One video
const { filePath } = await ymp3.downloadTrack('https://www.youtube.com/watch?v=vBGRz6s-1UA', {
    outputDir: 'music',
})

// Several links
await ymp3.downloadTracks(['https://youtu.be/vBGRz6s-1UA', 'https://youtu.be/sVx1mJDeUjY'], {
    outputDir: 'music',
    concurrency: 5,
})

// A whole playlist, or a channel's uploads
const { title, succeeded, failed } = await ymp3.downloadPlaylist('https://www.youtube.com/playlist?list=...', {
    outputDir: 'music',
    skipExisting: true,
})
for (const { url, error } of failed) console.error(url, error.message)
```

Files are named `Video title [videoId].mp3` and encoded at 192 kbps. A video title like `Artist - Title` fills the artist and
title tags; otherwise the artist is the channel. Live streams are not supported.

| Option         | Default        | What it does                                                         |
| -------------- | -------------- | -------------------------------------------------------------------- |
| `outputDir`    | current folder | Where the files go. Created when missing.                            |
| `skipExisting` | `false`        | Skips videos whose file is already there, without asking YouTube.    |
| `onProgress`   |                | Called with the progress of this call, see [Progress](#progress).    |
| `signal`       |                | An `AbortSignal` that cancels the download.                          |
| `concurrency`  | `3`            | Tracks this call downloads at once. Not for `downloadTrack`.         |

`downloadTrack` rejects when the download fails. The other two resolve with a report, `{ succeeded, failed }`, so one bad
link does not stop the rest. A video listed twice is downloaded once.

### Progress

`onProgress` follows one call, so a bot or a server can show each user their own download:

```js
const ymp3 = new Ymp3() // one for the whole app

async function download(url, showProgress) {
    let shownAt = 0
    const { filePath } = await ymp3.downloadTrack(url, {
        outputDir: 'music',
        skipExisting: true, // a video someone already asked for is ready at once
        onProgress: ({ track, percent }) => {
            if (Date.now() - shownAt < 3000) return // messengers limit how often a message can be edited
            shownAt = Date.now()
            showProgress(`${track.title}: ${percent.toFixed()}%`)
        },
    })
    return filePath
}
```

`showProgress` is your code, such as editing the bot's message. If it is async, catch its errors yourself.
Every call starts right away, so with many users limit how many run at once.

With several links or a playlist, `completed` and `total` count the tracks:

```js
await ymp3.downloadPlaylist(url, {
    onProgress: ({ track, percent, completed, total }) =>
        console.log(`${completed} of ${total} done, now ${track.title}: ${percent.toFixed()}%`),
})
```

The callback gets plain data, `{ url, index, completed, total, track, percent }`, ready to be sent to another app as JSON.

Events cover every download of the instance:

```js
ymp3.on('track:start', ({ track, filePath }) => console.log('started', track.title, filePath))
ymp3.on('track:progress', ({ track, percent }) => console.log(track.title, percent.toFixed()))
ymp3.on('track:finish', ({ result }) => console.log(result.skipped ? 'already there' : 'saved', result.filePath))
ymp3.on('track:fail', ({ url, error }) => console.error(url, error.message))
```

### Cancel

```js
const controller = new AbortController()
const downloading = ymp3.downloadPlaylist(url, { signal: controller.signal })

controller.abort()
const { succeeded, failed } = await downloading // unfinished tracks are in `failed`
```

Unfinished files are removed. Only a crash can leave a `.part` file behind, and it is safe to delete.

### Errors

YouTube errors are `YtdlError` with a [`code`](https://distube.js.org/ytdl-core/guides/errors/):

```js
import { YtdlError } from 'ymp3d'

if (YtdlError.is(error, 'PRIVATE')) console.log('This video is private')
```

### Proxy

```js
const ymp3 = new Ymp3({ proxy: 'http://user:password@host:8000' })
```

## Upgrading from 1.x

`Download()` and its `start`, `progress`, `finish` and `error` events still work but are deprecated.

- `proxy` now works. 1.x ignored it and sent every request from your own IP.
- `videoParams` is gone, the best audio is always used.
- `percent` and `seconds` are numbers, not strings.
- The `thumbnail` tag is no longer written.

## Development

```bash
npm test # builds, then runs the tests offline
```
