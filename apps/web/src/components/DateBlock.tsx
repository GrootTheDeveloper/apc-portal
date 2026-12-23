import { vnParts } from '../lib/format'

/** Ô ngày nền vàng: "25" trên "Th12" (giờ Việt Nam). Chỉ để nhìn, ngày giờ đầy đủ phải có chữ bên cạnh. */
export function DateBlock({ value }: { value: string }) {
  const { day, month } = vnParts(value)
  return (
    <span className="grid w-[72px] shrink-0 justify-items-center rounded-[14px] bg-apc-gold py-2 text-ink">
      <span className="font-display text-[36px] font-extrabold leading-[0.95]">{String(day).padStart(2, '0')}</span>
      <span className="text-[14px] font-extrabold">Th{month}</span>
    </span>
  )
}
