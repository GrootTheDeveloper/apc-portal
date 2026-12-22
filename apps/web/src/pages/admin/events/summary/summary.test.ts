import { expect, it } from 'vitest'

import { averageText, certificateText, type EventSummary, reportText } from './summary'

const summary: EventSummary = {
  title: 'Workshop Git',
  state: 'HELD',
  audience: 'PUBLIC',
  startAt: '2026-12-25T12:00:00Z',
  endAt: '2026-12-25T14:00:00Z',
  location: 'Phòng 502',
  isOnline: false,
  departmentName: 'Chuyên môn',
  clubRole: 'HOST',
  organizers: [{ fullName: 'Đinh Ngọc Vy', label: 'Trưởng ban tổ chức' }],
  editable: true,
  surveyEnabled: true,
  attendanceFinalizedAt: '2026-12-25T14:10:00Z',
  registered: 32,
  present: 28,
  presentMembers: 14,
  firstTimers: 9,
  ratings: [14, 6, 2, 0, 0],
  comments: ['Phòng hơi lạnh.'],
  handoverNote: 'Mượn thêm ổ điện.',
  albumUrl: null,
  dossierUrl: null,
  certificates: { members: 14, guests: 0 },
  recap: null,
}

it('điểm trung bình và số giấy', () => {
  expect(averageText(summary.ratings)).toBe('4,5')
  expect(averageText([0, 0, 0, 0, 0])).toBeNull()
  expect(certificateText({ members: 14, guests: 5 })).toBe('14 thành viên và 5 khách')
  expect(certificateText({ members: 0, guests: 0 })).toBeNull()
})

it('báo cáo đủ số liệu, mục trống thì không có dòng', () => {
  expect(reportText(summary)).toBe(
    [
      'BÁO CÁO SAU BUỔI: Workshop Git',
      'Thời gian: Thứ Sáu 25/12/2026, 19:00 đến 21:00',
      'Địa điểm: Phòng 502',
      'Đơn vị: CLB APC, Ban Chuyên môn (chủ trì)',
      'Ban tổ chức: Đinh Ngọc Vy (Trưởng ban tổ chức)',
      'Số người tham dự: 28 trên 32 bạn giữ chỗ, gồm 14 thành viên và 14 khách',
      'Bạn lần đầu tham gia hoạt động của CLB: 9',
      'Mức hài lòng: 4,5 trên 5, theo 22 bạn trả lời khảo sát',
      'Góp ý của người tham dự:\n- Phòng hơi lạnh.',
      'Rút kinh nghiệm: Mượn thêm ổ điện.',
    ].join('\n'),
  )
  const empty = reportText({ ...summary, organizers: [], firstTimers: 0, ratings: [0, 0, 0, 0, 0], comments: [], handoverNote: null })
  expect(empty.split('\n')).toHaveLength(5)
})
