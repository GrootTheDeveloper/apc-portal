import { type ReactNode, useState } from 'react'
import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { Icon } from '../../../../components/Icon'
import { useApi } from '../../../../hooks/useApi'
import { useAuth } from '../../../../hooks/useAuth'
import { useToast } from '../../../../hooks/useToast'
import { hasRole } from '../../../../lib/auth'
import { clock } from '../../../../lib/contest'
import { formatDateTime } from '../../../../lib/format'
import { EventTabHead } from '../EventHeader'
import type { AdminEvent } from '../types'
import { PapersDialog, PublishDialog } from './FinishDialogs'
import { PrizeDialog, WinnersDialog } from './PrizeDialogs'
import { ScoreImportDialog } from './ScoreImportDialog'
import { type Prize, type Results, type Standing, winnersOf } from './types'

const FIRST_SHOWN = 8

type Dialog = { kind: 'scores' | 'papers' | 'publish' } | { kind: 'winners'; prize: Prize } | { kind: 'prize'; prize: Prize | null }

/** Tab Kết quả của cuộc thi: nhập điểm, chọn giải, báo kết quả, cấp giấy. */
export function AdminContestResultsPage() {
  const { id = '' } = useParams<{ id: string }>()
  const toast = useToast()
  const isBoard = hasRole(useAuth().user, 'BOARD')
  const event = useApi<AdminEvent>(id ? `/admin/events/${id}` : null)
  const list = useApi<Results>(id ? `/admin/events/${id}/results` : null)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const reload = () => {
    event.reload()
    list.reload()
  }
  const close = () => setDialog(null)
  const done = (message: string) => {
    close()
    list.reload()
    toast(message)
  }

  const results = list.data
  const info = event.data
  const scored = !!results && results.standings.length > 0
  const finalScored = !!results?.scoredRounds.includes('FINAL')
  const moment = !results ? undefined : results.publishedAt ? 'Đã báo kết quả' : finalScored ? 'Đã thi xong' : scored ? 'Đã có điểm sơ loại' : 'Chưa có điểm'
  // Báo rồi thì điểm và giải chỉ Ban Chủ nhiệm sửa; cuộc thi nháp, đã hủy hay đã lưu trữ thì không ai sửa, báo hay cấp giấy.
  const alive = info?.status === 'PUBLISHED' || info?.status === 'ENDED'
  const editable = !!results && alive && (!results.publishedAt || isBoard)

  return (
    <main>
      <EventTabHead id={id} event={info} reload={reload} moment={moment} />
      <AsyncState loading={event.loading || list.loading} error={list.error ?? event.error} empty={false} refreshing={list.refreshing} onRetry={reload}>
        {results && info && (
          <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_330px]">
            {scored ? <Scoreboard results={results} /> : <NoScores onImport={editable ? () => setDialog({ kind: 'scores' }) : undefined} />}
            <div className="grid gap-3.5">
              <Step title="1. Điểm">
                {scored ? (
                  <>
                    <p className="mb-2.5 font-bold">
                      <b className="mr-2 font-display text-[44px] font-extrabold leading-none text-apc-blue">{results.standings.length}</b>
                      bạn đã có điểm
                    </p>
                    {editable && (
                      <Button type="button" variant="outline" className="w-full" onClick={() => setDialog({ kind: 'scores' })}>
                        <Icon name="upload_file" className="text-[20px]" />
                        {finalScored ? 'Nhập lại điểm' : 'Nhập điểm chung kết'}
                      </Button>
                    )}
                  </>
                ) : (
                  <p className="text-muted">Hiện chưa có bạn nào có điểm, bạn nhập điểm để bắt đầu.</p>
                )}
              </Step>
              <Step title="2. Giải">
                <ul className="grid gap-2">
                  {results.prizes.map((prize, index) => (
                    <PrizeRow
                      key={prize.id ?? prize.name}
                      prize={prize}
                      winners={winnersOf(results, prize)}
                      first={index === 0}
                      onPick={editable && scored && prize.id ? () => setDialog({ kind: 'winners', prize }) : undefined}
                    />
                  ))}
                </ul>
                {editable && scored && (
                  <Button type="button" variant="text" className="mt-1" onClick={() => setDialog({ kind: 'prize', prize: null })}>
                    <Icon name="add" className="text-[20px]" />
                    Thêm giải
                  </Button>
                )}
              </Step>
              <PublishStep results={results} isBoard={isBoard} alive={alive} ready={finalScored} onOpen={() => setDialog({ kind: 'publish' })} />
              <PapersStep results={results} isBoard={isBoard} alive={alive} ready={finalScored} onOpen={() => setDialog({ kind: 'papers' })} />
            </div>

            {dialog?.kind === 'scores' && (
              <ScoreImportDialog
                eventId={id}
                results={results}
                onClose={close}
                onDone={(count) => done(`Đã nhập điểm của ${count} bạn`)}
              />
            )}
            {dialog?.kind === 'winners' && (
              <WinnersDialog
                key={dialog.prize.id}
                eventId={id}
                prize={dialog.prize}
                standings={results.standings}
                onClose={close}
                onEdit={() => setDialog({ kind: 'prize', prize: dialog.prize })}
                onDone={() => done(`Đã lưu giải ${dialog.prize.name}`)}
              />
            )}
            {dialog?.kind === 'prize' && <PrizeDialog eventId={id} prize={dialog.prize} onClose={close} onDone={done} />}
            {dialog?.kind === 'publish' && (
              <PublishDialog
                event={info}
                results={results}
                onClose={close}
                onPick={(prize) => setDialog({ kind: 'winners', prize })}
                onDone={() => done('Kết quả đã có trên trang cuộc thi')}
              />
            )}
            {dialog?.kind === 'papers' && (
              <PapersDialog eventId={id} results={results} onClose={close} onDone={(count) => done(count > 0 ? `Đã cấp ${count} giấy` : 'Mọi giấy đều đã đúng, không cần cấp thêm')} />
            )}
          </div>
        )}
      </AsyncState>
    </main>
  )
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-2xl border border-[#D5DDE8] px-3.5 pb-3.5 pt-2.5">
      <h2 className="mb-1.5 font-display text-[20px] font-bold">{title}</h2>
      {children}
    </section>
  )
}

