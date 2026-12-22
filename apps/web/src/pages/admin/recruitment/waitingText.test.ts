import { expect, it } from 'vitest'

import type { RecruitmentRound } from '../../recruitment/types'
import { waitingMessage } from './waitingText'

const round = { slug: 'dot-2026', status: 'OPEN', clubYear: 2026, opensAt: '2026-12-15T00:00:00Z', closesAt: '2026-12-31T16:59:59Z' } as RecruitmentRound

it('tin cho các bạn đang chờ: đợt đang nhận đơn thì có hạn và link, chưa mở thì không', () => {
  const now = new Date('2026-12-22T00:00:00Z')
  expect(waitingMessage(round, 'https://apc.example.vn', now)).toBe('Chào bạn, đợt tuyển APC 2026-2027 đã mở rồi! Bạn có thể nộp đơn tới 31/12 tại https://apc.example.vn/recruitment/dot-2026/apply nhé.')
  for (const other of [undefined, { ...round, status: 'CLOSED' as const }]) expect(waitingMessage(other, 'https://apc.example.vn', now)).not.toContain('http')
})
