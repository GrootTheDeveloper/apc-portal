import { Link } from 'react-router-dom'

type ConsentBoxProps = {
  /** giữ những gì */
  keep: string
  /** để làm gì */
  purpose: string
  /** xóa khi nào */
  remove: string
  checked: boolean
  onChange: (checked: boolean) => void
  invalid?: boolean
}

/** Khối đồng ý của mọi biểu mẫu khách: giữ gì, để làm gì, xóa khi nào, rồi ô đánh dấu luôn bắt đầu trống. */
export function ConsentBox({ keep, purpose, remove, checked, onChange, invalid = false }: ConsentBoxProps) {
  return (
    <div className="rounded-[14px] bg-soft px-[15px] py-[13px]">
      <dl className="grid grid-cols-[36px_minmax(0,1fr)] gap-x-[9px] gap-y-[5px] text-[15px]">
        <dt className="font-bold">Giữ</dt>
        <dd>{keep}</dd>
        <dt className="font-bold">Để</dt>
        <dd>{purpose}</dd>
        <dt className="font-bold">Xóa</dt>
        <dd>{remove}</dd>
      </dl>
      <div className="mt-2 flex items-center justify-between gap-3">
        <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-[11px] font-extrabold">
          <input type="checkbox" name="consent" checked={checked} aria-invalid={invalid} onChange={(event) => onChange(event.target.checked)} className="h-6 w-6 shrink-0 accent-apc-blue" />
          Mình đồng ý
        </label>
        {/* Tab mới, để không mất phần đang điền. */}
        <Link to="/privacy" target="_blank" className="inline-flex min-h-11 items-center text-[14.5px] font-extrabold text-apc-blue underline hover:text-apc-blue-deep">
          Đọc đầy đủ<span className="sr-only"> chính sách quyền riêng tư (mở tab mới)</span>
        </Link>
      </div>
    </div>
  )
}
