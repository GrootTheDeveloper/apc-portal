import { expect, test } from 'vitest'

import { matchPages } from './sitePages'

const paths = (query: string) => matchPages(query).map(({ to }) => to)

test('gõ việc muốn làm thì ra đúng trang, có dấu hay không đều được', () => {
  for (const query of ['gia nhập', 'Gia nhập APC', 'tuyển thành viên', 'tuyển', 'nop don', 'cách nộp đơn vào CLB']) expect(paths(query), query).toContain('/recruitment')
  expect(paths('rut don')).toEqual(['/lookup'])
  expect(paths('giấy chứng nhận')).toEqual(['/certificates'])
  expect(paths('workshop git')).toEqual([])
  // Chữ nằm giữa từ thì không tính.
  expect(paths('ap')).toEqual(['/about'])
})
