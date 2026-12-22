export type AssetPerson = { id: string; fullName: string; avatarUrl: string | null }
export type SharedAsset = {
  id: string
  name: string
  purpose: string | null
  address: string | null
  recovery: string | null
  holder: AssetPerson | null
  backup: AssetPerson | null
  /** ngày hết hạn dạng "2027-06-30"; trống là không hết hạn */
  expiresOn: string | null
  daysLeft: number | null
  /** sắp hết hạn trong 30 ngày hoặc đã hết hạn */
  expiring: boolean
  updatedAt: string
}
export type SharedAssets = { items: SharedAsset[]; people: (AssetPerson & { department: string | null })[] }

const ICONS: [RegExp, string][] = [
  [/tên miền|domain/i, 'language'],
  [/máy chủ|server/i, 'dns'],
  [/fanpage|facebook/i, 'thumb_up'],
  [/gmail/i, 'alternate_email'],
  [/thư|mail/i, 'mail'],
  [/zalo|nhóm|discord/i, 'forum'],
  [/umtoj|chấm/i, 'terminal'],
  [/kho mã|git/i, 'code'],
  [/drive|đám mây/i, 'cloud'],
  [/quỹ|tiền/i, 'savings'],
  [/^web/i, 'public'],
]

/** Icon đoán theo tên món đồ. */
export const assetIcon = (name: string) => ICONS.find(([pattern]) => pattern.test(name))?.[1] ?? 'inventory_2'

/** "còn 23 ngày", "hết hạn hôm nay", "đã quá hạn 5 ngày" */
export function daysLeftText(days: number): string {
  if (days === 0) return 'hết hạn hôm nay'
  return days > 0 ? `còn ${days} ngày` : `đã quá hạn ${-days} ngày`
}
