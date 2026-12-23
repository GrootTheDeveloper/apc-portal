import { type ReactNode, useContext, useEffect, useRef } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'

import { FilterSelect } from '../../../components/FilterSelect'
import { ListHead } from '../../../components/ListHead'
import { SubTabs } from '../../../components/SubTabs'
import { YearSelect } from '../../../components/YearSelect'
import { schoolYearOf } from '../../../lib/clubYear'
import { recruitmentPath } from './recruitmentPath'
import { RoundContext } from './roundChoice'

/** Hàng đầu của trang Tuyển: ba tab, ô năm học, ô chọn đợt khi năm đó có hơn một đợt, rồi nút riêng của từng tab. */
export function RecruitmentHead({ extra, action, children }: { extra?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  const [params, setParams] = useSearchParams()
  const { year, rounds, round } = useContext(RoundContext)!
  // Điện thoại chỉ hiện ô chọn khi đang không ở đợt duy nhất của năm nay, để nhường chỗ cho đơn.
  const plain = rounds.length === 1 && !!round && year === schoolYearOf(new Date())

  // Đổi năm, đổi đợt thì cả trang dựng lại: đưa con trỏ về đúng ô vừa chọn.
  const { state } = useLocation()
  const pickers = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const picked = (state as { picked?: number } | null)?.picked
    if (picked !== undefined) pickers.current?.querySelectorAll('select')[picked]?.focus()
    // oxlint-disable-next-line react/exhaustive-deps -- chỉ lúc vừa dựng
  }, [])

  function go(key: 'year' | 'roundId', value: string) {
    const next = new URLSearchParams(params)
    for (const old of ['year', 'roundId', 'dept']) next.delete(old)
    next.set(key, value)
    setParams(next, { state: { picked: key === 'year' ? 0 : 1 } })
  }

  return (
    <ListHead
      tabs={
        <SubTabs
          label="Tuyển thành viên"
          tabs={[
            { to: recruitmentPath(params), label: 'Xét đơn' },
            { to: recruitmentPath(params, 'interviews'), label: 'Phỏng vấn' },
            { to: recruitmentPath(params, 'results'), label: 'Báo kết quả' },
          ]}
        />
      }
      extra={
        <div ref={pickers} className={`flex flex-wrap items-center gap-2 ${plain ? 'max-md:hidden' : ''}`}>
          <YearSelect value={year} onChange={(value) => go('year', String(value))} />
          {rounds.length > 1 && (
            <FilterSelect label="Đợt tuyển" value={round?.id ?? ''} onChange={(id) => go('roundId', id)}>
              {!round && <option value="">Chọn đợt tuyển</option>}
              {rounds.map(({ id, title, status }) => (
                <option key={id} value={id}>
                  {title}
                  {status === 'DRAFT' ? ', bản nháp' : ''}
                </option>
              ))}
            </FilterSelect>
          )}
          <div className="flex items-center gap-2 max-md:hidden">{extra}</div>
        </div>
      }
      action={action}
    >
      {children}
    </ListHead>
  )
}
