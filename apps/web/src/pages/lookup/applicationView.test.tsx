import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'

import { ApplicationStatusView } from './ApplicationStatusView'
import type { ApplicationResult } from './types'

const day = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString()
const app: ApplicationResult = {
  profileCode: '7K2F9MXD3HQ8', applicantName: 'Lê Ngọc Hân', roundTitle: 'Đợt thử', roundSlug: 'dot-thu', roundOpen: false, roundClosesAt: day(-9),
  resultsBy: day(1), firstMeetingAt: day(3), departmentName: null, status: 'REVIEWING', canWithdraw: true, replyDueAt: null, offerReply: null, interview: null,
}
const html = (data: Partial<ApplicationResult>) =>
  renderToStaticMarkup(
    <MemoryRouter>
      <ApplicationStatusView app={{ ...app, ...data }} credentials={{ email: '', code: '' }} fanpage={undefined} onChange={() => undefined} onReload={() => undefined} />
    </MemoryRouter>,
  )

test('quá ngày hẹn báo kết quả hay quá buổi đầu thì không nhắc lại ngày đã qua', () => {
  expect(html({})).toContain('Kết quả có chậm nhất')
  expect(html({ resultsBy: day(-1) })).not.toContain('Kết quả có chậm nhất')
  const joined = { status: 'ACCEPTED', offerReply: 'JOIN' } as const
  expect(html(joined)).toContain('Buổi đầu: ')
  expect(html({ ...joined, firstMeetingAt: day(-1) })).not.toContain('Buổi đầu: ')
})
