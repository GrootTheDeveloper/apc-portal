import { describe, expect, it } from 'vitest'

import type { Me } from '../../../lib/auth'
import { invitableDepartments, inviteLink, inviteMessage, isAccepting } from './inviteText'

describe('mời phỏng vấn', () => {
  it('tin mời gọi tên bạn ấy, ghi ban và link có mã sau dấu #', () => {
    const link = inviteLink('dot-2026', 'a'.repeat(22), 'https://apc.example.vn')
    expect(link).toBe(`https://apc.example.vn/recruitment/dot-2026/apply#${'a'.repeat(22)}`)
    expect(inviteMessage('Ngô Hà Vy', 'Truyền thông', link)).toBe(`Thân chào bạn Vy, APC muốn mời bạn phỏng vấn vào Ban Truyền thông. Bạn mở link này để điền nốt đơn nhé, tụi mình sẽ hẹn giờ với bạn ngay sau đó: ${link}`)
    expect(inviteMessage('', undefined, 'x')).toContain('Thân chào bạn, APC muốn mời bạn phỏng vấn vào CLB.')
  })

  it('chỉ mời khi đợt đang trong hạn nhận đơn', () => {
    const round = { status: 'OPEN' as const, opensAt: '2026-12-15T00:00:00Z', closesAt: '2026-12-31T00:00:00Z' }
    expect(isAccepting(round, new Date('2026-12-22T00:00:00Z'))).toBe(true)
    expect(isAccepting(round, new Date('2026-12-31T00:00:00Z'))).toBe(false)
    expect(isAccepting(round, new Date('2026-12-01T00:00:00Z'))).toBe(false)
    expect(isAccepting({ ...round, status: 'CLOSED' }, new Date('2026-12-22T00:00:00Z'))).toBe(false)
  })

  it('trưởng ban chỉ mời vào ban mình', () => {
    const departments = ['a', 'b'].map((id) => ({ id, name: id, code: id }))
    const user = { roles: [{ role: 'MEMBER', departmentId: 'a' }, { role: 'DEPARTMENT_MANAGER', departmentId: 'b' }] } as Me
    expect(invitableDepartments({ departments }, user, false).map(({ id }) => id)).toEqual(['b'])
    expect(invitableDepartments({ departments }, user, true)).toHaveLength(2)
  })
})
