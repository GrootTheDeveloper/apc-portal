import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router-dom'
import { expect, test } from 'vitest'

import type { RegistrationLookupResult } from '../events/types'
import { TicketView } from './TicketView'

const hours = (value: number) => new Date(Date.now() + value * 3_600_000).toISOString()
const html = (startAt: number, guestCertificate: boolean, certificateCode: string | null = null) => {
  const event = { slug: 'thu', title: 'Buổi thử', eventType: 'Workshop', status: 'PUBLISHED', startAt: hours(startAt), endAt: hours(startAt + 2), location: 'Phòng 502', guestCertificate }
  const ticket = { status: 'REGISTERED', attendanceStatus: 'PRESENT', contest: null, certificateCode, event } as unknown as RegistrationLookupResult
  return renderToStaticMarkup(
    <MemoryRouter>
      <TicketView ticket={ticket} credentials={{ email: '', code: '7K2F9MXD3HQ8' }} fanpage={undefined} onChange={() => undefined} onReload={() => undefined} />
    </MemoryRouter>,
  )
}

test('khách đã có mặt được báo khi nào có giấy, và không còn bị nhắc hủy chỗ', () => {
  const soon = 'Giấy tham gia sẽ hiện ở đây'
  expect(html(-1, true)).toContain(soon)
  expect(html(-1, true)).not.toContain('Hạn tự hủy chỗ')
  expect(html(-5, true)).toContain(soon)
  expect(html(-5, false)).not.toContain(soon)
  expect(html(-5, true, 'ABCD')).toContain('Tải giấy')
  expect(html(-5, true, 'ABCD')).not.toContain(soon)
})
