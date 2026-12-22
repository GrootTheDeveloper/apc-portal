import { z } from 'zod'

import { db } from '../../db/client.js'
import { ContactHelp } from '../../db/generated/client.js'
import { forbidden } from '../../lib/errors.js'
import type { AuthUser } from '../auth/rbac.js'
import { hasActiveConsent, recordConsent, revokeConsent } from '../consent/service.js'
import { applyWebLevel, lockUser, webConsents } from '../privacy/consents.service.js'

const requiredText = (message: string, max: number) =>
  z.string({ error: message }).trim().min(1, message).max(max, `Bạn viết gọn trong ${max} ký tự giúp tụi mình nhé.`)

const answerSchema = z.discriminatedUnion('keep', [
  z.strictObject({ keep: z.literal(false) }),
  z.strictObject({
    keep: z.literal(true),
    helpWith: z.array(z.enum(ContactHelp)).transform((items) => [...new Set(items)]),
    contactEmail: z.string({ error: 'Bạn cho tụi mình xin email cá nhân nhé.' }).trim().toLowerCase().max(254, 'Email này dài quá 254 ký tự.').pipe(z.email('Email chưa đúng, ví dụ ten@gmail.com.')),
    currentJob: requiredText('Bạn kể một chút về việc đang làm nhé, đang tìm việc cũng được.', 120),
    currentCity: z.string().trim().max(80, 'Bạn viết gọn trong 80 ký tự giúp tụi mình nhé.').transform((value) => value || null),
    showOnWeb: z.boolean(),
  }),
])

const keepKey = (userId: string) => ({ subjectType: 'USER', subjectId: userId, purpose: 'CONTACT_KEEP' }) as const

function assertAlumni(user: AuthUser) {
  if (!user.alumni) throw forbidden('Trang này dành cho các bạn đã ra trường.')
}

/** Câu trả lời của chính mình; chưa trả lời lần nào thì `answeredAt` trống. */
export async function getAlumni(user: AuthUser) {
  assertAlumni(user)
  const [row, keep, web] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { id: user.id },
      select: { contactEmail: true, contact: { select: { answeredAt: true, helpWith: true, currentJob: true, currentCity: true } } },
    }),
    hasActiveConsent(keepKey(user.id)),
    webConsents(user.id),
  ])
  return {
    answeredAt: row.contact?.answeredAt ?? null,
    keep,
    helpWith: row.contact?.helpWith ?? [],
    contactEmail: row.contactEmail,
    currentJob: row.contact?.currentJob ?? null,
    currentCity: row.contact?.currentCity ?? null,
    showOnWeb: web.name,
  }
}

/** Lưu câu trả lời, sửa lại lúc nào cũng được. Không giữ liên lạc thì rút đồng ý và bỏ luôn những gì đã kể để giữ liên lạc. */
export async function saveAlumni(user: AuthUser, rawInput: unknown) {
  assertAlumni(user)
  const input = answerSchema.parse(rawInput)
  const { id } = user
  await db.$transaction(async (tx) => {
    await lockUser(tx, id)
    const now = new Date()
    const person = await tx.user.findUniqueOrThrow({
      where: { id },
      select: { fullName: true, cohort: true, major: true, contact: { select: { groups: true } } },
    })
    const fields = input.keep
      ? { helpWith: input.helpWith, currentJob: input.currentJob, currentCity: input.currentCity, doNotContactAt: null, answeredAt: now }
      : { helpWith: [], currentJob: null, currentCity: null, doNotContactAt: now, answeredAt: now }
    // Có tài khoản thì tên, email và số đọc từ User, nên không chép email sang Contact.
    await tx.contact.upsert({
      where: { userId: id },
      create: { userId: id, fullName: person.fullName, cohort: person.cohort, major: person.major, groups: ['ALUMNI'], ...fields },
      update: { ...fields, ...(person.contact?.groups.includes('ALUMNI') ? {} : { groups: { push: 'ALUMNI' as const } }) },
    })

    if (!input.keep) {
      await revokeConsent(tx, keepKey(id))
      return
    }
    await tx.user.update({ where: { id }, data: { contactEmail: input.contactEmail } })
    if (!(await tx.consentRecord.count({ where: { ...keepKey(id), targetType: null, revokedAt: null } }))) await recordConsent(tx, keepKey(id))
    // Chỉ đụng tới mức hiện trên web khi bạn ấy đổi ô này: đang cho xem cả hồ sơ thì giữ nguyên cả hồ sơ.
    const shown = (await tx.consentRecord.count({ where: { subjectType: 'USER', subjectId: id, purpose: 'PUBLIC_NAME', targetType: null, revokedAt: null } })) > 0
    if (shown !== input.showOnWeb) await applyWebLevel(tx, id, input.showOnWeb ? 'NAME_PHOTO' : 'OFF')
  })
  return getAlumni(user)
}
