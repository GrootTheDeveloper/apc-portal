import { type ReactNode, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AdminPanel } from '../../../components/AdminPanel'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { buttonClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { Icon } from '../../../components/Icon'
import { PersonAvatar } from '../../../components/PersonAvatar'
import { YearSelect } from '../../../components/YearSelect'
import { ZaloButton } from '../../../components/ZaloButton'
import { useApi } from '../../../hooks/useApi'
import { useToast } from '../../../hooks/useToast'
import { api, ApiError } from '../../../lib/api'
import { yearLabel } from '../../../lib/clubYear'
import { formatDate } from '../../../lib/format'
import { documentHref, type PaperKind, positionLabel, type StatValue, type YearDetail, type YearDocument, yearOptions, type YearProgram } from './types'

const PAPER_LABELS: Record<PaperKind, string> = { PLAN: 'Kế hoạch', PROPOSAL: 'Tờ trình', ROOM: 'Phiếu đăng ký phòng', BUDGET: 'Dự trù kinh phí', REPORT: 'Báo cáo' }
const PAPER_STATUS = { SUBMITTED: 'Đã nộp', APPROVED: 'Đã duyệt', RETURNED: 'Bị trả lại' }

const timeOf = ({ dateLabel, startAt, month }: YearProgram) => dateLabel ?? (startAt ? formatDate(startAt) : `${month!.slice(5)}/${month!.slice(0, 4)}`)

const message = (caught: unknown, fallback: string) => (caught instanceof ApiError ? caught.message : fallback)

function Stat({ value, label, children }: { value: StatValue; label: string; children?: ReactNode }) {
  return (
    <li className="min-w-0 rounded-xl bg-soft px-4 py-2.5">
      {value === null ? <p className="py-1 font-bold text-[#6b4700]">Chưa ghi</p> : <p className="font-display text-[28px] font-extrabold leading-tight [overflow-wrap:anywhere]">{value}</p>}
      <p className="font-bold">{label}</p>
      {children}
    </li>
  )
}

/** Một dòng giấy tờ: tên, ghi chú và nút tải. */
function Paper({ icon = 'description', title, note, href, onClick, busy = false }: { icon?: string; title: string; note: string; href?: string | undefined; onClick?: () => void; busy?: boolean }) {
  const action = 'grid h-11 w-11 shrink-0 place-items-center rounded-lg hover:bg-soft'
  return (
    <li className="flex items-center gap-3 border-t border-[#d5dde8] py-1.5">
      <Icon name={icon} className="text-[24px] text-apc-blue" />
      <p className="min-w-0 flex-1 leading-snug">
        <b className="block [overflow-wrap:anywhere]">{title}</b>
        <span className="text-[14.5px] text-muted">{note}</span>
      </p>
      {href && (
        <a href={href} target="_blank" rel="noreferrer" className={action} aria-label={`Tải ${title}`}>
          <Icon name="download" />
        </a>
      )}
      {onClick && (
        <button type="button" className={action} aria-label={`Tải ${title}`} disabled={busy} onClick={onClick}>
          <Icon name="download" />
        </button>
      )}
    </li>
  )
}

/** Lời dặn viết thành đoạn, cách nhau một dòng trống; đoạn nhiều dòng thì dòng đầu là ý chính. */
function Lesson({ text, title }: { text: string; title: string }) {
  return text
    .split(/\n\s*\n/)
    .filter((part) => part.trim())
    .map((part, index) => {
      const [first, ...rest] = part.trim().split('\n')
      return (
        <div key={index} className="border-t border-[#d5dde8] py-2.5">
          <p className={rest.length > 0 ? 'font-bold' : ''}>{first}</p>
          {rest.length > 0 && <p className="whitespace-pre-line">{rest.join('\n')}</p>}
          <p className="text-[14.5px] text-muted">Ghi sau {title}</p>
        </div>
      )
    })
}

function ProgramModal({ program, copyTo, onClose, onCopied }: { program: YearProgram; copyTo: number | null; onClose: () => void; onCopied: (copied: number) => void }) {
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState('')
  async function copy() {
    if (saving) return
    setSaving(true)
    setFailed('')
    try {
      const { copied } = await api<{ copied: number }>(`/admin/years/${copyTo}/programs/copy`, { body: { [program.source === 'PROGRAM' ? 'programIds' : 'eventIds']: [program.id] } })
      onCopied(copied)
    } catch (caught) {
      setFailed(message(caught, 'Tụi mình chưa chép được. Bạn thử lại giúp nhé.'))
      setSaving(false)
    }
  }
  const papers = program.papers.length + program.documents.length
  return (
    <AdminModal small title={program.title} onClose={onClose}>
      {copyTo !== null && <p className="text-muted">Khi bạn chép sang năm nay, tụi mình chép tên và mô tả, còn người phụ trách sẽ để trống.</p>}
      <p className="mt-2 text-muted">{timeOf(program)}</p>
      {program.description && <p className="mt-1">{program.description}</p>}
      <ul className="mt-3 grid grid-cols-2 gap-2.5">
        <Stat value={program.attendees} label="người tới" />
        <Stat value={program.rating === null ? null : program.rating.toFixed(1).replace('.', ',')} label="hài lòng, trên 5" />
      </ul>
      <h2 className="mb-1.5 mt-4 font-extrabold">Lời dặn cho người sau</h2>
      {program.lesson ? <Lesson text={program.lesson} title={program.title} /> : <p className="border-t border-[#d5dde8] py-2.5 text-muted">Chưa có lời dặn nào.</p>}
      <h2 className="mb-1.5 mt-2 font-extrabold">Giấy tờ</h2>
      {papers === 0 && <p className="border-t border-[#d5dde8] py-2.5 text-muted">Chưa có giấy tờ nào.</p>}
      <ul>
        {program.papers.map((paper) => (
          <Paper key={paper.kind} icon={paper.kind === 'REPORT' ? 'summarize' : 'description'} title={`${PAPER_LABELS[paper.kind]} ${program.title}`} note={`${PAPER_STATUS[paper.status]} ${formatDate(paper.statusDate)}`} />
        ))}
        {program.documents.map((document) => (
          <Paper key={document.id} title={document.title} note="Trong mục Tài liệu" href={documentHref(document)} />
        ))}
      </ul>
      {failed && (
        <p role="alert" className="admin-note admin-note-red mt-3">
          {failed}
        </p>
      )}
      <div className="admin-actions mt-3">
        <ModalCloseButton disabled={saving}>Đóng</ModalCloseButton>
        {copyTo !== null && (
          <Button type="button" disabled={saving} onClick={copy}>
            <Icon name="event_repeat" className="text-[20px]" />
            {saving ? 'Đang chép…' : 'Chép sang năm nay'}
          </Button>
        )}
      </div>
    </AdminModal>
  )
}

function MembersModal({ year, onClose }: { year: number; onClose: () => void }) {
  const { data, loading, error, reload } = useApi<{ items: { id: string; fullName: string; avatarUrl: string | null; department: string | null }[] }>(`/admin/years/${year}/members`)
  return (
    <AdminModal narrow title={`Thành viên năm học ${yearLabel(year)}`} onClose={onClose}>
      <AsyncState loading={loading} error={error} empty={data?.items.length === 0} emptyText="Chưa ghi danh sách thành viên" onRetry={reload}>
        <ul className="divide-y divide-[#d5dde8]">
          {data?.items.map((member) => (
            <li key={member.id} className="flex items-center gap-3 py-2">
              <PersonAvatar name={member.fullName} src={member.avatarUrl} size={36} />
              <span className="min-w-0 leading-snug">
                <Link to={`/admin/members/${member.id}`} className="font-bold text-apc-blue hover:underline">
                  {member.fullName}
                </Link>
                <span className="block text-[14.5px] text-muted">{member.department ?? 'Chưa ghi ban'}</span>
              </span>
            </li>
          ))}
        </ul>
      </AsyncState>
    </AdminModal>
  )
}

/** Dải báo tình trạng của năm và nút đi kèm: nhập tay còn thiếu, đã chốt, hay đang mở lại. */
function YearNotice({ year, sparse, onReopen, onLock }: { year: YearDetail; sparse: boolean; onReopen: () => void; onLock: () => void }) {
  const locked = !!year.lockedAt
  const reopened = !locked && year.status === 'CLOSED'
  if (!sparse && !locked && !reopened) return null
  return (
    <>
      <p className="flex min-h-11 min-w-0 flex-[1_1_300px] items-center gap-2.5 rounded-[9px] bg-apc-gold-pale px-3.5 py-2 font-bold">
        <Icon name={sparse ? 'edit_note' : locked ? 'lock_clock' : 'lock_open'} className="text-[#6b4700]" />
        <span>
          {sparse ? (
            'Năm học này được nhập tay nên hiện còn thiếu thông tin người và số liệu.'
          ) : locked ? (
            'Năm học này đã chốt nên bạn chỉ có thể xem lại.'
          ) : (
            <>
              Năm học này đang mở lại, bạn sửa ở{' '}
              <Link to={`/admin/plan?year=${year.year}`} className="text-apc-blue underline">
                Kế hoạch năm
              </Link>{' '}
              rồi khóa lại nhé.
            </>
          )}
        </span>
      </p>
      {locked && !sparse && (
        <Button type="button" variant="outline" onClick={onReopen}>
          <Icon name="lock_open" className="text-[20px]" />
          Mở lại
        </Button>
      )}
      {reopened && (
        <Button type="button" variant="outline" onClick={onLock}>
          <Icon name="lock" className="text-[20px]" />
          Khóa lại
        </Button>
      )}
      {sparse && (
        <Link to={`/admin/years/import?year=${year.year}`} className={buttonClass()}>
          <Icon name="edit" className="text-[20px]" />
          Bổ sung
        </Link>
      )}
    </>
  )
}

/** PAGE-MGT-YEAR-05: xem lại một năm học (FLOW-32). Năm chưa có dữ liệu vẫn mở được. */
export function AdminYearPage() {
  const { startYear = '' } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const { data: year, loading, refreshing, error, reload } = useApi<YearDetail>(`/admin/years/${encodeURIComponent(startYear)}`, undefined, { keepPrevious: true })
  const [dialog, setDialog] = useState<'reopen' | 'lock' | 'members' | YearProgram>()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState('')
  const close = () => setDialog(undefined)

  async function download(kind: 'programs' | 'members') {
    if (exporting) return
    setExporting(true)
    setExportError('')
    try {
      const { id } = await api<{ id: string }>(`/admin/years/${startYear}/export`, { body: { kind } })
      window.location.assign(`/api/portal/exports/${encodeURIComponent(id)}/download`)
    } catch (caught) {
      setExportError(message(caught, 'Tụi mình chưa tạo được tệp. Bạn thử lại giúp nhé.'))
    } finally {
      setExporting(false)
    }
  }

  const isCurrent = year?.year === year?.current
  const { members, applications, accepted, programs, fanpagePosts, fanpageFollowers } = year?.stats ?? {}
  // Năm nhập tay mới có tên chương trình thì chỉ hiện bảng, không hiện một loạt ô "Chưa ghi".
  const sparse = !!year?.isManual && year.officers.length === 0 && [members, applications, accepted, fanpagePosts, fanpageFollowers].every((value) => value === null)
  const paper = (document: YearDocument | null | undefined, title: string, note: string) => document && <Paper title={title} note={note} href={documentHref(document)} />
  const hasPapers = !!year && (!!year.documents.plan || !!year.documents.report || !!year.documents.proposal || !!year.memberList)

  const table = year && (
    <AdminPanel>
      {!sparse && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5">
          <h2 className="mr-auto font-display text-[20px] font-bold">Các chương trình trong năm</h2>
          {year.programs.length > 0 && (
            <>
              <span className="text-[14.5px] text-muted">Bấm vào từng dòng để xem</span>
              <Button type="button" variant="outline" disabled={exporting} onClick={() => download('programs')}>
                <Icon name="download" className="text-[20px]" />
                {exporting ? 'Đang tạo tệp…' : 'Tải danh sách'}
              </Button>
            </>
          )}
        </div>
      )}
      {year.programs.length === 0 ? (
        <p className="border-t border-[#d5dde8] px-4 py-5 text-muted">
          Năm học {yearLabel(year.year)} chưa có chương trình nào.{' '}
          {!year.lockedAt && (
            <Link to={`/admin/plan?year=${year.year}`} className="tap font-bold text-apc-blue underline">
              Mở kế hoạch năm
            </Link>
          )}
        </p>
      ) : (
        <div className="admin-scroll">
          <table className="admin-table year-table [&_td]:!py-3.5 [&_td]:align-middle">
            <thead>
              <tr>
                <th className="max-sm:hidden sm:w-[180px]">Thời gian</th>
                <th>Chương trình</th>
                <th>Người tới</th>
                <th>
                  <span className="sr-only">Xem</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {year.programs.map((program) => (
                // Cả dòng bấm được nhờ lớp phủ của nút tên.
                <tr key={program.id} className="relative cursor-pointer">
                  <td className="whitespace-nowrap font-bold text-muted max-sm:hidden">{timeOf(program)}</td>
                  <td>
                    <button type="button" aria-haspopup="dialog" className="text-left font-bold text-apc-blue after:absolute after:inset-0 hover:underline" onClick={() => setDialog(program)}>
                      {program.title}
                    </button>
                    {program.lesson && (
                      <p className="flex items-center gap-1.5 text-[14.5px] font-bold text-[#6b4700]">
                        <Icon name="sticky_note_2" className="text-[17px]" />
                        Có lời dặn
                      </p>
                    )}
                    <p className="text-[14.5px] text-muted sm:hidden">{timeOf(program)}</p>
                  </td>
                  <td className="font-bold">{program.attendees ?? 'Chưa ghi'}</td>
                  <td className="w-12 text-right">
                    <Icon name="chevron_right" className="align-middle text-muted" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </AdminPanel>
  )

  return (
    <main className="[&_.admin-panel]:overflow-hidden [&_.admin-panel]:rounded-xl">
      <h1 className="sr-only">Năm học{year && ` ${yearLabel(year.year)}`}</h1>
      <div className="list-head">
        <div className="list-head-row">
          <Link to="/admin/years" className="flex min-h-11 items-center gap-2 pr-1 font-bold text-apc-blue hover:underline">
            <Icon name="arrow_back" className="text-[20px]" />
            Các năm
          </Link>
          {year && (
            <>
              <YearSelect value={year.year} options={yearOptions(year.years)} onChange={(next) => navigate(`/admin/years/${next}`)} />
              <YearNotice year={year} sparse={sparse} onReopen={() => setDialog('reopen')} onLock={() => setDialog('lock')} />
              {!isCurrent && !sparse && (
                <Link to={`/admin/years/${year.current}`} className={buttonClass('outline', '!bg-ink !text-paper ml-auto')}>
                  Về năm nay
                </Link>
              )}
            </>
          )}
        </div>
      </div>
      {exportError && (
        <p role="alert" className="admin-note admin-note-red">
          {exportError}
        </p>
      )}

      <AsyncState loading={loading} error={error} refreshing={refreshing} empty={false} onRetry={reload}>
        {year && sparse && table}
        {year && !sparse && (
          <>
            <ul className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <Stat value={year.stats.members} label="thành viên">
                {isCurrent && (
                  <Link to="/admin/members" className="tap font-bold text-apc-blue underline">
                    Xem danh sách
                  </Link>
                )}
                {!!year.memberList && (
                  <button type="button" className="tap font-bold text-apc-blue underline" onClick={() => setDialog('members')}>
                    Xem {year.memberList} bạn
                  </button>
                )}
              </Stat>
              <Stat value={programs ?? null} label={isCurrent ? 'chương trình đề ra' : 'chương trình'} />
              <Stat value={accepted ?? null} label={applications === null ? 'bạn mới' : `bạn mới, trên ${applications} hồ sơ`} />
              <Stat value={fanpagePosts ?? null} label="bài fanpage" />
              <Stat value={fanpageFollowers ?? null} label="người theo dõi" />
            </ul>
            {year.retention && (
              <p className="admin-panel mt-4 px-4 py-2.5">
                {/^\d+\s*%$/.test(year.retention) ? (
                  <>
                    Sau 3 tới 6 tháng còn <b>{year.retention}</b> bạn mới.
                  </>
                ) : (
                  <>Bạn mới sau 3 tới 6 tháng: {year.retention}.</>
                )}{' '}
                Số liệu này được nhập tay từ báo cáo năm.
              </p>
            )}
            <div className="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_350px] min-[1700px]:grid-cols-[minmax(0,1fr)_640px]">
              {table}
              <div className="grid min-w-0 gap-4">
                <section className="admin-panel px-4 py-2.5">
                  <h2 className="mb-1.5 font-display text-[20px] font-bold">Ai giữ vai gì</h2>
                  <ul className="min-[1700px]:grid min-[1700px]:grid-cols-2 min-[1700px]:gap-x-6">
                    {year.officers.map((officer) => (
                      <li key={officer.id} className="flex items-center gap-3 border-t border-[#d5dde8] py-1.5">
                        <PersonAvatar name={officer.fullName} src={officer.avatarUrl} size={36} />
                        <p className="min-w-0 flex-1 leading-snug">
                          <b className="block [overflow-wrap:anywhere]">{officer.fullName}</b>
                          <span className="text-[14.5px] text-muted">{positionLabel(officer.position, officer.department)}</span>
                        </p>
                        <ZaloButton phone={officer.phoneNumber} compactName={officer.fullName} text={`Chào ${officer.fullName.split(/\s+/).at(-1)}, `} />
                      </li>
                    ))}
                    {year.vacancies.map(({ position, department }) => (
                      <li key={`${position}-${department?.id}`} className="flex min-h-11 items-center justify-between gap-3 border-t border-[#d5dde8] py-1.5 text-[14.5px]">
                        <span className="text-muted">{positionLabel(position, department)}</span>
                        <b className="text-[#6b4700]">Chưa ghi</b>
                      </li>
                    ))}
                  </ul>
                  {year.handover && (
                    <Link to={`/admin/years/${year.year}/handover`} className={buttonClass('outline', 'my-1.5')}>
                      <Icon name="swap_horiz" className="text-[20px]" />
                      {year.handover === 'DONE' ? 'Xem bàn giao' : 'Mở bàn giao'}
                    </Link>
                  )}
                </section>
                <section className="admin-panel px-4 py-2.5">
                  <h2 className="mb-1.5 font-display text-[20px] font-bold">Giấy tờ của năm</h2>
                  {hasPapers ? (
                    <ul>
                      {paper(year.documents.plan, 'Kế hoạch năm học', yearLabel(year.year))}
                      {paper(year.documents.report, 'Báo cáo tổng kết năm học', 'Gửi Phòng Công tác sinh viên')}
                      {!!year.memberList && <Paper icon="group" title="Danh sách thành viên" note={`${year.memberList} bạn`} busy={exporting} onClick={() => void download('members')} />}
                      {paper(year.documents.proposal, 'Tờ trình công nhận Ban Chủ nhiệm', year.documents.proposal ? `Hiệu lực từ ${formatDate(year.documents.proposal.effectiveAt)}` : '')}
                    </ul>
                  ) : (
                    <p className="border-t border-[#d5dde8] py-2.5 text-muted">Chưa có giấy tờ nào.</p>
                  )}
                </section>
              </div>
            </div>
          </>
        )}
      </AsyncState>

      {typeof dialog === 'object' && year && (
        <ProgramModal
          program={dialog}
          copyTo={isCurrent ? null : year.current}
          onClose={close}
          onCopied={(copied) => {
            close()
            toast(copied > 0 ? `Đã chép sang kế hoạch ${yearLabel(year.current)}` : `Việc này đã có trong kế hoạch ${yearLabel(year.current)}`, { label: 'Xem kế hoạch', onClick: () => navigate(`/admin/plan?year=${year.current}`) })
          }}
        />
      )}
      {dialog === 'members' && year && <MembersModal year={year.year} onClose={close} />}
      <ConfirmDialog
        open={dialog === 'reopen'}
        title={`Mở lại năm học ${year ? yearLabel(year.year) : ''}?`}
        description="Khi mở lại, Ban Chủ nhiệm sửa được kế hoạch của năm này. Lý do được ghi vào nhật ký, sửa xong bạn nhớ khóa lại nhé."
        reasonLabel="Vì sao cần mở lại"
        confirmLabel="Mở lại năm học"
        onConfirm={async ({ reason }) => {
          await api(`/admin/years/${startYear}/reopen`, { body: { reason } })
          reload()
          toast('Đã mở lại năm học')
        }}
        onClose={close}
        onReload={reload}
      />
      <ConfirmDialog
        open={dialog === 'lock'}
        title={`Khóa lại năm học ${year ? yearLabel(year.year) : ''}?`}
        description="Tụi mình sẽ đếm lại số liệu rồi giữ nguyên từ lúc này. Nếu muốn sửa tiếp, bạn mở lại năm học và ghi lý do nhé."
        reason="none"
        confirmLabel="Khóa lại năm học"
        onConfirm={async () => {
          await api(`/admin/years/${startYear}/lock`, { method: 'POST' })
          reload()
          toast('Đã khóa lại năm học')
        }}
        onClose={close}
        onReload={reload}
      />
    </main>
  )
}
