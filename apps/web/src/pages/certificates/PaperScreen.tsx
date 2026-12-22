import type { ReactNode } from 'react'

import { Button } from '../../components/Button'
import { Icon } from '../../components/Icon'
import { usePrint } from '../../hooks/usePrint'
import { CertificateSheet } from './CertificateSheet'
import { type PaperData, paperTitle } from './paper'

/** Xem tờ giấy trước khi tải. Tải là hộp in của trình duyệt, chọn lưu thành PDF hoặc in thẳng ra giấy. */
export function PaperScreen({ paper, back }: { paper: PaperData; back: ReactNode }) {
  const print = usePrint(true)
  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          {back}
          <h1 className="font-display text-[29px] font-extrabold leading-[1.05] [overflow-wrap:anywhere] lg:text-[40px]">
            {paper.event ? paper.event.eventTitle : paper.praise ? paperTitle(paper) : 'Giấy thời gian và vai trò'}
          </h1>
          <p className="mt-1 max-w-[60ch] text-muted">Trong hộp in, bạn chọn “Lưu thành PDF” để có tệp gửi đi, hoặc chọn máy in để in ra giấy A4.</p>
        </div>
        <Button type="button" onClick={() => void print()} className="max-sm:w-full">
          <Icon name="download" />
          Tải giấy
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl border border-[#D5DDE8] sm:rounded-2xl">
        <CertificateSheet paper={paper} />
      </div>
    </>
  )
}