/** Nút của bước 3 và 4; chưa tới lượt thì xám, câu bên dưới nói vì sao. */
function StepButton({ icon, label, enabled, main = false, onClick }: { icon: string; label: string; enabled: boolean; main?: boolean; onClick: () => void }) {
  if (!enabled) return <span className="grid min-h-[50px] place-items-center rounded-xl bg-[#DDE4EE] font-extrabold text-muted">{label}</span>
  return (
    <Button type="button" variant={main ? 'primary' : 'outline'} className={`w-full ${main ? '!min-h-[50px] !rounded-xl' : ''}`} onClick={onClick}>
      <Icon name={icon} className="text-[20px]" />
      {label}
    </Button>
  )
}

const note = 'text-[14.5px] text-muted'

type StepProps = { results: Results; isBoard: boolean; alive: boolean; ready: boolean; onOpen: () => void }
/** Có điểm sơ loại rồi thì nói rõ là còn chờ điểm chung kết. */
const waiting = ({ hasQualifier, standings }: Results, first: string) => (hasQualifier && standings.length > 0 ? 'Khi đã có điểm chung kết' : first)
const NOT_ALIVE = 'Cuộc thi đang là bản nháp, đã hủy hoặc đã lưu trữ nên chưa làm được bước này.'

function PublishStep({ results, isBoard, alive, ready, onOpen }: StepProps) {
  const open = results.prizes.reduce((sum, prize) => sum + (winnersOf(results, prize).length < prize.quantity ? 1 : 0), 0)
  const picked = results.standings.some(({ prizeId }) => prizeId)
  if (results.publishedAt)
    return (
      <Step title="3. Báo kết quả">
        <p className={`mb-2.5 ${note}`}>Kết quả đã lên trang cuộc thi từ {formatDateTime(results.publishedAt)}.</p>
        <StepButton icon="content_copy" label="Chép tin cho nhóm" enabled onClick={onOpen} />
      </Step>
    )
  const enabled = alive && ready && picked && isBoard
  return (
    <Step title="3. Báo kết quả">
      {enabled && <p className={`mb-2.5 ${note}`}>{open > 0 ? `Hiện còn ${open} giải chưa chọn đủ, hộp báo kết quả sẽ nhắc bạn.` : 'Các giải đã chọn đủ, bạn có thể báo kết quả rồi.'}</p>}
      <StepButton icon="campaign" label="Báo kết quả" main enabled={enabled} onClick={onOpen} />
      {!enabled && <p className={`mt-1.5 ${note}`}>{!alive ? NOT_ALIVE : ready && picked ? 'Ban Chủ nhiệm sẽ báo kết quả. Bạn nhắn các bạn ấy khi đã chọn giải xong nhé.' : `${ready ? 'Khi đã chọn giải' : waiting(results, 'Khi đã có điểm và chọn giải')}, bạn có thể báo kết quả.`}</p>}
    </Step>
  )
}

