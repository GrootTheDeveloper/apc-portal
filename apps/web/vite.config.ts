import { readFileSync } from 'node:fs'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Đường dẫn → tệp mã của trang, đọc thẳng từ routes.tsx để không phải khai hai nơi. Dấu `:` thay cho một đoạn động. */
function pageRoutes(): [path: string, file: string][] {
  const source = readFileSync(new URL('./src/routes.tsx', import.meta.url), 'utf8')
  const pages = [...source.matchAll(/path: '([^'*]+)', lazy: \(\) => import\('\.\/([^']+)'\)/g)].map(([, path, file]): [string, string] => [`/${path!.replace(/:\w+\??/g, ':')}`, file!])
  return [...pages, ['/portal', 'layouts/PortalLayout'], ['/admin', 'layouts/AdminLayout']]
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'early-page-preload',
      apply: 'build',
      transformIndexHtml(html, { bundle }) {
        if (!bundle) return html
        // Ghi tên tệp thật vào HTML để khỏi gọi thêm manifest.
        const files = new Map<string, string>()
        for (const chunk of Object.values(bundle)) {
          if (chunk.type !== 'chunk' || !chunk.isDynamicEntry) continue
          const id = chunk.facadeModuleId?.replace(/\\/g, '/').match(/^.*\/src\/(.+)\.tsx?$/)?.[1]
          if (id) files.set(id, `/${chunk.fileName}`)
        }
        const pages = pageRoutes().flatMap(([path, file]) => (files.has(file) ? [[path, files.get(file)]] : []))
        const data = JSON.stringify(Object.fromEntries(pages)).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
        return html.replace('data-pages="{}"', () => `data-pages="${data}"`)
      },
    },
  ],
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
