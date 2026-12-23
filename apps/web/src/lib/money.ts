/** "1234567" → "1.234.567" */
const group = (digits: string) => digits.replace(/\B(?=(\d{3})+$)/g, '.')

/** 2550000 → "2.550.000 đ", số âm có dấu trừ. Bản của API: apps/api/src/lib/money.ts. */
export const formatVnd = (amount: number) => `${amount < 0 ? '−' : ''}${group(String(Math.abs(amount)))} đ`

/** Chữ trong ô tiền: chỉ giữ chữ số, bỏ số 0 đứng đầu, chấm hàng nghìn. "0500000đ" → "500.000" */
export const moneyInput = (value: string) => group(value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))

/** "500.000" → 500000, ô trống → null */
export function parseMoney(value: string) {
  const digits = value.replace(/\D/g, '')
  return digits ? Number(digits) : null
}
