import { describe, expect, it } from 'vitest'

import { alumniLine, type ContactRow, greetingText, guestBadge, historyLine, inviteText, partnerHelp, partnerLine, personLine, reachBadge, recentDay, type RecentItem, recentNote, recentTitle, sameText, shortDay, sideLine } from './contactText'

const NOW = new Date('2026-12-22T05:00:00Z')
const row: ContactRow = {
  id: 'c1', groups: ['GUEST'], fullName: 'Phạm Hữu Phước', avatarUrl: null, phoneNumber: '0900000301', email: null, doNotContact: false, keepsContact: true, cohort: null, major: null, graduatedYear: null, pastRole: null,
  currentJob: null, place: 'ĐH Kinh tế TP.HCM', partnerKind: null, keeper: null, visits: 3, lastVisitAt: '2026-12-13T05:00:00Z', helped: 0, lastHelped: null, status: 'NOT_INVITED', appliedYear: null, invitedAt: null, canInvite: true, application: null,
}

describe('danh sách người quanh CLB', () => {
  it('ngày gọn: hôm nay, ngày tháng, khác năm thì thêm năm; tính theo giờ Việt Nam', () => {
    expect(shortDay('2026-12-21T17:30:00Z', NOW)).toBe('hôm nay')
    expect(shortDay('2026-12-08T05:00:00Z', NOW)).toBe('08/12')
    expect(shortDay('2025-12-08T05:00:00Z', NOW)).toBe('08/12/2025')
  })

  it('nhãn liên hệ và nhãn của khách', () => {
    expect(reachBadge({ doNotContact: true, keepsContact: true }).text).toBe('Không liên hệ')
    expect(reachBadge({ doNotContact: false, keepsContact: true }).text).toBe('Có thể nhắn')
    expect(reachBadge({ doNotContact: false, keepsContact: false }).text).toBe('Chưa hỏi')
    expect(guestBadge(row).text).toBe('Chưa mời')
    expect(guestBadge({ ...row, status: 'INVITED', invitedAt: '2026-12-18T05:00:00Z' }).text).toBe('Đã mời 18/12')
    expect(guestBadge({ ...row, status: 'APPLIED_BEFORE', appliedYear: 2025 }).text).toBe('Từng nộp 2025')
  })

  it('dòng dưới tên theo từng nhóm', () => {
    expect(alumniLine({ cohort: 'Khóa 1', graduatedYear: 2026, major: 'Khoa học dữ liệu' })).toBe('Khóa 1, ra trường 2026')
    expect(alumniLine({ cohort: 'Khóa 1', graduatedYear: null, major: 'Khoa học dữ liệu' })).toBe('Khóa 1, Khoa học dữ liệu')
    expect(partnerLine({ partnerKind: 'SPEAKER', groups: ['PARTNER', 'ALUMNI'], currentJob: 'Kỹ sư dữ liệu', place: null })).toBe('Cựu thành viên, kỹ sư dữ liệu')
    expect(partnerLine({ partnerKind: 'SCHOOL', groups: ['PARTNER'], currentJob: null, place: 'Cấp phòng' })).toBe('Trong trường')
    expect(personLine(row, NOW)).toBe('ĐH Kinh tế TP.HCM · đã tới 3 buổi')
  })

  it('cột hỗ trợ: diễn giả đếm buổi, đơn vị ghi việc họ giúp', () => {
    const lastHelped = { id: 'e', title: 'Tech talk', startAt: '2026-11-07T05:00:00Z', location: null, part: 'Diễn giả' }
    expect(partnerHelp({ partnerKind: 'SPEAKER', place: 'x', helped: 2, lastHelped })).toBe('Diễn giả, 2 buổi')
    expect(partnerHelp({ partnerKind: 'SPEAKER', place: 'x', helped: 1, lastHelped })).toBe('Diễn giả')
    expect(partnerHelp({ partnerKind: 'OUTSIDE', place: 'Mời nước', helped: 2, lastHelped })).toBe('Mời nước')
  })
})

