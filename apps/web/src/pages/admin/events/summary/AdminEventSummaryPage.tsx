import { type FormEvent, type ReactNode, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { CopyMessage } from '../../../../components/CopyMessage'
import { FieldError } from '../../../../components/FieldError'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { MascotState } from '../../../../components/MascotState'
import { SaveNote } from '../../../../components/PublishBar'
import { useApi } from '../../../../hooks/useApi'
import { useAutoSave } from '../../../../hooks/useAutoSave'
import { useFormErrors } from '../../../../hooks/useFormErrors'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { safeHttpUrl } from '../../../../lib/content'
import { copyText } from '../../../../lib/zalo'
import { EventTabHead } from '../EventHeader'
import { Optional } from '../fields'
import { answerCount, averageText, certificateText, type EventSummary, RATING_LEVELS, reportText } from './summary'

/** PAGE-MGT-EVT-08: tab Tổng kết của một buổi: ai tới, mọi người thấy sao, việc cần làm tiếp và lời dặn cho người làm sau. */
export function AdminEventSummaryPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, reload } = useApi<EventSummary>(id ? `/admin/events/${id}/summary` : null)
  return (
    <main>
      <EventTabHead id={id} onChanged={reload} />
      <AsyncState loading={loading} skeleton="record" error={error} empty={false} onRetry={reload}>
        {data &&
          id &&
          (data.state === 'HELD' ? (
            <SummaryContent key={id} id={id} summary={data} reload={reload} />
          ) : data.state === 'UPCOMING' ? (
            <MascotState kind="empty" title="Buổi này chưa diễn ra" text="Khi buổi xong và bạn chốt điểm danh, số người tham dự, cảm nhận và góp ý sẽ có ở đây." />
          ) : (
            <MascotState kind="empty" title="Buổi này đã hủy" text="Buổi không diễn ra nên không có gì để tổng kết." />
          ))}
      </AsyncState>
    </main>
  )
}

