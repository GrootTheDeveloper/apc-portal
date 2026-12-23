import { pillClass } from '../../../components/buttonClass'
import { inputClass, labelClass } from '../../../components/formClass'
import { formatDate } from '../../../lib/format'
import { type AudienceForm, GROUP, WHO } from './audienceForm'
import type { AudienceOptions } from './types'

const KINDS = { MEMBERS: 'Thành viên', DEPARTMENTS: 'Theo ban', APPLICANTS: 'Người nộp đơn', EVENT: 'Người giữ chỗ' } as const

type PillsProps<T extends string> = { label: string; choices: [T, string][]; picked: (value: T) => boolean; onPick: (value: T) => void; disabled: boolean }

function Pills<T extends string>({ label, choices, picked, onPick, disabled }: PillsProps<T>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {choices.map(([value, text]) => (
        <button key={value} type="button" className={pillClass(picked(value))} aria-pressed={picked(value)} disabled={disabled} onClick={() => onPick(value)}>
          {text}
        </button>
      ))}
    </div>
  )
}

const entries = <T extends string>(record: Record<T, string>) => Object.entries(record) as [T, string][]
const none = (text: string) => <p className="text-muted">{text}</p>

export function AudiencePicker({ form, options, disabled, onChange }: { form: AudienceForm; options: AudienceOptions; disabled: boolean; onChange: (form: AudienceForm) => void }) {
  const set = (patch: Partial<AudienceForm>) => onChange({ ...form, ...patch })
  const { departments, rounds, events } = options
  const toggle = (id: string) => set({ departmentIds: form.departmentIds.includes(id) ? form.departmentIds.filter((item) => item !== id) : [...form.departmentIds, id] })

  return (
    <div className="grid gap-3">
      <Pills label="Loại người nhận" choices={entries(KINDS)} picked={(kind) => form.kind === kind} onPick={(kind) => set({ kind })} disabled={disabled} />
      <div className="rounded-[10px] bg-soft p-3 [&_.pill:not([aria-pressed=true])]:bg-paper">
        {form.kind === 'MEMBERS' && <Pills label="Thành viên nào" choices={entries(WHO)} picked={(who) => form.who === who} onPick={(who) => set({ who })} disabled={disabled} />}
        {form.kind === 'DEPARTMENTS' &&
          (departments.length === 0 ? (
            none('Chưa có ban nào đang hoạt động nên chưa gửi theo ban được.')
          ) : (
            <Pills label="Chọn ban, được chọn nhiều ban" choices={departments.map(({ id, name }) => [id, name])} picked={(id) => form.departmentIds.includes(id)} onPick={toggle} disabled={disabled} />
          ))}
        {form.kind === 'APPLICANTS' &&
          (rounds.length === 0 && !form.roundId ? (
            none('Chưa có đợt tuyển nào nhận được đơn nên chưa có ai để gửi.')
          ) : (
            <div className="grid gap-3">
              <label className={labelClass}>
                Đợt tuyển
                <select className={inputClass} value={form.roundId || rounds[0]?.id} disabled={disabled} onChange={(event) => set({ roundId: event.target.value })}>
                  {form.roundId && !rounds.some(({ id }) => id === form.roundId) && <option value={form.roundId}>Đợt đã chọn trước đó</option>}
                  {rounds.map(({ id, title }) => (
                    <option key={id} value={id}>{title}</option>
                  ))}
                </select>
              </label>
              <Pills label="Tình trạng đơn" choices={entries(GROUP)} picked={(group) => form.group === group} onPick={(group) => set({ group })} disabled={disabled} />
            </div>
          ))}
        {form.kind === 'EVENT' &&
          (events.length === 0 && !form.eventId ? (
            none('Chưa có sự kiện nào có người giữ chỗ nên chưa có ai để gửi.')
          ) : (
            <label className={labelClass}>
              Sự kiện
              <select className={inputClass} value={form.eventId || events[0]?.id} disabled={disabled} onChange={(event) => set({ eventId: event.target.value })}>
                {form.eventId && !events.some(({ id }) => id === form.eventId) && <option value={form.eventId}>Sự kiện đã chọn trước đó</option>}
                {events.map(({ id, title, startAt }) => (
                  <option key={id} value={id}>{title}, {formatDate(startAt)}</option>
                ))}
              </select>
            </label>
          ))}
      </div>
    </div>
  )
}
