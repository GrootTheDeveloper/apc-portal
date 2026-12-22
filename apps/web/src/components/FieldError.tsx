import { Icon } from './Icon'

/**
 * Lỗi của một ô, đặt ngay dưới ô đó: `messages` lấy từ `errors.fields.<tên>` (useFormErrors). Nằm trong `<label>` thì trình
 * đọc màn hình tự đọc cùng ô; nằm ngoài thì truyền `id` và đặt `aria-describedby` của ô bằng đúng id đó.
 */
export function FieldError({ messages, id }: { messages?: readonly string[] | undefined; id?: string }) {
  if (!messages?.length) return null
  return (
    <span id={id} className="contents">
      {messages.map((message) => (
        <span key={message} className="flex items-start gap-1 font-body text-[15px] text-apc-red">
          <Icon name="error" className="mt-0.5 text-[18px]" />
          <span className="min-w-0">{message}</span>
        </span>
      ))}
    </span>
  )
}
