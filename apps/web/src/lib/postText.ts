// Nội dung bài viết là chữ thường kèm vài ký hiệu, giống nhau ở trang tin, thông báo nội bộ và trang soạn:
//   **đậm**  *nghiêng*  [chữ](https://…)      trong dòng
//   ## tiêu đề   - gạch đầu dòng   1. đánh số   > trích dẫn   ![chú thích](mã tệp)      cả dòng
// Tệp này chỉ đọc và sửa chữ; <PostContent> dựng ra phần tử React, không chỗ nào chèn HTML từ nội dung.

import { safeHttpUrl } from './content'

export type Inline = string | { mark: 'bold' | 'italic'; children: Inline[] } | { href: string; children: Inline[] }
export type PostBlock =
  | { type: 'heading' | 'text' | 'quote'; children: Inline[] }
  | { type: 'bullets'; items: Inline[][] }
  | { type: 'numbers'; start: number; items: Inline[][] }
  /** danh sách số mà mục nào cũng mở đầu bằng một câu in đậm: mỗi mục thành một thẻ màu */
  | { type: 'steps'; items: { title: Inline[]; text: Inline[] }[] }
  | { type: 'image'; fileId: string; caption: string }

const INLINE = /\*\*(\S|\S.*?\S)\*\*(?!\*)|\*([^\s*]|[^\s*].*?[^\s*])\*(?!\*)|\[([^\]\n]+)\]\(([^\s)]+)\)/g
const IMAGE = /^!\[([^\]]*)\]\(([\w-]+)\)$/
const LINE_START = /^(?:#{1,6} |[-*] |\d+\. |> )/

export function parseInline(text: string): Inline[] {
  const result: Inline[] = []
  let last = 0
  for (const match of text.matchAll(INLINE)) {
    const [whole, bold, italic, label, url] = match
    const href = safeHttpUrl(url)
    // Link lạ (javascript:, đường dẫn thiếu https) thì giữ nguyên chữ người viết gõ.
    if (label !== undefined && !href) continue
    if (match.index > last) result.push(text.slice(last, match.index))
    if (href) result.push({ href, children: parseInline(label!) })
    else result.push({ mark: bold === undefined ? 'italic' : 'bold', children: parseInline(bold ?? italic!) })
    last = match.index + whole.length
  }
  if (last < text.length) result.push(text.slice(last))
  return result
}

export function parsePost(content: string): PostBlock[] {
  const lines = content.split(/\r?\n/).map((line) => line.trimEnd())
  const blocks: PostBlock[] = []
  /** Gom các dòng liền nhau cùng kiểu, bỏ ký hiệu đầu dòng. */
  const take = (from: number, pattern: RegExp) => {
    let to = from
    while (to < lines.length && pattern.test(lines[to]!)) to += 1
    return lines.slice(from, to).map((line) => line.replace(pattern, ''))
  }
  for (let index = 0; index < lines.length; ) {
    const line = lines[index]!
    const image = IMAGE.exec(line)
    let used = 1
    if (image) {
      blocks.push({ type: 'image', caption: image[1]!, fileId: image[2]! })
    } else if (/^#{1,6} /.test(line)) {
      blocks.push({ type: 'heading', children: parseInline(line.replace(/^#+ +/, '')) })
    } else if (/^[-*] /.test(line)) {
      const items = take(index, /^[-*] +/)
      used = items.length
      blocks.push({ type: 'bullets', items: items.map(parseInline) })
    } else if (/^\d+\. /.test(line)) {
      const items = take(index, /^\d+\. +/)
      used = items.length
      const steps = items.map((item) => /^\*\*(\S.*?)\*\*\s+(\S.*)$/.exec(item))
      blocks.push(
        steps.every((step) => step !== null)
          ? { type: 'steps', items: steps.map((step) => ({ title: parseInline(step[1]!), text: parseInline(step[2]!) })) }
          : { type: 'numbers', start: Number.parseInt(line, 10), items: items.map(parseInline) },
      )
    } else if (/^> ?/.test(line)) {
      const quoted = take(index, /^> ?/)
      used = quoted.length
      blocks.push({ type: 'quote', children: parseInline(quoted.join('\n')) })
    } else if (line) {
      const text = take(index, /^(?!$|#{1,6} |[-*] |\d+\. |> ?|!\[[^\]]*\]\([\w-]+\)$)/)
      used = text.length
      blocks.push({ type: 'text', children: parseInline(text.join('\n')) })
    }
    index += used
  }
  return blocks
}

// ─── Trang soạn: chữ và ảnh tách riêng ───────────────────────────────────────

export type PostParts = { /** luôn nhiều hơn `images` một đoạn: trước, giữa và sau các ảnh */ texts: string[]; images: { fileId: string; caption: string }[] }

export function splitPost(content: string): PostParts {
  const texts: string[][] = [[]]
  const images: PostParts['images'] = []
  for (const line of content.split(/\r?\n/)) {
    const image = IMAGE.exec(line.trimEnd())
    if (image) {
      images.push({ caption: image[1]!, fileId: image[2]! })
      texts.push([])
    } else texts.at(-1)!.push(line)
  }
  return { texts: texts.map((lines) => lines.join('\n').replace(/^\n+|\n+$/g, '')), images }
}

export function joinPost({ texts, images }: PostParts): string {
  return texts
    .flatMap((text, index) => {
      const image = images[index]
      // Dấu ] hay xuống dòng trong chú thích sẽ làm hỏng ký hiệu ảnh.
      return [text.trim(), image ? `![${image.caption.replace(/[[\]\s]+/g, ' ').trim()}](${image.fileId})` : '']
    })
    .filter(Boolean)
    .join('\n\n')
}

// ─── Trang soạn: các nút định dạng ───────────────────────────────────────────

/** Thay `text` từ `from` tới `to` bằng `insert`, rồi bôi đen `select`. */
export type TextEdit = { from: number; to: number; insert: string; select: [number, number] }
type Mark = '**' | '*'

/** Cụm đậm hoặc nghiêng đang bao lấy vùng chọn. */
function markAround(text: string, start: number, end: number, mark: Mark, offset = 0): { from: number; to: number } | null {
  for (const match of text.matchAll(INLINE)) {
    const from = offset + match.index
    const to = from + match[0].length
    // Con trỏ đứng ngay mép ngoài thì chưa nằm trong cụm.
    if (start === end ? start <= from || start >= to : start < from || end > to) continue
    const found = match[1] !== undefined ? '**' : match[2] !== undefined ? '*' : undefined
    if (found === mark) return { from, to }
    return markAround(match[1] ?? match[2] ?? match[3]!, start, end, mark, from + (found?.length ?? 1))
  }
  return null
}

export const hasMark = (text: string, start: number, end: number, mark: Mark) => markAround(text, start, end, mark) !== null

/** Bật hoặc tắt đậm, nghiêng cho vùng chọn; chưa chọn gì thì đặt con trỏ vào giữa cặp dấu. */
export function toggleMark(text: string, start: number, end: number, mark: Mark): TextEdit {
  const around = markAround(text, start, end, mark)
  if (around) {
    const inner = text.slice(around.from + mark.length, around.to - mark.length)
    return { ...around, insert: inner, select: [around.from, around.from + inner.length] }
  }
  if (start === end) return { from: start, to: end, insert: mark + mark, select: [start + mark.length, start + mark.length] }
  // Từng dòng một, chừa ký hiệu đầu dòng và khoảng trắng hai bên, không thì dấu mất tác dụng.
  const insert = text
    .slice(start, end)
    .split('\n')
    .map((line) => line.replace(/^(\s*(?:#{1,6} |[-*] |\d+\. |> )?)(\S|\S.*\S)(\s*)$/, `$1${mark}$2${mark}$3`))
    .join('\n')
  return { from: start, to: end, insert, select: [start, start + insert.length] }
}

/** Bật hoặc tắt kiểu của cả dòng (tiêu đề, gạch đầu dòng, trích dẫn) cho mọi dòng có trong vùng chọn. */
export function toggleLines(text: string, start: number, end: number, prefix: '## ' | '- ' | '> '): TextEdit {
  const from = text.lastIndexOf('\n', start - 1) + 1
  const lineEnd = text.indexOf('\n', end)
  const to = lineEnd === -1 ? text.length : lineEnd
  const lines = text.slice(from, to).split('\n')
  const filled = lines.filter((line) => line.trim())
  const on = filled.length > 0 && filled.every((line) => line.startsWith(prefix))
  const insert = lines.map((line) => (line.trim() || lines.length === 1 ? (on ? '' : prefix) + line.replace(LINE_START, '') : line)).join('\n')
  const caret = from + insert.length
  return { from, to, insert, select: start === end ? [caret, caret] : [from, caret] }
}

/** Biến vùng chọn thành link và bôi đen chỗ còn phải điền. */
export function insertLink(text: string, start: number, end: number): TextEdit {
  const chosen = text.slice(start, end)
  if (safeHttpUrl(chosen)) return { from: start, to: end, insert: `[](${chosen})`, select: [start + 1, start + 1] }
  const label = chosen || 'chữ của link'
  const url = start + label.length + 3
  return { from: start, to: end, insert: `[${label}](https://)`, select: [url, url + 'https://'.length] }
}

const plain = (nodes: readonly Inline[]): string => nodes.map((node) => (typeof node === 'string' ? node : plain(node.children))).join('')
/** Chữ của các tiêu đề trong bài, đúng thứ tự. */
export const postHeadings = (content: string) => parsePost(content).flatMap((block) => (block.type === 'heading' ? [plain(block.children)] : []))
export const headingId = (index: number) => `muc-${index + 1}`
