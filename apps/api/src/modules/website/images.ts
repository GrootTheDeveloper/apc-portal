import { z } from 'zod'

import { conflict } from '../../lib/errors.js'
import type { Client } from '../years/clubYears.js'
import { imageId } from './pages.js'

/**
 * Ảnh dùng trên web phải là ảnh nội dung công khai đã tải lên. `clean`: lúc đưa lên web thì ảnh cũng phải quét xong.
 * `values` là `{ <ô>: <đường dẫn ảnh> }`, ô trống bỏ qua; `path` là tên khối trên body để lỗi nằm đúng ô.
 */
export async function checkImages(client: Client, values: Record<string, string>, { path, clean = false }: { path: string; clean?: boolean }) {
  const chosen = Object.entries(values).flatMap(([key, value]) => (value ? [{ key, id: imageId(value) ?? '' }] : []))
  if (chosen.length === 0) return
  const files = await client.storedFile.findMany({
    where: { id: { in: chosen.map(({ id }) => id) }, purpose: 'CONTENT_IMAGE', visibility: 'PUBLIC', scanStatus: { not: 'REJECTED' } },
    select: { id: true, scanStatus: true },
  })
  const missing = chosen.filter(({ id }) => !files.some((file) => file.id === id))
  if (missing.length > 0) throw new z.ZodError(missing.map(({ key }) => ({ code: 'custom', path: [path, key], message: 'Ảnh này không dùng được, bạn chọn ảnh khác giúp tụi mình nhé.', input: undefined })))
  if (clean && files.some((file) => file.scanStatus !== 'CLEAN')) throw conflict('Ảnh bạn vừa chọn còn đang được kiểm tra. Bạn đợi một chút rồi đưa lên lại nhé.')
}
