import { useEffect, useRef, useState } from 'react'

import { copyText } from '../lib/zalo'
import { Button } from './Button'
import { Icon } from './Icon'

type CopyMessageProps = { text: string; to?: 'group' | 'person'; /** chữ đứng cạnh nút chép, vd "14 thành viên" */ label?: string; /** tin đang sửa, khi chỗ khác trên màn cũng gửi tin này */ onEdit?: (text: string) => void }

/** Tin soạn sẵn để dán vào nhóm Zalo: sửa được trước khi chép; trình duyệt không cho chép thì bôi đen sẵn để chép tay. */
export function CopyMessage({ text, to = 'group', label, onEdit }: CopyMessageProps) {
  const name = to === 'group' ? 'Tin cho nhóm Zalo' : 'Tin gửi bạn ấy'
  const area = useRef<HTMLTextAreaElement>(null)
  const [result, setResult] = useState<'copied' | 'failed' | null>(null)

  useEffect(() => {
    if (result !== 'copied') return
    const timer = setTimeout(() => setResult(null), 2500)
    return () => clearTimeout(timer)
  }, [result])

  async function copy() {
    const copied = await copyText(area.current!.value)
    setResult(copied ? 'copied' : 'failed')
    if (!copied) area.current?.select()
  }

  return (
    <div className="copy-message">
      <div>
        <b>{label ?? name}</b>
        <Button type="button" variant="blue" onClick={copy}>
          <Icon name={result === 'copied' ? 'check' : 'content_copy'} className="text-[20px]" />
          {result === 'copied' ? 'Đã chép tin' : to === 'group' ? 'Chép tin cho nhóm' : 'Chép tin'}
        </Button>
      </div>
      {/* `key`: tin soạn sẵn đổi thì ô theo tin mới. */}
      <textarea key={text} ref={area} aria-label={name} defaultValue={text} onChange={(event) => onEdit?.(event.target.value)} rows={Math.min(8, text.split('\n').length + 2)} />
      <p role="status">{result === 'failed' && 'Trình duyệt chưa cho tụi mình chép tự động. Tin đã được bôi đen sẵn, bạn chép tay giúp nhé.'}</p>
    </div>
  )
}
