export type SkeletonShape = 'list' | 'cards' | 'record'

const Bar = ({ className }: { className: string }) => <span className={`block rounded-[7px] bg-[#E6ECF4] ${className}`} />

const Person = () => (
  <div className="flex items-center gap-3">
    <Bar className="h-11 w-11 shrink-0 !rounded-full" />
    <div className="grid flex-1 gap-2">
      <Bar className="h-3.5 w-[min(55%,260px)]" />
      <Bar className="h-3 w-[min(32%,160px)]" />
    </div>
  </div>
)

const SHAPES: Record<SkeletonShape, () => React.JSX.Element> = {
  list: () => (
    <div className="divide-y divide-[#D5DDE8] rounded-xl border border-[#D5DDE8]">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="px-4 py-3">
          <Person />
        </div>
      ))}
    </div>
  ),
  cards: () => (
    <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: 3 }, (_, index) => (
        <div key={index} className="rounded-[14px] border border-[#D5DDE8] p-4">
          <Bar className="h-[150px] !rounded-[11px]" />
          <Bar className="mt-4 h-3.5" />
          <Bar className="mt-2 h-3 w-[78%]" />
        </div>
      ))}
    </div>
  ),
  record: () => (
    <div className="rounded-[14px] border border-[#D5DDE8] p-4">
      <Person />
      <Bar className="mt-4 h-3" />
      <Bar className="mt-2 h-3 w-[78%]" />
      <Bar className="mt-4 h-[150px] !rounded-[11px]" />
    </div>
  ),
}

/** Khung mờ lúc tải lần đầu, đúng hình trang sắp hiện. Đứng yên, và chờ một nhịp mới hiện để mạng nhanh thì không nháy. */
export function Skeleton({ shape }: { shape: SkeletonShape }) {
  const Shape = SHAPES[shape]
  return (
    <div className="skeleton py-2">
      <span role="status" className="sr-only">
        đang tải
      </span>
      <div aria-hidden>
        <Shape />
      </div>
    </div>
  )
}
