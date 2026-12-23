import { readFileSync } from 'node:fs'

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

/** Đường dẫn → tệp mã của trang, đọc thẳng từ routes.tsx và menu.ts để không phải khai hai nơi. Dấu `:` thay cho một đoạn động. Quản trị chỉ lấy khung và trang đầu cho nhẹ. */
function pageRoutes(): [path: string, file: string][] {
  const source = (name: string) => readFileSync(new URL(`./src/${name}`, import.meta.url), 'utf8')
  const pages = [
    ...source('routes.tsx').matchAll(/path: '([^'*]+)', lazy: \(\) => import\('\.\/([^']+)'\)/g),
    ...source('lib/menu.ts').matchAll(/to: '(\/portal\/[^']+|\/admin)',(?:(?!\bto: )[^])*?\bpage: \(\) =>\s+import\('\.\.\/([^']+)'\)/g),
  ].map(([, path, file]): [string, string] => [`/${path!.replace(/^\//, '').replace(/:\w+\??/g, ':')}`, file!])
  return [...pages, ['portal', 'layouts/PortalLayout'], ['admin', 'layouts/AdminLayout']]
}

/** Địa chỉ early.js trong bản dựng. */
let early = ''

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'early-page-preload',
      apply: 'build',
      generateBundle(_, bundle) {
        const chunks = new Map(Object.values(bundle).flatMap((item) => (item.type === 'chunk' ? [[item.fileName, item]] : [])))
        /** Gói và mọi gói, CSS nó kéo theo, trừ gói chính đã có trong HTML. */
        const needs = (fileName: string, seen: Set<string>): Set<string> => {
          const chunk = chunks.get(fileName)
          if (!chunk || chunk.isEntry || seen.has(`/${fileName}`)) return seen
          // Gói chỉ có CSS thì Vite bỏ khỏi bản dựng, chỉ còn tệp CSS.
          if (!Object.keys(chunk.modules).every((id) => id.endsWith('.css'))) seen.add(`/${fileName}`)
          for (const css of chunk.viteMetadata?.importedCss ?? []) seen.add(`/${css}`)
          for (const file of chunk.imports) needs(file, seen)
          return seen
        }
        const entries = new Map([...chunks.values()].flatMap((chunk) => {
          const id = chunk.isDynamicEntry && chunk.facadeModuleId?.replace(/\\/g, '/').match(/^.*\/src\/(.+)\.tsx?$/)?.[1]
          return id ? [[id, chunk.fileName]] : []
        }))
        const pages = Object.fromEntries(pageRoutes().flatMap(([path, file]) => (entries.has(file) ? [[path, [...needs(entries.get(file)!, new Set())]]] : [])))
        const source = readFileSync(new URL('./public/early.js', import.meta.url), 'utf8').replace('const pages = {}', () => `const pages = ${JSON.stringify(pages)}`)
        // Tên có mã băm thì Nginx cho lưu một năm, mở lại web khỏi hỏi máy chủ.
        early = `/${this.getFileName(this.emitFile({ type: 'asset', name: 'early.js', source }))}`
      },
      transformIndexHtml: (html) => (early ? html.replace('/early.js', early) : html),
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
