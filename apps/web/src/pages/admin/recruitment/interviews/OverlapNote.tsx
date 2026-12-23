import { useEffect, useRef } from 'react'

import { Icon } from '../../../../components/Icon'

export function OverlapNote({ messages }: { messages: string[] | null }) {
  const box = useRef<HTMLDivElement>(null)
  // Câu báo nằm cuối hộp, nút Lưu thì dính đáy: đưa câu báo vào tầm mắt trước khi bấm lưu lần nữa.
  useEffect(() => {
    box.current?.scrollIntoView({ block: 'center' })
  }, [messages])
  if (!messages) return null
  return (
    <div ref={box} role="alert" className="flex items-start gap-3 rounded-xl bg-apc-red-pale px-3.5 py-3 font-bold text-apc-red-deep">
      <Icon name="warning" className="text-[22px]" />
      <div>
        {messages.map((message) => (
          <p key={message}>{message}</p>
        ))}
        <p className="font-normal">Bạn đổi giờ giúp tụi mình nhé. Nếu vẫn muốn giữ giờ này, bạn bấm nút lưu lần nữa.</p>
      </div>
    </div>
  )
}
