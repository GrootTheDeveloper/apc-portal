// iPhone 7 trở về trước dừng ở iOS 15, thiếu các hàm dưới đây; `URL.canParse` thì iOS 17 mới có. Không có `AbortSignal.timeout` thì mọi lần gọi máy chủ đều hỏng.
function add(target: object, name: string, value: unknown) {
  if (!(name in target)) Object.defineProperty(target, name, { value, configurable: true, writable: true })
}

add(AbortSignal, 'timeout', (ms: number) => {
  const controller = new AbortController()
  setTimeout(() => controller.abort(), ms)
  return controller.signal
})
add(URL, 'canParse', (text: string) => {
  try {
    return !!new URL(text)
  } catch {
    return false
  }
})
add(Array.prototype, 'toSorted', function (this: unknown[], compare?: (a: unknown, b: unknown) => number) {
  return [...this].sort(compare)
})
add(Array.prototype, 'toReversed', function (this: unknown[]) {
  return [...this].reverse()
})

/**
 * iOS 16 trở về trước chưa có popover: danh sách của nút ba chấm sẽ nằm mở sẵn trên màn. Thuộc tính `data-open` thay cho
 * trạng thái mở (index.css ẩn phần còn lại); chạm nút thì mở, chạm ra ngoài thì đóng. Không nằm được trên hộp thoại.
 */
function addPopover() {
  const isOpen = (element: HTMLElement) => 'open' in element.dataset
  function set(element: HTMLElement, open: boolean) {
    if (isOpen(element) === open) return
    const detail = { newState: open ? 'open' : 'closed' }
    element.dispatchEvent(Object.assign(new Event('beforetoggle'), detail))
    element.toggleAttribute('data-open', open)
    element.dispatchEvent(Object.assign(new Event('toggle'), detail))
  }
  add(HTMLElement.prototype, 'showPopover', function (this: HTMLElement) {
    set(this, true)
  })
  add(HTMLElement.prototype, 'hidePopover', function (this: HTMLElement) {
    set(this, false)
  })
  document.documentElement.classList.add('no-popover')
  document.addEventListener('click', (event) => {
    const target = event.target as Element
    const own = document.getElementById(target.closest('[popovertarget]')?.getAttribute('popovertarget') ?? '')
    for (const element of document.querySelectorAll<HTMLElement>('[popover="auto"][data-open]')) if (element !== own && !element.contains(target)) set(element, false)
    if (own) set(own, !isOpen(own))
  })
}
if (!('showPopover' in HTMLElement.prototype)) addPopover()
