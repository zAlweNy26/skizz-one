import { describe, expect, it, vi } from 'vitest'
import { AWAY_GRACE_MS, PRIVATE_ROOM_CAP, PUBLIC_ROOM_CAP, ROOM_FULL_CLOSE_CODE } from '#shared/utils/protocol'
import { createWorld, ROOM, startDrawing } from '#test/realtime/harness'

const STALE_MS = 30 * 60_000

describe('the public room list', () => {
  it('never lists a private room', async () => {
    const world = createWorld()
    await world.join('Pat')
    expect(world.listings()).toEqual([])
    expect(await world.quickPlay()).toBeNull()
  })

  it('lists a public room and follows its player count', async () => {
    const world = createWorld()
    const hugo = await world.join('Hugo', { public: true })
    expect(hugo.state!.public).toBe(true)
    expect(world.listings()).toEqual([
      {
        id: ROOM,
        hostName: 'Hugo',
        players: 1,
        language: 'en',
        phase: 'lobby',
        round: 0,
        totalRounds: 3,
      },
    ])

    await world.join('Jo')
    expect(world.listings()[0]!.players).toBe(2)
  })

  it('lists rooms until the host makes them private', async () => {
    const world = createWorld()
    const hugo = await world.join('Hugo', { public: true })
    const jo = await world.join('Jo', { public: true })

    await jo.send({
      t: 'settings',
      settings: { public: false },
    })
    expect(world.listings()).toHaveLength(1)
    await hugo.send({
      t: 'settings',
      settings: { public: false },
    })
    expect(world.listings()).toEqual([])
    await hugo.send({
      t: 'settings',
      settings: { public: true },
    })
    expect(world.listings()).toHaveLength(1)
  })

  it('counts away players out, and takes down a room nobody is in', async () => {
    const world = createWorld()
    const hugo = await world.join('Hugo', { public: true })
    const jo = await world.join('Jo')
    await jo.disconnect()
    expect(world.listings()[0]?.players).toBe(1)

    await hugo.disconnect()
    expect(world.listings()).toEqual([])
    await world.advance(AWAY_GRACE_MS)
    expect(world.listings()).toEqual([])
  })

  it('restarts the stale countdown when a woken room reports an unchanged listing', async () => {
    const world = createWorld()
    const hugo = await world.join('Hugo', { public: true })
    await world.advance(60_000)

    world.hibernate()
    await hugo.send({
      t: 'settings',
      settings: { drawTime: 90 },
    })
    expect(world.lobbyStorage().data.get('listings')).toMatchObject([
      {
        updatedAt: Date.now(),
      },
    ])
    expect(world.lobbyStorage().alarm).toBe(Date.now() + STALE_MS)
  })

  it('checks a listing that has gone quiet with its room', async () => {
    const world = createWorld()
    await world.join('Hugo', { public: true })
    await world.join('Zed', { room: 'ffff00001111', public: true })
    expect(world.listings()).toHaveLength(2)

    await world.rooms.states.get('ffff00001111')!.storage.deleteAll()
    world.rooms.evict('ffff00001111')
    await world.advance(STALE_MS)
    expect(world.listings().map(room => room.id)).toEqual([ROOM])
  })
})

describe('quick play', () => {
  it('picks any open room at random', async () => {
    const world = createWorld()
    await world.join('Hugo', { public: true })
    await world.join('Zed', { room: 'ffff00001111', public: true })
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.99)
    expect(await world.quickPlay()).toBe(ROOM)
    expect(await world.quickPlay()).toBe('ffff00001111')
  })

  it('skips full rooms', async () => {
    const world = createWorld()
    for (let i = 0; i < PUBLIC_ROOM_CAP; i++) await world.join(`P${i}`, { public: true })
    expect(world.listings()).toHaveLength(1)
    expect(await world.quickPlay()).toBeNull()
  })

  it('skips finished games', async () => {
    const world = createWorld()
    const players = [await world.join('Hugo', { public: true }), await world.join('Jo')]
    await startDrawing(players)
    await players[1]!.disconnect()
    await world.advance(60_000)
    expect(world.listings()[0]?.phase).toBe('finished')
    expect(await world.quickPlay()).toBeNull()
  })
})

