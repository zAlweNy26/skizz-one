import { describe, expect, it } from 'vitest'
import { CUSTOM_WORD_WEIGHT, pickWords, WORDS } from '#realtime/words'
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  clampSetting,
  cleanCustomWords,
  defaultNameColor,
  dequantize,
  DRAW_TIME,
  drawTurnRules,
  editDistance,
  hintBudget,
  hintRevealAt,
  isColorLimit,
  isDrawingMessage,
  isFreehand,
  isHexColor,
  isLanguage,
  isOpaque,
  isRoomCode,
  kickVotesNeeded,
  LANGUAGES,
  maskWord,
  normalizeGuess,
  PALETTE,
  parseNameColor,
  pickTurnColors,
  POINT_STRIDE,
  preferredLanguage,
  quantize,
  votesNeeded,
  wordLengths,
} from '#shared/utils/protocol'

describe('room codes', () => {
  it('accepts twelve lowercase hex characters', () => {
    expect(isRoomCode(crypto.randomUUID().replaceAll('-', '').slice(0, 12))).toBe(true)
    expect(isRoomCode('0a1b2c3d4e5f')).toBe(true)
  })

  it('rejects anything else', () => {
    for (const code of [
      '',
      'abc',
      '0a1b2c3d',
      '0a1b2c3d4e5',
      '0a1b2c3d4e5f6',
      '0A1B2C3D4E5F',
      'zzzzzzzzzzzz',
      '0a1b-c3d4e5f',
      '../0a1b2c3d4',
    ])
      expect(isRoomCode(code), code).toBe(false)
  })
})

describe('name colours', () => {
  it('accepts any #rrggbb colour, lowercased', () => {
    expect(parseNameColor('#1F8f95')).toBe('#1f8f95')
    for (const value of [
      '',
      '#fff',
      '1f8f95',
      '#1f8f9g',
      'red',
      '#1f8f95ff',
      null,
      3,
    ]) expect(parseNameColor(value)).toBeNull()
  })

  it('gives each id a stable #rrggbb default colour', () => {
    const ids = Array.from({ length: 64 }, (_, i) => `player-${i}`)
    for (const id of ids) {
      expect(defaultNameColor(id)).toBe(defaultNameColor(id))
      expect(parseNameColor(defaultNameColor(id))).toBe(defaultNameColor(id))
    }
    expect(new Set(ids.map(defaultNameColor)).size).toBe(ids.length)
  })
})

describe('brush colours', () => {
  it('accepts hex only, which every palette colour is', () => {
    for (const value of [...PALETTE, '#fff', '#ABC123']) expect(isHexColor(value)).toBe(true)
    for (const value of [
      '',
      'red',
      'transparent',
      'url(#x)',
      '#ffff',
      '#1f8f95ff',
      '#fff ',
      '#ggg',
      null,
      3,
    ])
      expect(isHexColor(value)).toBe(false)
  })
})

describe('coordinate quantisation', () => {
  it('round-trips to a tenth of a unit', () => {
    for (const value of [
      0,
      1,
      123.4,
      799.9,
      CANVAS_WIDTH,
      CANVAS_HEIGHT,
    ])
      expect(dequantize(quantize(value))).toBeCloseTo(value, 1)
  })

  it('keeps every wire value an integer', () => {
    for (const value of [0.04, 12.345, 1599.99])
      expect(Number.isInteger(quantize(value))).toBe(true)
  })

  it('stays within a tenth of a unit of the original', () => {
    const error = Math.abs(dequantize(quantize(1234.567)) - 1234.567)
    expect(error).toBeLessThanOrEqual(0.05)
  })
})

describe('stroke modes', () => {
  it('sends a timestamp with every point', () => {
    expect(POINT_STRIDE).toBe(3)
  })

  it('classifies which modes can be previewed from points', () => {
    expect(isFreehand('draw')).toBe(true)
    expect(isFreehand('highlighter')).toBe(true)
    expect(isFreehand('rectangle')).toBe(false)
    expect(isFreehand('stylus')).toBe(false)
  })

  it('treats erase and bucket as whole-canvas operations', () => {
    expect(isOpaque('eraseLine')).toBe(true)
    expect(isOpaque('bucket')).toBe(true)
    expect(isOpaque('draw')).toBe(false)
  })
})

