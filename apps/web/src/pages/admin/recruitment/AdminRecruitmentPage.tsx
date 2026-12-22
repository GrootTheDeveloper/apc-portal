import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useSchoolYear } from '../../../hooks/useSchoolYear'
import type { ApiOptions, Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import type { ApplicationList, RecruitmentRound } from '../../recruitment/types'
import { ReviewTab } from './applications/ReviewTab'
import { InterviewsTab } from './InterviewsTab'
import { roundDialogLink } from './questions'
import { RecruitmentHead } from './RecruitmentHead'
import { ResultsTab } from './ResultsTab'
import { RoundDialog } from './RoundDialog'

const EVERY_APPLICATION: ApiOptions = { method: 'POST', body: { pageSize: 200 } }

/** Tuyển thành viên: một trang ba tab, cùng xem một đợt của năm học đang chọn. Đơn mở thành hộp thoại trên trang này. */
export function AdminRecruitmentPage() {
  const { user } = useAuth()
  const year = useSchoolYear()
  const [params] = useSearchParams()
  const rounds = useApi<Page<RecruitmentRound>>(`/admin/recruitment?year=${year}&pageSize=50`)
  const wanted = params.get('roundId')
  // Bình thường là đợt đang mở, không có thì đợt mới nhất; `?roundId=` để mở đúng một đợt khác trong năm.
  const round = useMemo(() => {
    const items = rounds.data?.items ?? []
    return items.find(({ id }) => id === wanted) ?? items.find(({ status }) => status === 'OPEN') ?? items[0]
  }, [rounds.data, wanted])
  const applications = useApi<ApplicationList>(round ? `/admin/recruitment/${round.id}/applications/search` : null, EVERY_APPLICATION)
  const list = applications.data
  const error = rounds.error ?? applications.error

  function reload() {
    rounds.reload()
    applications.reload()
  }

  const isBoard = hasRole(user, 'BOARD')
  const canOpenRound = isBoard && year >= schoolYearOf(new Date())
  const tab = params.get('tab')
  const Tab = tab === 'interviews' ? InterviewsTab : tab === 'results' ? ResultsTab : ReviewTab

  return (
    <main>
      <h1 className="sr-only">Tuyển thành viên</h1>
      {round && list ? (
        <AsyncState loading={false} error={error} empty={false} onRetry={reload}>
          <Tab key={round.id} round={round} list={list} reload={reload} />
        </AsyncState>
      ) : (
        <>
          <RecruitmentHead />
          <AsyncState
            loading={rounds.loading || applications.loading}
            skeleton="cards"
            error={error}
            empty
            emptyText={!isBoard ? 'Chưa có đơn nào vào ban bạn' : canOpenRound ? 'Hiện chưa có đợt tuyển nào đang mở' : `Năm học ${yearLabel(year)} chưa có đợt tuyển nào`}
            emptyNote={
              !isBoard
                ? 'Khi có bạn nộp đơn vào ban của bạn, đơn sẽ hiện ở đây.'
                : canOpenRound
                  ? 'Bạn hãy mở một đợt tuyển mới để bắt đầu nhận và xét đơn.'
                  : 'Bạn chọn năm học khác để xem các đợt đã có nhé.'
            }
            emptyAction={
              canOpenRound && (
                <Link to={roundDialogLink('new', null, params)} className={buttonClass()}>
                  <Icon name="add" className="text-[20px]" />
                  Mở đợt tuyển
                </Link>
              )
            }
            onRetry={reload}
          >
            {null}
          </AsyncState>
        </>
      )}
      <RoundDialog onChanged={reload} />
    </main>
  )
}
