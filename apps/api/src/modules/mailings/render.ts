import { db } from '../../db/client.js'
import { givenName } from '../../lib/names.js'
import { emailLayout, type EmailLine, type RenderedEmail } from '../email/layout.js'
import { audienceSchema, describeAudience, findRecipients } from './audience.js'

/** Mục tự điền duy nhất: tên gọi của người nhận. */
export const NAME_TOKEN = '{Tên}'
const URL_PATTERN = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/

/** Một đoạn chữ, đường link trong đó bấm được. */
const linked = (paragraph: string): EmailLine => paragraph.split(URL_PATTERN).map((part, index) => (index % 2 ? { link: part } : part))

const compose = (subject: string, body: string, name: string, reason: string) =>
  emailLayout({
    subject: `[APC] ${subject.replaceAll(NAME_TOKEN, name)}`,
    paragraphs: [...body.replaceAll(NAME_TOKEN, name).trim().split(/\n{2,}/).map(linked), { small: reason }],
  })

/** Thư gửi một người. `null` khi người đó không còn trong nhóm: rút đơn, hủy chỗ hoặc rời CLB sau lúc bấm gửi. */
export async function renderMailing(id: string, recipient: string): Promise<RenderedEmail | null> {
  const mailing = await db.mailing.findUnique({ where: { id, status: 'SENT' }, select: { subject: true, body: true, audience: true } })
  const audience = audienceSchema.safeParse(mailing?.audience).data
  if (!mailing || !audience) return null
  const [[person], about] = await Promise.all([findRecipients(audience, recipient), describeAudience(audience)])
  return person && about ? compose(mailing.subject, mailing.body, givenName(person.name), about.reason) : null
}

/** Thư gửi thử cho chính người soạn, từ bản nháp vừa lưu. */
export async function renderMailingTest(id: string, recipient: string): Promise<RenderedEmail | null> {
  const [mailing, user] = await Promise.all([
    db.mailing.findUnique({ where: { id }, select: { subject: true, body: true, audience: true } }),
    db.user.findUnique({ where: { email: recipient }, select: { fullName: true } }),
  ])
  const audience = audienceSchema.safeParse(mailing?.audience).data
  const about = audience && (await describeAudience(audience))
  return mailing && user ? compose(mailing.subject, mailing.body, givenName(user.fullName), about?.reason ?? 'Đây là thư gửi thử.') : null
}
