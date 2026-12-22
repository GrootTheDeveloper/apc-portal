import { z } from 'zod'

import { db } from '../../db/client.js'
import type { Prisma } from '../../db/generated/client.js'
import { notFound } from '../../lib/errors.js'
import { consentedSubjects } from '../consent/service.js'

const httpUrl = z.string().regex(/^https?:\/\//i)

/** Hình dạng cột JSON `site_settings.info`. Trang quản trị sau này ghi đúng hình dạng này. */
const aboutInfo = z.object({
  name: z.string(),
  description: z.string(),
  mission: z.string(),
  contactEmail: z.string(),
  fanpage: httpUrl,
  officialLinks: z.array(z.object({ label: z.string(), url: httpUrl })).default([]),
  foundedYear: z.number().int().nullable().default(null),
  office: z.object({ name: z.string(), address: z.string() }).nullable().default(null),
  privacyContacts: z.array(z.object({ userId: z.string(), label: z.string() })).default([]),
})

/** Tài khoản đã ngừng thì không tính, dù chưa ai đổi tình trạng thành viên. */
const activeMember = { memberStatus: 'ACTIVE', status: { not: 'INACTIVE' } } satisfies Prisma.UserWhereInput

/**
 * GET /public/about — thông tin CLB và các ban ACTIVE theo thứ tự `order`, kèm số thành viên đang hoạt động.
 * termEndsAt KHÔNG trả ra ngoài (QĐ-6).
 */
export async function getAbout() {
  const [setting, departments, memberCount] = await Promise.all([
    db.siteSetting.findUnique({ where: { id: 'singleton' } }),
    db.department.findMany({
      where: { status: 'ACTIVE' },
      select: {
        id: true,
        name: true,
        code: true,
        description: true,
        fitFor: true,
        contactPoint: true,
        order: true,
        _count: { select: { users: { where: activeMember } } },
      },
      orderBy: [{ order: 'asc' }, { name: 'asc' }],
    }),
    db.user.count({ where: activeMember }),
  ])
  if (!setting) throw notFound('Tụi mình chưa viết phần giới thiệu, bạn quay lại sau nhé.')

  // Dữ liệu trong DB sai hình dạng là lỗi máy chủ (500), không phải lỗi người gọi (422).
  const info = aboutInfo.safeParse(setting.info)
  if (!info.success) throw new Error('site_settings.info sai định dạng', { cause: info.error })

  const { privacyContacts, ...profile } = info.data
  return {
    ...profile,
    privacyContacts: await publicContacts(privacyContacts),
    memberCount,
    departments: departments.map((d) => ({
      id: d.id,
      name: d.name,
      code: d.code,
      description: d.description ?? '',
      fitFor: d.fitFor ?? '',
      memberCount: d._count.users,
      contact: d.contactPoint ?? '',
      order: d.order,
    })),
  }
}

/** Cách liên hệ CLB, để thư ghi đúng địa chỉ nhận trả lời và link fanpage. Chưa nhập thông tin CLB thì `null`. */
export async function getClubContact() {
  const setting = await db.siteSetting.findUnique({ where: { id: 'singleton' }, select: { info: true } })
  const info = aboutInfo.pick({ contactEmail: true, fanpage: true }).safeParse(setting?.info)
  return info.success ? info.data : null
}

/** Người phụ trách dữ liệu cá nhân: chỉ kèm tên khi người đó còn đồng ý công khai tên, không thì web hiện vai. */
export async function publicContacts(contacts: { userId: string; label: string }[]) {
  if (contacts.length === 0) return []
  const ids = contacts.map((contact) => contact.userId)
  const [users, named] = await Promise.all([
    db.user.findMany({ where: { id: { in: ids }, memberStatus: { not: 'LEFT' }, status: { not: 'INACTIVE' } }, select: { id: true, fullName: true } }),
    consentedSubjects('PUBLIC_NAME', ids),
  ])
  return contacts.map(({ userId, label }) => ({
    label,
    name: (named.has(userId) && users.find((user) => user.id === userId)?.fullName) || null,
  }))
}
