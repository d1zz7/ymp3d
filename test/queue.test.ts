import { setTimeout as sleep } from 'node:timers/promises'
import { expect, test } from 'vitest'
import { runQueue } from '../src/queue'

test('limits concurrency, survives failures and reports in input order', async () => {
    let active = 0
    let peak = 0
    const report = await runQueue(['a', 'b', 'c', 'd', 'e'], 2, async (url, index) => {
        peak = Math.max(peak, ++active)
        await sleep(20 - index * 4)
        active--
        if (url === 'c') throw new Error('boom')
        return { skipped: true, url, filePath: url }
    })

    expect(peak).toBe(2)
    expect(report.succeeded.map((result) => result.url)).toEqual(['a', 'b', 'd', 'e'])
    expect(report.failed).toEqual([{ url: 'c', error: new Error('boom') }])
})

test('an empty list gives an empty report', async () => {
    expect(await runQueue([], 3, async () => expect.unreachable())).toEqual({ succeeded: [], failed: [] })
})

test('rejects a concurrency that could never run anything', async () => {
    await expect(runQueue(['a'], 0, async () => expect.unreachable())).rejects.toThrow(TypeError)
})
