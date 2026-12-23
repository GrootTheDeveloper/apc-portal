import { type FormEvent, type ReactNode, useEffect, useState } from 'react'

import { AdminModal, ModalCloseButton, ModalTitle } from '../../../components/AdminModal'
import { Button } from '../../../components/Button'
import type { CropOptions } from '../../../components/CropDialog'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { eventPhoto } from '../../../lib/eventVisual'
import { uploadedImage } from '../../../lib/image'
import { fieldErrors } from '../../../lib/formErrors'
import { formatDayMonth, formatTime, formatWeekday } from '../../../lib/format'
import { type EventFormValues, eventTimes, isContest, isoOf, needsNoSeat, type OptionGroup, optionGroupOf, paperDeadline, validateEventForm } from './eventForm'
import { EventQuestionsDialog } from './EventQuestionsDialog'
import { midSentence, sublineText } from './eventText'
import { CheckField, DepartmentField, FormAlert, Optional } from './fields'
import type { EventDepartments } from './useEventDepartments'

export type { OptionGroup } from './eventForm'

type Props = {
  values: EventFormValues
  departments: EventDepartments
  /** nhóm mở sẵn */
  group?: OptionGroup
  /** lỗi form chính đang báo ở các ô trong hộp này: mở đúng nhóm và đánh dấu sẵn */
  errors?: Record<string, string[]>
  onSave: (values: EventFormValues) => void | Promise<void>
  onClose: () => void
  /** 409, người khác vừa lưu: đọc lại dữ liệu; `values` mới về thì hộp tự điền lại */
  onReload?: () => void
}

type TextKey =
  | 'contactPoint'
  | 'speaker'
  | 'speakerNote'
  | 'bringNote'
  | 'agenda'
  | 'groupUrl'
  | 'mapUrl'
  | 'arriveAt'
  | 'registrationOpensAt'
  | 'registrationClosesAt'
  | 'seriesName'
  | 'partnerName'
  | 'partnerContribution'
  | 'partnerUrl'

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Giá trị hiện có của từng nhóm, hiện trên dòng đang gập. */
function summariesOf(values: EventFormValues, owner: string | undefined): Record<OptionGroup, string> {
  const closes = isoOf(values.registrationClosesAt)
  const until = closes ? `${formatTime(closes)} ${formatDayMonth(closes)}` : isContest(values) && values.qualifierDate ? 'giờ sơ loại' : 'giờ bắt đầu'
  const before = [
    values.arriveAt && `có mặt từ ${values.arriveAt}`,
    values.bringNote && `mang ${midSentence(values.bringNote.replace(/^mang\s+/i, ''))}`,
    values.groupUrl ? 'có link nhóm' : 'chưa có link nhóm',
  ]
  return {
    cover: values.coverImageUrl ? 'Đã có ảnh' : `Chưa có ảnh, đang dùng bìa ${values.eventType}`,
    people: capitalize([owner, values.contactPoint ? `hỏi ${values.contactPoint}` : 'chưa có người trả lời câu hỏi'].filter(Boolean).join(', ')),
    before: capitalize(before.filter(Boolean).join(', ')),
    seats: needsNoSeat(values) ? 'Không cần giữ chỗ' : `Mở tới ${until}, ${values.questions.length ? `${values.questions.length} câu hỏi thêm` : 'chưa có câu hỏi thêm'}`,
    after: `Hỏi cảm nhận: ${values.surveyEnabled ? 'bật' : 'tắt'}. Giấy cho khách: ${values.guestCertificate ? 'bật' : 'tắt'}`,
    series: values.seriesName || 'Không thuộc chuỗi nào',
    partner: values.partnerName || 'Chưa có đơn vị nào',
  }
}

/** Hộp Thêm tùy chọn: bảy nhóm gập, nhóm đang gập cho thấy giá trị hiện có; bên cạnh là thẻ xem thử. */
export function EventOptionsDialog(props: Props) {
  return (
    <AdminModal title="Thêm tùy chọn" onClose={props.onClose}>
      <OptionsForm key={props.values.saved?.updatedAt} {...props} />
    </AdminModal>
  )
}

const groupsOf = (fields: readonly string[]) => [...new Set(fields.flatMap((field) => optionGroupOf(field) ?? []))]

