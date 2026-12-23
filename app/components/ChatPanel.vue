<script lang="ts" setup>
import type { LogLevel } from '#shared/utils/protocol'
import type { ChatEntry } from '~/composables/useGameSocket'

const props = defineProps<{
  entries: ChatEntry[]
  isDrawer: boolean
  hasGuessed: boolean
  /** A turn is running. */
  drawing: boolean
  paused: boolean
}>()

const emit = defineEmits<{
  guess: [text: string]
}>()

/** Who reads what you type right now. */
const channel = computed(() => !props.drawing
  ? 'public'
  : props.isDrawer || props.hasGuessed
    ? 'private'
    : props.paused ? 'onHold' : 'guess')

const channelIcon = computed(() => ({
  public: 'i-lucide-message-circle',
  private: 'i-lucide-lock',
  onHold: 'i-lucide-pause',
  guess: 'i-lucide-lightbulb',
})[channel.value])

const placeholder = computed(() => ({
  public: 'chat.publicPlaceholder',
  private: 'chat.privatePlaceholder',
  onHold: 'chat.pausedPlaceholder',
  guess: 'chat.guessPlaceholder',
})[channel.value])

const isDesktop = useIsDesktop()
const { locale } = useI18n()

const LEVEL_CLASS: Record<LogLevel, string> = {
  success: 'text-success',
  warning: 'text-warning',
  error: 'text-error',
  info: 'text-muted',
}

function senderClass(entry: ChatEntry & { system: false }) {
  if (entry.private) return 'text-success'
  return entry.color ? 'name-ink' : 'text-primary'
}

function rowClass(entry: ChatEntry) {
  if (!entry.system && entry.private) return 'bg-success/10'
  return entry.id % 2
    ? 'bg-elevated'
    : ''
}

const log = useTemplateRef<HTMLElement>('log')
watch([
  () => props.entries.at(-1)?.id,
  isDesktop,
], async () => {
  await nextTick()
  const el = log.value
  if (el) el.scrollTop = isDesktop.value ? el.scrollHeight : 0
})

const draft = ref('')

function submit() {
  const text = draft.value.trim()
  if (!text) return
  emit('guess', text)
  draft.value = ''
}
</script>

<template>
  <SketchFrame
    as="aside" :strokeWidth="2.5" :radius="18" class="flex flex-col gap-3 p-3"
    :aria-label="$t('chat.title')">
    <UInput
      v-model="draft" class="w-full lg:order-last" size="lg"
      autocomplete="off" enterkeyhint="send"
      :placeholder="$t(placeholder)" :aria-label="$t('chat.input')"
      :color="channel === 'private' ? 'success' : 'primary'"
      :highlight="channel === 'private'"
      :icon="channelIcon"
      @keyup.enter="submit" />
    <div
      ref="log" class="overflow-y-auto overscroll-contain grow min-h-0 pe-1"
      role="log">
      <div class="flex flex-col-reverse gap-1 lg:flex-col">
        <div
          v-for="entry in entries" :key="entry.id" v-memo="[locale]"
          class="flex items-start gap-2 px-2 py-1 rounded-sketch" :class="rowClass(entry)">
          <p v-if="entry.system" class="font-display font-semibold" :class="LEVEL_CLASS[entry.level]">
            {{ $t(`log.${entry.key}`, entry.params ?? {}) }}
          </p>
          <p v-else class="relative min-w-0 break-words">
            <template v-if="entry.private">
              <UIcon name="i-lucide-lock" class="size-3.5 me-1 align-middle text-success" />
              <span class="sr-only">{{ $t('chat.private') }}</span>
            </template>
            <span
              class="font-bold" :class="senderClass(entry)"
              :style="{ '--name': entry.color }">
              {{ entry.sender }}
            </span>
            <span class="text-muted">: </span>
            <span>{{ entry.text }}</span>
          </p>
        </div>
      </div>
    </div>
  </SketchFrame>
</template>
