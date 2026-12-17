/** Icon Material Symbols của khu quản trị và portal; chỉ để trang trí, nút chỉ có icon phải tự đặt `aria-label`. */
export function Icon({ name, className = 'text-[22px]' }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={`material-symbols-outlined shrink-0 overflow-hidden leading-none ${className}`}>
      {name}
    </span>
  )
}
