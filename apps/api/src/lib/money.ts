/** 2550000 → "2.550.000 đ", số âm có dấu trừ. Bản của web: apps/web/src/lib/money.ts. */
export const formatVnd = (amount: number) => `${amount < 0 ? '−' : ''}${String(Math.abs(amount)).replace(/\B(?=(\d{3})+$)/g, '.')} đ`
