import { routePartykitRequest } from 'partyserver'
import { GameRoom } from '#realtime/game-room'
import { Lobby } from '#realtime/lobby'
import { isRoomCode, PROTOCOL_VERSION, SOCKET_PROTOCOL } from '#shared/utils/protocol'

export { GameRoom, Lobby }

/** Room codes before protocol 3, still routed for older clients so the room can tell them to reload. */
const OLD_ROOM_CODE = /^[0-9a-f]{8}$/

function isRoutable(room: string, version: string | null) {
  return isRoomCode(room) || (OLD_ROOM_CODE.test(room) && version !== String(PROTOCOL_VERSION))
}

/** Accept the subprotocol a client offered; a browser drops the socket otherwise. */
function acceptProtocol(request: Request, response: Response) {
  const offered = request.headers.get('Sec-WebSocket-Protocol')?.split(',').map(p => p.trim()) ?? []
  if (!response.webSocket || !offered.includes(SOCKET_PROTOCOL)) return response
  return new Response(null, {
    status: 101,
    webSocket: response.webSocket,
    headers: { 'Sec-WebSocket-Protocol': SOCKET_PROTOCOL },
  })
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const allowed = env.ALLOWED_ORIGINS?.split(',').map(o => o.trim()).filter(Boolean) ?? []
    const origin = request.headers.get('Origin')
    if (origin && allowed.length && !allowed.includes(origin))
      return new Response('Forbidden', { status: 403 })

    const { pathname, searchParams } = new URL(request.url)
    const [, party, room] = pathname.split('/').filter(Boolean)
    if ((party === 'game-room' && !isRoutable(room ?? '', searchParams.get('v'))) || (party === 'lobby' && room !== 'global'))
      return new Response('Not found', { status: 404 })

    const response = await routePartykitRequest(request, env)
    return response
      ? acceptProtocol(request, response)
      : new Response('Not found', { status: 404 })
  },
} satisfies ExportedHandler<Env>
