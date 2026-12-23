import { Icon } from './Icon'

/** Lỗi của một ô trong các màn vào cổng: có biểu tượng, và trình đọc màn hình đọc ngay cả khi con trỏ đã ở sẵn trong ô. */
export function FieldErrorList({ id, messages = [], className = '' }: { id: string; messages?: readonly string[] | undefined; className?: string }) {
  if (messages.length === 0) return null
  return (
    <ul id={id} role="alert" className={`flex flex-col gap-1 text-[15px] font-bold text-apc-red ${className}`}>
      {messages.map((message) => (
        <li key={message} className="flex items-start gap-1.5">
          <Icon name="error" className="mt-0.5 text-[18px]" />
          {message}
        </li>
      ))}
    </ul>
  )
}
