/** Bỏ dấu, chữ thường. */
export const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()

/** Trang cố định của web, kèm những chữ khách hay gõ để tìm tới. */
const PAGES = [
  { to: '/recruitment', title: 'Gia nhập APC', note: 'Các mốc của đợt tuyển, những ban nhận người và cách nộp đơn', icon: 'person_add', words: ['gia nhập', 'nộp đơn', 'tuyển thành viên', 'ứng tuyển', 'đăng ký thành viên', 'tham gia clb', 'vào clb', 'phỏng vấn'] },
  { to: '/lookup', title: 'Xem lại đơn, vé', note: 'Dùng mã và email để xem đơn, xem vé, rút đơn hoặc hủy chỗ', icon: 'confirmation_number', words: ['xem lại đơn', 'xem lại vé', 'tra cứu', 'mã đơn', 'kết quả đơn', 'rút đơn', 'hủy chỗ', 'hủy giữ chỗ'] },
  { to: '/contests', title: 'APC Contest', note: 'Cuộc thi lập trình của CLB: lịch thi, thể lệ, kết quả', icon: 'code', words: ['cuộc thi', 'contest', 'thi lập trình', 'thể lệ', 'bảng xếp hạng', 'kết quả thi'] },
  { to: '/certificates', title: 'Kiểm tra giấy xác nhận', note: 'Nhập mã in trên giấy để biết giấy có hợp lệ không', icon: 'verified', words: ['giấy xác nhận', 'giấy chứng nhận', 'giấy tham gia', 'chứng chỉ'] },
  { to: '/about', title: 'Giới thiệu APC', note: 'CLB làm gì, có những ban nào', icon: 'groups', words: ['giới thiệu', 'câu lạc bộ', 'apc là gì', 'gdsc', 'liên hệ'] },
].map((page) => ({ ...page, words: page.words.map(fold) }))

/** Trang khớp khi chữ gõ là đầu một từ trong cụm, hoặc chữ gõ chứa trọn một cụm: "tuyển", "nop don", "gia nhập APC". */
export function matchPages(query: string) {
  const typed = fold(query)
  return PAGES.filter(({ words }) => words.some((word) => ` ${word}`.includes(` ${typed}`) || ` ${typed} `.includes(` ${word} `)))
}
