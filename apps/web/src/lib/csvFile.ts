/** Đọc tệp CSV người dùng chọn. Tệp chưa đúng dạng thì ném Error kèm câu để hiện. */
export async function readCsvFile(file: File): Promise<string> {
  if (/\.xlsx?$/i.test(file.name)) throw new Error('Tụi mình chưa đọc được tệp Excel gốc. Bạn mở tệp, lưu lại với kiểu CSV UTF-8 rồi thử lại nhé.')
  if (file.size > 1_000_000) throw new Error('Tệp này lớn quá. Bạn chia ra nhập vài lần giúp nhé.')
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch {
    throw new Error('Tệp này chưa ở dạng UTF-8 nên chữ có dấu bị sai. Bạn lưu lại với kiểu CSV UTF-8 giúp nhé.')
  }
}
