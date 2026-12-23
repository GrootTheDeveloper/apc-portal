import { describe, expect, it } from 'vitest'

import { entryNote, missingReceipt, settlementText, signedAmount } from './ledger'

const event = { id: 'e', title: 'Đón tân sinh viên' }

describe('sổ thu chi', () => {
  it('khoản thu có dấu cộng, khoản chi có dấu trừ', () => {
    expect(signedAmount({ kind: 'INCOME', amount: 1_000_000 })).toBe('+1.000.000')
    expect(signedAmount({ kind: 'EXPENSE', amount: 500_000 })).toBe('−500.000')
  })

  it('chỉ khoản chi chưa có ảnh mới là thiếu ảnh', () => {
    expect(missingReceipt({ kind: 'EXPENSE', hasReceipt: false })).toBe(true)
    expect(missingReceipt({ kind: 'EXPENSE', hasReceipt: true })).toBe(false)
    expect(missingReceipt({ kind: 'INCOME', hasReceipt: false })).toBe(false)
  })

  it('dòng nhỏ dưới tên khoản', () => {
    expect(entryNote({ kind: 'EXPENSE', event, createdBy: 'Trịnh Mai Chi' })).toBe('Đón tân sinh viên, do Mai Chi ghi')
    expect(entryNote({ kind: 'INCOME', event, createdBy: 'Trịnh Mai Chi' })).toBe('Đón tân sinh viên')
    expect(entryNote({ kind: 'INCOME', event: null, createdBy: 'Trịnh Mai Chi' })).toBe('Mai Chi ghi')
  })

  it('câu quyết toán đủ ba trường hợp', () => {
    expect(settlementText({ budget: 2_600_000, spent: 2_550_000, missing: 1 })).toBe('Dự trù 2.600.000 đ, chi thực tế 2.550.000 đ. Hiện còn thiếu 1 ảnh chứng từ.')
    expect(settlementText({ budget: 0, spent: 10_000, missing: 0 })).toBe('Dự trù 0 đ, chi thực tế 10.000 đ. Ảnh chứng từ đã đủ.')
    expect(settlementText({ budget: null, spent: 10_000, missing: 0 })).toBe('Chi thực tế 10.000 đ, buổi này chưa ghi dự trù. Ảnh chứng từ đã đủ.')
  })
})
