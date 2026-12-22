import { describe, expect, it } from 'vitest'

import { linkText, splitList } from './types'

describe('hồ sơ của tôi', () => {
  it('hiện link gọn, không có phần đầu và gạch cuối', () => {
    expect(linkText('https://www.behance.net/minhanh/')).toBe('behance.net/minhanh')
    expect(linkText('http://github.com/ten-cua-ban')).toBe('github.com/ten-cua-ban')
  })

  it('tách danh sách gõ tay, bỏ khoảng trắng và mục trống', () => {
    expect(splitList(' Figma, Dựng video,, \nReact ')).toEqual(['Figma', 'Dựng video', 'React'])
    expect(splitList(' ')).toEqual([])
  })
})
