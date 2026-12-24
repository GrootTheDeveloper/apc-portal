import { describe, expect, it } from 'vitest'

import { uploadedImage } from './image'

describe('uploadedImage', () => {
  it('ảnh tải lên có đủ các cỡ để trình duyệt chọn', () => {
    expect(uploadedImage('/api/public/files/abc', '320px')).toEqual({
      src: '/api/public/files/abc?w=960',
      srcSet: '/api/public/files/abc?w=160 160w, /api/public/files/abc?w=480 480w, /api/public/files/abc?w=960 960w, /api/public/files/abc?w=1200 1200w, /api/public/files/abc?w=1600 1600w',
      sizes: '320px',
    })
    expect(uploadedImage('/api/portal/feed/p1/image?v=abc', '320px').src).toBe('/api/portal/feed/p1/image?v=abc&w=960')
  })

  it('ảnh có sẵn của trang chủ có ba cỡ WebP, bản nào cũng có tệp', () => {
    expect(uploadedImage('/assets/home/photos/hero.jpg', '100vw')).toEqual({
      src: '/assets/home/photos/hero.jpg',
      srcSet: '/assets/home/photos/hero-320.webp 320w, /assets/home/photos/hero-800.webp 800w, /assets/home/photos/hero.webp 1920w',
      sizes: '100vw',
    })
    const files = Object.keys(import.meta.glob('../../public/assets/home/photos/*')).map((path) => path.split('/').pop()!)
    for (const name of files.filter((file) => file.endsWith('.jpg'))) {
      const { srcSet = '' } = uploadedImage(`/assets/home/photos/${name}`, '100vw')
      expect(srcSet.split(', ').filter((part) => files.includes(part.split(' ')[0]!.split('/').pop()!))).toHaveLength(3)
    }
  })

  it('linh vật và ảnh xem trước giữ nguyên', () => {
    expect(uploadedImage('/assets/mascot/lua_cup.webp', '320px')).toEqual({ src: '/assets/mascot/lua_cup.webp' })
    expect(uploadedImage('blob:http://localhost/1', '320px')).toEqual({ src: 'blob:http://localhost/1' })
  })
})
