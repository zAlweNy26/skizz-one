import type { UseDrauuReturn } from '@vueuse/integrations/useDrauu'
import { EraserModel } from 'drauu'
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '#shared/utils/protocol'

/** How far an arrow key moves the cursor, as a share of the canvas. */
const STEP = 0.02

const ARROWS: Record<string, readonly [x: number, y: number]> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
}

/** Stands in for a pointer's id, so drauu ignores the mouse until a keyboard stroke ends. */
const KEYBOARD_POINTER = -1

function step(value: number, direction: number, size: number) {
  return Math.min(size, Math.max(0, value + direction * STEP * size))
}

/**
 * Draw with the keyboard: arrows move a cursor, Space or Enter starts and ends a stroke, Escape drops it.
 * It moves drauu's own pointer, so strokes are recorded and sent like any other.
 */
export function useKeyboardDrawing(
  sketch: Readonly<Ref<SVGSVGElement | null>>,
  drauu: Pick<UseDrauuReturn, 'brush' | 'cancel' | 'drauuInstance'>,
  canDraw: Readonly<Ref<boolean>>,
) {
  /** In canvas units. */
  const cursor = ref({ x: CANVAS_WIDTH / 2, y: CANVAS_HEIGHT / 2 })
  /** Whether the canvas has focus from the keyboard. */
  const visible = ref(false)
  const drawing = ref(false)
  /** Whether a stroke was ever drawn this way, after which the player knows the keys. */
  const learned = ref(false)
  /** What last happened to a stroke, for screen readers. A fill is over at once, so it has no start or end to tell. */
  const stroke = ref<'started' | 'ended' | 'dropped' | null>(null)

  function point(type: 'pointerdown' | 'pointermove' | 'pointerup', target: EventTarget | null) {
    const matrix = sketch.value?.getScreenCTM()
    if (!matrix) return
    const { x, y } = new DOMPoint(cursor.value.x, cursor.value.y).matrixTransform(matrix)
    const init = {
      pointerId: KEYBOARD_POINTER,
      clientX: x,
      clientY: y,
      cancelable: true,
    }
    target?.dispatchEvent(new PointerEvent(type, init))
  }

  function start() {
    drawing.value = true
    learned.value = true
    point('pointerdown', sketch.value)
    if (drauu.brush.value.mode === 'bucket') lift()
    else stroke.value = 'started'
  }

  function lift() {
    drawing.value = false
    point('pointerup', window)
  }

  function finish() {
    if (!drawing.value) return
    lift()
    stroke.value = 'ended'
  }

  function cancel() {
    drauu.cancel()
    // drauu can't cancel its eraser: end the stroke on the model, so lifting the pointer finds nothing to commit.
    const model = drauu.drauuInstance.value?.model
    if (model instanceof EraserModel) model.onEnd()?.undo()
    lift()
    stroke.value = 'dropped'
  }

  function move([x, y]: readonly [x: number, y: number]) {
    cursor.value = {
      x: step(cursor.value.x, x, CANVAS_WIDTH),
      y: step(cursor.value.y, y, CANVAS_HEIGHT),
    }
    if (drawing.value) point('pointermove', window)
  }

  useEventListener(sketch, 'keydown', (event: KeyboardEvent) => {
    if (!canDraw.value || event.ctrlKey || event.metaKey || event.altKey) return
    const arrow = ARROWS[event.key]
    const toggles = event.key === ' ' || event.key === 'Enter'
    if (arrow) move(arrow)
    else if (toggles) {
      if (!event.repeat) {
        drawing.value
          ? finish()
          : start()
      }
    } else if (event.key === 'Escape') {
      if (drawing.value) cancel()
      return
    } else {
      // The next tool must not take over a stroke in progress.
      if (event.key.length === 1) finish()
      return
    }
    visible.value = true
    event.preventDefault()
  })

  useEventListener(sketch, 'focus', () => {
    visible.value = canDraw.value && Boolean(sketch.value?.matches(':focus-visible'))
  })
  useEventListener(sketch, 'blur', () => {
    finish()
    visible.value = false
  })
  useEventListener(sketch, 'pointerdown', (event: PointerEvent) => {
    if (event.pointerId === KEYBOARD_POINTER) return
    finish()
    visible.value = false
  }, { capture: true })

  // Sync, so the stroke ends before the turn's canvas is put away.
  watch(canDraw, (can) => {
    if (can) return
    finish()
    visible.value = false
    stroke.value = null
  }, { flush: 'sync' })

  return {
    cursor,
    visible,
    drawing,
    learned,
    stroke,
  }
}
