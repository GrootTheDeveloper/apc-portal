import { describe, expect, it } from 'vitest'

import { uploadedImage } from './image'

describe('uploadedImage', () => {
  it('ảnh tải lên có đủ ba cỡ để trình duyệt chọn', () => {
    expect(uploadedImage('/api/public/files/abc', '320px')).toEqual({
      src: '/api/public/files/abc?w=960',
      srcSet: '/api/public/files/abc?w=480 480w, /api/public/files/abc?w=960 960w, /api/public/files/abc?w=1600 1600w',
      sizes: '320px',
    })
  })

  it('ảnh có sẵn của web và ảnh xem trước giữ nguyên', () => {
    expect(uploadedImage('/assets/home/photos/workshop.jpg', '320px')).toEqual({ src: '/assets/home/photos/workshop.jpg' })
    expect(uploadedImage('blob:http://localhost/1', '320px')).toEqual({ src: 'blob:http://localhost/1' })
  })
})
