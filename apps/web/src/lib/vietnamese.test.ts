import { expect, it } from 'vitest'

// Ghi file sai bảng mã (vd PowerShell) biến chữ có dấu thành "?": "Ph?n quy?n". Typecheck không bắt được.
const files = import.meta.glob('../**/*.{ts,tsx}', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

it('chữ tiếng Việt không bị hỏng dấu', () => {
  const broken = Object.entries(files).flatMap(([file, text]) =>
    text
      .split('\n')
      // Bỏ toán tử ?. ?? ?: và chuỗi truy vấn trước khi tìm "?" kẹp giữa hai chữ.
      .filter((line) => /�|[a-zà-ỹ]\?[a-zà-ỹ]/i.test(line.replace(/https?:\S+|\/[\w/${}().:-]*\?[\w=&${}.-]*/g, '').replace(/\w\?\.\w/g, '')))
      .map((line) => `${file}: ${line.trim()}`),
  )
  expect(broken.filter((line) => !line.includes('vietnamese.test.ts'))).toEqual([])
})
