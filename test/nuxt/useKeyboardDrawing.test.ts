import type { Brush } from 'drauu'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { EraserModel } from 'drauu'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { computed, defineComponent, h, ref, shallowRef } from 'vue'

const POINTER_EVENTS = ['pointerdown', 'pointermove', 'pointerup'] as const
const cleanups: (() => void)[] = []

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
})

/** The canvas, with the pointer events drauu would hear. */
async function setup({ drawer = true, mode = 'stylus' as Brush['mode'] } = {}) {
  const canDraw = ref(drawer)
  const model = mode === 'eraseLine'
    ? new EraserModel({} as never)
    : null
  const drauu = {
    brush: ref<Brush>({ mode, color: '#ef130b', size: 16 }),
    cancel: vi.fn(),
    drauuInstance: shallowRef({ model }),
  }
  let keys!: ReturnType<typeof useKeyboardDrawing>
  const wrapper = await mountSuspended(defineComponent({
    setup() {
      const sketch = ref<SVGSVGElement | null>(null)
      keys = useKeyboardDrawing(sketch, drauu as never, computed(() => canDraw.value))
      return () => h('svg', { ref: sketch, tabindex: 0 })
    },
  }), { attachTo: document.body })
  const el = wrapper.element as SVGSVGElement

  const heard: [type: string, x: number, y: number][] = []
  function hear(event: Event) {
    const { type, clientX, clientY, pointerId } = event as PointerEvent
    if (pointerId === -1) heard.push([type, clientX, clientY])
  }
  for (const type of POINTER_EVENTS) window.addEventListener(type, hear, { capture: true })
  cleanups.push(() => {
    for (const type of POINTER_EVENTS) window.removeEventListener(type, hear, { capture: true })
    wrapper.unmount()
  })

  function press(key: string, init: KeyboardEventInit = {}) {
    const event = new KeyboardEvent('keydown', {
      key,
      bubbles: true,
      cancelable: true,
      ...init,
    })
    el.dispatchEvent(event)
    return event
  }
  return {
    ...keys,
    el,
    press,
    heard,
    types: () => heard.map(([type]) => type),
    canDraw,
    drauu,
    model,
  }
}

describe('useKeyboardDrawing', () => {
  it('moves the cursor by 2% of the canvas, without drawing', async () => {
    const { cursor, visible, press, heard } = await setup()
    expect(cursor.value).toEqual({ x: 800, y: 600 })
    expect(press('ArrowRight').defaultPrevented).toBe(true)
    press('ArrowDown')
    expect(cursor.value).toEqual({ x: 832, y: 624 })
    press('ArrowLeft')
    press('ArrowUp')
    expect(cursor.value).toEqual({ x: 800, y: 600 })
    expect(visible.value).toBe(true)
    expect(heard).toEqual([])
  })

  it('keeps the cursor on the canvas', async () => {
    const { cursor, press } = await setup()
    for (let i = 0; i < 60; i++) {
      press('ArrowLeft')
      press('ArrowUp')
    }
    expect(cursor.value).toEqual({ x: 0, y: 0 })
  })

  it.each([' ', 'Enter'])('starts a stroke with "%s" and ends it with the next press', async (key) => {
    const { drawing, press, heard } = await setup()
    press(key)
    expect(drawing.value).toBe(true)
    press('ArrowRight')
    press(key)
    expect(drawing.value).toBe(false)
    expect(heard).toEqual([
      ['pointerdown', 800, 600],
      ['pointermove', 832, 600],
      ['pointerup', 832, 600],
    ])
  })

  it('takes a held key as one press', async () => {
    const { drawing, press, types } = await setup()
    press(' ')
    expect(press(' ', { repeat: true }).defaultPrevented).toBe(true)
    expect(drawing.value).toBe(true)
    expect(types()).toEqual(['pointerdown'])
  })

  it('fills with one press', async () => {
    const { drawing, press, types } = await setup({ mode: 'bucket' })
    press('Enter')
    expect(drawing.value).toBe(false)
    expect(types()).toEqual(['pointerdown', 'pointerup'])
  })

  it('drops the stroke in progress on Escape', async () => {
    const { drawing, press, types, drauu } = await setup()
    press('Escape')
    expect(drauu.cancel).not.toHaveBeenCalled()
    press(' ')
    press('Escape')
    expect(drauu.cancel).toHaveBeenCalledOnce()
    expect(drawing.value).toBe(false)
    expect(types()).toEqual(['pointerdown', 'pointerup'])
  })

  it('puts back what the eraser removed on Escape, leaving nothing to commit', async () => {
    const { press, model } = await setup({ mode: 'eraseLine' })
    const undo = vi.fn()
    // The model hands over what it erased once; drauu commits whatever it still holds when the pointer lifts.
    let erased: ReturnType<EraserModel['onEnd']> = {
      undo,
      redo: vi.fn(),
    }
    vi.spyOn(model!, 'onEnd').mockImplementation(() => {
      const operation = erased
      erased = undefined
      return operation
    })
    const commit = vi.fn()
    window.addEventListener('pointerup', () => {
      if (model!.onEnd()) commit()
    }, { once: true })
    press(' ')
    press('Escape')
    expect(undo).toHaveBeenCalledOnce()
    expect(commit).not.toHaveBeenCalled()
  })

  it('tells when a stroke starts, ends or is dropped', async () => {
    const { canDraw, stroke, press } = await setup()
    expect(stroke.value).toBeNull()
    press(' ')
    expect(stroke.value).toBe('started')
    press(' ')
    expect(stroke.value).toBe('ended')
    press(' ')
    press('Escape')
    expect(stroke.value).toBe('dropped')
    canDraw.value = false
    expect(stroke.value).toBeNull()
  })

  it('tells nothing of a stroke when it fills', async () => {
    const { stroke, press } = await setup({ mode: 'bucket' })
    press('Enter')
    expect(stroke.value).toBeNull()
  })

  it('ends the stroke before another tool is picked', async () => {
    const { drawing, press, types } = await setup()
    press(' ')
    expect(press('f').defaultPrevented).toBe(false)
    expect(drawing.value).toBe(false)
    expect(types()).toEqual(['pointerdown', 'pointerup'])
  })

  it('leaves browser shortcuts alone', async () => {
    const { cursor, press } = await setup()
    expect(press('ArrowLeft', { altKey: true }).defaultPrevented).toBe(false)
    expect(cursor.value.x).toBe(800)
  })

  it.each(['blur', 'pointerdown'])('ends the stroke and hides the cursor on %s', async (type) => {
    const { el, drawing, visible, press, types } = await setup()
    press(' ')
    el.dispatchEvent(type === 'blur'
      ? new FocusEvent(type)
      : new PointerEvent(type, { pointerId: 1 }))
    expect(drawing.value).toBe(false)
    expect(visible.value).toBe(false)
    expect(types()).toEqual(['pointerdown', 'pointerup'])
  })

  it('does nothing for players who are not drawing', async () => {
    const { cursor, visible, press, heard } = await setup({ drawer: false })
    expect(press('ArrowRight').defaultPrevented).toBe(false)
    press(' ')
    expect(cursor.value.x).toBe(800)
    expect(visible.value).toBe(false)
    expect(heard).toEqual([])
  })

  it('ends the stroke as soon as the turn is over', async () => {
    const { canDraw, drawing, visible, press, types } = await setup()
    press(' ')
    canDraw.value = false
    expect(drawing.value).toBe(false)
    expect(visible.value).toBe(false)
    expect(types()).toEqual(['pointerdown', 'pointerup'])
  })
})
