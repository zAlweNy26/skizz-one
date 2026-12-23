import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '#shared/utils/protocol'
import { CANVAS_PAPER, drawingFileName, drawingSvg } from '~/utils/drawing'

function oklchToHex(lightness: number, chroma: number, hue: number) {
  const a = chroma * Math.cos(hue * Math.PI / 180)
  const b = chroma * Math.sin(hue * Math.PI / 180)
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
  return `#${[
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map((channel) => {
    const srgb = channel <= 0.0031308
      ? channel * 12.92
      : 1.055 * channel ** (1 / 2.4) - 0.055
    return Math.round(srgb * 255).toString(16).padStart(2, '0')
  }).join('')}`
}

describe('drawingSvg', () => {
  it('wraps the canvas markup in the canvas\'s own user space, on the canvas colour', () => {
    const svg = drawingSvg('<path d="M 1,2 L 3,4"></path>')
    expect(svg).toContain(`viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}"`)
    expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(svg.indexOf(`fill="${CANVAS_PAPER}"`)).toBeLessThan(svg.indexOf('<path'))
    expect(svg.endsWith('<path d="M 1,2 L 3,4"></path></g></svg>')).toBe(true)
  })

  it('outlines what is white, under the drawing and over the canvas colour', () => {
    const svg = drawingSvg('')
    expect(svg).toContain('<filter id="white-outline"')
    expect(svg.indexOf(`fill="${CANVAS_PAPER}"`)).toBeLessThan(svg.indexOf('<g filter="url(#white-outline)">'))
  })
})

describe('the canvas colour', () => {
  it('is the same in a file as in the theme', () => {
    const theme = readFileSync(new URL('../../app/assets/css/theme.css', import.meta.url), 'utf8')
    const [l, c, h] = theme.match(/--color-mulberry-200: oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/)!.slice(1).map(Number)
    expect(oklchToHex(l!, c!, h!)).toBe(CANVAS_PAPER)
  })
})

describe('drawingFileName', () => {
  it('slugs the word', () => {
    expect(drawingFileName('ice cream')).toBe('skizzone-ice-cream.svg')
    expect(drawingFileName('Caffè Latte')).toBe('skizzone-caffe-latte.svg')
  })

  it('falls back when nothing is left of the word', () => {
    expect(drawingFileName('!!!')).toBe('skizzone-drawing.svg')
  })
})
