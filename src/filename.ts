import sanitize from 'sanitize-filename'

// Common file systems stop at 255 bytes, and encoding adds an ending like this one.
const MAX_BYTES = 255 - '.1a2b3c4d.part'.length

/** `title` without characters any OS forbids, cut so that `suffix` always survives. */
export function fileName(title: string, suffix: string): string {
    let name = sanitize(title).replace(/\s+/g, ' ')
    while (Buffer.byteLength(name + suffix) > MAX_BYTES) name = [...name].slice(0, -1).join('')
    return (name.trimEnd() + suffix).trimStart()
}

/** Ends every file name of the new API, so `skipExisting` finds a track by its video ID. */
export function idSuffix(id: string): string {
    return `[${id}].mp3`
}
