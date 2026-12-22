export const ZALO_RULE = 'Số Zalo gồm 10 chữ số, bắt đầu bằng số 0. Bạn xem lại giúp tụi mình nhé. Bạn xem lại giúp tụi mình nhé.'

/** Số lưu gọn: "0900 000 112" và "+84 900 000 112" đều thành "0900000112". */
export const plainPhone = (value: string) => value.replace(/[\s.()-]/g, '').replace(/^\+?84/, '0')
export const isZaloPhone = (value: string) => /^0\d{9}$/.test(value)
