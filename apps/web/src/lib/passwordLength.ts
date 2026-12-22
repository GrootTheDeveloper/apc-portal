/** Khớp PASSWORD_MIN của API (password-policy.ts). */
export const PASSWORD_MIN = 15

/** Đếm theo ký tự sau khi chuẩn hóa để chữ có dấu không bị tính thành hai. */
export function passwordLength(value: string): { enough: boolean; text: string } {
  const length = [...value.normalize('NFC')].length
  const enough = length >= PASSWORD_MIN
  const text = length === 0 ? 'Bạn nhập thử một câu nhé' : enough ? `Đủ dài rồi, ${length} ký tự` : `Được ${length} ký tự, bạn thêm ${PASSWORD_MIN - length} ký tự nữa nhé`
  return { enough, text }
}