function PapersStep({ results, isBoard, alive, ready, onOpen }: StepProps) {
  const { prizes, participation, issued } = results.papers
  const published = results.publishedAt !== null
  const enabled = alive && published && isBoard && prizes + participation > 0
  return (
    <Step title="4. Cấp giấy">
      {enabled && (
        <p className={`mb-2.5 ${note}`}>
          {issued > 0
            ? `Đã cấp ${issued} giấy. Nếu vừa đổi điểm hoặc giải, bạn cấp lại để giấy được cập nhật nhé.`
            : `Giấy tham gia sẽ được cấp cho ${participation} bạn, còn giấy giải thưởng dành cho ${prizes > 0 ? `${prizes} bạn đạt giải` : 'các bạn đạt giải'}.`}
        </p>
      )}
      <StepButton icon="description" label={issued > 0 ? 'Cấp lại giấy' : 'Cấp giấy'} enabled={enabled} onClick={onOpen} />
      {!enabled && <p className={`mt-1.5 ${note}`}>{!alive ? NOT_ALIVE : ready ? (isBoard ? (published ? 'Chưa có bạn nào thi đủ các vòng.' : 'Bạn báo kết quả trước rồi cấp giấy nhé.') : issued > 0 ? `Đã cấp ${issued} giấy.` : 'Ban Chủ nhiệm sẽ cấp giấy cho các bạn.') : `${waiting(results, 'Khi đã có điểm')}, bạn có thể cấp giấy.`}</p>}
    </Step>
  )
}

function PrizeRow({ prize, winners, first, onPick }: { prize: Prize; winners: Standing[]; first: boolean; onPick: (() => void) | undefined }) {
  const tone = winners.length === 0 ? 'bg-soft' : first ? 'bg-apc-gold' : 'bg-apc-gold-pale'
  return (
    <li className={`flex min-h-[58px] items-center gap-2.5 rounded-xl py-[5px] pl-3.5 pr-1.5 ${tone}`}>
      <Icon name="workspace_premium" className="text-[26px]" />
      <p className="min-w-0 flex-1 leading-[1.3]">
        <b className="block font-display text-[18px] font-bold leading-tight [overflow-wrap:anywhere]">{prize.name}</b>
        <span className="text-[14.5px] [overflow-wrap:anywhere]">{winners.map(({ fullName }) => fullName).join(', ') || 'Chưa chọn'}</span>
      </p>
      <span className="whitespace-nowrap rounded-lg bg-paper px-2.5 py-1 text-[14.5px] font-extrabold">{prize.quantity} giải</span>
      <button type="button" disabled={!onPick} onClick={onPick} aria-label={`Chọn người đạt giải ${prize.name}`} className="grid h-11 w-11 shrink-0 place-items-center rounded-[9px] enabled:hover:bg-paper/60 disabled:cursor-not-allowed">
        <Icon name="person_add" className="text-[22px]" />
      </button>
    </li>
  )
}

