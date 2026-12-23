import { expect, test } from 'vitest'
import { fileName, idSuffix } from '../src/filename'

test('drops characters file systems forbid', () => {
    expect(fileName('AC/DC: "Live" <1>?', '.mp3')).toBe('ACDC Live 1.mp3')
    expect(fileName('Short Film | Sintel | Blender', '.mp3')).toBe('Short Film Sintel Blender.mp3')
})

test('keeps the suffix of long titles and leaves room for the unfinished name', () => {
    const suffix = ` ${idSuffix('abcdefghijk')}`
    for (const title of ['漢'.repeat(100), '🎵'.repeat(100), 'я'.repeat(200)]) {
        const name = fileName(title, suffix)
        expect(name.endsWith(suffix)).toBe(true)
        expect(name).not.toContain('\ufffd')
        expect(Buffer.byteLength(`${name}.1a2b3c4d.part`)).toBeLessThanOrEqual(255)
    }
})

test('a title with nothing usable still gives a findable name', () => {
    expect(fileName('???', ` ${idSuffix('abcdefghijk')}`)).toBe('[abcdefghijk].mp3')
})