describe('gần đây', () => {
  const visit: RecentItem = { kind: 'VISIT', id: 'v', at: '2026-12-22T11:30:00Z', title: 'Ngày hội CLB', location: null, part: 'GUEST' }
  it('tên, ngày và vai của từng lần góp mặt', () => {
    expect([recentTitle(visit), recentDay(visit, NOW), recentNote(visit)]).toEqual(['Ngày hội CLB', 'hôm nay 18:30', 'Tham gia với vai khách'])
    expect(recentTitle({ ...visit, kind: 'HELP', part: 'Đứng lớp' })).toBe('Đứng lớp: Ngày hội CLB')
    const application: RecentItem = { kind: 'APPLICATION', id: 'a', at: NOW.toISOString(), title: 'Sự kiện', location: null, part: 'NEW' }
    expect([recentTitle(application), recentNote(application)]).toEqual(['Nộp đơn vào Ban Sự kiện', 'Đơn mới, chưa được xem'])
    expect(recentTitle({ ...application, title: null })).toBe('Nộp đơn, chưa chọn ban')
  })
})

describe('tin soạn sẵn', () => {
  it('lời mời gọi bằng tên, có hạn và link', () => {
    expect(inviteText('Phạm Hữu Phước', { id: 'r', closesAt: '2026-12-31T16:59:59Z' }, 'https://apc.test')).toBe('Chào Phước, tụi mình ở APC đây. APC đang nhận đơn tới 31/12, bạn ghé nộp thử nha: https://apc.test/recruitment')
  })
  it('chưa hỏi giữ liên hệ thì hỏi luôn; đơn vị thì chào đủ tên', () => {
    expect(greetingText({ ...row, keepsContact: false })).toContain('muốn giữ số Zalo và email')
    expect(greetingText(row)).toBe('Chào Phước, tụi mình ở APC đây. ')
    expect(greetingText({ fullName: 'Khoa Công nghệ', keepsContact: false, partnerKind: 'SCHOOL' })).toBe('Chào Khoa Công nghệ, tụi mình ở APC đây. ')
  })
})

describe('gộp hai hồ sơ', () => {
  it('nói rõ giống nhau ở đâu', () => {
    const a = { phoneNumber: '0900000058', studentId: '20260158' } as never
    expect(sameText({ a, same: { phone: true, studentId: false, name: true } })).toBe('Hai hồ sơ này có chung số Zalo 0900 000 058 và tên cũng gần giống nhau.')
    expect(sameText({ a, same: { phone: true, studentId: true, name: false } })).toBe('Hai hồ sơ này có chung số Zalo 0900 000 058 và MSSV 20260158.')
    expect(sameText({ a, same: { phone: true, studentId: true, name: true } })).toBe('Hai hồ sơ này có chung số Zalo 0900 000 058, MSSV 20260158 và tên cũng gần giống nhau.')
    expect(sameText({ a, same: { phone: false, studentId: false, name: true } })).toBe('Hai hồ sơ này có tên gần giống nhau.')
    expect(sameText({ a, same: { phone: false, studentId: false, name: false } })).toBeNull()
  })
  it('đầu cột và lịch sử của mỗi bên', () => {
    expect(sideLine({ email: 'a@gmail.com', since: '2026-11-21T05:00:00Z' }, NOW)).toBe('Dùng Gmail, từ 21/11')
    expect(sideLine({ email: 'a@truong.edu.vn', since: NOW.toISOString() }, NOW)).toBe('Dùng email trường, hôm nay')
    expect(sideLine({ email: null, since: null }, NOW)).toBe('Chưa có email')
    expect(historyLine({ visits: 2, applications: 1 })).toBe('2 buổi, 1 đơn')
    expect(historyLine({ visits: 0, applications: 0 })).toBe('chưa tới buổi nào')
  })
})
