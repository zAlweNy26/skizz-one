import type { H3Event } from 'h3'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { allowReport, isRecord, readReport } from '~~/server/utils/report'
import { MAX_REPORT_BYTES } from '#shared/utils/reports'

const event = {} as H3Event

function request(body: string | undefined, length = body?.length) {
  vi.stubGlobal('getRequestHeader', () => (length === undefined
    ? undefined
    : String(length)))
  vi.stubGlobal('readRawBody', async () => body)
}

afterEach(() => vi.unstubAllGlobals())

describe('readReport', () => {
  it('parses a JSON body', async () => {
    request('{"message":"boom"}')
    expect(await readReport(event)).toEqual({ message: 'boom' })
  })

  it('drops a body that says or turns out to be too big', async () => {
    request('{}', MAX_REPORT_BYTES + 1)
    expect(await readReport(event)).toBeNull()
    request(`"${'x'.repeat(MAX_REPORT_BYTES)}"`, 0)
    expect(await readReport(event)).toBeNull()
  })

  it('drops a body of unstated length without reading it', async () => {
    const read = vi.fn(async () => '{}')
    vi.stubGlobal('getRequestHeader', () => undefined)
    vi.stubGlobal('readRawBody', read)
    expect(await readReport(event)).toBeNull()
    expect(read).not.toHaveBeenCalled()
  })

  it('drops a missing or malformed body', async () => {
    request(undefined)
    expect(await readReport(event)).toBeNull()
    request('{not json')
    expect(await readReport(event)).toBeNull()
  })
})

describe('allowReport', () => {
  it('limits each address on its own', () => {
    const burst = Array.from({ length: 11 }, () => allowReport('203.0.113.1'))
    expect(burst.indexOf(false)).toBe(10)
    expect(allowReport('203.0.113.2')).toBe(true)
  })
})

describe('the error report endpoint', () => {
  /** The status the endpoint answers a report from `address` with. */
  async function post(address?: string) {
    const body = '{"message":"boom"}'
    const headers: Record<string, string | undefined> = {
      'cf-connecting-ip': address,
      'content-length': String(body.length),
    }
    const status = vi.fn()
    for (const [name, value] of Object.entries({
      defineEventHandler: (handler: unknown) => handler,
      getRequestHeader: (_: H3Event, name: string) => headers[name],
      readRawBody: async () => body,
      setResponseStatus: (_: H3Event, code: number) => status(code),
      allowReport,
      isRecord,
      readReport,
    })) vi.stubGlobal(name, value)
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { default: handler } = await import('~~/server/api/errors.post')
    await handler(event)
    return status.mock.lastCall?.[0]
  }

  it('refuses a report from an unknown address as a bad request', async () => {
    expect(await post()).toBe(400)
  })

  it('takes reports until an address has sent too many', async () => {
    const statuses: number[] = []
    for (let i = 0; i < 11; i++) statuses.push(await post('203.0.113.3'))
    expect(statuses).toEqual([
      ...Array.from({ length: 10 }).fill(204),
      429,
    ])
  })
})

describe('isRecord', () => {
  it('accepts plain objects only', () => {
    expect(isRecord({ a: 1 })).toBe(true)
    expect(isRecord([])).toBe(false)
    expect(isRecord(null)).toBe(false)
    expect(isRecord('x')).toBe(false)
  })
})
