import { describe, expect, it } from 'vitest'

import { contentOf, type SiteSectionInfo, toggle } from './types'

const sections: SiteSectionInfo[] = [
  { key: 'hero', title: 'Ảnh bìa', fields: [{ key: 'title', label: 'Tiêu đề', kind: 'line', max: 80 }] },
  { key: 'faq', title: 'Câu hỏi hay gặp', fields: [{ key: 'ask1', label: 'Câu hỏi 1', kind: 'line', max: 160, blank: true }] },
]
const defaults = { 'hero.title': 'Từ ý tưởng', 'faq.ask1': 'Câu gốc' }
const text = (typed: Record<string, string>) => contentOf(typed, [], sections, defaults).text

describe('nội dung gửi lên của trang sửa website', () => {
  it('chỉ giữ ô khác lời mặc định', () => {
    expect(text({ 'hero.title': ' Chào bạn ' })).toEqual({ 'hero.title': 'Chào bạn' })
    expect(text({ 'hero.title': 'Từ ý tưởng' })).toEqual({})
  })

  it('để trắng: ô thường về lời mặc định, ô được để trống thì ẩn đi', () => {
    expect(text({ 'hero.title': '  ', 'faq.ask1': '' })).toEqual({ 'faq.ask1': '' })
  })

  it('bỏ ô không còn trong trang', () => {
    expect(text({ 'hero.cu': 'x' })).toEqual({})
  })

  it('ẩn rồi hiện lại một mục', () => {
    expect(toggle([], 'news')).toEqual(['news'])
    expect(toggle(['news'], 'news')).toEqual([])
  })
})
