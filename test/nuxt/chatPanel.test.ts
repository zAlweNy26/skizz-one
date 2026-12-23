import type { ChatEntry } from '~/composables/useGameSocket'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { describe, expect, it } from 'vitest'
import { ChatPanel } from '#components'

const line = {
  id: 0,
  system: false,
  sender: 'Alice',
  private: false,
} as const

function mountPanel(entries: ChatEntry[]) {
  return mountSuspended(ChatPanel, {
    props: {
      entries,
      isDrawer: false,
      hasGuessed: false,
      drawing: false,
      paused: false,
    },
  })
}

describe('chatPanel', () => {
  it('keeps the log in reading order and names the private lines and the field', async () => {
    const panel = await mountPanel([
      { ...line, text: 'first' },
      {
        ...line,
        id: 1,
        text: 'second',
        private: true,
      },
    ])
    const text = panel.get('[role="log"]').text()
    expect(text.indexOf('first')).toBeLessThan(text.indexOf('second'))
    expect(text.match(/Private message/g)).toHaveLength(1)
    expect(panel.get('input').attributes('aria-label')).toBe('Your guess or message')
  })
})
