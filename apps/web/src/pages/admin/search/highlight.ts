export type Part = { text: string; hit: boolean }

/** Bỏ dấu từng chữ cái, nên độ dài giữ nguyên và vị trí khớp dùng lại được trên chữ gốc. */
const fold = (text: string) =>
  [...text]
    .map((char) => {
      const plain = char
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace('đ', 'd')
      return plain.length === char.length ? plain : char
    })
    .join('')

/** Tách `text` thành các đoạn để tô phần khớp từ khóa, có dấu hay không dấu đều được. Khớp cả cụm thì chỉ tô cụm. */
export function highlight(text: string, query: string): Part[] {
  // Chữ gõ kiểu dấu rời thì gộp lại trước, một chữ cái là một ký tự.
  const source = text.normalize('NFC')
  const folded = fold(source)
  const phrase = fold(query.normalize('NFC')).trim().replace(/\s+/g, ' ')
  if (!phrase) return [{ text: source, hit: false }]
  const words = folded.includes(phrase) ? [phrase] : phrase.split(' ').filter((word) => word.length > 1)

  const parts: Part[] = []
  let start = 0
  while (start < source.length) {
    const next = words
      .map((word) => ({ at: folded.indexOf(word, start), length: word.length }))
      .filter(({ at }) => at >= 0)
      .sort((a, b) => a.at - b.at || b.length - a.length)[0]
    if (!next) break
    if (next.at > start) parts.push({ text: source.slice(start, next.at), hit: false })
    parts.push({ text: source.slice(next.at, next.at + next.length), hit: true })
    start = next.at + next.length
  }
  if (start < source.length) parts.push({ text: source.slice(start), hit: false })
  return parts
}
