import { type ReactNode, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'

import { ActionMenu } from '../../../components/ActionMenu'
import { AdminModal, ModalCloseButton } from '../../../components/AdminModal'
import { AreaSwitch } from '../../../components/AreaSwitch'
import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { pillClass } from '../../../components/buttonClass'
import { ConfirmDialog } from '../../../components/ConfirmDialog'
import { CopyMessage } from '../../../components/CopyMessage'
import { CropDialog, type CropOptions } from '../../../components/CropDialog'
import { DeniedState } from '../../../components/DeniedState'
import { FieldError } from '../../../components/FieldError'
import { FileUpload } from '../../../components/FileUpload'
import { inputClass, labelClass } from '../../../components/formClass'
import { Icon } from '../../../components/Icon'
import { ListHead } from '../../../components/ListHead'
import { MascotState } from '../../../components/MascotState'
import { PublishBar } from '../../../components/PublishBar'
import { RecordHead } from '../../../components/Record'
import { SearchField } from '../../../components/SearchField'
import { SelectBar } from '../../../components/SelectBar'
import { Skeleton } from '../../../components/Skeleton'
import { SubTabs } from '../../../components/SubTabs'
import { Switch } from '../../../components/Switch'
import { WaitState } from '../../../components/WaitState'
import { YearSelect } from '../../../components/YearSelect'
import { ZaloButton } from '../../../components/ZaloButton'
import { useAutoSave } from '../../../hooks/useAutoSave'
import { useFormErrors } from '../../../hooks/useFormErrors'
import { useSelection } from '../../../hooks/useSelection'
import { useToast } from '../../../hooks/useToast'
import { ApiError } from '../../../lib/api'

const PEOPLE = ['Hồ Gia Long', 'Đinh Ngọc Vy', 'Nguyễn Minh Anh']
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))
const kept = Object.assign(new ApiError(0, 'network', ''), { keptData: true })
const noop = () => {}

const CAPTION = { title: 'Workshop Git cho người mới', note: 'Thứ Sáu 25/12, 19:00' }
const CROPS: Record<string, { src: string; options: CropOptions }> = {
  'Ảnh bìa buổi': { src: '/assets/home/photos/award.jpg', options: { card: { label: 'Trên thẻ sự kiện', ...CAPTION }, link: { title: CAPTION.title, note: 'Có 40 chỗ' } } },
  'Ảnh nhỏ quá': { src: '/assets/mascot/lua_chao.webp', options: { card: { label: 'Trên thẻ bài viết', ...CAPTION }, link: CAPTION } },
  'Ảnh nền trang chủ': { src: '/assets/home/photos/hero.jpg', options: { ratio: 16 / 9, card: { label: 'Trên máy tính' } } },
}

function Crops() {
  const [name, setName] = useState('')
  const picked = CROPS[name]
  return (
    <div className="flex flex-wrap gap-2">
      {Object.keys(CROPS).map((key) => (
        <Button key={key} variant="outline" onClick={() => setName(key)}>
          {key}
        </Button>
      ))}
      {picked && <CropDialog file={new File([], 'anh.jpg', { type: 'image/jpeg' })} src={picked.src} options={picked.options} pending={false} error="" onPickAnother={noop} onUse={() => setName('')} onClose={() => setName('')} />}
    </div>
  )
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="min-w-0">
      <h2 className="mb-2 font-display text-[22px] font-bold">{title}</h2>
      {children}
    </section>
  )
}

function Wrong() {
  const [email, setEmail] = useState('han.le@gmail')
  const errors = useFormErrors()
  return (
    <form
      {...errors.form}
      noValidate
      className="grid gap-3"
      onSubmit={(event) => {
        event.preventDefault()
        errors.reject({ email: ['Email thiếu đuôi, ví dụ: ten@gmail.com'], end: ['Giờ kết thúc cần sau giờ bắt đầu 19:00'] })
      }}
    >
      {errors.message && (
        <p role="alert" className="admin-note admin-note-red">
          {errors.message}
        </p>
      )}
      <label className={labelClass}>
        Email
        <input name="email" className={inputClass} value={email} onChange={(event) => setEmail(event.target.value)} aria-invalid={!!errors.fields.email} />
        <FieldError messages={errors.fields.email} />
      </label>
      <label className={labelClass}>
        Kết thúc
        <input name="end" className={inputClass} defaultValue="18:00" aria-invalid={!!errors.fields.end} />
        <FieldError messages={errors.fields.end} />
      </label>
      <div>
        <Button type="submit" variant="outline">
          Gửi thử
        </Button>
      </div>
    </form>
  )
}