describe('drawer enforcement', () => {
  it('covers every message that mutates the canvas', () => {
    expect(isDrawingMessage({
      t: 'strokeStart',
      id: 'a',
      brush: { mode: 'draw', color: '#000', size: 1 },
    })).toBe(true)
    expect(isDrawingMessage({ t: 'draw', id: 'a', pts: [] })).toBe(true)
    expect(isDrawingMessage({ t: 'preview', id: 'a', svg: '' })).toBe(true)
    expect(isDrawingMessage({ t: 'commit', id: 'a', svg: '' })).toBe(true)
    expect(isDrawingMessage({ t: 'canvas', svg: '' })).toBe(true)
  })

  it('leaves chat and guessing open to everyone', () => {
    expect(isDrawingMessage({ t: 'guess', text: 'cat' })).toBe(false)
    expect(isDrawingMessage({ t: 'chat', text: 'hi' })).toBe(false)
    expect(isDrawingMessage({ t: 'start' })).toBe(false)
  })
})

describe('word masking', () => {
  it('hides every letter', () => {
    expect(maskWord('octopus')).toBe('_______')
  })

  it('keeps spaces visible so the shape is readable', () => {
    expect(maskWord('ice cream')).toBe('___ _____')
  })

  it('never leaks a character of the word', () => {
    const word = 'lighthouse'
    const masked = maskWord(word)
    for (const char of new Set(word))
      expect(masked.includes(char)).toBe(false)
  })
})

describe('guess normalisation', () => {
  it('ignores case, padding and repeated spaces', () => {
    expect(normalizeGuess('  ICE   Cream ')).toBe('ice cream')
  })

  it('ignores accents', () => {
    expect(normalizeGuess('café')).toBe(normalizeGuess('cafe'))
    expect(normalizeGuess('pingüino')).toBe(normalizeGuess('pinguino'))
    expect(normalizeGuess('Känguru')).toBe(normalizeGuess('kanguru'))
  })

  it('matches ß with ss and œ with oe', () => {
    expect(normalizeGuess('Strauß')).toBe(normalizeGuess('strauss'))
    expect(normalizeGuess('nœud papillon')).toBe(normalizeGuess('noeud papillon'))
  })

  it('reads hyphens and apostrophes as spaces', () => {
    expect(normalizeGuess('arc-en-ciel')).toBe('arc en ciel')
    expect(normalizeGuess('feu d\'artifice')).toBe('feu d artifice')
    expect(normalizeGuess('U-Boot')).toBe('u boot')
    expect(normalizeGuess(' - ')).toBe('')
  })
})

describe('near-miss detection', () => {
  it('scores an exact match as zero', () => {
    expect(editDistance('cat', 'cat')).toBe(0)
  })

  it('catches a typo and a plural', () => {
    expect(editDistance('rocket', 'rockets')).toBe(1)
    expect(editDistance('giraffe', 'girafe')).toBe(1)
  })

  it('bails out early on wildly different lengths', () => {
    expect(editDistance('a', 'watermelon')).toBeGreaterThan(3)
  })

  it('rejects an unrelated word of similar length', () => {
    expect(editDistance('panda', 'rocket')).toBeGreaterThan(3)
  })
})

