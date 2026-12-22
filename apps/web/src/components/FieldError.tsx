/**
 * Lỗi của một ô, đặt ngay dưới ô đó: `messages` lấy từ `errors.fields.<tên>` (useFormErrors). Nằm trong `<label>` thì trình
 * đọc màn hình tự đọc cùng ô; nằm ngoài thì truyền `id` và đặt `aria-describedby` của ô bằng đúng id đó.
 */
export function FieldError({ messages, id }: { messages?: readonly string[] | undefined; id?: string }) {
  if (!messages?.length) return null
  return (
    <span id={id} className="contents">
      {messages.map((message) => (
        <span key={message} className="font-body text-[15px] text-apc-red">
          {message}
        </span>
      ))}
    </span>
  )
}
