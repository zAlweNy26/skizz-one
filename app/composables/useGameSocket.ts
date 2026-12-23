import type { ClientMessage, GameState, LogKey, LogLevel, LogParams, ServerMessage } from '#shared/utils/protocol'
import { createEventHook, useDocumentVisibility, useIntervalFn, useLocalStorage, usePreferredLanguages, useTimeoutFn } from '@vueuse/core'
import PartySocket from 'partysocket'
import {
  KICKED_CLOSE_CODE,
  OUTDATED_CLOSE_CODE,
  preferredLanguage,
  PROTOCOL_VERSION,
  ROOM_FULL_CLOSE_CODE,
  SOCKET_PROTOCOL,
} from '#shared/utils/protocol'

/** System lines keep their i18n key rather than text. */
type ChatLine
  = | { system: false, sender: string, color?: string, text: string, private: boolean }
    | { system: true, level: LogLevel, key: LogKey | 'wordWas', params?: LogParams }

/** A line in the chat panel, numbered in order of arrival. */
export type ChatEntry = ChatLine & { id: number }

/** Latest chat lines kept; older ones drop off the top. */
const MAX_CHAT_LINES = 500

const PING_INTERVAL_MS = 25_000

/** How long a socket that looks open gets to answer after the page comes back before it's replaced. */
const WAKE_PROBE_MS = 3_000

