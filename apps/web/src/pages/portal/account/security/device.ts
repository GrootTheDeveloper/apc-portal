// Thứ tự có nghĩa: Edge, Opera, Cốc Cốc đều tự khai thêm là Chrome, còn Chrome tự khai thêm là Safari.
const BROWSERS: readonly [RegExp, string][] = [
  [/Zalo/i, 'Zalo'],
  [/Edg(A|iOS)?\//, 'Edge'],
  [/OPR\//, 'Opera'],
  [/coc_coc_browser|CocCoc/i, 'Cốc Cốc'],
  [/SamsungBrowser\//, 'Samsung Internet'],
  [/Firefox\/|FxiOS\//, 'Firefox'],
  [/Chrome\/|CriOS\//, 'Chrome'],
  [/Safari\//, 'Safari'],
]
const SYSTEMS: readonly [RegExp, string, string][] = [
  [/iPhone/, 'iPhone', 'smartphone'],
  [/iPad/, 'iPad', 'tablet_mac'],
  [/Android/, 'Android', 'smartphone'],
  [/Windows/, 'Windows', 'computer'],
  [/Macintosh|Mac OS X/, 'Mac', 'laptop_mac'],
  [/CrOS/, 'Chromebook', 'laptop_chromebook'],
  [/Linux/, 'Linux', 'computer'],
]

/** "Chrome trên Windows", kèm icon của loại máy. Trình duyệt tự khai nên chỉ để người dùng nhận ra máy của mình. */
export function deviceOf(userAgent: string | null): { name: string; icon: string } {
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent ?? ''))?.[1]
  const [, system, icon = 'devices'] = SYSTEMS.find(([pattern]) => pattern.test(userAgent ?? '')) ?? []
  return { name: browser && system ? `${browser} trên ${system}` : (browser ?? system ?? 'Máy chưa rõ loại'), icon }
}
