import { describe, expect, it } from 'vitest'
import { PALETTE } from '#shared/utils/protocol'
import { readableOn } from '~/utils/drawing'

function luminance(hex: string) {
  const channels = [1, 3, 5].map(start => Number.parseInt(hex.slice(start, start + 2), 16) / 255)
  const [r, g, b] = channels.map(c => c <= 0.04045
    ? c / 12.92
    : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!
}

describe('readableOn', () => {
  it.each(PALETTE)('gives the check on %s at least 4.5:1', (color) => {
    const [dark, light] = [
      luminance(color),
      luminance(readableOn(color)),
    ].toSorted((a, b) => a - b)
    expect((light! + 0.05) / (dark! + 0.05)).toBeGreaterThanOrEqual(4.5)
  })
})
