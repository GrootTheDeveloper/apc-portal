import { describe, expect, it } from 'vitest'

import { withoutPhotoInfo } from './media.js'

const segment = (marker: number, body: Buffer) => {
  const head = Buffer.from([0xff, marker, 0, 0])
  head.writeUInt16BE(body.length + 2, 2)
  return Buffer.concat([head, body])
}

/** Khối EXIF có chiều xoay 6 và một đoạn chữ đóng vai tọa độ nơi chụp. */
function exif(littleEndian: boolean) {
  const tiff = Buffer.alloc(40)
  const u16 = (value: number, at: number) => (littleEndian ? tiff.writeUInt16LE(value, at) : tiff.writeUInt16BE(value, at))
  const u32 = (value: number, at: number) => (littleEndian ? tiff.writeUInt32LE(value, at) : tiff.writeUInt32BE(value, at))
  tiff.write(littleEndian ? 'II' : 'MM', 0, 'latin1')
  u16(42, 2)
  u32(8, 4)
  u16(2, 8)
  u16(0x8825, 10) // GPS
  u16(4, 12)
  u32(1, 14)
  u32(34, 18)
  u16(0x0112, 22) // chiều xoay
  u16(3, 24)
  u32(1, 26)
  u16(6, 30)
  return segment(0xe1, Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff, Buffer.from('10.7626N-106.6602E')]))
}
const START = Buffer.from([0xff, 0xd8])
const TABLE = segment(0xdb, Buffer.alloc(65, 1))
const PIXELS = Buffer.concat([segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 3, 0xff, 0xd9])])

describe('withoutPhotoInfo', () => {
  it.each([true, false])('bỏ tọa độ và XMP khỏi ảnh JPEG, giữ chiều xoay và phần hình (II: %s)', (littleEndian) => {
    const xmp = segment(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x exif:GPSLatitude="10"/>'))
    const cleaned = withoutPhotoInfo(Buffer.concat([START, exif(littleEndian), xmp, TABLE, PIXELS]))
    expect(cleaned.includes('106.6602E')).toBe(false)
    expect(cleaned.includes('GPSLatitude')).toBe(false)
    // Khối còn lại chỉ có chiều xoay.
    expect(cleaned.includes(Buffer.from([0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, 6]))).toBe(true)
    expect(cleaned.subarray(-(TABLE.length + PIXELS.length)).equals(Buffer.concat([TABLE, PIXELS]))).toBe(true)
  })

  it('không có gì để bỏ, không phải JPEG hoặc tệp cụt thì trả nguyên', () => {
    for (const content of [Buffer.concat([START, TABLE, PIXELS]), Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), START, Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0xff, 0xff])]) {
      expect(withoutPhotoInfo(content).equals(content)).toBe(true)
    }
  })
})