describe('word selection', () => {
  it('never repeats a word still in the used list', () => {
    const used: string[] = []
    for (let i = 0; i < 40; i++) {
      const word = pickWords('en', 1, used)[0]
      expect(used).not.toContain(word)
      used.push(word)
    }
  })

  it('returns distinct words in one draw', () => {
    const words = pickWords('en', 3)
    expect(new Set(words).size).toBe(3)
  })

  it('includes custom words, a little more often than built-in ones', () => {
    const custom = ['zeppelin', 'grandma']
    const counts = new Map<string, number>()
    for (let i = 0; i < 20_000; i++) {
      const word = pickWords('en', 1, [], custom)[0]
      counts.set(word, (counts.get(word) ?? 0) + 1)
    }
    const perCustom = ((counts.get('zeppelin') ?? 0) + (counts.get('grandma') ?? 0)) / 2
    const perBuiltIn = [...counts].filter(([w]) => !custom.includes(w)).reduce((n, [, c]) => n + c, 0)
      / WORDS.en.length
    expect(perCustom / perBuiltIn).toBeGreaterThan(CUSTOM_WORD_WEIGHT * 0.7)
    expect(perCustom / perBuiltIn).toBeLessThan(CUSTOM_WORD_WEIGHT * 1.3)
  })

  it('never repeats a used custom word', () => {
    const custom = ['zeppelin']
    for (let i = 0; i < 200; i++) expect(pickWords('en', 1, custom, custom)[0]).not.toBe('zeppelin')
  })

  it('still yields a word once the list is exhausted', () => {
    const everything = pickWords('en', 500)
    expect(pickWords('en', 1, everything)[0]).toBeTruthy()
  })
})

describe('word lists', () => {
  it('has a list for every language the client can pick', () => {
    expect(Object.keys(WORDS).sort()).toEqual(Object.keys(LANGUAGES).sort())
  })

  it.each(Object.entries(WORDS))('keeps %s guessable', (_, words) => {
    expect(words.length).toBeGreaterThan(50)
    expect(new Set(words).size).toBe(words.length)
    for (const word of words)
      expect(word).toMatch(/^\p{Ll}+(?: \p{Ll}+)*$/u)
  })

  it('draws only from the requested language', () => {
    expect(WORDS.it).toContain(pickWords('it', 1)[0])
  })
})

describe('hints', () => {
  it('reveals the given letters and keeps spaces', () => {
    expect(maskWord('ice cream', [0, 6])).toBe('i__ __e__')
  })

  it('never reveals more than half of a word', () => {
    expect(hintBudget('cat', 5)).toBe(1)
    expect(hintBudget('ice cream', 5)).toBe(4)
    expect(hintBudget('octopus', 2)).toBe(2)
    expect(hintBudget('octopus', 0)).toBe(0)
  })

  it('spreads the reveals evenly over the turn', () => {
    expect([1, 2, 3].map(n => hintRevealAt(n, 80_000, 3))).toEqual([20_000, 40_000, 60_000])
    expect(hintRevealAt(1, 10_000, 2)).toBe(3334)
  })
})

describe('room settings', () => {
  it('clamps numbers into range and rejects anything else', () => {
    expect(clampSetting(5, DRAW_TIME)).toBe(10)
    expect(clampSetting(999, DRAW_TIME)).toBe(240)
    expect(clampSetting(62.4, DRAW_TIME)).toBe(62)
    expect(clampSetting('80', DRAW_TIME)).toBeNull()
    expect(clampSetting(Number.NaN, DRAW_TIME)).toBeNull()
  })

  it('tidies custom words and drops the unguessable ones', () => {
    expect(cleanCustomWords([
      '  Pizza ',
      'ice   cream',
      'pizza',
      'r2d2',
      'caffè',
      42,
      '',
      '-',
    ]))
      .toEqual(['pizza', 'ice cream', 'caffè'])
    expect(cleanCustomWords(['arc-en-ciel', 'l\'ape'])).toEqual(['arc en ciel', 'l ape'])
    expect(cleanCustomWords('pizza')).toEqual([])
  })
})

describe('isLanguage', () => {
  it('accepts known tags and rejects anything else', () => {
    expect(isLanguage('it')).toBe(true)
    expect(isLanguage('xx')).toBe(false)
    expect(isLanguage('toString')).toBe(false)
    expect(isLanguage(undefined)).toBe(false)
  })
})

