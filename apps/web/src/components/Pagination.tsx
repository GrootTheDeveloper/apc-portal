import type { MouseEvent } from 'react'

type PaginationProps = {
  currentPage: number
  totalPages: number
  onPageChange: (page: number) => void
}

const KEY = 'grid h-11 min-w-11 place-items-center rounded-xl px-3 font-code text-[15px] font-bold transition-[transform,box-shadow,color] duration-150'
const IDLE = `${KEY} bg-paper text-ink shadow-[inset_0_0_0_2px_#081F3D,0_4px_0_#081F3D] hover:text-apc-red active:translate-y-1 active:shadow-[inset_0_0_0_2px_#081F3D,0_0_0_#081F3D] disabled:pointer-events-none disabled:opacity-30`

/** Phân trang kiểu phím bàn phím (cùng họ với buttonClass); trang hiện tại là phím đã nhấn, nền xanh than. */
export function Pagination({ currentPage, totalPages, onPageChange }: PaginationProps) {
  if (totalPages <= 1) return null
  /** Danh sách giữ nguyên chỗ trong lúc tải trang mới (AsyncState), nên tự đưa người xem về đầu danh sách. */
  const go = (page: number) => (event: MouseEvent<HTMLButtonElement>) => {
    const list = event.currentTarget.closest('[data-list]')
    onPageChange(page)
    list?.querySelector('.admin-scroll')?.scrollTo({ top: 0 })
    if (list && list.getBoundingClientRect().top < 0) list.scrollIntoView({ block: 'start' })
  }
  const pages = Array.from({ length: totalPages }, (_, index) => index + 1)

  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-center gap-2">
      <button type="button" disabled={currentPage <= 1} onClick={go(currentPage - 1)} className={IDLE} aria-label="Trang trước">
        ←
      </button>
      {/* Trang đang xem vẫn là nút, để phím vừa bấm không mất tiêu điểm. */}
      {pages.map((page) => (
        <button key={page} type="button" aria-current={page === currentPage ? 'page' : undefined} onClick={go(page)} className={page === currentPage ? `${KEY} translate-y-1 bg-ink text-paper` : IDLE}>
          {page}
        </button>
      ))}
      <button
        type="button"
        disabled={currentPage >= totalPages}
        onClick={go(currentPage + 1)}
        className={IDLE}
        aria-label="Trang sau"
      >
        →
      </button>
    </nav>
  )
}
