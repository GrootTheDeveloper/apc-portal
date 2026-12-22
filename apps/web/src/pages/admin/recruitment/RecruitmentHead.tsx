import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'

import { ListHead } from '../../../components/ListHead'
import { SubTabs } from '../../../components/SubTabs'
import { YearSelect } from '../../../components/YearSelect'
import { recruitmentPath } from './recruitmentPath'

/** Hàng đầu của trang Tuyển: ba tab, ô năm học, rồi nút riêng của từng tab. */
export function RecruitmentHead({ extra, action, children }: { extra?: ReactNode; action?: ReactNode; children?: ReactNode }) {
  const [params] = useSearchParams()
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
        <div className="flex items-center gap-2 max-md:hidden">
          <YearSelect />
          {extra}
        </div>
      }
      action={action}
    >
      {children}
    </ListHead>
  )
}
