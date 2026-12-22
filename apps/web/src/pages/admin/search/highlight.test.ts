import { describe, expect, it } from 'vitest'

import { highlight } from './highlight'

const hits = (text: string, query: string) => highlight(text, query).flatMap((part) => (part.hit ? [part.text] : []))

describe('tô từ khóa', () => {
  it('gõ không dấu vẫn tô đúng chữ có dấu', () => {
    expect(highlight('Họp chuẩn bị Hội xuân 2026', 'hoi xuan')).toEqual([
      { text: 'Họp chuẩn bị ', hit: false },
      { text: 'Hội xuân', hit: true },
      { text: ' 2026', hit: false },
    ])
    expect(hits('Đinh Ngọc Vy', 'dinh')).toEqual(['Đinh'])
  })

  it('không khớp cả cụm thì tô từng từ', () => {
    expect(hits('Xuân về, hội vui', 'hội  xuân')).toEqual(['Xuân', 'hội'])
  })

  it('không khớp thì giữ nguyên, chữ dấu rời vẫn khớp', () => {
    expect(highlight('Ban Truyền thông', 'python')).toEqual([{ text: 'Ban Truyền thông', hit: false }])
    expect(hits('Hội xuân'.normalize('NFD'), 'hội')).toEqual(['Hội'])
    expect(hits('Sự kiện', ' ')).toEqual([])
  })
})
