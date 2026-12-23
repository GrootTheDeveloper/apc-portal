import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'

import { PastContest, Podium } from './ContestPage'
import type { PublicContest } from './types'

const html = (...names: string[]) => renderToStaticMarkup(<Podium prizes={names.map((name) => ({ name, quantity: 1 }))} twoRounds />)

test('ít hơn ba giải thì không vẽ bục trống, không hứa thêm giải', () => {
  const one = html('Nhất')
  expect(one.match(/rounded-t-\[18px\]/g)).toHaveLength(1)
  expect(one).not.toContain('Nhì')
  expect(one).not.toContain('Thêm giải')
  expect(html('Nhất', 'Nhì').match(/rounded-t-\[18px\]/g)).toHaveLength(2)
  expect(html().match(/rounded-t-\[18px\]/g)).toHaveLength(3)
})

test('cuộc thi đã qua: kể lại buổi và dẫn tới trang buổi, có bài tin mới dẫn sang bài', () => {
  const contest = { slug: 'thi-cu', startAt: '2025-05-16T01:00:00Z', location: null, summary: null, description: 'Thi online.', recapSlug: null } as PublicContest
  const past = (value: PublicContest) => renderToStaticMarkup(<MemoryRouter><PastContest contest={value} /></MemoryRouter>)
  expect(past(contest)).toContain('16/05/2025')
  expect(past(contest)).toContain('href="/events/thi-cu"')
  expect(past(contest)).not.toContain('/news/')
  expect(past({ ...contest, recapSlug: 'ke-lai' })).toContain('href="/news/ke-lai"')
})
