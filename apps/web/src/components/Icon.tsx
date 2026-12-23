/** Icon Material Symbols, chỉ để trang trí: nút chỉ có icon phải tự đặt `aria-label`. Rộng đúng một ô chữ để lúc phông chưa tải xong, tên icon không đẩy vỡ hàng.
 * Icon mới thì thêm tên vào `icon_names` trong `index.html`, không thì chỉ hiện chữ. */
export function Icon({ name, className = 'text-[22px]' }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={`material-symbols-outlined w-[1em] shrink-0 overflow-hidden whitespace-nowrap leading-none ${className}`}>
      {name}
    </span>
  )
}
