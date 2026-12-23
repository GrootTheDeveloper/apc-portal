// Chạy trước gói mã chính: gọi sẵn những gì trang đang mở chắc chắn cần, khỏi đợi mã tải và chạy xong mới gọi.
// Địa chỉ phải giống hệt chỗ dùng (RootLayout, AuthProvider, HomePage, HeroSection), lệch một chữ là tải hai lần.
{
  const preload = (as, href) => {
    const link = Object.assign(document.createElement('link'), { rel: 'preload', as, href })
    if (as === 'fetch') link.crossOrigin = 'anonymous'
    else link.fetchPriority = 'high'
    document.head.append(link)
  }
  const { pathname } = location
  if (/^\/(portal|admin)(\/|$)/.test(pathname)) preload('fetch', '/api/auth/me')
  else if (!/^\/(check-in|vao|survey|certificates)(\/|$)/.test(pathname)) {
    preload('fetch', '/api/public/recruitment-rounds')
    preload('fetch', '/api/public/about')
    if (pathname === '/') {
      preload('image', '/assets/home/photos/hero.jpg')
      preload('fetch', '/api/public/home')
    }
  }
}
