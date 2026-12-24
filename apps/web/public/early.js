// Tải song song với gói chính những thứ trang đang mở cần ngay.
{
  // Trang → các gói của nó. vite.config.ts điền lúc dựng.
  const pages = {}

  const { pathname, search } = location
  const path = pathname.toLowerCase().replace(/\/+$/, '').replace(/^\/portal$/, '/portal/feed') || '/'
  const area = path.match(/^\/(portal|admin)(\/|$)/)?.[1]

  const preload = (as, href, more) => {
    const rel = as === 'script' ? 'modulepreload' : 'preload'
    const link = Object.assign(document.createElement('link'), { rel, as, href, ...more })
    // Gói và CSS được trang tải kèm crossorigin, thiếu ở đây là tải hai lần.
    if (as !== 'image') link.crossOrigin = 'anonymous'
    if (as !== 'script') link.fetchPriority = 'high'
    document.head.append(link)
  }

  // Bật CSS phông ngay khi tải xong, rồi tải luôn tệp phông, khỏi chờ trang vẽ chữ mới gọi.
  for (const link of document.querySelectorAll('link[as="style"]')) {
    const next = () => {
      const { sheet } = link
      if (!sheet) {
        link.rel = 'stylesheet'
        return
      }
      // Bộ latin-ext giành mất ă, đ, ơ, ư vốn có đủ trong bộ vietnamese. Bỏ nó thì trang chữ Việt nhẹ đi 75 KB phông.
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) if (/U\+0?100-/i.test(sheet.cssRules[i].cssText)) sheet.deleteRule(i)
      document.fonts.forEach((font) => {
        // Trong portal và quản trị phông mã ít khi dùng, để trang tự gọi khi cần.
        if (/^U\+0*(0-|102)/i.test(font.unicodeRange) && !(area && font.family.includes('Mono'))) font.load().catch(() => {})
      })
    }
    link.addEventListener('load', next)
    // Tệp này tới sau thì sự kiện load đã qua.
    if (link.sheet || performance.getEntriesByName(link.href).length > 0) next()
  }

  const slug = pathname.match(/^\/[^/]+\/([^/]+)\/?$/)?.[1]
  // Đường dẫn tĩnh đứng trước :slug và :code.
  const name = path in pages ? path : path.replace(/^(\/(?:portal\/|admin\/)?[^/]+)\/[^/]+/, '$1/:')
  for (const file of new Set([...(pages[area] ?? []), ...(pages[name] ?? [])])) preload(file.endsWith('.css') ? 'style' : 'script', file)

  // API trang gọi ngay lúc mở, theo tên ở trên. Địa chỉ phải giống hệt chỗ gọi trong trang, lib/api.ts mới lấy lại dùng.
  const calls = {
    '/': ['/public/home'],
    '/people': ['/public/members'],
    '/news': search ? [] : ['/public/news?page=1&pageSize=13'],
    '/news/:': [`/public/news/${slug}`],
    '/events': search ? [] : ['/public/events?when=upcoming&pageSize=100'],
    '/events/:': [`/public/events/${slug}`],
    '/portal/feed': search ? [] : ['/portal/me/home', '/portal/feed?pinned=true&pageSize=1', '/portal/feed?page=1&pageSize=10'],
  }[name] ?? []
  const small = /^\/(check-in|vao|survey|certificates)(\/|$)/.test(path)
  calls.push('/auth/me')
  if (area === 'portal') calls.push('/portal/me/profile', `/portal/notifications?pageSize=${path === '/portal/notifications' ? 100 : 8}`)
  else if (!area && !small) calls.push('/public/recruitment-rounds', '/public/about', '/public/site')
  const early = {}
  const call = (path, init) => {
    early[path + (init?.body ?? '')] = fetch(`/api${path}`, { signal: AbortSignal.timeout?.(15_000), ...init }).catch(() => undefined)
  }
  for (const path of calls) call(path)
  // Trang của một người, thường mở từ mã QR trên thẻ: mã gửi qua POST.
  if (name === '/people/:') call('/public/members/by-code', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: slug }) })
  // Không có buổi sắp tới thì trang Sự kiện hiện các buổi vừa qua: hỏi luôn, khỏi chờ trang vẽ xong mới gọi.
  void early['/public/events?when=upcoming&pageSize=100']
    ?.then((response) => response.clone().json())
    .then(({ total }) => total === 0 && call('/public/events?when=past&pageSize=6'))
    .catch(() => {})
  window.earlyCalls = early

  if (!small) for (const color of ['red', 'gold', 'blue']) preload('image', `/assets/home/mark/mark-${color}.png`)
  // Cùng srcset và sizes với ảnh nền (lib/image.ts), để tải trước đúng bản trình duyệt sẽ dùng.
  if (path === '/') preload('image', '/assets/home/photos/hero.jpg', { imageSrcset: '/assets/home/photos/hero-320.webp 320w, /assets/home/photos/hero-800.webp 800w, /assets/home/photos/hero.webp 1920w', imageSizes: '100vw' })
}