describe('a full room', () => {
  it('turns newcomers away but lets its own players back in', async () => {
    const world = createWorld()
    const seated = []
    for (let i = 0; i < PUBLIC_ROOM_CAP; i++) seated.push(await world.join(`P${i}`, { public: true }))

    const extra = await world.join('Xan')
    expect(extra.last('roomFull')).toBeDefined()
    expect(extra.closed?.code).toBe(ROOM_FULL_CLOSE_CODE)
    expect(extra.all('welcome')).toEqual([])

    const last = seated.at(-1)!
    await last.disconnect()
    const back = await world.join(last.name)
    expect(back.id).toBe(last.id)

    await world.join('P0')
    expect(seated[0]!.state!.players).toHaveLength(PUBLIC_ROOM_CAP)
  })

  it('gives a private room more seats', async () => {
    const world = createWorld()
    for (let i = 0; i < PRIVATE_ROOM_CAP; i++) await world.join(`P${i}`)
    const extra = await world.join('Xan')
    expect(extra.closed?.code).toBe(ROOM_FULL_CLOSE_CODE)
    expect(extra.all('welcome')).toEqual([])
  })

  it('forgets who left first to seat a newcomer once too many have come and gone mid-game', async () => {
    const world = createWorld()
    const names = Array.from({ length: 2 * PUBLIC_ROOM_CAP }, (_, i) => `P${i}`)
    const stay = [await world.join(names[0]!, { public: true }), await world.join(names[1]!)]
    await stay[0]!.send({
      t: 'settings',
      settings: { totalRounds: 10 },
    })
    await startDrawing(stay)

    for (const batch of [
      names.slice(2, 10),
      names.slice(10, 18),
      names.slice(18),
    ]) {
      for (const name of batch) {
        const player = await world.join(name)
        expect(player.closed).toBeNull()
        await player.disconnect()
      }
      await world.advance(AWAY_GRACE_MS)
    }

    const extra = await world.join('Xan')
    expect(extra.closed).toBeNull()
    const listed = extra.state!.players.map(p => p.name)
    expect(listed).toHaveLength(2 * PUBLIC_ROOM_CAP)
    expect(listed).toEqual(expect.arrayContaining(['P0', 'P1', 'P3', 'Xan']))
    expect(listed).not.toContain('P2')
  })

  it('keeps the turn order when it forgets someone who sat before the drawer', async () => {
    const world = createWorld()
    const names = Array.from({ length: 2 * PUBLIC_ROOM_CAP - 3 }, (_, i) => `P${i}`)
    const early = await world.join('Early', { public: true })
    const [bob, carol] = [await world.join('Bob'), await world.join('Carol')]
    const first = await startDrawing([early, bob, carol])
    expect(first.drawer).toBe(early)
    for (const batch of [
      names.slice(0, 7),
      names.slice(7, 14),
      names.slice(14),
    ]) {
      for (const name of batch) await (await world.join(name)).disconnect()
      await world.advance(AWAY_GRACE_MS)
    }
    while (bob.state!.drawerId !== bob.id) await world.advance(1_000)
    const { round } = bob.state!
    await early.disconnect()
    await bob.send({ t: 'choose', index: 0 })
    await world.advance(AWAY_GRACE_MS)

    const extra = await world.join('Xan')
    expect(extra.state!.players.map(p => p.name)).not.toContain('Early')
    while (extra.state!.drawerId === bob.id || !extra.state!.drawerId) await world.advance(1_000)
    expect(extra.state!.drawerId).toBe(carol.id)
    expect(extra.state!.round).toBe(round)
  })
})
