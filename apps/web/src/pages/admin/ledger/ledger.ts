// Kiểu dữ liệu và chữ của sổ thu chi, khớp GET /admin/ledger.
import type { Page } from '../../../lib/api'
import { formatVnd } from '../../../lib/money'
import { shortName } from '../plan/plan'

export type LedgerKind = 'INCOME' | 'EXPENSE'
export type LedgerEntry = {
  id: string
  kind: LedgerKind
  amount: number
  title: string
  /** "2026-10-16" */
  date: string
  event: { id: string; title: string } | null
  hasReceipt: boolean
  createdBy: string
  updatedAt: string
}
export type Settlement = { id: string; title: string; budget: number | null; spent: number; missing: number }
export type LedgerEvent = { id: string; title: string; startAt: string }
export type Ledger = Page<LedgerEntry> & {
  year: number
  /** năm đã khép: chỉ để xem */
  locked: boolean
  /** `carried`: tiền các năm trước còn lại, đã nằm trong `balance` */
  summary: { carried: number; income: number; expense: number; balance: number }
  settlement: Settlement | null
}
/** GET /admin/ledger/options */
export type LedgerOptions = { events: LedgerEvent[] }

/** Khoản thu "+1.000.000", khoản chi "−500.000". */
export const signedAmount = ({ kind, amount }: Pick<LedgerEntry, 'kind' | 'amount'>) => `${kind === 'INCOME' ? '+' : '−'}${formatVnd(amount).replace(' đ', '')}`

/** Khoản chi nào cũng cần ảnh hóa đơn, khoản thu thì không. */
export const missingReceipt = (entry: Pick<LedgerEntry, 'kind' | 'hasReceipt'>) => entry.kind === 'EXPENSE' && !entry.hasReceipt

/** Dòng nhỏ dưới tên khoản: "Đón tân sinh viên, do Mai Chi ghi". Khoản thu của một buổi thì chỉ cần tên buổi. */
export function entryNote({ kind, event, createdBy }: Pick<LedgerEntry, 'kind' | 'event' | 'createdBy'>) {
  const by = `${shortName(createdBy)} ghi`
  if (!event) return by
  return kind === 'INCOME' ? event.title : `${event.title}, do ${by}`
}

export function settlementText({ budget, spent, missing }: Pick<Settlement, 'budget' | 'spent' | 'missing'>) {
  const money = budget === null ? `Chi thực tế ${formatVnd(spent)}, buổi này chưa ghi dự trù.` : `Dự trù ${formatVnd(budget)}, chi thực tế ${formatVnd(spent)}.`
  return `${money} ${missing > 0 ? `Hiện còn thiếu ${missing} ảnh chứng từ.` : 'Ảnh chứng từ đã đủ.'}`
}
