import { Link } from 'react-router-dom'

const LOOKUP = 'Xem lại đơn, vé'

/** Câu báo của API có nhắc trang xem vé thì biến chỗ đó thành link. */
export function WithLookupLink({ message }: { message: string }) {
  const [before, after] = message.split(LOOKUP)
  if (after === undefined) return message
  return (
    <>
      {before}
      <Link to="/lookup" className="font-extrabold text-apc-blue underline underline-offset-2">
        {LOOKUP}
      </Link>
      {after}
    </>
  )
}