export function useGameSocket(roomId: MaybeRefOrGetter<string>) {
  /** A secret that outlives the connection; the room derives your public id from it. */
  const token = useLocalStorage('playerToken', () => crypto.randomUUID())
  const nickname = useNickname()
  const avatar = useAvatarSeed()
  const nameColor = useNameColor()
  /** Set by quick play: the room is created public if it doesn't exist yet. */
  const createPublic = useRoute().query.public === '1'
  /** Sets the word language of a room this tab creates. */
  const languages = usePreferredLanguages()

  const socket = shallowRef<PartySocket>()
  const connected = ref(false)
  const you = ref('')
  const state = shallowRef<GameState | null>(null)
  const chat = shallowRef<ChatEntry[]>([])
  /** The room voted you out; the socket stays closed. */
  const kicked = ref(false)
  /** A room with no seat left turned you away; the socket stays closed. */
  const full = ref(false)
  /** The room speaks a newer protocol than this build; the socket stays closed until a reload. */
  const outdated = ref(false)

  /** The word — only ever populated when you are the drawer. */
  const word = ref<string | null>(null)
  const hint = ref('')
  const endsAt = ref<number | null>(null)
  /** Only the host is sent these; everyone else just sees a count. */
  const customWords = ref<string[]>([])
  /** Words on offer while you are the drawer choosing one. */
  const choices = ref<string[]>([])
  const canReroll = ref(false)

  /** The room's clock minus this device's, in ms. */
  const clockOffset = ref(0)

  const messageHook = createEventHook<ServerMessage>()

  const isDrawer = computed(() => Boolean(you.value) && state.value?.drawerId === you.value)
  const isHost = computed(() => Boolean(you.value) && state.value?.hostId === you.value)
  const players = computed(() => state.value?.players ?? [])
  const leaderboard = computed(() => players.value.toSorted((a, b) => a.rank - b.rank))
  /** Out of the guessing this turn. */
  const hasGuessed = computed(() => players.value.some(p => p.id === you.value && p.guessed))
  const paused = computed(() => state.value?.paused ?? false)
  const votedPause = computed(() => state.value?.pauseVotes.includes(you.value) ?? false)

  function send(msg: ClientMessage) {
    if (socket.value?.readyState === WebSocket.OPEN) socket.value.send(JSON.stringify(msg))
  }

  function pushChat(line: ChatLine) {
    const id = (chat.value.at(-1)?.id ?? -1) + 1
    chat.value = [
      ...chat.value,
      { ...line, id },
    ].slice(-MAX_CHAT_LINES)
  }

  function pushSystem(level: LogLevel, key: LogKey | 'wordWas', params?: LogParams) {
    pushChat({ system: true, level, key, params })
  }

  function handle(msg: ServerMessage) {
    if ('state' in msg && msg.state.now !== undefined) clockOffset.value = msg.state.now - Date.now()

    switch (msg.t) {
      case 'welcome':
        you.value = msg.you
        state.value = msg.state
        endsAt.value = msg.state.endsAt
        hint.value = msg.state.hint
        word.value = null
        choices.value = []
        break
      case 'state':
        state.value = msg.state
        endsAt.value = msg.state.endsAt
        if (msg.state.phase === 'drawing') hint.value = msg.state.hint
        if (msg.state.phase === 'choosing') {
          word.value = null
          hint.value = ''
        } else
          choices.value = []
        break
      case 'choices':
        choices.value = msg.words
        canReroll.value = msg.canReroll
        break
      case 'customWords':
        customWords.value = msg.words
        break
      case 'turn':
        word.value = msg.word ?? null
        hint.value = msg.hint
        endsAt.value = msg.endsAt
        break
      case 'roundEnd':
        state.value = msg.state
        word.value = null
        hint.value = msg.word
        endsAt.value = msg.state.endsAt
        pushSystem('info', 'wordWas', { word: msg.word })
        break
      case 'log':
        pushSystem(msg.level, msg.key, msg.params)
        break
      case 'kicked':
        leave()
        break
      case 'roomFull':
        turnAway()
        break
      case 'outdated':
        expire()
        break
      case 'chat':
        pushChat({
          sender: msg.sender,
          color: msg.color,
          text: msg.text,
          system: false,
          private: msg.private ?? false,
        })
        break
    }

    messageHook.trigger(msg)
  }

  const realtimeHost = useRuntimeConfig().public.realtimeHost as string

  const ping = useIntervalFn(() => send({ t: 'ping' }), PING_INTERVAL_MS, { immediate: false })

  const wakeProbe = useTimeoutFn(() => socket.value?.reconnect(), WAKE_PROBE_MS, { immediate: false })
  const visibility = useDocumentVisibility()
  watch(visibility, (now) => {
    const ws = socket.value
    if (now !== 'visible' || !ws) return
    if (ws.readyState !== WebSocket.OPEN) {
      ws.reconnect()
      return
    }
    send({ t: 'ping' })
    wakeProbe.start()
  })

  function open() {
    const room = toValue(roomId)
    if (!room) return

    const ws = new PartySocket({
      host: realtimeHost || window.location.host,
      protocol: window.location.protocol === 'https:'
        ? 'wss'
        : 'ws',
      party: 'game-room',
      room,
      protocols: () => [SOCKET_PROTOCOL, token.value],
      query: () => ({
        v: String(PROTOCOL_VERSION),
        name: nickname.value,
        avatar: avatar.value,
        color: nameColor.value,
        lang: preferredLanguage(languages.value),
        ...(createPublic
          ? { public: '1' }
          : {}),
      }),
    })

    ws.addEventListener('open', () => {
      connected.value = true
    })
    ws.addEventListener('close', (event: CloseEvent) => {
      connected.value = false
      if (event.code === KICKED_CLOSE_CODE) leave()
      else if (event.code === ROOM_FULL_CLOSE_CODE) turnAway()
      else if (event.code === OUTDATED_CLOSE_CODE) expire()
    })
    ws.addEventListener('message', (event: MessageEvent) => {
      wakeProbe.stop()
      try {
        handle(JSON.parse(event.data as string) as ServerMessage)
      } catch {
        // Ignore unparseable frames.
      }
    })

    socket.value = ws
    ping.resume()
  }

  function leave() {
    kicked.value = true
    close()
  }

  function turnAway() {
    full.value = true
    close()
  }

  function expire() {
    outdated.value = true
    close()
  }

  function close() {
    ping.pause()
    wakeProbe.stop()
    socket.value?.close()
    socket.value = undefined
    connected.value = false
  }

  onMounted(open)
  onScopeDispose(close)

  return {
    socket,
    connected,
    nickname,
    you,
    state,
    chat,
    kicked,
    full,
    outdated,
    word,
    hint,
    endsAt,
    clockOffset,
    customWords,
    choices,
    canReroll,
    players,
    leaderboard,
    isDrawer,
    isHost,
    hasGuessed,
    paused,
    votedPause,
    send,
    onMessage: messageHook.on,
    close,
  }
}
