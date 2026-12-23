/// <reference lib="dom" />
import type { Page } from '@playwright/test'

/**
 * Soát trang đang mở ở bề rộng hiện tại, trả về từng chỗ chưa đạt. Hộp thoại đang mở thì chỉ soát trong hộp, vì trang nền
 * lúc đó không bấm được. Vùng chạm và cỡ chữ ô nhập chỉ xét khi `phone`.
 */
export function auditPage(page: Page, phone: boolean): Promise<string[]> {
  return page.evaluate((phone) => {
    const found = new Set<string>()
    const root = [...document.querySelectorAll<HTMLElement>('dialog:modal')].at(-1) ?? document.body
    const shown = (element: Element) => element.checkVisibility({ opacityProperty: true, visibilityProperty: true })
    const label = (element: Element) => {
      const text = (element.getAttribute('aria-label') ?? element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
      return `<${element.tagName.toLowerCase()} class="${String(element.getAttribute('class') ?? '').slice(0, 70)}"> "${text}"`
    }

    if (document.documentElement.scrollWidth > window.innerWidth) {
      const wide = [...root.querySelectorAll<HTMLElement>('*')].find((element) => element.getBoundingClientRect().right > window.innerWidth + 1 && shown(element))
      found.add(`tràn ngang ${document.documentElement.scrollWidth - window.innerWidth}px${wide ? `: ${label(wide)}` : ''}`)
    }
    if (!document.title.trim()) found.add('trang không có tên')
    for (const pill of root.querySelectorAll('.pill')) if (shown(pill) && (pill.scrollWidth > pill.clientWidth + 1 || pill.clientHeight > 60)) found.add(`viên lọc bị bóp chữ: ${label(pill)}`)
    // Icon thiếu tên trong `icon_names` thì hiện nguyên chữ, dài hơn ô một chữ của nó.
    if (document.fonts.check('24px "Material Symbols Outlined"')) {
      for (const icon of root.querySelectorAll('.material-symbols-outlined')) if (shown(icon) && icon.scrollWidth > icon.clientWidth + 2) found.add(`icon chưa có trong phông: ${icon.textContent}`)
    }

    // Tên đọc được của nút và ô nhập
    const readable = (node: Node): string => {
      if (node instanceof Text) return node.data
      if (!(node instanceof Element) || node.getAttribute('aria-hidden') === 'true') return ''
      if (getComputedStyle(node).display === 'none' || getComputedStyle(node).visibility === 'hidden') return ''
      const own = node.getAttribute('aria-label') ?? (node instanceof HTMLImageElement ? node.alt : null)
      return own ?? [...node.childNodes].map(readable).join(' ')
    }
    const nameOf = (element: HTMLElement) => {
      const by = element.getAttribute('aria-labelledby')?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ')
      const labels = [...((element as HTMLInputElement).labels ?? [])]
        .map((item) => [...item.childNodes].filter((child) => child !== element && !(child instanceof Element && child.contains(element) && child.children.length === 1)).map(readable).join(' '))
        .join(' ')
      const field = /^(INPUT|SELECT|TEXTAREA|PROGRESS|METER)$/.test(element.tagName)
      return [by, element.getAttribute('aria-label'), labels, field ? '' : readable(element), element.title].find((text) => text?.trim())?.trim() ?? ''
    }
    const CONTROLS = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="switch"], [role="checkbox"], [role="slider"], [contenteditable="true"], progress:not([aria-hidden="true"])'
    const controls = [...root.querySelectorAll<HTMLElement>(CONTROLS)].filter((element) => shown(element) && !element.closest('[inert]'))
    for (const element of controls) {
      if (element.closest('[aria-hidden="true"]')) {
        if (element.tabIndex >= 0) found.add(`Tab tới được phần đã giấu với trình đọc màn hình: ${label(element)}`)
      } else if (!nameOf(element)) found.add(`không có tên: ${label(element)} ${element.getAttribute('name') ?? ''}`)
    }
    for (const dialog of root.matches('dialog') ? [root] : []) if (!nameOf(dialog)) found.add('hộp thoại không có tên')
    for (const image of root.querySelectorAll('img:not([alt])')) if (shown(image)) found.add(`ảnh thiếu alt: ${image.getAttribute('src')}`)

    // Mã trùng, nhãn trỏ tới chỗ không có
    const ids = [...document.querySelectorAll('[id]')].map((element) => element.id)
    for (const id of new Set(ids)) if (ids.filter((other) => other === id).length > 1) found.add(`id trùng: ${id}`)
    for (const element of root.querySelectorAll('[aria-labelledby]')) {
      for (const id of element.getAttribute('aria-labelledby')!.split(/\s+/).filter(Boolean)) if (!document.getElementById(id)) found.add(`aria-labelledby trỏ tới chỗ không có: ${label(element)}`)
    }

    // Tiêu đề: một h1, không nhảy cấp
    const headings = [...root.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter((element) => element.checkVisibility() && !element.closest('[aria-hidden="true"]') && (root.matches('dialog') || !element.closest('dialog')))
    const levels = headings.map((element) => Number(element.tagName[1]))
    if (!root.matches('dialog')) {
      const count = levels.filter((level) => level === 1).length
      if (count !== 1) found.add(`có ${count} h1: ${headings.filter((element) => element.tagName === 'H1').map((element) => `"${element.textContent?.trim().slice(0, 30)}"`).join(', ')}`)
      if (levels.length > 0 && levels[0] !== 1) found.add(`tiêu đề đầu tiên là h${levels[0]}: "${headings[0]!.textContent?.trim().slice(0, 40)}"`)
      if (document.querySelectorAll('main').length !== 1) found.add(`có ${document.querySelectorAll('main').length} vùng main`)
    }
    levels.forEach((level, index) => {
      if (index > 0 && level > levels[index - 1]! + 1) found.add(`nhảy từ h${levels[index - 1]} xuống h${level}: "${headings[index]!.textContent?.trim().slice(0, 40)}"`)
    })

    // Vùng chạm trên điện thoại: tính cả nhãn bọc ngoài và phần nới bằng ::before, ::after
    const hitBox = (element: HTMLElement) => {
      const boxes = [element.getBoundingClientRect(), ...[...((element as HTMLInputElement).labels ?? [])].map((item) => item.getBoundingClientRect())]
      for (const pseudo of ['::before', '::after']) {
        const style = getComputedStyle(element, pseudo)
        if (style.content === 'none' || style.position !== 'absolute' || style.pointerEvents === 'none') continue
        let holder: Element | null = element
        while (holder && getComputedStyle(holder).position === 'static') holder = holder.parentElement
        const box = (holder ?? element).getBoundingClientRect()
        const [top, right, bottom, left] = [style.top, style.right, style.bottom, style.left].map((side) => Number.parseFloat(side) || 0) as [number, number, number, number]
        boxes.push(new DOMRect(box.left + left, box.top + top, box.width - left - right, box.height - top - bottom))
      }
      return { width: Math.max(...boxes.map((box) => box.width)), height: Math.max(...boxes.map((box) => box.height)) }
    }
    /** link nằm lẫn trong câu chữ thì cao theo dòng chữ */
    const inSentence = (element: HTMLElement) => {
      if (getComputedStyle(element).display !== 'inline') return false
      return [...element.parentElement!.childNodes].some((node) => node instanceof Text && node.data.trim().length > 1)
    }
    if (phone) {
      for (const element of controls) {
        const box = element.getBoundingClientRect()
        if (box.width <= 1 || element.tagName === 'PROGRESS' || element.matches(':disabled') || inSentence(element)) continue
        const { width, height } = hitBox(element)
        if (width < 43.5 || height < 43.5) found.add(`vùng chạm ${Math.round(width)}x${Math.round(height)}: ${label(element)}`)
        if (element.matches('input:not([type="checkbox"], [type="radio"], [type="file"], [type="range"]), select, textarea') && Number.parseFloat(getComputedStyle(element).fontSize) < 16) found.add(`chữ ô nhập ${getComputedStyle(element).fontSize}: ${label(element)}`)
      }
    }

    // Tương phản chữ
    type Color = [number, number, number, number]
    const parse = (value: string): Color => {
      const [r = 0, g = 0, b = 0, a = 1] = (value.match(/[\d.]+/g) ?? []).map(Number)
      return value.startsWith('color(srgb') ? [r * 255, g * 255, b * 255, a] : [r, g, b, a]
    }
    const over = (top: Color, below: Color): Color => [0, 1, 2].map((at) => top[at]! * top[3] + below[at]! * (1 - top[3])).concat(1) as Color
    const luminance = (color: Color) => {
      const [r, g, b] = color.slice(0, 3).map((part) => (part / 255 <= 0.04045 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4)) as [number, number, number]
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    const ratio = (a: Color, b: Color) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05)
    const paints = new Map<Element, { color: Color; image: boolean; opacity: number }>()
    const paintOf = (element: Element) => {
      const known = paints.get(element)
      if (known) return known
      const style = getComputedStyle(element)
      const paint = { color: parse(style.backgroundColor), image: style.backgroundImage !== 'none' || /^(IMG|VIDEO|CANVAS|SVG)$/i.test(element.tagName), opacity: Number(style.opacity) }
      paints.set(element, paint)
      return paint
    }
    /** màu nền gộp từ các lớp; null khi dưới chữ là ảnh */
    const blend = (layers: Element[]): Color | null => {
      const colors: Color[] = []
      for (const layer of layers) {
        const { color, image } = paintOf(layer)
        if (image) return null
        if (color[3] > 0) colors.push(color)
        if (color[3] === 1) break
      }
      return colors.reduceRight<Color>((below, color) => over(color, below), [255, 255, 255, 1])
    }
    const parents = (element: Element) => {
      const list: Element[] = []
      for (let at: Element | null = element; at; at = at.parentElement) list.push(at)
      return list
    }
    const check = (element: Element, ink: string, size: CSSStyleDeclaration, at: () => DOMRect, text: string) => {
      const opacity = parents(element).reduce((value, item) => value * paintOf(item).opacity, 1)
      const pixels = Number.parseFloat(size.fontSize)
      const need = pixels >= 24 || (pixels >= 18.66 && Number(size.fontWeight) >= 700) ? 3 : 4.5
      const measure = (back: Color | null) => {
        if (!back) return 21
        const color = parse(ink)
        return ratio(over([color[0], color[1], color[2], color[3] * opacity], back), back)
      }
      if (measure(blend(parents(element))) >= need) return
      // Chưa đạt theo phần tử cha thì xem thứ thật sự nằm dưới chữ, vì ảnh hay mảng màu có thể là phần tử đứng cạnh.
      element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' })
      const box = at()
      const stack = document.elementsFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      const back = blend(stack.length > 0 ? stack : parents(element))
      const value = measure(back)
      if (value < need) found.add(`tương phản ${value.toFixed(2)} (${ink} trên ${back?.slice(0, 3).map(Math.round).join(',')}, ${size.fontSize}): "${text.slice(0, 40)}" ${label(element).split('> ')[0]}>`)
    }
    const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    for (let node = texts.nextNode() as Text | null; node; node = texts.nextNode() as Text | null) {
      const element = node.parentElement!
      const text = node.data.trim()
      if (!text || !element.checkVisibility({ visibilityProperty: true }) || element.closest('script, style, option, [aria-hidden="true"], :disabled, [aria-disabled="true"], .sr-only')) continue
      const range = document.createRange()
      range.selectNodeContents(node)
      const rect = range.getBoundingClientRect()
      if (rect.width <= 1 || rect.height <= 1) continue
      const style = getComputedStyle(element)
      check(element, style.color, style, () => range.getBoundingClientRect(), text)
    }
    for (const field of root.querySelectorAll<HTMLInputElement>('input[placeholder], textarea[placeholder]')) {
      if (field.value || !shown(field) || field.disabled) continue
      check(field, getComputedStyle(field, '::placeholder').color, getComputedStyle(field), () => field.getBoundingClientRect(), field.placeholder)
    }
    return [...found]
  }, phone)
}
