import { loadConfig } from '../../config.js'

/** `zalo`: lời nhắn chép sang Zalo khi thư không tới, chỉ mẫu sửa được mới có. */
export type RenderedEmail = { subject: string; text: string; html: string; zalo?: string }

export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`)

// Đọc cấu hình đúng một lần khi nạp module (server.ts đã nạp .env trước khi import app).
export const WEB_BASE_URL = loadConfig().WEB_URL.replace(/\/+$/, '')

type Inline = string | { bold: string } | { link: string } | { small: string }
/** Một đoạn: chữ thường xen chữ đậm; xuống dòng giữ nguyên, chữ nào cũng tự được thoát ký tự. */
export type EmailLine = Inline | Inline[]
/** Tệp trong `assets/email/`, cùng tên với hình trong `assets/mascot/` mà bản xem trước ở quản trị dùng. */
export type EmailImage = 'nang_thu' | 'nang_ve' | 'nang_gio' | 'song_ok' | 'lua_the' | 'song_omvai' | 'song_vay' | 'vat_cuocthi'
export type EmailAction = { label: string; url: string; kind?: 'primary' | 'zalo' | 'outline' | 'link' }
type EmailContent = {
  subject: string
  paragraphs: EmailLine[]
  actions?: EmailAction[]
  /** chỉ để trang trí: thư vẫn đủ ý khi hình bị chặn */
  image?: EmailImage
}

const BUTTON = 'display:inline-block;padding:12px 18px;border-radius:9px;font-weight:bold;text-decoration:none;'
const ACTION_STYLES = {
  primary: `${BUTTON}background:#C23B22;color:#FFFFFF`,
  zalo: `${BUTTON}background:#1568C9;color:#FFFFFF`,
  outline: `${BUTTON}background:#FFFFFF;color:#081F3D;border:1px solid #9FB0C6`,
  link: 'display:inline-block;padding:12px 6px;font-weight:bold;color:#1568C9',
} as const

const plain = (part: Inline) => (typeof part === 'string' ? part : 'bold' in part ? part.bold : 'link' in part ? part.link : part.small)
function inlineHtml(part: Inline) {
  if (typeof part === 'string') return escapeHtml(part).replaceAll('\n', '<br>')
  if ('bold' in part) return `<strong>${escapeHtml(part.bold)}</strong>`
  if ('link' in part) return `<a href="${escapeHtml(part.link)}" style="color:#1568C9;font-weight:bold">${escapeHtml(part.link)}</a>`
  return `<span style="font-size:14px;color:#4B5B73">${escapeHtml(part.small)}</span>`
}

/** Khung chung của mọi thư: một cột chữ kèm nút, một hình nhỏ bên phải, và bản chữ thuần cùng nội dung. */
export function emailLayout({ subject, paragraphs, actions = [], image }: EmailContent): RenderedEmail {
  const lines = paragraphs.map((line) => (Array.isArray(line) ? line : [line]))
  const text = [
    ...lines.map((line) => line.map(plain).join('')),
    ...actions.map((action) => `${action.label}: ${action.url}`),
  ].join('\n\n')
  const body = lines
    .map((line) => `<p style="margin:0 0 14px">${line.map(inlineHtml).join('')}</p>`)
    .join('\n')
  const buttons = actions.map(({ label, url, kind = 'primary' }) => `<a href="${escapeHtml(url)}" style="${ACTION_STYLES[kind]}">${escapeHtml(label)}</a>`).join(' ')
  // Hình trôi bên phải để trên điện thoại chữ chảy xuống dưới hình, không bị ép thành cột hẹp.
  const picture = image ? `<img src="${WEB_BASE_URL}/assets/email/${image}.png" alt="" align="right" height="104" style="float:right;height:104px;width:auto;margin:0 0 8px 14px;border:0">\n` : ''
  const html = `<!doctype html>
<html lang="vi">
<body style="margin:0;padding:0;background:#F3F6FA">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F3F6FA"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:580px;background:#FFFFFF;border:1px solid #D5DDE8;border-radius:16px;font-family:Nunito,'Segoe UI',Arial,sans-serif;font-size:16px;line-height:1.5;color:#081F3D"><tr>
<td valign="top" style="padding:22px 20px">
${picture}${body}
${buttons && `<div style="clear:both">${buttons}</div>`}
</td>
</tr></table>
</td></tr></table>
</body>
</html>`
  return { subject, text, html }
}
