import { describe, expect, it } from 'vitest'

import { centerCrop, maxZoom, MIN_CROP_WIDTH, moveCrop, outputSize, zoomCrop, zoomOf } from './crop'

const photo = { width: 4000, height: 3000 }

describe('khung cắt ảnh', () => {
  it('mở ra là khung lớn nhất đúng tỉ lệ, nằm giữa ảnh ngang lẫn ảnh dọc', () => {
    expect(centerCrop(photo, 2)).toEqual({ x: 0, y: 500, width: 4000, height: 2000 })
    expect(centerCrop({ width: 1000, height: 3000 }, 2)).toEqual({ x: 0, y: 1250, width: 1000, height: 500 })
    expect(centerCrop({ x: 100, y: 50, width: 400, height: 200 }, 1)).toEqual({ x: 200, y: 50, width: 200, height: 200 })
  })

  it('dời khung thì dừng ở mép ảnh', () => {
    const crop = zoomCrop(photo, centerCrop(photo, 2), 2)
    expect(moveCrop(photo, crop, 100, -50)).toMatchObject({ x: 1100, y: 950 })
    expect(moveCrop(photo, crop, 9999, 9999)).toMatchObject({ x: 2000, y: 2000 })
    expect(moveCrop(photo, crop, -9999, -9999)).toMatchObject({ x: 0, y: 0 })
  })

  it('phóng quanh điểm đang giữ, giữ đúng tỉ lệ', () => {
    const start = centerCrop(photo, 2)
    const middle = zoomCrop(photo, start, 2)
    expect(middle).toEqual({ x: 1000, y: 1000, width: 2000, height: 1000 })
    expect(zoomOf(photo, middle)).toBe(2)
    expect(zoomCrop(photo, start, 2, { x: 0, y: 0 })).toMatchObject({ x: 0, y: 500 })
  })

  it('thu lại ở sát mép thì khung vẫn nằm trong ảnh', () => {
    const corner = moveCrop(photo, zoomCrop(photo, centerCrop(photo, 2), 4), 9999, 9999)
    expect(zoomCrop(photo, corner, 1)).toEqual({ x: 0, y: 1000, width: 4000, height: 2000 })
  })

  it('không phóng tới mức vỡ ảnh, ảnh nhỏ thì giữ nguyên cỡ', () => {
    expect(maxZoom(photo, 2)).toBe(4)
    expect(maxZoom({ width: 1200, height: 800 }, 2)).toBe(1200 / MIN_CROP_WIDTH)
    const small = { width: 640, height: 400 }
    expect(maxZoom(small, 2)).toBe(1)
    expect(zoomCrop(small, centerCrop(small, 2), 3)).toEqual(centerCrop(small, 2))
  })

  it('xuất cạnh dài tối đa 1920 và không phóng to ảnh nhỏ', () => {
    expect(outputSize({ width: 4000, height: 2000 })).toEqual({ width: 1920, height: 960 })
    expect(outputSize({ width: 1000, height: 3000 })).toEqual({ width: 640, height: 1920 })
    expect(outputSize({ width: 640, height: 320 })).toEqual({ width: 640, height: 320 })
  })
})