function SummaryContent({ id, summary, reload }: { id: string; summary: EventSummary; reload: () => void }) {
  const { present, registered, firstTimers, ratings, comments } = summary
  const answers = answerCount(ratings)
  const average = averageText(ratings)
  const most = Math.max(...ratings)
  const finalized = summary.attendanceFinalizedAt !== null
  const asked = summary.surveyEnabled && summary.audience === 'PUBLIC'

  return (
    <div className="grid items-start gap-[18px] text-[16px] lg:grid-cols-[minmax(0,1fr)_334px]">
      <div className="grid min-w-0 gap-4">
        {!finalized && (
          <div className="flex min-h-[50px] flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-apc-gold-pale py-1.5 pl-4 pr-2">
            <Icon name="how_to_reg" className="text-[24px] text-[#8A5B00]" />
            <p className="min-w-0 flex-1 basis-[200px] py-1 font-bold">Buổi này chưa chốt điểm danh nên số người có mặt còn có thể đổi.</p>
            {summary.editable && (
              <Link to={`/admin/events/${id}/attendance`} className={buttonClass('blue')}>
                Mở Điểm danh
              </Link>
            )}
          </div>
        )}
        <div className="grid gap-2.5 sm:grid-cols-3">
          <Tile className="bg-apc-blue text-paper" value={present}>
            {registered > 0 ? `có mặt trên ${registered} bạn giữ chỗ` : 'bạn có mặt'}
          </Tile>
          {average ? (
            <Tile className="bg-apc-gold" value={average}>
              trên 5, theo {answers} bạn trả lời
            </Tile>
          ) : (
            <Tile className="bg-soft" value={0}>
              bạn trả lời khảo sát
            </Tile>
          )}
          <Tile className="bg-soft" value={firstTimers}>
            bạn lần đầu tới APC
          </Tile>
        </div>

        {answers === 0 ? (
          <section>
            <Heading>Cảm nhận của mọi người</Heading>
            <p className="rounded-xl bg-soft px-3.5 py-3 text-muted">
              {asked ? 'Chưa ai trả lời khảo sát. Bạn nhắc mọi người trong nhóm một câu nhé, mỗi bạn chỉ mất vài giây.' : 'Buổi này không hỏi cảm nhận người tham dự.'}
            </p>
          </section>
        ) : (
          <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <section>
              <Heading>Cảm nhận của mọi người</Heading>
              <ul className="grid gap-2">
                {RATING_LEVELS.map(({ label, icon, bar }, index) => (
                  <li key={label} className="flex items-center gap-2.5">
                    <Icon name={icon} className="text-[26px]" />
                    <span className="w-[72px] shrink-0 font-bold leading-tight">{label}</span>
                    <span aria-hidden className="h-4 flex-1 overflow-hidden rounded-[5px] bg-soft">
                      <span className={`block h-full rounded-[5px] ${bar}`} style={{ width: `${(ratings[index]! / most) * 100}%` }} />
                    </span>
                    <b className="w-[26px] text-right">{ratings[index]}</b>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <Heading>Góp ý</Heading>
              {comments.length === 0 ? (
                <p className="rounded-xl bg-soft px-3.5 py-2.5 text-muted">Chưa có góp ý nào.</p>
              ) : (
                <ul className="grid max-h-[420px] gap-2 overflow-y-auto">
                  {comments.map((comment, index) => (
                    <li key={index} className="whitespace-pre-line rounded-xl bg-soft px-3.5 py-2.5 [overflow-wrap:anywhere]">
                      {comment}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}

        <HandoverNote id={id} note={summary.handoverNote ?? ''} editable={summary.editable} />
      </div>

      <NextSteps id={id} summary={summary} reload={reload} />
    </div>
  )
}

const Heading = ({ children }: { children: ReactNode }) => <h2 className="mb-2.5 text-[14px] font-extrabold uppercase text-muted">{children}</h2>

const Tile = ({ className, value, children }: { className: string; value: ReactNode; children: ReactNode }) => (
  <p className={`rounded-[14px] px-[18px] py-[15px] font-bold max-sm:flex max-sm:items-baseline max-sm:gap-3 max-sm:py-2.5 ${className}`}>
    <b className="block font-display text-[46px] font-extrabold leading-[1.05] max-sm:text-[36px]">{value}</b>
    {children}
  </p>
)

function HandoverNote({ id, note: initial, editable }: { id: string; note: string; editable: boolean }) {
  const [note, setNote] = useState(initial)
  // Các bản trang này biết: bản lưu chắc chắn đứng đầu, sau đó là những lần gửi chưa rõ đã tới nơi chưa. Bản đang lưu
  // nằm ngoài số này thì người khác vừa viết, API từ chối (409) thay vì ghi đè.
  const known = useRef([initial])
  const save = useAutoSave(note, async (handoverNote) => {
    known.current = [known.current[0]!, ...known.current.slice(1).slice(-8), handoverNote]
    await api(`/admin/events/${id}/wrap-up`, { method: 'PATCH', body: { handoverNote, knownNotes: known.current } })
    known.current = [handoverNote]
  })
  return (
    <section className="rounded-[14px] bg-apc-gold-pale px-[18px] pb-4 pt-3.5">
      <div className="flex min-h-7 flex-wrap items-baseline justify-between gap-x-2.5">
        <h2 id="handover-title" className="font-display text-[20px] font-bold leading-tight">
          Dặn lại người làm sau
        </h2>
        <div role="status" className="text-[15px] [&_.save-note]:text-[#6B4700]">
          <SaveNote save={save} />
        </div>
      </div>
      <p id="handover-hint" className="mb-2 mt-px text-[15px] text-[#6B4700]">
        Năm sau, người tổ chức lại buổi này sẽ thấy lời dặn ở tab Chuẩn bị.
      </p>
      {editable ? (
        <textarea
          aria-labelledby="handover-title"
          aria-describedby="handover-hint"
          rows={2}
          maxLength={2000}
          placeholder="Ví dụ: Mượn thêm hai ổ điện dài, tới sớm 30 phút để thử máy chiếu."
          value={note}
          onChange={(event) => setNote(event.target.value)}
          className="block min-h-[72px] w-full resize-y rounded-[10px] bg-paper px-3.5 py-[11px] leading-[1.45] [field-sizing:content]"
        />
      ) : (
        <p className="whitespace-pre-line rounded-[10px] bg-paper px-3.5 py-[11px] [overflow-wrap:anywhere]">{note || 'Chưa có lời dặn nào.'}</p>
      )}
    </section>
  )
}

/** Cột phải: giấy xác nhận đã mở chưa, rồi bốn việc làm tiếp sau buổi. */
function NextSteps({ id, summary, reload }: { id: string; summary: EventSummary; reload: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const [pending, setPending] = useState<'recap' | 'export' | null>(null)
  const [report, setReport] = useState<string | null>(null)
  const [linking, setLinking] = useState(false)
  const certificates = certificateText(summary.certificates)
  const { recap } = summary
  const wide = 'w-full !justify-start'

  async function run(name: 'recap' | 'export', work: () => Promise<void>) {
    setPending(name)
    try {
      await work()
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')
    } finally {
      setPending(null)
    }
  }

  return (
    <aside className="grid gap-2 rounded-xl border border-[#D5DDE8] px-4 py-[15px]">
      <h2 className="text-[14px] font-extrabold uppercase text-muted">Việc cần làm tiếp</h2>
      <p className="flex items-center gap-2.5 rounded-[9px] bg-apc-blue-pale px-3 py-2.5 font-bold">
        <Icon name="workspace_premium" className="text-[22px] text-apc-blue" />
        {certificates ? `Giấy đã mở cho ${certificates}` : summary.attendanceFinalizedAt ? 'Buổi này chưa có giấy nào' : 'Giấy sẽ mở khi bạn chốt điểm danh'}
      </p>

      {recap?.published && recap.slug ? (
        <a href={`/news/${recap.slug}`} target="_blank" rel="noreferrer" className={buttonClass('outline', wide)}>
          <Icon name="article" className="text-[20px]" />
          Xem tin tổng kết
          <span className="sr-only"> (mở tab mới)</span>
        </a>
      ) : recap && !recap.canOpen ? (
        <p className="px-1 text-[14.5px] text-muted">Tin tổng kết đang do người khác viết.</p>
      ) : (
        (summary.editable || recap) && (
          <Button
            type="button"
            className="w-full"
            disabled={pending !== null}
            onClick={() =>
              run('recap', async () => {
                const postId = recap?.id ?? (await api<{ id: string }>(`/admin/events/${id}/recap`, { method: 'POST' })).id
                navigate(`/admin/content/posts/${postId}`)
              })
            }
          >
            <Icon name="edit_note" className="text-[20px]" />
            {pending === 'recap' ? 'Đang mở…' : !recap ? 'Viết tin tổng kết' : recap.published ? 'Mở tin tổng kết' : 'Viết tiếp tin tổng kết'}
          </Button>
        )
      )}

      <Button
        type="button"
        variant="outline"
        className={wide}
        onClick={async () => {
          const text = reportText(summary)
          if (await copyText(text)) toast('Đã chép báo cáo buổi')
          else setReport(text)
        }}
      >
        <Icon name="content_copy" className="text-[20px]" />
        Chép báo cáo buổi
      </Button>

      <Button
        type="button"
        variant="outline"
        className={wide}
        disabled={pending !== null || summary.present === 0}
        aria-describedby="export-hint"
        onClick={() =>
          run('export', async () => {
            const file = await api<{ id: string }>(`/admin/events/${id}/summary/export`, { method: 'POST' })
            window.location.assign(`/api/portal/exports/${encodeURIComponent(file.id)}/download`)
          })
        }
      >
        <Icon name="download" className="text-[20px]" />
        {pending === 'export' ? 'Đang tạo tệp…' : 'Tải danh sách có mặt'}
      </Button>
      <p id="export-hint" className="-mt-0.5 mb-0.5 ml-1 text-[14.5px] text-muted">
        {summary.present === 0 ? 'Chưa có ai được ghi có mặt.' : 'Họ tên, MSSV, lớp, trường, giờ vào'}
      </p>

      {summary.editable && (
        <Button type="button" variant="outline" className={wide} onClick={() => setLinking(true)}>
          <Icon name="link" className="text-[20px]" />
          Dán link ảnh và hồ sơ
        </Button>
      )}
      <SavedLink url={summary.albumUrl} icon="photo_library">
        Ảnh buổi
      </SavedLink>
      <SavedLink url={summary.dossierUrl} icon="folder_open">
        Hồ sơ buổi
      </SavedLink>

      {report && (
        <AdminModal small title="Báo cáo buổi" onClose={() => setReport(null)}>
          <CopyMessage to="person" label="Báo cáo soạn sẵn" text={report} />
        </AdminModal>
      )}
      {linking && (
        <LinksDialog
          id={id}
          summary={summary}
          onClose={() => setLinking(false)}
          onDone={() => {
            setLinking(false)
            reload()
            toast('Đã lưu link')
          }}
        />
      )}
    </aside>
  )
}

function SavedLink({ url, icon, children }: { url: string | null; icon: string; children: ReactNode }) {
  const href = safeHttpUrl(url)
  if (!href) return null
  return (
    <a href={href} target="_blank" rel="noreferrer" className="flex min-h-11 items-center gap-2 px-1 font-bold text-apc-blue hover:underline">
      <Icon name={icon} className="text-[20px]" />
      {children}
      <span className="sr-only"> (mở tab mới)</span>
    </a>
  )
}

function LinksDialog({ id, summary, onClose, onDone }: { id: string; summary: EventSummary; onClose: () => void; onDone: () => void }) {
  const errors = useFormErrors()
  const [links, setLinks] = useState({ albumUrl: summary.albumUrl ?? '', dossierUrl: summary.dossierUrl ?? '' })
  const [pending, setPending] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending) return
    errors.reset()
    setPending(true)
    try {
      const next = { albumUrl: links.albumUrl.trim() || null, dossierUrl: links.dossierUrl.trim() || null }
      // Chỉ gửi link vừa đổi, để không ghi đè link người khác mới dán.
      await api(`/admin/events/${id}/wrap-up`, { method: 'PATCH', body: { ...(next.albumUrl !== summary.albumUrl && { albumUrl: next.albumUrl }), ...(next.dossierUrl !== summary.dossierUrl && { dossierUrl: next.dossierUrl }) } })
      onDone()
    } catch (caught) {
      errors.fail(caught)
      setPending(false)
    }
  }

  const field = (name: keyof typeof links, label: string) => (
    <label className={labelClass}>
      <span>
        {label} <Optional />
      </span>
      <input name={name} type="url" maxLength={2000} className={inputClass} placeholder="https://" value={links[name]} aria-invalid={!!errors.fields[name]} onChange={(event) => setLinks({ ...links, [name]: event.target.value })} />
      <FieldError messages={errors.fields[name]} />
    </label>
  )
  return (
    <AdminModal small title="Dán link ảnh và hồ sơ" onClose={onClose}>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid gap-3.5 px-1 pb-4 sm:px-2">
          {errors.message && (
            <p role="alert" className="admin-note admin-note-red mb-0">
              {errors.message}
            </p>
          )}
          {field('albumUrl', 'Link ảnh')}
          {field('dossierUrl', 'Link hồ sơ')}
          <p className="text-[14.5px] text-muted">Bạn mở quyền xem cho cả CLB trước khi dán nhé, tụi mình chỉ lưu đường dẫn.</p>
        </div>
        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending}>
            <Icon name="check" className="text-[20px]" />
            {pending ? 'Đang lưu…' : 'Lưu'}
          </Button>
        </div>
      </form>
    </AdminModal>
  )
}
