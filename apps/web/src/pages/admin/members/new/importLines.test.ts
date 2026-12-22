import { expect, it } from 'vitest'

import { type Line, type Row, withFixes } from './importLines'

const line = (key: number, fix: Line['fix'] = []): Line => ({ key, values: {} as Row, fix })

it('dòng sai mở ô MSSV, Lớp và đúng ô báo sai; dòng đúng giữ nguyên', () => {
  const [good, bad] = withFixes([line(0), line(1)], [{ row: 1, column: 'email', message: 'Email còn trống.' }])
  expect(good!.fix).toEqual([])
  expect(bad!.fix).toEqual(['studentId', 'className', 'email'])
})

it('sửa đúng rồi thì ô nhập vẫn còn để con trỏ không mất chỗ', () => {
  expect(withFixes([line(0, ['studentId', 'className'])], [])[0]!.fix).toEqual(['studentId', 'className'])
})
