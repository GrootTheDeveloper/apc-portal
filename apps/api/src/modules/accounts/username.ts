import type { Prisma } from '../../db/generated/client.js'

/**
 * Chuẩn hóa họ tên thành tên đăng nhập không dấu, chữ thường, dạng tu1.tu2...
 * Tên quá ngắn hoặc rỗng thì dùng phần đầu của email.
 */
function normalizeNameToUsername(name: string, email: string): string {
  const plain = (text: string) =>
    text
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
  let base = plain(name)
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .join('.')
  if (base.length < 3) base = plain(email.split('@')[0] ?? '').replace(/[^a-z0-9._-]/g, '')
  if (base.length < 3) base = `${base}apc`
  return base.slice(0, 40).replace(/[._-]+$/, '')
}

/** Tên đăng nhập chưa ai dùng, sinh từ họ tên; trùng thì thêm số tăng dần. */
export async function uniqueUsername(tx: Pick<Prisma.TransactionClient, 'user'>, name: string, email: string) {
  const base = normalizeNameToUsername(name, email)
  const users = await tx.user.findMany({ where: { username: { startsWith: base } }, select: { username: true } })
  const taken = new Set(users.map(({ username }) => username))
  if (!taken.has(base)) return base
  let counter = 1
  while (taken.has(`${base}${counter}`)) counter += 1
  return `${base}${counter}`
}
