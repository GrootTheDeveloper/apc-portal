import { type ClipboardEvent, type FormEvent, useState } from 'react'

import { AdminModal, ModalCloseButton } from '../../../../components/AdminModal'
import { AsyncState } from '../../../../components/AsyncState'
import { Button } from '../../../../components/Button'
import { pillClass } from '../../../../components/buttonClass'
import { inputClass } from '../../../../components/formClass'
import { Icon } from '../../../../components/Icon'
import { useApi } from '../../../../hooks/useApi'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { clock } from '../../../../lib/contest'
import { fieldErrors } from '../../../../lib/formErrors'
import { type Contestants, type Results, type Round, ROUND_LABELS, type ScoreLine } from './types'

type Table = { name: string; lines: ScoreLine[] }

const messageOf = (caught: unknown) => (caught instanceof ApiError ? (Object.values(fieldErrors(caught)).flat()[0] ?? caught.message) : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')

type Props = { eventId: string; results: Results; onClose: () => void; onDone: (count: number) => void }

/** Nhập điểm một vòng từ tệp của máy chấm: xem trước, chọn lại tên cho dòng chưa khớp, rồi mới lưu. */
export function ScoreImportDialog({ eventId, results, onClose, onDone }: Props) {
  const people = useApi<Contestants>(`/admin/events/${eventId}/contestants`)
  const [table, setTable] = useState<Table | null>(null)
  const [round, setRound] = useState<Round>(results.hasQualifier && !results.scoredRounds.includes('QUALIFIER') ? 'QUALIFIER' : 'FINAL')
  const [busy, setBusy] = useState<'reading' | 'saving' | null>(null)
  const [over, setOver] = useState(false)
  const [error, setError] = useState('')
  useUnsaved(table !== null && busy !== 'saving')

  const items = people.data?.items ?? []
  const names = new Map(items.map(({ id, fullName }) => [id, fullName]))
  const lines = table?.lines ?? []
  const matched = lines.filter(({ registrationId }) => registrationId)
  const used = new Set(matched.map(({ registrationId }) => registrationId))
  const broken = lines.filter(({ problem }) => problem).length
  const unmatched = lines.length - matched.length - broken
  // Nhập là thay cả vòng: ai đang có điểm mà không có trong tệp thì mất điểm vòng đó.
  const dropped = results.standings.filter((row) => (round === 'FINAL' ? row.final : row.qualifier) && !used.has(row.id))

  async function read(name: string, text: string) {
    if (busy) return
    setBusy('reading')
    setError('')
    try {
      const { rows } = await api<{ rows: ScoreLine[] }>(`/admin/events/${eventId}/scores/inspect`, { method: 'POST', body: { text } })
      setTable({ name, lines: rows })
    } catch (caught) {
      setError(messageOf(caught))
    }
    setBusy(null)
  }

  async function readFile(file: File | undefined) {
    if (!file || busy) return
    if (/\.xlsx?$/i.test(file.name)) return setError('Tụi mình chưa đọc được tệp Excel gốc. Bạn lưu lại với kiểu CSV UTF-8, hoặc chép bảng rồi dán vào ô bên dưới nhé.')
    if (file.size > 500_000) return setError('Tệp này lớn quá. Bạn kiểm tra lại xem đã chọn đúng tệp điểm chưa nhé.')
    try {
      await read(file.name, new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()))
    } catch {
      setError('Tệp này chưa ở dạng UTF-8. Bạn lưu lại với kiểu CSV UTF-8 giúp nhé.')
    }
  }

  function match(line: number, registrationId: string) {
    if (table) setTable({ ...table, lines: table.lines.map((item) => (item.line === line ? { ...item, registrationId: registrationId || null, picked: true } : item)) })
  }

  async function submit(submitted: FormEvent) {
    submitted.preventDefault()
    if (busy || matched.length === 0) return
    setBusy('saving')
    setError('')
    try {
      await api(`/admin/events/${eventId}/scores/${round.toLowerCase()}`, { method: 'PUT', body: { rows: matched.map(({ registrationId, points, seconds }) => ({ registrationId, points, seconds })) } })
      onDone(matched.length)
    } catch (caught) {
      setError(messageOf(caught))
      setBusy(null)
    }
  }

  return (
    <AdminModal small title={results.standings.length > 0 ? 'Nhập lại điểm' : 'Nhập điểm'} onClose={onClose}>
      <AsyncState loading={people.loading} error={people.error} empty={false} onRetry={people.reload}>
        <form noValidate aria-busy={busy !== null} onSubmit={submit}>
          <div className="grid gap-3 px-1 pb-4 sm:px-2">
            {error && (
              <p role="alert" className="admin-note admin-note-red !mb-0">
                {error}
              </p>
            )}
            {!table ? (
              <>
                <label
                  className={`drop-zone relative cursor-pointer ${over ? 'drop-zone-over' : ''}`}
                  onDragOver={(event) => {
                    event.preventDefault()
                    setOver(true)
                  }}
                  onDragLeave={() => setOver(false)}
                  onDrop={(event) => {
                    event.preventDefault()
                    setOver(false)
                    void readFile(event.dataTransfer.files[0])
                  }}
                >
                  <Icon name="upload_file" className="text-[34px] text-apc-blue" />
                  <span className="font-extrabold">{busy === 'reading' ? 'Tụi mình đang đọc tệp…' : 'Kéo tệp CSV vào đây'}</span>
                  <span className="text-[14.5px] text-muted">hoặc bấm để chọn tệp điểm tải từ UMTOJ</span>
                  <input
                    type="file"
                    accept=".csv,text/csv,.txt,.tsv"
                    aria-label="Tệp điểm"
                    disabled={busy !== null}
                    className="absolute inset-0 cursor-pointer opacity-0"
                    onChange={(event) => {
                      void readFile(event.target.files?.[0])
                      event.target.value = ''
                    }}
                  />
                </label>
                <textarea
                  aria-label="Dán bảng điểm từ Excel"
                  placeholder="Hoặc dán bảng điểm từ Excel vào đây"
                  rows={3}
                  className={`${inputClass} resize-none`}
                  value=""
                  readOnly={busy !== null}
                  onChange={() => undefined}
                  onPaste={(event: ClipboardEvent<HTMLTextAreaElement>) => {
                    event.preventDefault()
                    void read('Bảng vừa dán', event.clipboardData.getData('text'))
                  }}
                />
                <p className="text-[14.5px] text-muted">Dòng đầu của bảng cần có tên cột Tài khoản và Điểm. Nếu có cột Thời gian, tụi mình dùng để xếp hạng khi các bạn bằng điểm.</p>
              </>
            ) : (
              <>
                <div className="flex items-center gap-3 rounded-xl bg-soft px-3.5 py-2">
                  <Icon name="description" className="text-[26px] text-apc-blue" />
                  <p className="min-w-0 flex-1 leading-[1.4]">
                    <b className="block truncate">{table.name}</b>
                    <span className="text-[14.5px] text-muted">{lines.length} dòng</span>
                  </p>
                  <Button type="button" variant="text" disabled={busy !== null} onClick={() => setTable(null)}>
                    Đổi tệp
                  </Button>
                </div>
                {results.hasQualifier && (
                  <fieldset>
                    <legend className="mb-1.5 font-extrabold">Điểm của vòng nào</legend>
                    <div className="flex flex-wrap gap-2">
                      {(['QUALIFIER', 'FINAL'] as const).map((value) => (
                        <button key={value} type="button" aria-pressed={round === value} disabled={busy !== null} className={pillClass(round === value)} onClick={() => setRound(value)}>
                          {ROUND_LABELS[value]}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                <div>
                  <h3 className="mb-1.5 font-extrabold">Xem trước</h3>
                  <div className="max-h-[38vh] overflow-y-auto rounded-xl border border-[#D5DDE8]">
                    <table className="w-full table-fixed border-collapse text-left">
                      <thead className="sticky top-0 z-[1] bg-soft text-[14px] text-muted">
                        <tr>
                          <th className="w-[34%] px-2.5 py-2 font-bold">Tài khoản</th>
                          <th className="px-2.5 font-bold">Khớp với thí sinh</th>
                          <th className="w-[76px] px-2.5 text-right font-bold">Điểm</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lines.map((line) => {
                          const known = line.registrationId ? names.get(line.registrationId) : undefined
                          return (
                            <tr key={line.line} className={`border-t border-[#D5DDE8] align-middle ${line.registrationId ? '' : 'bg-apc-red-pale'}`}>
                              <td className="px-2.5 py-2 font-code text-[15px] font-semibold [overflow-wrap:anywhere]">{line.account || '–'}</td>
                              <td className="px-2.5 py-1.5 font-bold [overflow-wrap:anywhere]">
                                {line.problem ? (
                                  <span className="text-[14.5px] text-apc-red-deep">
                                    Dòng {line.line}: {line.problem}
                                  </span>
                                ) : line.picked || !line.registrationId ? (
                                  <select aria-label={`Thí sinh dùng tài khoản ${line.account}`} disabled={busy !== null} className={`${inputClass} !bg-paper`} value={line.registrationId ?? ''} onChange={(event) => match(line.line, event.target.value)}>
                                    <option value="">Chưa khớp thí sinh</option>
                                    {items
                                      .filter(({ id }) => id === line.registrationId || !used.has(id))
                                      .map(({ id, fullName }) => (
                                        <option key={id} value={id}>
                                          {fullName}
                                        </option>
                                      ))}
                                  </select>
                                ) : (
                                  (known ?? 'Thí sinh')
                                )}
                              </td>
                              <td className="px-2.5 text-right font-bold">
                                {line.points ?? '–'}
                                {line.seconds > 0 && <span className="block text-[13.5px] font-normal text-muted">{clock(line.seconds)}</span>}
                              </td>
                            </tr>
                          )
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
                {(unmatched > 0 || broken > 0 || dropped.length > 0) && (
                  <div role="status" className="flex items-center gap-3 rounded-xl bg-apc-gold-pale px-3.5 py-2.5 font-bold leading-[1.5]">
                    <Icon name="warning" className="text-[22px] text-[#6B4700]" />
                    <p className="min-w-0">
                      {unmatched > 0 && `Có ${matched.length} dòng đã khớp và ${unmatched} dòng chưa khớp. Dòng chưa khớp sẽ bị bỏ qua, nhưng bạn có thể chọn lại tên ngay trên dòng đó. `}
                      {broken > 0 && `Có ${broken} dòng chưa đọc được nên sẽ bị bỏ qua. `}
                      {dropped.length > 0 && `Có ${dropped.length} bạn đang có điểm vòng này nhưng không có trong tệp, điểm cũ của các bạn ấy sẽ được bỏ.`}
                    </p>
                  </div>
                )}
              </>
            )}
          </div>
          <div className="admin-actions">
            <ModalCloseButton disabled={busy === 'saving'}>Quay lại</ModalCloseButton>
            {table && (
              <Button type="submit" disabled={busy !== null || matched.length === 0}>
                <Icon name="check" className="text-[20px]" />
                {busy === 'saving' ? 'Đang nhập…' : `Nhập ${matched.length} dòng`}
              </Button>
            )}
          </div>
        </form>
      </AsyncState>
    </AdminModal>
  )
}
