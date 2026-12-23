/** Gắn `icons-ready` lên <html> khi phông biểu tượng đã về; mạng rớt rồi có lại thì lần tải sau vẫn bắt được. */
export function watchIconFont() {
  const check = () => {
    if (![...document.fonts].some((font) => font.family.includes('Material Symbols') && font.status === 'loaded')) return
    document.documentElement.classList.add('icons-ready')
    document.fonts.removeEventListener('loadingdone', check)
  }
  document.fonts.addEventListener('loadingdone', check)
  check()
}
