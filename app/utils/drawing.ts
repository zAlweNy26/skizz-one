import type { Point } from 'drauu'
import { DrawModel } from 'drauu'
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '#shared/utils/protocol'

/** The canvas colour on screen, `--color-mulberry-200`, as every SVG viewer can read it. */
export const CANVAS_PAPER = '#ece1e2'

/**
 * An SVG filter, `#white-outline`, that puts an ink line under everything white, which hardly shows on the canvas
 * colour. It works on the picture, so the strokes that are drawn, sent and saved stay as they are.
 */
export function whiteOutline(radius: number) {
  return '<filter id="white-outline" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">'
    // Ink (#34181a) where a pixel is pure white, nothing elsewhere.
    + '<feColorMatrix values="0 0 0 0 .204 0 0 0 0 .094 0 0 0 0 .102 10 10 10 1 -30"/>'
    + `<feMorphology operator="dilate" radius="${radius}"/>`
    + '<feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge></filter>'
}

/** A standalone SVG document for the canvas's inner markup, looking as it does on screen. */
export function drawingSvg(inner: string) {
  // The empty rect makes the filter cover the whole canvas, not just the box around the strokes.
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}" `
    + `width="${CANVAS_WIDTH}" height="${CANVAS_HEIGHT}">${whiteOutline(4)}`
    + `<rect width="100%" height="100%" fill="${CANVAS_PAPER}"/>`
    + `<g filter="url(#white-outline)"><rect width="100%" height="100%" fill="none"/>${inner}</g></svg>`
}

/** A file name for a drawing, e.g. `skizzone-ice-cream.svg`. */
export function drawingFileName(word: string) {
  const slug = word.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, '-')
  return `skizzone-${slug.replace(/^-|-$/g, '') || 'drawing'}.svg`
}

/** Black or white, whichever reads better on a `#rrggbb` colour. */
export function readableOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179
    ? '#000000'
    : '#FFFFFF'
}

/** A stroke point as a watcher replays it: position plus the drawer's clock. */
export interface TimedPoint {
  x: number
  y: number
  /** Ms since the stroke's first point, on the drawer's clock. */
  t: number
}

/** How far behind the drawer a watcher replays, in ms. */
export const PLAYBACK_DELAY_MS = 80
export const MAX_PLAYBACK_DELAY_MS = 300

/** Replays one stroke at the pace it was drawn. */
export class StrokePlayback {
  readonly points: TimedPoint[] = []
  /** Local time minus drawer time. Null until the first point arrives. */
  #offset: number | null = null
  #revealed = 0

  /** Queue a batch. Returns how many ms late it arrived for its schedule. */
  push(batch: TimedPoint[], now: number, delay: number): number {
    const first = batch[0]
    if (!first) return 0

    let late = 0
    if (this.#offset == null)
      this.#offset = now - first.t + delay

    else {
      late = Math.max(0, now - (first.t + this.#offset))
      this.#offset += late
    }

    for (const p of batch) this.points.push(p)
    return late
  }

  /** Advance the replay to `now`: `count` points are due, `head` sits between the last due one and the next. */
  frame(now: number): { count: number, head: Point | null } {
    if (this.#offset == null) return { count: 0, head: null }

    const target = now - this.#offset
    const pts = this.points
    while (this.#revealed < pts.length && pts[this.#revealed]!.t <= target)
      this.#revealed++

    const a = pts[this.#revealed - 1]
    const b = pts[this.#revealed]
    if (!a || !b) return { count: this.#revealed, head: null }

    const span = b.t - a.t
    const f = span > 0
      ? Math.min(1, Math.max(0, (target - a.t) / span))
      : 0
    return {
      count: this.#revealed,
      head: { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, pressure: 0.5 },
    }
  }

  /** Every point received so far has been shown. */
  get done() {
    return this.#revealed === this.points.length
  }
}

/** Segments per path element before it is sealed and a new one begun. */
export const PATH_CHUNK_SEGMENTS = 64

/** Builds a draw-mode path incrementally, in chunks. */
export class ChunkedDrawPath {
  #live = ''
  /** Index of the last segment folded into `#live`; -1 before the first point. */
  #settled = -1
  #inChunk = 0

  constructor(readonly chunkSize = PATH_CHUNK_SEGMENTS) {}

  /** Render the first `count` of `points`, plus an optional moving `head`. */
  update(points: readonly Point[], count: number, head: Point | null = null) {
    const sealed: string[] = []
    if (count === 0) return { sealed, live: '' }

    if (this.#settled < 0) {
      this.#live = move(points[0]!)
      this.#settled = 0
    }

    for (let i = this.#settled + 1; i <= count - 2; i++) {
      this.#live += ` ${DrawModel.bezierCommand(points[i]!, i, points as Point[])}`
      this.#settled = i
      if (++this.#inChunk >= this.chunkSize) {
        sealed.push(this.#live)
        this.#live = move(points[i]!)
        this.#inChunk = 0
      }
    }

    const base = Math.max(0, this.#settled - 1)
    const win = points.slice(base, count) as Point[]
    if (head) win.push(head)
    let tail = ''
    for (let j = this.#settled + 1 - base; j < win.length; j++)
      tail += ` ${DrawModel.bezierCommand(win[j]!, j, win)}`

    return { sealed, live: this.#live + tail }
  }
}

function move(p: Point) {
  return `M ${p.x.toFixed(2)},${p.y.toFixed(2)}`
}
