import { createRequire } from 'node:module'
import { expect, test } from 'vitest'

// Loads the built package by name, the way a user does. `npm test` builds it first.
const name = 'ymp3d'

test('require() returns the class itself, as in 1.x', async () => {
    const Ymp3 = createRequire(import.meta.url)(name)
    expect(Ymp3.Ymp3).toBe(Ymp3)
    expect(new Ymp3().Download).toBeTypeOf('function')

    const report = await new Ymp3().downloadTracks(['not a link'])
    expect(report.failed[0].error.code).toBe('INVALID_URL')
})

test('import gives the same class by name and by default', async () => {
    const module = await import(/* @vite-ignore */ name)
    expect(module.default).toBe(module.Ymp3)
    expect(module.YtdlError).toBeTypeOf('function')
})
