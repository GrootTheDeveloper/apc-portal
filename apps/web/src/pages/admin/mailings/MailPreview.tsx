import type { Audience, AudienceOptions } from './types'

// Khớp cách API dựng thư (mailings/render.ts).
const URL_PATTERN = /(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/

function reasonLine(audience: Audience | null, options: AudienceOptions | undefined) {
  if (audience?.kind === 'APPLICANTS') {
    const title = options?.rounds.find(({ id }) => id === audience.roundId)?.title ?? 'đợt tuyển này'
    return `Bạn nhận thư này vì đã nộp đơn ở ${title} của CLB APC.`
  }
  if (audience?.kind === 'EVENT') {
    const title = options?.events.find(({ id }) => id === audience.eventId)?.title ?? 'sự kiện này'
    return `Bạn nhận thư này vì đã giữ chỗ ở ${title} của CLB APC.`
  }
  return 'Bạn nhận thư này vì là thành viên CLB APC.'
}

/** Thư như người nhận thấy, điền tên mẫu "Nhi". */
export function MailPreview({ subject, body, audience, options }: { subject: string; body: string; audience: Audience | null; options: AudienceOptions | undefined }) {
  const fill = (text: string) => text.replaceAll('{Tên}', 'Nhi')
  const paragraphs = fill(body).trim().split(/\n{2,}/).filter(Boolean)
  return (
    <div className="message-preview">
      <header>
        <b className="block">[APC] {fill(subject) || <span className="text-muted">Chưa có tiêu đề</span>}</b>
        <span className="text-[14px] text-muted">CLB Lập trình Ứng dụng APC</span>
      </header>
      <div>
        {paragraphs.length === 0 && <p className="text-muted">Nội dung bạn gõ sẽ hiện ở đây.</p>}
        {paragraphs.map((paragraph, index) => (
          <p key={index} className="whitespace-pre-line">
            {paragraph.split(URL_PATTERN).map((part, at) =>
              at % 2 ? (
                <a key={at} href={part} target="_blank" rel="noreferrer" className="text-apc-blue underline">{part}</a>
              ) : (
                part
              ),
            )}
          </p>
        ))}
        <p className="text-[13px] text-muted">{reasonLine(audience, options)}</p>
      </div>
    </div>
  )
}
