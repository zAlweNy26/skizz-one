<script setup lang="ts">
import { CANVAS_HEIGHT, CANVAS_WIDTH } from '#shared/utils/protocol'

const props = defineProps<{
  /** In canvas units. */
  cursor: { x: number, y: number }
  /** Whether a stroke is in progress. */
  drawing: boolean
  color: string
}>()

const position = computed(() => ({
  left: `${props.cursor.x / CANVAS_WIDTH * 100}%`,
  top: `${props.cursor.y / CANVAS_HEIGHT * 100}%`,
}))
</script>

<template>
  <span
    class="absolute z-5 grid place-items-center size-8 -translate-1/2 rounded-full border-3
      border-(--ink-fixed) outline-2 outline-mulberry-50 pointer-events-none"
    :style="position" aria-hidden="true">
    <span
      class="rounded-full ring-2 ring-mulberry-50"
      :class="drawing ? 'size-4' : 'size-1.5 bg-(--ink-fixed)'"
      :style="drawing ? { backgroundColor: color } : undefined" />
  </span>
</template>
