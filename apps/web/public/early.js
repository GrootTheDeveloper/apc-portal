// Tải song song với gói chính. URL và chế độ gửi cookie phải khớp với chỗ dùng.
{
  const preload = (as, href) => {
    const rel = as === 'script' ? 'modulepreload' : 'preload'
    const link = Object.assign(document.createElement('link'), { rel, as, href })
    if (as === 'fetch' || as === 'script') link.crossOrigin = 'anonymous'
    else link.fetchPriority = 'high'
    document.head.append(link)
    return link
  }

  // Bật CSS phông ngay khi tải xong. main.tsx xử lý nếu đã lỡ sự kiện load.
  for (const link of document.querySelectorAll('link[rel="preload"][as="style"]')) {
    link.addEventListener('load', () => {
      if (link.rel === 'preload') link.rel = 'stylesheet'
    }, { once: true })
  }

  const { pathname } = location
  const pages = JSON.parse(document.currentScript?.dataset.pages ?? '{}')
  const path = pathname.toLowerCase().replace(/\/+$/, '') || '/'
  const route = path.replace(/^\/(portal|admin)\/.*$/, '/$1')
  // Ưu tiên đường dẫn tĩnh trước :slug và :code.
  const href = pages[route] ?? pages[route.replace(/^(\/[^/]+)\/[^/]+/, '$1/:')]
  if (href) preload('script', href)

  if (/^\/(portal|admin)(\/|$)/.test(pathname)) preload('fetch', '/api/auth/me')
  else if (!/^\/(check-in|vao|survey|certificates)(\/|$)/.test(pathname)) {
    preload('fetch', '/api/public/recruitment-rounds')
    preload('fetch', '/api/public/about')
    if (pathname === '/') {
      // Cùng srcset và sizes với ảnh nền (lib/image.ts), để tải trước đúng bản trình duyệt sẽ dùng.
      const hero = preload('image', '/assets/home/photos/hero.jpg')
      hero.imageSrcset = '/assets/home/photos/hero-800.webp 800w, /assets/home/photos/hero.webp 1920w'
      hero.imageSizes = '100vw'
      preload('fetch', '/api/public/home')
    }
  }
}
