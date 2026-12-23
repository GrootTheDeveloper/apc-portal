/** Thanh chỗ đã giữ ba màu của logo, đặt trên nền tối. Chỉ để nhìn, số chỗ phải có chữ bên cạnh. */
export function SeatBar({ taken, capacity }: { taken: number; capacity: number }) {
  return (
    <div aria-hidden className="h-[9px] overflow-hidden rounded-full bg-soft">
      <div className="flex h-full overflow-hidden rounded-full" style={{ width: `${Math.min(100, (taken / capacity) * 100)}%` }}>
        <span className="flex-1 bg-apc-red" />
        <span className="flex-1 bg-apc-gold" />
        <span className="flex-1 bg-apc-blue" />
      </div>
    </div>
  )
}
