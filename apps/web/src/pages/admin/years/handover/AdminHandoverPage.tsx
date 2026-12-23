import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { buttonClass } from '../../../../components/buttonClass'
import { ConfirmDialog } from '../../../../components/ConfirmDialog'
import { inputClass, labelClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { SaveNote } from '../../../../components/PublishBar'
import { useApi } from '../../../../hooks/useApi'
import { useAutoSave } from '../../../../hooks/useAutoSave'
import { useToast } from '../../../../hooks/useToast'
import { api, ApiError } from '../../../../lib/api'
import { yearLabel } from '../../../../lib/clubYear'
import { formatDate, formatDayMonth } from '../../../../lib/format'
import { pathErrors } from '../../../../lib/formErrors'
import { YearFileDialog } from '../../plan/PlanDialogs'
import { documentHref } from '../types'
import { applyEdits, changedItems, type Edit, type Edits, type Handover, type Line, type PaperKey, peopleLabels, roleChanges, withoutReceiver } from './handover'
import { AssetsStep, PeopleStep, type StepProps, TasksStep } from './HandoverSteps'

const PAPERS: { key: PaperKey; label: string }[] = [
  { key: 'minutes', label: 'Biên bản họp bầu' },
  { key: 'proposal', label: 'Tờ trình công nhận' },
  { key: 'decision', label: 'Quyết định công nhận' },
]
const NEXT_LABEL = ['Tiếp: việc đang dở', 'Tiếp: đồ dùng chung', 'Tiếp: xem lại']
type StepNumber = 1 | 2 | 3 | 4

/** PAGE-MGT-YEAR-08: bàn giao cho nhiệm kỳ mới, bốn bước tự lưu. Mở từ Sang năm mới, hoặc từ trang của năm đó khi đã sang năm. */
export function AdminHandoverPage() {
  const { startYear } = useParams()
  const { data, loading, error, reload } = useApi<Handover>(`/admin/years/${startYear}/handover`)
  return (
    <main>
      <AsyncState loading={loading} error={error} empty={false} onRetry={reload}>
        {/* Lên lịch xong thì dựng lại: danh sách từ đó là danh sách đã chốt. */}
        {data && <HandoverForm key={`${data.year}-${data.status === 'DRAFT'}`} data={data} reload={reload} />}
      </AsyncState>
    </main>
  )
}

function HandoverForm({ data, reload }: { data: Handover; reload: () => void }) {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [edits, setEdits] = useState<Edits>({})
  const [advisors, setAdvisors] = useState(data.advisors ?? '')
  const [dialog, setDialog] = useState<PaperKey | 'schedule'>()
  const [exporting, setExporting] = useState(false)
  const [moving, setMoving] = useState(false)
  const url = `/admin/years/${data.year}/handover`
  const sent = useRef<{ edits: Edits; advisors: string }>({ edits: {}, advisors })
  const version = useRef(data.updatedAt)
  useEffect(() => {
    // Bản tải về có thể tới sau một lần lưu mới hơn.
    if (data.updatedAt && (!version.current || data.updatedAt > version.current)) version.current = data.updatedAt
  }, [data.updatedAt])

  const patch = async (body: object) => {
    const saved = await api<{ updatedAt: string }>(url, { method: 'PATCH', body: { ...body, updatedAt: version.current } })
    version.current = saved.updatedAt
  }
  const save = useAutoSave({ edits, advisors }, async (value) => {
    await patch({ items: changedItems(value.edits, sent.current.edits), ...(value.advisors !== sent.current.advisors && { advisors: value.advisors }) })
    sent.current = value
  })

  const step = Math.min(4, Math.max(1, Number(params.get('step')) || 1)) as StepNumber
  const scheduled = data.status !== 'DRAFT'
  const lines = applyEdits(data.lines, edits, data.people)
  const of = (kind: Line['kind']) => lines.filter((line) => line.kind === kind)
  const missing = { ROLE: withoutReceiver(lines, 'ROLE'), TASK: withoutReceiver(lines, 'TASK'), ASSET: withoutReceiver(lines, 'ASSET') }
  const accepted = lines.filter((line) => line.acceptedAt).length
  const changes = roleChanges(lines)
  const errors = Object.fromEntries(Object.entries(pathErrors(save.error)).map(([path, messages]) => [path.replace(/^items\./, ''), messages]))

  const edit = (key: string, change: Edit) => setEdits((all) => ({ ...all, [key]: { ...all[key], ...change } }))
  const labels = useMemo(() => peopleLabels(data.people), [data.people])
  const stepProps: Omit<StepProps, 'lines'> = { people: data.people, labels, scheduled, readOnly: data.locked, errors, onEdit: edit }

  /** Lưu phần đang gõ rồi mới đổi bước; tải lại để gợi ý người nhận đồ chung theo người mới vừa chọn. */
  async function goTo(next: StepNumber) {
    if (next === step || moving) return
    setMoving(true)
    try {
      await save.flush()
      setParams({ step: String(next) })
      window.scrollTo({ top: 0 })
      if (!scheduled) reload()
    } catch {
      // Lỗi đã hiện ở dòng Đã lưu và ở đúng ô.
    }
    setMoving(false)
  }

  async function schedule() {
    await save.flush()
    await api(`${url}/schedule`, { body: { updatedAt: version.current } })
    reload()
    toast('Đã lên lịch bàn giao. Các bạn nhận việc sẽ thấy ở Bảng tin.')
  }

  async function download() {
    setExporting(true)
    try {
      await save.flush()
      const file = await api<{ id: string }>(`${url}/export`, { body: {} })
      window.location.assign(`/api/portal/exports/${encodeURIComponent(file.id)}/download`)
    } catch (caught) {
      toast(caught instanceof ApiError ? caught.message : 'Tụi mình chưa tải được biên bản. Bạn thử lại giúp nhé.')
    }
    setExporting(false)
  }

  const tiles: { title: string; note: string; done: boolean }[] = [
    { title: 'Người mới', note: missing.ROLE > 0 ? `Còn ${missing.ROLE} vai chưa chọn` : 'Chọn người và lời dặn', done: missing.ROLE === 0 },
    { title: 'Việc đang dở', note: missing.TASK > 0 ? `Còn ${missing.TASK} chưa giao` : `${of('TASK').length} việc`, done: missing.TASK === 0 },
    { title: 'Đồ dùng chung', note: missing.ASSET > 0 ? `Còn ${missing.ASSET} chưa giao` : `${of('ASSET').length} món`, done: missing.ASSET === 0 },
    { title: 'Xem lại', note: scheduled ? `${accepted} trên ${lines.length} phần đã nhận` : 'Giấy bầu và quyền', done: scheduled },
  ]
  const warning = [
    missing.ROLE > 0 && `Còn ${missing.ROLE} vai chưa chọn người`,
    missing.TASK > 0 && `Còn ${missing.TASK} việc chưa có người nhận`,
    missing.ASSET > 0 && `Còn ${missing.ASSET} món chưa có người nhận`,
  ][step - 1]
  const blocked = !data.canSchedule ? `Từ ${formatDate(data.opensAt)} bạn mới lên lịch được, giờ cứ soạn dần nhé.` : changes.board < 2 ? 'Ban Chủ nhiệm mới cần ít nhất 2 người thì mới lên lịch được.' : ''

  return (
    <>
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1">
        <h1 className="font-display text-[28px] font-bold leading-tight max-sm:text-[23px]">Bàn giao nhiệm kỳ {yearLabel(data.year)}</h1>
        {scheduled ? (
          <span className="admin-badge admin-badge-blue">{data.status === 'DONE' ? 'Đã bàn giao xong' : `Đã lên lịch ngày ${formatDayMonth(data.effectiveAt)}`}</span>
        ) : (
          !data.canSchedule && <span className="admin-badge admin-badge-gold">Xem trước: tháng 10/{data.year}</span>
        )}
        <span className="ml-auto max-sm:ml-0">
          <SaveNote save={save} since={data.updatedAt} />
        </span>
      </header>

      <nav aria-label="Các bước bàn giao" className="mb-3">
        <ol className="hidden grid-cols-4 gap-2 md:grid">
          {tiles.map((tile, index) => {
            const number = (index + 1) as StepNumber
            const active = number === step
            return (
              <li key={tile.title}>
                <button
                  type="button"
                  aria-current={active ? 'step' : undefined}
                  disabled={moving}
                  onClick={() => void goTo(number)}
                  className={`flex min-h-[62px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left leading-snug ${active ? 'bg-ink text-paper' : tile.done && number < step ? 'bg-apc-blue-pale text-[#0b4a94]' : 'bg-soft text-ink hover:bg-apc-blue-pale'}`}
                >
                  <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full font-extrabold ${active ? 'bg-apc-gold text-ink' : tile.done && number < step ? 'bg-apc-blue text-paper' : 'bg-paper text-muted'}`}>
                    {tile.done && !active && number < step ? <Icon name="check" className="text-[20px]" /> : number}
                  </span>
                  <span className="min-w-0">
                    <b className="block">{tile.title}</b>
                    <span className="text-[14.5px]">{tile.note}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
        <p className="flex items-center gap-2.5 font-bold text-muted md:hidden">
          Bước {step} trên 4
          <span aria-hidden className="grid flex-1 grid-cols-4 gap-1.5">
            {tiles.map(({ title }, index) => (
              <span key={title} className={`h-[7px] rounded-full ${index < step ? 'bg-apc-blue' : 'bg-[#d5dde8]'}`} />
            ))}
          </span>
        </p>
      </nav>

      <div className={step < 4 ? 'grid items-start gap-4 xl:grid-cols-[1fr_290px]' : ''}>
        {step === 1 && <PeopleStep {...stepProps} lines={of('ROLE')} unseated={data.unseated} />}
        {step === 2 && <TasksStep {...stepProps} lines={of('TASK')} chair={lines.find((line) => line.key === 'ROLE:CHAIR')?.to ?? null} />}
        {step === 3 && <AssetsStep {...stepProps} lines={of('ASSET')} />}
        {step < 4 && (
          <aside className="rounded-[14px] bg-ink px-4 py-3.5 text-paper max-xl:hidden">
            <h2 className="font-display text-[21px] font-bold text-apc-gold-soft">Ngày {formatDate(data.effectiveAt)}</h2>
            <p className="font-bold">Ban cũ chỉ thôi quyền khi người mới đã bấm Đã nhận.</p>
            <img src="/assets/mascot/nhom_bangiao.webp" alt="" className="mx-auto mt-3 w-full max-w-[240px]" />
          </aside>
        )}
        {step === 4 && (
          <div className="grid gap-3 lg:grid-cols-2">
            <section className="rounded-[14px] border border-[#d5dde8] px-4 py-3">
              <h2 className="mb-1 font-display text-[21px] font-bold">Giấy bầu Ban Chủ nhiệm</h2>
              <ul>
                {PAPERS.map(({ key, label }) => {
                  const document = data.papers[key]
                  const href = document && documentHref(document)
                  return (
                    <li key={key} className="flex items-center gap-2.5 border-t border-[#d5dde8] py-2">
                      <Icon name={document ? 'check_circle' : 'error'} className={`text-[22px] ${document ? 'text-apc-blue' : 'text-[#6b4700]'}`} />
                      <span className="min-w-0 flex-1 leading-snug">
                        <b className="block">{label}</b>
                        <span className={`text-[14.5px] ${document ? 'text-muted' : 'text-[#6b4700]'}`}>{document ? 'Đã đính kèm' : 'Chưa đính kèm'}</span>
                      </span>
                      {href ? (
                        <a href={href} target="_blank" rel="noreferrer" className={buttonClass('outline')}>
                          Xem<span className="sr-only"> {label}</span>
                        </a>
                      ) : (
                        <Button variant="outline" disabled={data.locked} onClick={() => setDialog(key)}>
                          <Icon name="attach_file" className="text-[20px]" />
                          Đính kèm tệp<span className="sr-only">: {label}</span>
                        </Button>
                      )}
                    </li>
                  )
                })}
              </ul>
              <p className="mb-3 text-[14.5px] text-muted">Nếu còn thiếu giấy tờ, tụi mình sẽ nhắc, bạn vẫn lên lịch bàn giao được.</p>
              <label className={labelClass}>
                Cố vấn năm {yearLabel(data.year)}
                <input className={inputClass} placeholder="Họ tên thầy cô, phần này không tạo tài khoản" maxLength={200} value={advisors} disabled={data.locked} onChange={(event) => setAdvisors(event.target.value)} />
              </label>
            </section>
            <section className="rounded-[14px] bg-apc-blue-pale px-4 py-3">
              <h2 className="mb-1 font-display text-[21px] font-bold">Người được thêm và người không còn quyền</h2>
              <p>
                {scheduled ? 'Lần này có' : 'Sẽ có'} {changes.gain} người được thêm quyền và {changes.lose} người không còn quyền.
              </p>
              <p className="mt-1.5 text-muted">Ban Chủ nhiệm mới hiện có {changes.board} người. Nếu có dưới 2 người thì bạn chưa lên lịch bàn giao được.</p>
              {scheduled && (
                <p className="mt-1.5 font-bold">
                  {accepted === lines.length ? 'Mọi phần đều có người nhận rồi.' : `${accepted} trên ${lines.length} phần đã có người bấm Đã nhận. Bạn nào chưa nhận thì bạn nhắn nhắc giúp nhé.`}
                </p>
              )}
              <Button variant="text" className="mt-2 !px-2" disabled={exporting} onClick={() => void download()}>
                <Icon name="download" className="text-[20px]" />
                {exporting ? 'Đang chuẩn bị…' : 'Tải biên bản'}
              </Button>
            </section>
          </div>
        )}
      </div>

      <footer className="mt-4 flex flex-wrap items-center justify-end gap-2.5 border-t border-[#d5dde8] pt-3">
        {step < 4 && warning && (
          <p className="mr-auto flex items-center gap-2 font-bold text-apc-red-deep max-sm:w-full">
            <Icon name="error" className="text-[21px]" />
            {warning}
          </p>
        )}
        {step === 4 && !scheduled && blocked && <p className="mr-auto text-muted">{blocked}</p>}
        {step === 1 ? (
          <Link to={data.year > data.current ? '/admin/years/rollover' : `/admin/years/${data.year}`} className={buttonClass('outline')}>
            <Icon name="arrow_back" className="text-[20px]" />
            Quay lại
          </Link>
        ) : (
          <Button variant="outline" disabled={moving} onClick={() => void goTo((step - 1) as StepNumber)}>
            <Icon name="arrow_back" className="text-[20px]" />
            Quay lại
          </Button>
        )}
        {step < 4 && (
          <Button disabled={moving} onClick={() => void goTo((step + 1) as StepNumber)}>
            {NEXT_LABEL[step - 1]}
            <Icon name="arrow_forward" className="text-[20px]" />
          </Button>
        )}
        {step === 4 && !scheduled && (
          <Button disabled={!!blocked || data.locked} onClick={() => setDialog('schedule')}>
            Lên lịch ngày {formatDayMonth(data.effectiveAt)}
            <Icon name="arrow_forward" className="text-[20px]" />
          </Button>
        )}
      </footer>

      <ConfirmDialog
        open={dialog === 'schedule'}
        title={`Lên lịch bàn giao ngày ${formatDate(data.effectiveAt)}?`}
        description={
          <>
            <p>
              Tụi mình sẽ báo cho các bạn nhận việc ngay bây giờ. Đến ngày đó, bạn nào đã bấm Đã nhận thì có quyền mới, và người cũ thôi quyền: {changes.gain} người thêm quyền, {changes.lose} người không còn quyền.
            </p>
            {missing.ROLE + missing.TASK + missing.ASSET > 0 && <p className="mt-2 font-bold">Còn {missing.ROLE + missing.TASK + missing.ASSET} phần chưa có người nhận. Bạn vẫn chọn thêm được sau khi lên lịch.</p>}
            <p className="mt-2">Sau bước này danh sách không thêm bớt được nữa, chỉ đổi được người chưa nhận.</p>
          </>
        }
        confirmLabel="Lên lịch"
        cancelLabel="Để sau"
        reason="none"
        onConfirm={schedule}
        onClose={() => setDialog(undefined)}
        onReload={() => window.location.reload()}
      />
      {dialog && dialog !== 'schedule' && (
        <YearFileDialog
          title={PAPERS.find(({ key }) => key === dialog)!.label}
          note="Tệp được cất ở mục Tài liệu, chỉ Ban Chủ nhiệm mở được."
          success="Đã đính kèm tệp"
          document={{ category: 'Biên bản và văn bản', allowedRoles: ['BOARD'], reason: `Giấy bầu Ban Chủ nhiệm ${yearLabel(data.year)}` }}
          attach={async (documentId) => {
            await save.flush()
            await patch({ papers: { [dialog]: documentId } })
          }}
          onClose={() => setDialog(undefined)}
          onDone={(message) => {
            setDialog(undefined)
            reload()
            toast(message)
          }}
        />
      )}
    </>
  )
}
