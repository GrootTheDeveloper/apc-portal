import { expect, it } from 'vitest'

import { assetIcon, daysLeftText } from './assets'

it('đoán icon theo tên, không đoán được thì dùng hộp đồ', () => {
  expect(assetIcon('Tên miền apc.example.vn')).toBe('language')
  expect(assetIcon('Gmail của CLB')).toBe('alternate_email')
  expect(assetIcon('Hộp thư Outlook của trường')).toBe('mail')
  expect(assetIcon('Loa kéo')).toBe('inventory_2')
})

it('nói số ngày còn lại', () => {
  expect(daysLeftText(23)).toBe('còn 23 ngày')
  expect(daysLeftText(0)).toBe('hết hạn hôm nay')
  expect(daysLeftText(-5)).toBe('đã quá hạn 5 ngày')
})
