/** Dời một món lên (-1) hoặc xuống (1), quá đầu quá cuối thì giữ nguyên. */
export function moveItem<T extends { id: string }>(items: readonly T[], id: string, by: -1 | 1): T[] {
  const from = items.findIndex((item) => item.id === id)
  const to = from + by
  if (from < 0 || to < 0 || to >= items.length) return [...items]
  const next = [...items]
  next.splice(to, 0, ...next.splice(from, 1))
  return next
}
