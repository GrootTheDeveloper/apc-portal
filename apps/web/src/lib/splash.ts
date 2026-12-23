const LONGEST = 3000

/** Phần nằm sau thanh dưới của điện thoại thì không tính. */
const onScreen = (element: Element) => {
  const { top, bottom, width } = element.getBoundingClientRect()
  const bar = document.querySelector<HTMLElement>('[aria-label="Menu dưới"]')?.offsetHeight ?? 0
  return width > 0 && bottom > 0 && top < window.innerHeight - bar
}

/** Trang đã đủ để xem: có nội dung, hết chỗ đang tải, phông và ảnh trong màn hình đầu đã về. */
function ready(): boolean {
  if (!document.querySelector('#root h1, #root h2') || [...document.querySelectorAll('#root :is(.loading, .hold-paint)')].some(onScreen)) return false
  if ([...document.querySelectorAll<HTMLLinkElement>('link[rel=stylesheet]')].some((link) => !link.sheet) || document.fonts.status !== 'loaded') return false
  return [...document.images].every((image) => image.complete || !onScreen(image))
}

/** Gỡ màn phủ lúc mới mở web khi trang đã đủ. Mạng chậm quá thì vẫn gỡ, để người xem đọc trước phần đã có. */
export function liftSplash() {
  const splash = document.getElementById('splash')
  if (!splash) return
  const start = performance.now()
  const timer = setInterval(() => {
    if (!ready() && performance.now() - start < LONGEST) return
    clearInterval(timer)
    splash.classList.add('done')
    setTimeout(() => splash.remove(), 250)
  }, 60)
}