function OptionsForm({ values: initial, departments, group = 'people', errors: given = {}, onSave, onReload }: Props) {
  const [values, setValues] = useState(initial)
  const [open, setOpen] = useState<readonly OptionGroup[]>(() => (Object.keys(given).length > 0 ? groupsOf(Object.keys(given)) : [group]))
  const [pending, setPending] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [asking, setAsking] = useState(false)
  useUnsaved(!pending && JSON.stringify(values) !== JSON.stringify(initial))

  // Ô ở form chính do form chính tự báo, ở đây chỉ kiểm ô của hộp này.
  const problems = Object.fromEntries(Object.entries(validateEventForm(values, { requireDepartment: !departments.isBoard })).filter(([field]) => optionGroupOf(field)))
  const errors = useFormErrors(problems)
  const set = <K extends keyof EventFormValues>(key: K, value: EventFormValues[K]) => setValues((current) => ({ ...current, [key]: value }))

  useEffect(() => {
    if (Object.keys(given).length > 0) errors.reject(given)
    // Chỉ đánh dấu một lần lúc mở, sau đó người dùng sửa tới đâu thì hết đỏ tới đó.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** Mọi lỗi của một ô, kể cả lỗi API nằm sâu bên trong: `agenda.2`. */
  const messagesOf = (name: string) => {
    const found = Object.entries({ ...errors.fields, ...errors.paths }).filter(([key]) => key === name || key.startsWith(`${name}.`))
    return found.length > 0 ? [...new Set(found.flatMap(([, messages]) => messages))] : undefined
  }

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (pending || uploading) return
    const wrong = groupsOf(Object.keys(problems))
    if (wrong.length > 0) {
      setOpen([...new Set([...open, ...wrong])])
      return errors.showAll()
    }
    errors.reset()
    setPending(true)
    try {
      await onSave(values)
    } catch (caught) {
      errors.fail(caught)
      setOpen([...new Set([...open, ...groupsOf(Object.keys(fieldErrors(caught)))])])
      setPending(false)
    }
  }

  const text = (key: TextKey, name: string = key) => ({
    name,
    value: values[key],
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
    className: inputClass,
    'aria-invalid': !!messagesOf(name),
  })

  const summaries = summariesOf(values, departments.ownerText(values))
  const section = (key: OptionGroup, icon: string, title: string, children: ReactNode) => {
    const isOpen = open.includes(key)
    return (
      <details open={isOpen} className={`rounded-xl ${isOpen ? 'shadow-[inset_0_0_0_2px_#1568C9]' : 'shadow-[inset_0_0_0_1px_#D5DDE8]'}`}>
        <summary
          className="flex min-h-[54px] cursor-pointer list-none flex-wrap items-center gap-x-3 px-3.5 py-2 [&::-webkit-details-marker]:hidden"
          onClick={(event) => {
            event.preventDefault()
            setOpen(isOpen ? open.filter((item) => item !== key) : [...open, key])
          }}
        >
          <Icon name={icon} className="text-[23px] text-apc-blue" />
          <b>{title}</b>
          <span className="min-w-0 flex-1 text-right text-[14.5px] text-muted sm:truncate">{!isOpen && summaries[key]}</span>
          <Icon name={isOpen ? 'expand_less' : 'expand_more'} className="text-[24px]" />
        </summary>
        {/* Nhóm đang gập thì không dựng ô, để dán ảnh chỉ vào nhóm đang mở. */}
        {isOpen && <div className="grid gap-3 px-3.5 pb-3.5 pt-0.5">{children}</div>}
      </details>
    )
  }

  const times = eventTimes(values)
  const subline = times.startAt ? sublineText({ ...values, ...times, location: (values.format !== 'online' && values.location) || null, onlineUrl: null, isOnline: values.format !== 'onsite' }) : 'Chưa chọn ngày giờ'

  const name = values.title || 'Buổi chưa đặt tên'
  const crop: CropOptions = {
    card: { label: 'Trên thẻ sự kiện', title: name, note: times.startAt ? `${formatWeekday(times.startAt)}, ${formatTime(times.startAt)}` : 'Chưa chọn ngày giờ' },
    link: { title: name, note: values.capacity ? `Có ${values.capacity} chỗ` : undefined },
  }

  return (
    <>
      <ModalTitle note={values.title.trim() || undefined}>Thêm tùy chọn</ModalTitle>
      <form {...errors.form} noValidate onSubmit={submit}>
        <div className="grid items-start gap-5 px-1 pb-4 sm:px-2 lg:grid-cols-[minmax(0,1fr)_380px]">
          <div className="grid min-w-0 gap-2.5">
            <FormAlert errors={errors} onReload={onReload} />
            <div className="flex items-center gap-3 rounded-xl bg-soft px-3.5 py-3">
              <Icon name="event" className="text-[24px] text-apc-blue" />
              <p className="min-w-0 leading-snug">
                <b className="[overflow-wrap:anywhere]">{values.title || 'Buổi chưa đặt tên'}</b>
                <span className="block text-[14.5px] text-muted">
                  {subline}
                  {values.capacity && `, ${values.capacity} chỗ`}
                </span>
              </p>
            </div>

            {section(
              'cover',
              'image',
              'Ảnh bìa',
              <>
                <img {...uploadedImage(eventPhoto(values.eventType, values.coverImageUrl || null), '480px')} alt="Ảnh bìa đang dùng" width={480} height={160} className="h-40 w-full rounded-[10px] object-cover" />
                <FileUpload purpose="CONTENT_IMAGE" label={values.coverImageUrl ? 'Chọn ảnh khác' : 'Thả ảnh bìa vào đây'} crop={crop} onBusy={setUploading} onUploaded={(id) => set('coverImageUrl', `/api/public/files/${id}`)} />
                {values.coverImageUrl && (
                  <Button type="button" variant="text" className="justify-self-start" onClick={() => set('coverImageUrl', '')}>
                    Dùng lại bìa {values.eventType}
                  </Button>
                )}
              </>,
            )}

            {section(
              'people',
              'groups',
              'Phụ trách',
              <>
                <div className="grid items-start gap-2.5 sm:grid-cols-2">
                  <DepartmentField
                    label="Ban phụ trách"
                    note="Trưởng ban này điểm danh được"
                    value={values.departmentId}
                    required={values.audience === 'DEPARTMENT'}
                    options={departments}
                    error={messagesOf('departmentId')}
                    onChange={(id) => {
                      set('departmentId', id)
                      errors.edited('departmentId')
                    }}
                  />
                  <label className={labelClass}>
                    Người trả lời câu hỏi
                    <span className="text-[14.5px] font-normal text-muted">Tên hiện ở trang sự kiện</span>
                    <input type="text" maxLength={200} {...text('contactPoint')} />
                    <FieldError messages={messagesOf('contactPoint')} />
                  </label>
                </div>
                <label className={labelClass}>
                  <span>
                    Người đứng lớp <Optional />
                  </span>
                  <input type="text" maxLength={200} {...text('speaker')} />
                </label>
                <label className={labelClass}>
                  <span>
                    Vài câu về người đứng lớp <Optional />
                  </span>
                  <textarea rows={2} maxLength={500} {...text('speakerNote')} />
                </label>
              </>,
            )}

            {section(
              'before',
              'backpack',
              'Trước buổi',
              <>
                <div className="grid items-start gap-2.5 sm:grid-cols-[160px_minmax(0,1fr)]">
                  <label className={labelClass}>
                    Có mặt từ
                    <input type="time" {...text('arriveAt')} />
                    <FieldError messages={messagesOf('arriveAt')} />
                  </label>
                  <label className={labelClass}>
                    Mang theo gì
                    <input type="text" maxLength={300} placeholder="Laptop đã sạc đầy" {...text('bringNote')} />
                  </label>
                </div>
                <label className={labelClass}>
                  <span>
                    Buổi này có gì <Optional>mỗi dòng một ý</Optional>
                  </span>
                  <textarea rows={3} {...text('agenda')} />
                  <FieldError messages={messagesOf('agenda')} />
                </label>
                <label className={labelClass}>
                  <span>
                    Link nhóm Zalo <Optional>chỉ người đã giữ chỗ mới thấy</Optional>
                  </span>
                  <input type="url" placeholder="https://zalo.me/g/" {...text('groupUrl')} />
                  <FieldError messages={messagesOf('groupUrl')} />
                </label>
                <label className={labelClass}>
                  <span>
                    Link bản đồ <Optional />
                  </span>
                  <input type="url" placeholder="https://maps.app.goo.gl/" {...text('mapUrl')} />
                  <FieldError messages={messagesOf('mapUrl')} />
                </label>
              </>,
            )}

            {section(
              'seats',
              'how_to_reg',
              'Giữ chỗ',
              needsNoSeat(values) ? (
                <p className="text-muted">Khi buổi nội bộ chưa ghi số chỗ, ai cũng tới được mà không cần giữ chỗ. Nếu muốn mọi người giữ chỗ trước, bạn quay lại điền ô Số chỗ nhé.</p>
              ) : (
                <>
                  <div className="grid items-start gap-2.5 sm:grid-cols-2">
                    <label className={labelClass}>
                      <span>
                        Bắt đầu nhận <Optional>để trống thì nhận ngay</Optional>
                      </span>
                      <input type="datetime-local" {...text('registrationOpensAt')} />
                    </label>
                    <label className={labelClass}>
                      <span>
                        Nhận tới <Optional>để trống thì nhận tới {isContest(values) && values.qualifierDate ? 'giờ sơ loại' : 'giờ bắt đầu'}</Optional>
                      </span>
                      <input type="datetime-local" {...text('registrationClosesAt')} />
                      <FieldError messages={messagesOf('registrationClosesAt')} />
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-[10px] bg-soft px-3.5 py-2">
                    <p>
                      <b>Câu hỏi thêm</b> <span className="text-muted">{values.questions.length ? `${values.questions.length} câu` : 'chưa có câu nào'}</span>
                    </p>
                    <Button type="button" variant="outline" onClick={() => setAsking(true)}>
                      Soạn câu hỏi
                    </Button>
                  </div>
                  <FieldError messages={messagesOf('questions')} />
                </>
              ),
            )}

            {section(
              'after',
              'rate_review',
              'Sau buổi',
              <>
                <CheckField checked={values.surveyEnabled} onChange={(checked) => set('surveyEnabled', checked)} label="Hỏi cảm nhận" note="Người tới dự trả lời một câu ngắn. Tụi mình không ghi lại ai trả lời gì." />
                <CheckField checked={values.guestCertificate} onChange={(checked) => set('guestCertificate', checked)} label="Cấp giấy cho khách" note="Thành viên có mặt luôn có giấy xác nhận, mục này dành cho khách." />
              </>,
            )}

            {section(
              'series',
              'event_repeat',
              'Chuỗi sự kiện',
              <label className={labelClass}>
                Tên chuỗi
                <input type="text" maxLength={100} placeholder="Git cho người mới" {...text('seriesName')} />
              </label>,
            )}

            {section('partner', 'handshake', 'Đơn vị đồng hành', <PartnerFields values={values} text={text} messagesOf={messagesOf} onBusy={setUploading} onLogo={(url) => set('partnerLogoUrl', url)} />)}
          </div>

          <aside aria-label="Xem thử" className="min-w-0 lg:sticky lg:top-0">
            <h2 className="font-display text-[22px] font-bold leading-tight">Xem thử</h2>
            <p className="mb-3 text-muted">Tự cập nhật theo phần bạn điền</p>
            <PreviewCard values={values} subline={subline} />
          </aside>
        </div>

        <div className="admin-actions">
          <ModalCloseButton disabled={pending}>Quay lại</ModalCloseButton>
          <Button type="submit" disabled={pending || uploading}>
            {pending ? 'Đang lưu…' : uploading ? 'Đang tải ảnh…' : 'Lưu'}
          </Button>
        </div>
      </form>

      {asking && (
        <EventQuestionsDialog
          values={values}
          onClose={() => setAsking(false)}
          onSave={(questions) => {
            set('questions', questions)
            errors.edited('questions')
            setAsking(false)
          }}
        />
      )}
    </>
  )
}

type PartnerFieldsProps = {
  values: EventFormValues
  text: (key: TextKey, name?: string) => object
  messagesOf: (name: string) => string[] | undefined
  onBusy: (busy: boolean) => void
  onLogo: (url: string) => void
}

function PartnerFields({ values, text, messagesOf, onBusy, onLogo }: PartnerFieldsProps) {
  const deadline = paperDeadline({ audience: values.audience, startAt: eventTimes(values).startAt, hasPartner: true })
  return (
    <>
      <div className="grid items-start gap-3.5 sm:grid-cols-[170px_minmax(0,1fr)]">
        <div className="grid gap-2">
          <FileUpload purpose="CONTENT_IMAGE" label={values.partnerLogoUrl ? 'Đổi logo' : 'Logo'} onBusy={onBusy} onUploaded={(id) => onLogo(`/api/public/files/${id}`)} />
          {values.partnerLogoUrl && (
            <Button type="button" variant="text" onClick={() => onLogo('')}>
              Bỏ logo
            </Button>
          )}
        </div>
        <div className="grid gap-3">
          <label className={labelClass}>
            Tên đơn vị
            <input type="text" maxLength={100} {...text('partnerName', 'partner.name')} />
            <FieldError messages={messagesOf('partner.name')} />
          </label>
          <label className={labelClass}>
            Đóng góp
            <input type="text" maxLength={200} {...text('partnerContribution', 'partner.contribution')} />
            <FieldError messages={messagesOf('partner.contribution')} />
          </label>
        </div>
      </div>
      <label className={labelClass}>
        <span>
          Link <Optional />
        </span>
        <input type="url" placeholder="Fanpage hoặc website của họ" {...text('partnerUrl', 'partner.url')} />
        <FieldError messages={messagesOf('partner.url')} />
      </label>
      {values.partnerName.trim() && deadline && (
        <p className={`flex items-center gap-2.5 rounded-[10px] px-3.5 py-2.5 ${deadline.overdue ? 'bg-apc-red-pale text-apc-red-deep' : 'bg-soft'}`}>
          <Icon name={deadline.overdue ? 'event_busy' : 'event'} className="text-[22px]" />
          <span>
            <b>Trường cần hồ sơ trước ngày {deadline.day}</b>
            {deadline.overdue ? ', hiện đã quá hạn. Bạn vẫn có thể công bố sự kiện.' : ' vì có đơn vị ngoài trường.'}
          </span>
        </p>
      )}
    </>
  )
}

function PreviewCard({ values, subline }: { values: EventFormValues; subline: string }) {
  const partner = values.partnerName.trim()
  return (
    <>
      <article className="overflow-hidden rounded-[14px] border border-[#D5DDE8]">
        <img {...uploadedImage(eventPhoto(values.eventType, values.coverImageUrl || null), '480px')} alt="" width={480} height={150} className="h-[150px] w-full object-cover" />
        <div className="grid gap-1.5 p-4">
          <p className="flex flex-wrap gap-1.5">
            <span className="admin-badge admin-badge-blue">{values.eventType}</span>
            {values.capacity && <span className="admin-badge admin-badge-gold">{values.capacity} chỗ</span>}
          </p>
          <h3 className="font-display text-[23px] font-bold leading-tight [overflow-wrap:anywhere]">{values.title || 'Tên sự kiện'}</h3>
          <p className="font-bold text-muted">{subline}</p>
          {partner && (
            <div className="mt-1.5 flex items-center gap-3 rounded-xl border border-[#D5DDE8] p-3">
              {values.partnerLogoUrl ? (
                <img {...uploadedImage(values.partnerLogoUrl, '50px')} alt="" width={50} height={50} className="h-[50px] w-[50px] shrink-0 rounded-[10px] object-contain" />
              ) : (
                <span className="grid h-[50px] w-[50px] shrink-0 place-items-center rounded-[10px] bg-apc-gold-pale text-[#6B4700]">
                  <Icon name="handshake" className="text-[26px]" />
                </span>
              )}
              <p className="min-w-0 leading-snug">
                <span className="block text-[14px] text-muted">Đồng hành cùng buổi này</span>
                <b className="block [overflow-wrap:anywhere]">{partner}</b>
                {values.partnerContribution && <span className="block text-[14px] text-muted">{values.partnerContribution}</span>}
              </p>
            </div>
          )}
        </div>
      </article>
      {partner && (
        <p className="mt-3 flex gap-2.5 text-[14.5px] text-muted">
          <Icon name="description" className="text-[20px]" />
          Tên đơn vị cũng sẽ tự động xuất hiện trong báo cáo gửi Khoa ở tab Tổng kết.
        </p>
      )}
    </>
  )
}