/** Soạn thử: gõ chữ "lỗi" để xem lúc lưu hỏng, "trùng" để xem lúc người khác vừa sửa. */
function Composer() {
  const toast = useToast()
  const [text, setText] = useState('Tối thứ Sáu kín chỗ')
  const [published, setPublished] = useState('')
  // Đóng vai máy chủ: đưa lên web là đưa bản lưu gần nhất, không phải chữ đang hiện trên màn.
  const stored = useRef(text)
  const save = useAutoSave(text, async (value) => {
    await wait(value.includes('chậm') ? 1500 : 300)
    if (value.includes('lỗi')) throw new ApiError(500, 'internal', 'Lưu hỏng')
    if (value.includes('trùng')) throw new ApiError(409, 'conflict', 'Có người vừa sửa')
    stored.current = value
  })
  return (
    <div className="grid gap-3">
      <PublishBar
        save={save}
        previewTo="/"
        label="Đưa lên web"
        changes={[
          { title: 'Ảnh bìa', note: 'Đổi ảnh nền' },
          { title: 'Câu hỏi hay gặp', note: 'Sửa câu 1' },
        ]}
        onPublish={async () => {
          const version = stored.current
          await wait(300)
          setPublished(version)
          toast('Đã đưa lên web')
        }}
      />
      <label className={labelClass}>
        Câu mở đầu
        <textarea className={inputClass} rows={2} value={text} onChange={(event) => setText(event.target.value)} />
      </label>
      {published && <p>Bản trên web: {published}</p>}
    </div>
  )
}

