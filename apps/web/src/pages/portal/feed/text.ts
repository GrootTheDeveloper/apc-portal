/** Tách bài thành tiêu đề và phần sau cho dải Quan trọng: dòng đầu, hoặc câu đầu khi bài viết liền một dòng. */
export function splitLead(body: string): { lead: string; rest: string } {
  const text = body.trim()
  const line = text.indexOf('\n')
  if (line > 0) return { lead: text.slice(0, line).trim(), rest: text.slice(line).trim() }
  const sentence = /^.{8,}?[.!?](?=\s+\S)/u.exec(text)?.[0]
  if (!sentence) return { lead: text, rest: '' }
  return { lead: sentence.replace(/\.$/, ''), rest: text.slice(sentence.length).trim() }
}

/** Tên API trả cho người không còn ở CLB. */
const LEFT_NAME = 'Thành viên đã rời CLB'

/** Tên gọi thân mật, hai chữ cuối: "Dương Thành Đạt" → "Thành Đạt". */
export const shortName = (fullName: string) => (fullName === LEFT_NAME ? fullName : fullName.trim().split(/\s+/).slice(-2).join(' '))

/** Tên ban trong câu, luôn có chữ "Ban": "Truyền thông" và "Ban Truyền thông" đều thành "Ban Truyền thông". */
export const departmentLabel = (name: string) => (/^ban\s/i.test(name) ? name : `Ban ${name}`)

/** "Hoài An, Hữu Phước và 3 bạn nữa" */
export function nameList(names: readonly string[], limit = 6): string {
  const shown = names.slice(0, limit).map(shortName).join(', ')
  return names.length > limit ? `${shown} và ${names.length - limit} bạn nữa` : shown
}
