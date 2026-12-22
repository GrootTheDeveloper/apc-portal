import { afterEach, expect, it, vi } from 'vitest'

import { copyText, zaloLink } from './zalo'

afterEach(() => vi.unstubAllGlobals())

it('nhận số có dấu cách, dấu chấm, đầu +84; số thiếu hoặc trống thì không có link', () => {
  for (const phone of ['0900000180', '0900 000 180', '0900.000.180', '+84 900 000 180', '84900000180']) expect(zaloLink(phone)).toBe('https://zalo.me/0900000180')
  for (const phone of [null, undefined, '', '0900 000', '1900000180', '09000001800']) expect(zaloLink(phone)).toBeNull()
})

it('không chép được thì báo false thay vì văng lỗi', async () => {
  vi.stubGlobal('navigator', {})
  expect(await copyText('tin')).toBe(false)
  const writeText = vi.fn().mockResolvedValue(undefined)
  vi.stubGlobal('navigator', { clipboard: { writeText } })
  expect(await copyText('tin')).toBe(true)
  expect(writeText).toHaveBeenCalledWith('tin')
})
