import { expect, it } from 'vitest'

import { applyEdits, changedItems, type Line, peopleLabels, roleChanges, withoutReceiver } from './handover'

const person = (id: string) => ({ id, fullName: id, avatarUrl: null })
const line = (key: string, extra: Partial<Line> = {}): Line => ({
  key, kind: 'TASK', title: key, state: null, role: null, position: null, departmentId: null, from: null, fromLeft: false, to: null, note: null, oldRemovedAt: null, acceptedAt: null, ...extra,
})
const role = (key: string, from: string | null, to: string | null, kind: Line['role'] = 'BOARD') => line(key, { kind: 'ROLE', role: kind, from: from ? person(from) : null, to: to ? person(to) : null })

it('phần vừa sửa đè lên dữ liệu tải về, việc thêm nằm cuối, việc bỏ thì mất', () => {
  const lines = [line('PROJECT:a'), line('OTHER:cu')]
  const edited = applyEdits(lines, { 'PROJECT:a': { toUserId: 'an', note: 'Hỏi Khoa' }, 'OTHER:moi': { title: 'Tiền quỹ' }, 'OTHER:cu': { removed: true } }, [person('an')])
  expect(edited.map(({ key, title, to, note }) => [key, title, to?.id, note])).toEqual([['PROJECT:a', 'PROJECT:a', 'an', 'Hỏi Khoa'], ['OTHER:moi', 'Tiền quỹ', undefined, null]])
  expect(withoutReceiver(edited, 'TASK')).toBe(1)
})

it('chỉ ghi thêm ban khi trùng tên', () => {
  const labels = peopleLabels([{ ...person('a'), fullName: 'An', department: 'Nhân sự' }, { ...person('b'), fullName: 'An', department: 'Sự kiện' }, { ...person('c'), fullName: 'Chi', department: 'Sự kiện' }])
  expect([...labels.values()]).toEqual(['An, Nhân sự', 'An, Sự kiện', 'Chi'])
})

it('chỉ gửi dòng khác với lần lưu trước', () => {
  expect(changedItems({ a: { note: '1' }, b: { note: '2' } }, { a: { note: '1' } })).toEqual([{ key: 'b', note: '2' }])
})

it('đếm người thêm quyền, thôi quyền; đổi ghế trong Ban Chủ nhiệm thì không tính là thôi quyền', () => {
  const lines = [role('CHAIR', 'cu', 'pho'), role('VICE', 'pho', 'moi'), role('HEAD', 'giu', 'giu', 'DEPARTMENT_MANAGER'), role('TECH', 'ky', null, 'TECH_ADMIN')]
  expect(roleChanges(lines)).toEqual({ gain: 2, lose: 1, board: 2 })
})
