// Màu và linh vật của từng ban trên trang công khai. Class viết đủ chữ để Tailwind thấy.

export type DepartmentLook = {
  /** ô đặc màu mang tên ban */
  tile: string
  /** thẻ nhạt của người hoặc của ban */
  card: string
  /** chữ nhấn trên thẻ nhạt */
  accent: string
  icon: string
  image: string
  width: number
}

const LOOKS: readonly DepartmentLook[] = [
  { tile: 'bg-apc-blue text-paper', card: 'bg-apc-blue-pale', accent: 'text-[#0B4A94]', icon: 'code', image: 'song_code', width: 371 },
  { tile: 'bg-apc-red text-paper', card: 'bg-apc-red-pale', accent: 'text-apc-red-deep', icon: 'campaign', image: 'lua_loa', width: 388 },
  { tile: 'bg-apc-gold text-ink', card: 'bg-apc-gold-pale', accent: 'text-[#6B4700]', icon: 'event', image: 'nang_ve', width: 406 },
  { tile: 'bg-ink text-paper', card: 'bg-[#DFE6F0]', accent: 'text-[#2B4468]', icon: 'diversity_3', image: 'nhom_daptay', width: 515 },
]
const BY_CODE: Record<string, number> = { 'chuyen-mon': 0, 'truyen-thong': 1, 'su-kien': 2, 'nhan-su': 3 }

/** Bốn ban quen thuộc luôn giữ màu và linh vật của mình, ban khác lấy lần lượt theo thứ tự. */
export const departmentLook = (code: string | undefined, index = 3): DepartmentLook => LOOKS[BY_CODE[code ?? ''] ?? index % LOOKS.length]!