function NoScores({ onImport }: { onImport: (() => void) | undefined }) {
  return (
    <section className="grid min-h-[352px] place-items-center content-center gap-2 rounded-2xl border-2 border-dashed border-[#9FB0C6] bg-soft px-5 py-8 text-center">
      <Icon name="upload_file" className="text-[64px] text-apc-blue" />
      <h2 className="font-display text-[28px] font-extrabold leading-tight">Chưa có điểm</h2>
      <p className="max-w-[420px] text-balance text-muted">Khi thi xong, bạn tải tệp điểm từ UMTOJ lên để tụi mình xếp hạng giúp nhé. Bạn có thể xem trước rồi mới nhập.</p>
      {onImport && (
        <Button type="button" className="mt-2 !min-h-[50px]" onClick={onImport}>
          <Icon name="upload_file" className="text-[20px]" />
          Nhập điểm
        </Button>
      )}
    </section>
  )
}

function Scoreboard({ results }: { results: Results }) {
  const [all, setAll] = useState(false)
  const { standings, hasQualifier } = results
  const shown = all ? standings : standings.slice(0, FIRST_SHOWN)
  const rest = standings.length - shown.length
  const number = 'whitespace-nowrap px-1.5 py-2 text-center max-sm:last:pr-3.5 sm:px-3'
  const round = `${number} font-bold max-sm:hidden`
  return (
    <section aria-label="Bảng xếp hạng" className="overflow-hidden rounded-2xl border border-[#D5DDE8]">
      <table className="w-full border-collapse text-left">
        <thead className="bg-soft text-[14.5px] text-muted">
          <tr>
            <th className="w-[1%] py-2.5 pl-3.5 pr-1 font-bold">Hạng</th>
            <th className="px-2.5 font-bold">Thí sinh</th>
            {hasQualifier && <th className={round}>Vòng 1</th>}
            {hasQualifier && <th className={round}>Vòng 2</th>}
            <th className={`${number} font-bold`}>{hasQualifier ? <>Tổng<span className="max-sm:hidden"> điểm</span></> : 'Điểm'}</th>
            <th className={`${number} font-bold`}><span className="sm:hidden">Giờ</span><span className="max-sm:hidden">Thời gian</span></th>
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr key={row.id} className="border-t border-[#D5DDE8]">
              <td className="py-2 pl-3.5 pr-1">
                <span className={`grid h-[34px] w-[34px] place-items-center rounded-lg font-display text-[19px] font-extrabold ${row.rank !== null && row.rank <= 3 ? 'bg-apc-gold' : 'bg-soft'}`}>{row.rank}</span>
              </td>
              <td className="px-2.5 py-1.5 leading-[1.35] [overflow-wrap:anywhere]">
                <b className="mr-1.5">{row.fullName}</b>
                {row.notForPrize && <span className="admin-badge !text-ink">Khách, không xét giải</span>}
                <span className="block text-[14.5px] text-muted">{[row.studentId && `MSSV ${row.studentId}`, row.cohort, row.school].filter(Boolean).join(', ')}</span>
              </td>
              {hasQualifier && <td className={round}>{row.qualifier?.points ?? '–'}</td>}
              {hasQualifier && <td className={round}>{row.final?.points ?? '–'}</td>}
              <td className={`${number} font-display text-[20px] font-extrabold`}>{row.points}</td>
              <td className={`${number} font-semibold text-muted`}>{clock(row.seconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rest > 0 && (
        <button type="button" onClick={() => setAll(true)} className="block min-h-12 w-full border-t border-[#D5DDE8] font-extrabold text-apc-blue underline underline-offset-2 hover:bg-soft">
          Xem {rest} bạn còn lại
        </button>
      )}
      <p className="border-t border-[#D5DDE8] px-3.5 py-2 text-[14.5px] text-muted">
        Bảng xếp hạng được tính theo tổng điểm. Thời gian chỉ xét khi các bạn bằng điểm, bạn nào nhanh hơn sẽ đứng trên. Bạn có thể xem thể lệ PDF ở tab Thông tin.
      </p>
    </section>
  )
}
