import type { TextareaHTMLAttributes } from 'react'

import { TOKEN } from '../../../lib/email'

/**
 * Ô soạn có tô nền các mục tự điền. Lớp phía sau vẽ chữ, ô nhập trong suốt nằm trên chỉ giữ con trỏ và phần chọn, nên
 * hai lớp phải cùng cỡ chữ và cùng cách xuống dòng.
 */
export function TokenTextarea({ value, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string; ref?: React.Ref<HTMLTextAreaElement> }) {
  return (
    <div className="token-field">
      <div aria-hidden>
        {value.split(TOKEN).map((part, index) =>
          // Chỉ số lẻ là mục tự điền; dấu ngoặc ẩn đi, thành lề của ô tô màu.
          index % 2 ? (
            <mark key={index}>
              <i>{'{'}</i>
              {part.slice(1, -1)}
              <i>{'}'}</i>
            </mark>
          ) : (
            part
          ),
        )}
        {'\n'}
      </div>
      <textarea value={value} {...props} />
    </div>
  )
}