/** Trang xem thử mọi khối dùng chung, chỉ có ở bản phát triển (/admin/ui). Cách gọi từng khối: DESIGN.md. */
export function BlocksPage() {
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState<'form' | 'long' | 'cancel' | null>(null)
  const [on, setOn] = useState(true)
  const [name, setName] = useState('')
  const q = params.get('q') ?? ''
  const people = PEOPLE.filter((person) => person.toLowerCase().includes(q.toLowerCase()))
  const selection = useSelection(people)

  // Thanh của trang soạn cũng dính đáy điện thoại như nút chính của danh sách, nên để riêng một tab.
  if (params.get('tab') === 'compose')
    return (
      <main>
        <h1 className="mb-3 font-display text-[22px] font-bold">Trang soạn để đưa ra ngoài</h1>
        <Composer />
      </main>
    )

  return (
    <main>
      <h1 className="sr-only">Khối dùng chung</h1>
      <ListHead
        tabs={
          <SubTabs
            label="Mục thử"
            tabs={[
              { to: '/admin/ui', label: 'Xét đơn', count: 12 },
              { to: '/admin/ui?tab=interviews', label: 'Phỏng vấn' },
              { to: '/admin/ui?tab=results', label: 'Báo kết quả' },
              { to: '/admin/ui?tab=compose', label: 'Trang soạn' },
            ]}
          />
        }
        extra={<YearSelect />}
        more={<ActionMenu compact label="Việc khác với danh sách" items={[{ label: 'Tải danh sách', icon: 'download', onClick: () => toast('Đã tải danh sách') }]} />}
        action={
          <Button onClick={() => setDialog('form')}>
            <Icon name="add" className="text-[20px]" />
            Thêm đơn
          </Button>
        }
      >
        <SearchField
          label="Tìm theo tên"
          value={q}
          onSearch={(value) => {
            const next = new URLSearchParams(params)
            if (value) next.set('q', value)
            else next.delete('q')
            setParams(next, { replace: true })
          }}
        />
        <div role="group" aria-label="Lọc" className="flex gap-2">
          <button type="button" aria-pressed className={pillClass(true)}>
            Tất cả 12
          </button>
          <button type="button" aria-pressed={false} className={pillClass(false)}>
            Mới 2
          </button>
        </div>
      </ListHead>

      <ul className="mb-8 rounded-xl border border-[#d5dde8]">
        {people.map((person) => (
          <li key={person} className="border-b border-[#d5dde8] last:border-b-0">
            <label className="flex min-h-12 items-center gap-3 px-4 font-bold">
              <input type="checkbox" className="h-5 w-5" checked={selection.has(person)} onChange={() => selection.toggle(person)} />
              {person}
            </label>
          </li>
        ))}
      </ul>

      <div className="grid gap-x-7 gap-y-9 lg:grid-cols-3">
        <Block title="Năm loại nút">
          <div className="flex flex-wrap gap-2">
            <Button>Tạo sự kiện</Button>
            <Button variant="blue">Nhắn bạn ấy</Button>
            <Button variant="outline">Tải danh sách</Button>
            <Button variant="text">Xem tất cả</Button>
            <Button variant="danger">Khóa tài khoản</Button>
          </div>
        </Block>
        <Block title="Hộp dài trên màn thấp">
          <Button variant="outline" onClick={() => setDialog('long')}>
            Mở hộp dài
          </Button>
        </Block>
        <Block title="Hỏi lại trước khi làm">
          <Button variant="danger" onClick={() => setDialog('cancel')}>
            Hủy buổi
          </Button>
        </Block>
        <Block title="Làm xong">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => toast('Đã cất bài viết', { label: 'Hoàn tác', onClick: () => toast('Đã lấy lại bài viết') })}>
              Cất bài
            </Button>
          </div>
        </Block>
        <Block title="Điền sai">
          <Wrong />
        </Block>
        <Block title="Đang tải">
          <Skeleton shape="record" />
        </Block>
        <Block title="Mất mạng">
          <AsyncState loading={false} error={kept} empty={false} onRetry={() => toast('Đang tải lại')}>
            <p className="rounded-xl border border-[#d5dde8] p-4">Nội dung đã tải vẫn còn ở đây.</p>
          </AsyncState>
        </Block>
        <Block title="Chưa có gì">
          <MascotState
            kind="empty"
            title="Chưa có đơn nào"
            text="Bạn chép link nộp đơn rồi gửi vào Zalo cho mọi người nhé."
            action={
              <Button>
                <Icon name="link" className="text-[20px]" />
                Chép link nộp đơn
              </Button>
            }
          />
        </Block>
        <Block title="Tìm không ra">
          <AsyncState loading={false} empty filtered emptyText="Không thấy ai tên “Hân”" emptyNote="Bạn đang lọc trong ban Chuyên môn." emptyAction={<Button variant="blue">Tìm trong cả CLB</Button>}>
            {null}
          </AsyncState>
        </Block>
        <Block title="Không vào được">
          <DeniedState roles={['BOARD']} />
        </Block>
        <Block title="Tải ảnh lên">
          <FileUpload purpose="CONTENT_IMAGE" onUploaded={noop} />
        </Block>
        <Block title="Chỉnh khung ảnh">
          <Crops />
        </Block>
        <Block title="Một tài khoản, hai khu">
          <AreaSwitch current="admin" />
        </Block>
        <Block title="Tin cho Zalo">
          <div className="grid gap-3">
            <CopyMessage text="Tối nay 18:30 có Tech talk ở Phòng 502, mời cả nhà tới nghe nhé." />
            <div>
              <ZaloButton phone="0900 000 180" text="Chào Long, tụi mình mời bạn phỏng vấn." />
            </div>
          </div>
        </Block>
        <Block title="Thử nhiều lần quá">
          <WaitState seconds={870} text="Bạn gõ sai mật khẩu 5 lần rồi." />
        </Block>
        <Block title="Rớt mạng hẳn">
          <AsyncState loading={false} error={new ApiError(0, 'network', '')} empty={false} onRetry={noop}>
            {null}
          </AsyncState>
        </Block>
        <Block title="Web hỏng">
          <AsyncState loading={false} error={new ApiError(500, 'internal', '', [], { requestId: '5f2c81aa-0000-4000-8000-000000000000' })} empty={false} onRetry={noop}>
            {null}
          </AsyncState>
        </Block>
        <Block title="Đang cập nhật">
          <AsyncState loading={false} error={new ApiError(503, 'network', '')} empty={false} onRetry={noop}>
            {null}
          </AsyncState>
        </Block>
        <Block title="Hết việc">
          <MascotState kind="rest" title="Hôm nay hết việc rồi" text="Bạn nghỉ ngơi nhé." />
        </Block>
        <Block title="Đầu trang hồ sơ">
          <RecordHead title="Workshop Git" sub="Thứ Sáu 25/12, 19:00, Phòng 502">
            <Button variant="blue">
              <Icon name="how_to_reg" className="text-[20px]" />
              Điểm danh
            </Button>
            <ActionMenu
              label="Thao tác"
              items={[
                { label: 'Sửa thông tin', icon: 'edit', onClick: () => setDialog('form') },
                { label: 'Xem trang chủ', icon: 'open_in_new', to: '/' },
                { label: 'Hủy buổi', icon: 'event_busy', danger: true, onClick: () => setDialog('cancel') },
              ]}
            />
          </RecordHead>
        </Block>
        <Block title="Công tắc">
          <Switch label="Đưa thẻ tin lên Bảng tin" checked={on} onChange={setOn} />
          <Switch label="Chia sẻ số Zalo" note="Nếu bạn tắt mục này, chỉ Ban Chủ nhiệm mới thấy số của bạn." checked={on} onChange={setOn} />
        </Block>
        <Block title="Chỗ nhúng nhỏ">
          <AsyncState compact loading={false} empty emptyText="Không thấy ai tên “Hân”">
            {null}
          </AsyncState>
        </Block>
      </div>

      {selection.selected.length > 0 && (
        <SelectBar label={`Đang chọn ${selection.selected.length} bạn`} onClear={selection.clear}>
          <Button variant="blue">Đổi ban</Button>
          <Button variant="outline">Tải danh sách</Button>
        </SelectBar>
      )}
      {dialog === 'form' && (
        <AdminModal narrow title="Sửa hồ sơ" onClose={() => setDialog(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setDialog(null)
              toast('Đã lưu hồ sơ')
            }}
          >
            <div className="admin-form pb-3">
              <label className={labelClass}>
                Họ và tên
                <input className={inputClass} value={name} onChange={(event) => setName(event.target.value)} />
              </label>
              <label className={labelClass}>
                Lớp
                <input className={inputClass} defaultValue="SE22B" />
              </label>
            </div>
            <div className="admin-actions">
              <ModalCloseButton>Quay lại</ModalCloseButton>
              <Button type="submit">Lưu</Button>
            </div>
          </form>
        </AdminModal>
      )}
      {dialog === 'long' && (
        <AdminModal narrow title="Tạo sự kiện" onClose={() => setDialog(null)}>
          <form
            onSubmit={(event) => {
              event.preventDefault()
              setDialog(null)
            }}
          >
            <div className="admin-form pb-3">
              {Array.from({ length: 12 }, (_, index) => (
                <label key={index} className={labelClass}>
                  Ô thứ {index + 1}
                  <input className={inputClass} />
                </label>
              ))}
            </div>
            <div className="admin-actions">
              <ModalCloseButton>Quay lại</ModalCloseButton>
              <Button type="submit">Tạo sự kiện</Button>
            </div>
          </form>
        </AdminModal>
      )}
      <ConfirmDialog
        open={dialog === 'cancel'}
        danger
        title="Hủy buổi Workshop Git?"
        description="28 bạn đã giữ chỗ sẽ được báo kèm lý do này."
        reasonLabel="Lý do"
        cancelLabel="Giữ lại"
        confirmLabel="Hủy và báo 28 bạn"
        onConfirm={async () => {
          await wait(800)
          toast('Đã hủy buổi')
        }}
        onClose={() => setDialog(null)}
      />
    </main>
  )
}
