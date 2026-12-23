import type { H3Event } from 'h3'
import { RateLimiter } from '#shared/utils/rate-limit'
import { MAX_REPORT_BYTES } from '#shared/utils/reports'

/** Reports one address can send at once, then one per refill; a page load sends 10 at most. */
const REPORT_BURST = 10
const REPORT_REFILL_MS = 1_000

const limit = new RateLimiter(REPORT_BURST, REPORT_REFILL_MS)

/** False when the address has sent too many reports. */
export function allowReport(address: string) {
  return limit.take(address)
}

/** The request's JSON body, or null if it is missing, too big, of unstated length or not JSON. */
export async function readReport(event: H3Event): Promise<unknown> {
  const length = Number(getRequestHeader(event, 'content-length') ?? Number.NaN)
  if (!(length <= MAX_REPORT_BYTES)) return null
  const raw = await readRawBody(event, 'utf8')
  if (!raw || raw.length > MAX_REPORT_BYTES) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
