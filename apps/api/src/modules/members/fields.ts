import { z } from 'zod'

// Các ô thông tin của một thành viên, dùng chung cho thêm một bạn, nhập nhiều bạn và sửa hồ sơ.

const required = (label: string) => z.string({ error: `${label} còn trống.` }).trim().min(1, { error: `${label} còn trống.`, abort: true })

/** Để trống thì lưu null; không gửi thì giữ nguyên. */
const optional = (label: string, max: number) =>
  z
    .string()
    .trim()
    .max(max, `${label} dài tối đa ${max} ký tự.`)
    .nullish()
    .transform((value) => (value === undefined ? undefined : value || null))

/** Số di động viết liền 10 số. Excel hay bỏ mất số 0 đầu nên tự thêm lại. */
export function cleanPhone(value: string) {
  const digits = value.replace(/\D/g, '').replace(/^84(?=\d{9}$)/, '0')
  return /^[1-9]\d{8}$/.test(digits) ? `0${digits}` : digits
}

export const memberFields = {
  fullName: required('Họ và tên').min(2, 'Họ và tên cần ít nhất 2 ký tự.').max(120, 'Họ và tên dài tối đa 120 ký tự.'),
  email: required('Email').max(200, 'Email dài tối đa 200 ký tự.').toLowerCase().pipe(z.email('Email chưa đúng, ví dụ ten@gmail.com.')),
  studentId: required('MSSV')
    .min(4, 'MSSV cần ít nhất 4 ký tự.')
    .max(20, 'MSSV dài tối đa 20 ký tự.')
    .regex(/^[A-Za-z0-9-]+$/, 'MSSV chỉ gồm chữ cái, chữ số và gạch ngang.')
    .toUpperCase(),
  className: required('Lớp').max(30, 'Lớp dài tối đa 30 ký tự.'),
  cohort: optional('Khóa', 40),
  faculty: optional('Khoa', 120),
  major: optional('Ngành', 120),
  phoneNumber: z
    .string()
    .trim()
    .refine((value) => value === '' || /^0\d{9}$/.test(cleanPhone(value)), 'Số Zalo cần đủ 10 số, bắt đầu bằng 0.')
    .nullish()
    .transform((value) => (value === undefined ? undefined : value ? cleanPhone(value) : null)),
}