describe('votesNeeded', () => {
  it('takes everyone to pause', () => {
    expect(votesNeeded(1, false)).toBe(1)
    expect(votesNeeded(4, false)).toBe(4)
  })

  it('takes a strict majority to resume', () => {
    expect(votesNeeded(2, true)).toBe(2)
    expect(votesNeeded(3, true)).toBe(2)
    expect(votesNeeded(4, true)).toBe(3)
    expect(votesNeeded(5, true)).toBe(3)
  })
})

describe('wordLengths', () => {
  it('counts the letters of each word', () => {
    expect(wordLengths('cat')).toEqual([3])
    expect(wordLengths('ice cream')).toEqual([3, 5])
  })

  it('gives guessers the same counts from the masked hint', () => {
    expect(wordLengths(maskWord('città di notte'))).toEqual(wordLengths('città di notte'))
  })

  it('is empty when there is no word', () => {
    expect(wordLengths('')).toEqual([])
  })
})

describe('kickVotesNeeded', () => {
  it('takes a majority of the players other than the target', () => {
    expect(kickVotesNeeded(3)).toBe(2)
    expect(kickVotesNeeded(4)).toBe(2)
    expect(kickVotesNeeded(5)).toBe(3)
    expect(kickVotesNeeded(8)).toBe(4)
  })

  it('never asks for fewer than one vote', () => {
    expect(kickVotesNeeded(0)).toBe(1)
    expect(kickVotesNeeded(1)).toBe(1)
  })
})

describe('turn colours', () => {
  it('picks the requested number of distinct palette colours', () => {
    const colors = pickTurnColors(5)
    expect(colors).toHaveLength(5)
    expect(new Set(colors).size).toBe(5)
    for (const color of colors) expect(PALETTE).toContain(color)
  })

  it('never offers white', () => {
    expect(pickTurnColors(PALETTE.length)).not.toContain('#FFFFFF')
  })

  it('leaves the palette whole when unlimited', () => {
    expect(pickTurnColors(0)).toEqual([])
  })

  it('accepts only the offered limits', () => {
    expect(isColorLimit(3)).toBe(true)
    expect(isColorLimit(0)).toBe(true)
    expect(isColorLimit(4)).toBe(false)
    expect(isColorLimit('3')).toBe(false)
  })
})

describe('drawTurnRules', () => {
  const room = {
    noUndo: true,
    noEraser: false,
    colorLimit: 3,
    chaos: false,
  }

  it('uses the room rules when Chaos is off', () => {
    const { rules, chaos } = drawTurnRules(room)
    expect(chaos).toBeNull()
    expect(rules.noUndo).toBe(true)
    expect(rules.noEraser).toBe(false)
    expect(rules.colors).toHaveLength(3)
  })

  it('draws exactly one rule under Chaos and ignores the room rules', () => {
    for (let i = 0; i < 50; i++) {
      const { rules, chaos } = drawTurnRules({ ...room, chaos: true })
      const active = [rules.noUndo, rules.noEraser, rules.colors.length > 0].filter(Boolean)
      expect(active).toHaveLength(1)
      expect(chaos).not.toBeNull()
    }
  })

  it('limits a Chaos colour turn to 2, 3 or 5 colours', () => {
    const colorsDrawn = () => 0.9
    const { rules, chaos } = drawTurnRules({ ...room, chaos: true }, colorsDrawn)
    expect(chaos).toBe('colors')
    expect([2, 3, 5]).toContain(rules.colors.length)
  })
})

describe('preferredLanguage', () => {
  it('takes the first supported browser language, region or not', () => {
    expect(preferredLanguage(['it-IT', 'en-US'])).toBe('it')
    expect(preferredLanguage(['pt-BR', 'IT'])).toBe('it')
    expect(preferredLanguage(['fr-CA'])).toBe('fr')
    expect(preferredLanguage(['de-AT'])).toBe('de')
    expect(preferredLanguage(['es-419'])).toBe('es')
  })

  it('falls back to English', () => {
    expect(preferredLanguage(['pt-BR', 'nl'])).toBe('en')
    expect(preferredLanguage([])).toBe('en')
  })
})
