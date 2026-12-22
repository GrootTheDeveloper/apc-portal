// Linh vật đứng thay người chưa có ảnh: theo thứ tự trong hàng, hoặc theo tên để một người luôn gặp cùng một linh vật.
const MASCOTS = [
  { file: 'nang_comat', width: 318, height: 420 },
  { file: 'lua_viec', width: 276, height: 320 },
  { file: 'song_ok', width: 387, height: 420 },
  { file: 'lua_cup', width: 354, height: 420 },
  { file: 'nang_ngu', width: 277, height: 320 },
  { file: 'song_vay', width: 316, height: 420 },
  { file: 'nang_laptop', width: 206, height: 320 },
  { file: 'song_tim', width: 288, height: 320 },
  { file: 'nang_thu', width: 293, height: 420 },
  { file: 'song_vay_b', width: 267, height: 312 },
  { file: 'nang_gio', width: 294, height: 320 },
]

export const mascotOf = (seed: number | string) => {
  const index = typeof seed === 'number' ? seed : [...seed].reduce((sum, char) => sum + char.charCodeAt(0), 0)
  return MASCOTS[index % MASCOTS.length]!
}
