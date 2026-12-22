// Dự án: tình trạng, ảnh, câu chữ dùng chung cho web, khu thành viên và quản trị.

export type ProjectStage = 'BUILDING' | 'COMING_SOON' | 'RUNNING' | 'DONE'

type StageLook = {
  label: string
  /** nhãn nhạt trong danh sách quản trị */
  tag: string
  /** nhãn đậm cạnh tên ở đầu trang quản trị */
  solid: string
  /** nhãn trên ảnh ở trang cho khách */
  chip: string
  /** nền và linh vật khi dự án chưa có ảnh */
  field: string
  mascot: { file: string; width: number; height: number }
}

export const STAGES: Record<ProjectStage, StageLook> = {
  RUNNING: { label: 'Đang chạy', tag: 'bg-apc-blue-pale text-[#0B4A94]', solid: 'bg-apc-blue text-paper', chip: 'bg-apc-gold text-ink', field: 'bg-apc-gold', mascot: { file: 'song_code', width: 371, height: 380 } },
  COMING_SOON: { label: 'Sắp mở', tag: 'bg-apc-gold-pale text-[#6B4700]', solid: 'bg-apc-gold text-ink', chip: 'bg-apc-blue text-paper', field: 'bg-ink', mascot: { file: 'nang_thu', width: 293, height: 420 } },
  BUILDING: { label: 'Đang làm', tag: 'bg-apc-red-pale text-apc-red-deep', solid: 'bg-apc-red text-paper', chip: 'bg-paper text-[#0B4A94]', field: 'bg-apc-blue', mascot: { file: 'lua_bongthoai', width: 592, height: 640 } },
  DONE: { label: 'Đã xong', tag: 'bg-soft text-muted', solid: 'bg-ink text-paper', chip: 'bg-ink text-paper', field: 'bg-apc-red', mascot: { file: 'nang_tenlua', width: 557, height: 640 } },
}

export type ProjectFeature = { title: string; text: string }

/** `thumbnailUrl` của dự án là mã tệp, không phải đường dẫn. */
export const projectImage = (fileId: string | null) => (fileId ? `/api/public/files/${fileId}` : null)

const COUNTS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín', 'mười']
/** 9 → "chín"; quá mười thì giữ số. */
export const countWord = (count: number) => COUNTS[count] ?? String(count)
/** 1 → "nhất", 4 → "tư", 10 → "mười"; quá mười thì giữ số. */
export const ordinalWord = (count: number) => (count === 1 ? 'nhất' : count === 4 ? 'tư' : countWord(count))

export const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)
