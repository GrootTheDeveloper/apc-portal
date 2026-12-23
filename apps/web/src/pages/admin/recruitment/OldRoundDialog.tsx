import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { YearSelect } from '../../../components/YearSelect'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError, type Page } from '../../../lib/api'
import { formatDate, formatDayMonth } from '../../../lib/format'
import type { AdminRecruitmentRound, AdminRoundRow } from '../../recruitment/types'
import { copyableQuestions, questionsPayload } from './questions'

type Stats = NonNullable<AdminRoundRow['importedStats']>

/** Đợt cũ nhập tay theo báo cáo năm: chỉ xem số liệu, câu hỏi, và chép câu hỏi sang đợt đang làm. */
export function OldRoundDialog({ round, stats, hasApplications, onClose }: { round: AdminRoundRow; stats: Stats; hasApplications: boolean; onClose: () => void }) {
  const navigate = useNavigate()
  const toast = useToast()
  const [copying, setCopying] = useState(false)
  const [problem, setProblem] = useState('')
  const open = useApi<Page<AdminRoundRow>>('/admin/recruitment?status=OPEN&pageSize=1')
  const draft = useApi<Page<AdminRoundRow>>('/admin/recruitment?status=DRAFT&pageSize=1')
  const target = [...(open.data?.items ?? []), ...(draft.data?.items ?? [])].find(({ id }) => id !== round.id)
  const loading = open.loading || draft.loading
  // Danh sách đợt không kèm câu hỏi.
  const detail = useApi<AdminRecruitmentRound>(`/admin/recruitment/${round.id}`)
  const questions = detail.data?.questions.filter((question) => !question.hidden) ?? []
  const failed = open.error ?? draft.error

  async function copy() {
    if (!target || copying) return
    setCopying(true)
    setProblem('')
    try {
      const { questionsDraft, questions: published, interviewQuestions, departments, updatedAt } = await api<AdminRecruitmentRound>(`/admin/recruitment/${target.id}`)
      const current = questionsDraft ?? published
      const missing = copyableQuestions(current, questions, departments)
      if (missing.length > 0) {
        await api(`/admin/recruitment/${target.id}/questions-draft`, {
          method: 'PATCH',
          body: { questions: questionsPayload([...current, ...missing]), interviewQuestions: interviewQuestions.filter((question) => !question.hidden), updatedAt },
        })
      }
      toast(missing.length > 0 ? `Đã chép ${missing.length} câu sang bản đang soạn` : 'Các câu này đã có đủ ở đợt đang soạn rồi')
      navigate(`/admin/recruitment/${target.id}/questions`)
    } catch (caught) {
      setProblem(caught instanceof ApiError ? caught.message : 'Tụi mình chưa chép được câu hỏi. Bạn thử lại giúp nhé.')
      setCopying(false)
    }
  }

  const share = (count: number) => (stats.applications > 0 ? Math.min(100, (count / stats.applications) * 100) : 0)
  const kept = /^(\d{1,3})\s*%$/.exec(stats.retentionText?.trim() ?? '')?.[1]
  return (
    <AdminModal narrow title={round.title} onClose={onClose}>
      <div className="px-2 pb-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <div role="search" aria-label="Chọn năm học">
            <YearSelect />
          </div>
          <span className="admin-badge admin-badge-gold !text-[14px]">nhập tay</span>
          <span className="flex items-center gap-1.5 font-bold text-muted">
            <Icon name="lock" className="text-[20px]" />
            Đã đóng, chỉ xem
          </span>
        </div>
        <dl className="grid gap-1.5">
          <Bar label="Hồ sơ" value={String(stats.applications)} width={100} />
          <Bar label="Nhận" value={String(stats.accepted)} width={share(stats.accepted)} />
          {stats.retentionText && <Bar label="Sau 3-6 tháng" value={stats.retentionText} width={kept ? Math.min(100, Number(kept)) : 100} dark />}
        </dl>
        <p className="mt-2.5 text-[15px] text-muted">
          Đợt này diễn ra từ {formatDayMonth(round.opensAt)} tới {formatDate(round.closesAt)}. Số liệu được lấy theo báo cáo năm{!hasApplications && ', còn web không lưu đơn của đợt này'}.
        </p>
        {questions.length > 0 && (
          <>
            <h2 className="mb-1.5 mt-3.5 font-extrabold">Câu hỏi đã dùng</h2>
            <ol>
              {questions.map((question, index) => (
                <li key={question.id} className="flex gap-3.5 border-t border-[var(--line)] py-2">
                  <b aria-hidden className="text-apc-blue">
                    {index + 1}
                  </b>
                  <span className="min-w-0 [overflow-wrap:anywhere]">{question.label}</span>
                </li>
              ))}
            </ol>
            <p id="old-copy-hint" className="mt-2 text-[14.5px] text-muted">
              {target ? `Câu hỏi sẽ được chép vào bản đang soạn của ${target.title}. Đơn trên web chưa đổi cho tới khi bạn đưa lên.` : !loading && !failed && 'Bạn mở một đợt tuyển mới trước, rồi mới chép câu hỏi sang được nhé.'}
            </p>
            {!target && failed && (
              <p role="alert" className="admin-note admin-note-red mt-2 flex flex-wrap items-center gap-2">
                Tụi mình chưa tìm được đợt để chép câu hỏi sang.
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    open.reload()
                    draft.reload()
                  }}
                >
                  Thử lại
                </Button>
              </p>
            )}
          </>
        )}
        {(problem || detail.error) && (
          <p role="alert" className="admin-note admin-note-red mt-3">
            {problem || 'Tụi mình chưa tải được câu hỏi của đợt này. Bạn đóng hộp rồi mở lại giúp nhé.'}
          </p>
        )}
      </div>
      <div className="admin-actions">
        <ModalCloseButton>Đóng</ModalCloseButton>
        {questions.length > 0 && (
          <Button type="button" variant="blue" disabled={!target || copying} aria-describedby="old-copy-hint" onClick={() => void copy()}>
            <Icon name="content_copy" className="text-[20px]" />
            {copying ? 'Đang chép…' : 'Chép câu hỏi sang đợt này'}
          </Button>
        )}
      </div>
    </AdminModal>
  )
}

function Bar({ label, value, width, dark = false }: { label: string; value: string; width: number; dark?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <dt className="w-[116px] shrink-0 font-extrabold">{label}</dt>
      <dd className="min-w-0 flex-1">
        <span className={`flex h-[34px] min-w-fit items-center justify-end rounded-lg px-2.5 font-display text-[19px] font-extrabold text-paper ${dark ? 'bg-ink' : 'bg-apc-blue'}`} style={{ width: `${width}%` }}>
          {value}
        </span>
      </dd>
    </div>
  )
}
