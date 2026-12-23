// Named import on purpose: the CJS build cannot call p-limit's default export.
import { limitFunction } from 'p-limit'
import type { BatchReport, DownloadResult } from './types'

/** Runs every URL, `concurrency` at a time. A failure goes to the report and stops nothing else. */
export async function runQueue(
    urls: readonly string[],
    concurrency: number,
    run: (url: string, index: number) => Promise<DownloadResult>,
): Promise<BatchReport> {
    const limited = limitFunction(run, { concurrency })
    const outcomes = await Promise.allSettled(urls.map((url, index) => limited(url, index)))

    const report: BatchReport = { succeeded: [], failed: [] }
    outcomes.forEach((outcome, index) => {
        if (outcome.status === 'fulfilled') report.succeeded.push(outcome.value)
        else report.failed.push({ url: urls[index]!, error: outcome.reason })
    })
    return report
}
