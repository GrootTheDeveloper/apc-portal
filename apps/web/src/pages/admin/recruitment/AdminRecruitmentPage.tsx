import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AdminModal } from '../../../components/AdminModal'
import { AsyncState } from '../../../components/AsyncState'
import { buttonClass } from '../../../components/buttonClass'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { useUnsaved } from '../../../hooks/useUnsaved'
import type { ApiOptions, Page } from '../../../lib/api'
import { hasRole } from '../../../lib/auth'
import { parseSchoolYear, schoolYearOf, yearLabel } from '../../../lib/clubYear'
import type { AdminRoundRow, ApplicationList, RecruitmentReminder } from '../../recruitment/types'
import { ReviewTab } from './applications/ReviewTab'
import { InterviewsTab } from './InterviewsTab'
import { roundDialogLink } from './questions'
import { RecruitmentHead } from './RecruitmentHead'
import type { NewAccounts } from './recruitmentPath'
import { ResultsTab } from './ResultsTab'
import { chooseRound, RoundContext } from './roundChoice'
import { RoundDialog } from './RoundDialog'
import { WaitingList } from './WaitingList'
import { REMINDERS_PATH } from './waitingText'

const EVERY_APPLICATION: ApiOptions = { method: 'POST', body: { pageSize: 1000 } }

/** Tuyển thành viên: một trang ba tab, cùng xem một đợt của năm học đang chọn. Đơn mở thành hộp thoại trên trang này. */
export function AdminRecruitmentPage() {
  const { user } = useAuth()
  const [params] = useSearchParams()
  // Mỗi năm một hai đợt nên tải hết một lần, đổi năm hay đổi đợt không phải chờ.
  const rounds = useApi<Page<AdminRoundRow> & { wholeRound: boolean }>('/admin/recruitment?pageSize=100')
  const wanted = params.get('roundId')
  const choice = chooseRound(rounds.data?.items ?? [], { roundId: wanted, year: params.has('year') ? parseSchoolYear(params.get('year')) : null })
  const { year, round } = choice
  const applications = useApi<ApplicationList>(round ? `/admin/recruitment/${round.id}/applications/search` : null, EVERY_APPLICATION)
  const list = applications.data
  // Mật khẩu tạm chỉ hiện một lần: đổi tab, đổi đợt vẫn còn, chưa chép, chưa nhắn mà rời trang thì hỏi lại.
  const [accounts, setAccounts] = useState<NewAccounts>({})
  useUnsaved(Object.values(accounts).some(({ sent }) => !sent), undefined, {
    title: 'Còn mật khẩu tạm chưa nhắn',
    text: 'Mật khẩu tạm chỉ hiện ở tab Báo kết quả. Bạn rời trang Tuyển thì cần cấp lại mật khẩu cho người chưa được nhắn.',
    leave: 'Đi tiếp',
    stay: 'Quay lại nhắn',
  })
  const error = rounds.error ?? applications.error

  function reload() {
    rounds.reload()
    applications.reload()
  }

  const isBoard = hasRole(user, 'BOARD')
  const canOpenRound = isBoard && year >= schoolYearOf(new Date())
  const [messaging, setMessaging] = useState(false)
  const reminders = useApi<{ items: RecruitmentReminder[] }>(canOpenRound && rounds.data && !round ? REMINDERS_PATH : null)
  const waiting = reminders.data?.items.filter(({ contactedAt }) => !contactedAt).length ?? 0
  const tab = params.get('tab')
  const Tab = tab === 'interviews' ? InterviewsTab : tab === 'results' ? ResultsTab : ReviewTab

  const empty =
    wanted && !round
      ? { text: 'Tụi mình không tìm thấy đợt tuyển này', note: 'Có thể link đã cũ, hoặc đợt này không có đơn nào trong phần việc của bạn.' }
      : canOpenRound
        ? { text: 'Hiện chưa có đợt tuyển nào đang mở', note: 'Bạn hãy mở một đợt tuyển mới để bắt đầu nhận và xét đơn.' }
        : isBoard || rounds.data?.wholeRound
          ? { text: `Năm học ${yearLabel(year)} chưa có đợt tuyển nào`, note: isBoard ? 'Bạn chọn năm học khác để xem các đợt đã có nhé.' : 'Khi Ban Chủ nhiệm mở đợt tuyển, đơn của cả đợt sẽ hiện ở đây.' }
          : { text: 'Chưa có đơn nào vào ban bạn', note: 'Khi có bạn nộp đơn vào ban của bạn, đơn sẽ hiện ở đây.' }

  return (
    <RoundContext.Provider value={choice}>
      <main>
        <h1 className="sr-only">Tuyển thành viên</h1>
        {round && list ? (
          <AsyncState loading={false} error={error} empty={false} onRetry={reload}>
            <Tab key={round.id} round={round} list={list} reload={reload} accounts={accounts} setAccounts={setAccounts} />
          </AsyncState>
        ) : (
          <>
            <RecruitmentHead />
            <AsyncState
              loading={rounds.loading || applications.loading}
              error={error}
              empty
              emptyText={empty.text}
              emptyNote={empty.note}
              emptyAction={
                wanted && !round ? (
                  <Link to="/admin/recruitment" className={buttonClass()}>
                    Xem đợt hiện tại
                  </Link>
                ) : (
                  canOpenRound && (
                    <div className="grid justify-items-center gap-4">
                      <Link to={roundDialogLink('new', null, params)} className={buttonClass()}>
                        <Icon name="add" className="text-[20px]" />
                        Mở đợt tuyển
                      </Link>
                      {waiting > 0 && (
                        <p className="flex flex-wrap items-center justify-center gap-x-3">
                          <span className="flex items-center gap-2">
                            <Icon name="hourglass_top" className="text-[20px] text-apc-gold-deep" />
                            Hiện có {waiting} bạn đang chờ đợt tuyển sau,
                          </span>
                          <button type="button" className="flex min-h-11 items-center gap-2 font-extrabold text-apc-blue hover:underline" onClick={() => setMessaging(true)}>
                            <Icon name="chat" className="text-[20px]" />
                            Nhắn tin
                          </button>
                        </p>
                      )}
                    </div>
                  )
                )
              }
              onRetry={reload}
            >
              {null}
            </AsyncState>
          </>
        )}
        <RoundDialog onChanged={reload} />
        {messaging && (
          <AdminModal narrow title="Nhắn các bạn đang chờ" onClose={() => setMessaging(false)}>
            <WaitingList />
          </AdminModal>
        )}
      </main>
    </RoundContext.Provider>
  )
}
