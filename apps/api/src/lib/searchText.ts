import { db } from '../db/client.js'
import { Prisma } from '../db/generated/client.js'
import { foldVi } from './ids.js'

const { sql, join } = Prisma

/** Cùng cách bỏ dấu với `foldVi`, chạy trong Postgres. */
export const foldSql = (text: Prisma.Sql) => sql`lower(translate(regexp_replace(normalize(${text}, NFD), '[\\u0300-\\u036f]', '', 'g'), 'đĐ', 'dd'))`

/** Mọi từ khóa đều có trong chữ (chữ đã bỏ dấu). */
export function hasWords(q: string) {
  const words = foldVi(q).trim().split(/\s+/)
  return (folded: Prisma.Sql) => sql`(${join(words.map((word) => sql`strpos(${folded}, ${word}) > 0`), ' AND ')})`
}

/**
 * Cho ô tìm của các danh sách: id những dòng có mọi từ khóa, gõ không dấu cũng ra. `from` đặt tên bảng chính là `t`.
 *   where: { id: { in: await idsWith(sql`users t`, sql`concat_ws(' ', t."fullName", t."studentId")`, q) } }
 * Bảng của CLB chỉ vài nghìn dòng nên đọc cả bảng.
 */
export async function idsWith(from: Prisma.Sql, text: Prisma.Sql, q: string) {
  const rows = await db.$queryRaw<{ id: string }[]>`SELECT t.id FROM ${from} WHERE ${hasWords(q)(foldSql(text))}`
  return rows.map(({ id }) => id)
}
