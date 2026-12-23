import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  // Mức thấp nhất web còn chạy: iPhone dừng ở iOS 15. Để mặc định thì CSS nén thành `(width<=639px)`, máy đó bỏ qua hết.
  build: { target: ['chrome107', 'edge107', 'firefox104', 'safari15.4'] },
  server: {
    // /api/* → API (bỏ tiền tố /api). Production làm y hệt bằng Nginx (docs/06 mục 5).
    // Dùng 127.0.0.1 thay localhost: Node mới phân giải localhost sang IPv6 (::1) trong khi API nghe IPv4.
    proxy: {
      '/api': { target: 'http://127.0.0.1:3000', rewrite: (path) => path.replace(/^\/api/, '') },
      '/sitemap.xml': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        rewrite: () => '/public/sitemap.xml',
      },
      '/robots.txt': {
        target: 'http://127.0.0.1:3000',
        changeOrigin: true,
        rewrite: () => '/public/robots.txt',
      },
    },
  },
})
