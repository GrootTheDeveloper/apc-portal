import { Icon } from '../../../../components/Icon'

export function OverlapNote({ messages }: { messages: string[] | null }) {
  if (!messages) return null
  return (
    <div role="alert" className="flex items-start gap-3 rounded-xl bg-apc-red-pale px-3.5 py-3 font-bold text-apc-red-deep">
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
