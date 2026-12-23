/** Gắn `icons-ready` lên <html> khi phông biểu tượng đã về, kể cả lần tải sau khi rớt mạng. Hỏi lại đều vì Safari không báo `loadingdone`. */
export function watchIconFont() {
  const check = () => {
    if (![...document.fonts].some((font) => font.family.includes('Material Symbols') && font.status === 'loaded')) return
    clearInterval(timer)
    document.documentElement.classList.add('icons-ready')
  }
  const timer = setInterval(check, 50)
  check()
}
