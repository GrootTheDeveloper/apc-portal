import { vnParts } from '../lib/format'

/** Ô ngày nhỏ đứng đầu dòng: số ngày trên, "Th12" dưới. `className` là màu nền và màu chữ. */
export function DateBox({ date, className }: { date: string; className: string }) {
  const { day, month } = vnParts(date)
  return (
    <span className={`w-[52px] shrink-0 rounded-[9px] py-[5px] text-center ${className}`}>
      <b className="block font-display text-[22px] font-bold leading-none">{String(day).padStart(2, '0')}</b>
      <span className="text-[14px] font-extrabold">Th{month}</span>
    </span>
  )
}
