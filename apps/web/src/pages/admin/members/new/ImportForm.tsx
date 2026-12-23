import { type FormEvent, type ReactNode, useEffect, useRef, useState } from 'react'

import { ModalCloseButton, ModalTitle } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { Icon } from '../../../../components/Icon'
import { TableCard, TableDrop } from '../../../../components/TableDrop'
import type { NewPassword } from '../../../../components/TemporaryPasswords'
import { useUnsaved } from '../../../../hooks/useUnsaved'
import { api, ApiError } from '../../../../lib/api'
import { type Line, type Row, type RowError, withFixes } from './importLines'
import { ImportTable } from './ImportTable'

type Table = { name: string; lines: Line[]; errors: RowError[]; /** cột có dữ liệu mà web không nhận ra tên */ ignored: string[] }

const messageOf = (caught: unknown) => (caught instanceof ApiError ? caught.message : 'Tụi mình chưa làm được việc này. Bạn thử lại giúp nhé.')

type Props = { hidden: boolean; departments: readonly { id: string; name: string }[]; modes: ReactNode; onDone: (title: string, people: NewPassword[]) => void }

/** Nhiều bạn từ tệp CSV hoặc bảng dán từ Excel: xem trước, sửa ngay trong bảng, hết lỗi thì mới nhập được. */
export function ImportForm({ hidden, departments, modes, onDone }: Props) {
  const [table, setTable] = useState<Table | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState<'reading' | 'checking' | 'saving' | null>(null)
  /** lượt kiểm mới nhất; kết quả của lượt cũ về trễ thì bỏ qua */
  const turn = useRef(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  useUnsaved(table !== null && busy !== 'saving')

  async function read(name: string, text: string) {
    turn.current += 1
    const current = turn.current
    setBusy('reading')
    setError('')
    try {
      const { rows, errors, ignored } = await api<{ rows: Row[]; errors: RowError[]; ignored: string[] }>('/admin/members/import/validate', { body: { text } })
      if (current !== turn.current) return
      setTable({ name, errors, ignored, lines: withFixes(rows.map((values, key) => ({ key, values, fix: [] })), errors) })
    } catch (caught) {
      if (current === turn.current) setError(messageOf(caught))
    }
    if (current === turn.current) setBusy(null)
  }

  /** Sửa hoặc bỏ dòng xong thì chờ ngừng gõ rồi kiểm lại cả bảng. */
  function change(lines: Line[], errors: RowError[]) {
    if (!table) return
    if (lines.length === 0) return restart()
    turn.current += 1
    const current = turn.current
    setTable({ ...table, lines, errors })
    setBusy('checking')
    setError('')
    clearTimeout(timer.current)
    timer.current = setTimeout(async () => {
      try {
        const result = await api<{ errors: RowError[] }>('/admin/members/import/validate', { body: { rows: lines.map(({ values }) => values) } })
        if (current === turn.current) setTable({ ...table, lines: withFixes(lines, result.errors), errors: result.errors })
      } catch (caught) {
        if (current === turn.current) setError(messageOf(caught))
      }
      if (current === turn.current) setBusy(null)
    }, 400)
  }

  function restart() {
    turn.current += 1
    clearTimeout(timer.current)
    setTable(null)
    setBusy(null)
    setError('')
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    if (!table || busy || table.errors.length > 0) return
    setBusy('saving')
    setError('')
    try {
      const { items, alreadyImported } = await api<{ items: NewPassword[]; alreadyImported: boolean }>('/admin/members/import/commit', { body: { rows: table.lines.map(({ values }) => values) } })
      if (!alreadyImported) return onDone(`Đã thêm ${items.length} bạn`, items)
      restart()
      setError('Danh sách này đã được nhập trước đó rồi. Nếu có bạn chưa nhận mật khẩu, bạn mở trang của bạn ấy, chọn Thao tác rồi cấp lại nhé.')
    } catch (caught) {
      setBusy(null)
      // Có người vừa thêm trùng trong lúc bạn xem: kiểm lại để chỉ đúng dòng.
      if (caught instanceof ApiError && (caught.status === 422 || caught.status === 409)) change(table.lines, table.errors)
      else setError(messageOf(caught))
    }
  }

  const wrong = new Set(table?.errors.map(({ row }) => row)).size
  const total = table?.lines.length ?? 0
  const note = !table
    ? 'Bạn thả tệp CSV hoặc dán bảng từ Excel vào đây nhé.'
    : wrong > 0
      ? `Khi bạn sửa xong ${wrong} dòng báo đỏ, nút Nhập sẽ sáng lên.`
      : 'Bạn xem lại danh sách, đúng hết rồi thì bấm Nhập nhé.'

  return (
    <form hidden={hidden} onSubmit={handleSubmit} noValidate>
      {!hidden && <ModalTitle note={note}>Thêm thành viên</ModalTitle>}
      <div className="grid gap-3.5 px-2 pb-4">
        {modes}
        {error && (
          <p role="alert" className="admin-note admin-note-red !mb-0">
            {error}
          </p>
        )}
        {!table && (
          <TableDrop
            busy={busy === 'reading'}
            hint="Bạn chép luôn dòng tên cột. Bảng cần có Họ và tên, MSSV, Lớp, Email, Ban; thêm Số Zalo, Khóa, Khoa, Ngành nếu có."
            onTable={(name, text) => void read(name, text)}
            onError={setError}
          />
        )}
        {table && (
          <>
            <TableCard name={table.name} note={`Đã đọc xong ${total} dòng`} disabled={busy === 'saving'} onChange={restart} />
            {table.ignored.length > 0 && (
              <p className="admin-note admin-note-gold !mb-0">
                Tụi mình chưa nhận ra cột {table.ignored.join(', ')} nên không nhập phần đó. Nếu cần, bạn đổi tên cột theo tệp mẫu rồi thêm lại bảng nhé.
              </p>
            )}
            <div role="status" className="flex flex-wrap items-center gap-2 text-[14.5px]">
              {total > wrong && <span className="admin-badge admin-badge-blue">{total - wrong} dòng đã đúng</span>}
              {wrong > 0 && <span className="admin-badge admin-badge-red">{wrong} dòng cần sửa</span>}
              <span className="ml-auto text-muted">{busy === 'checking' ? 'Tụi mình đang kiểm lại…' : wrong > 0 && 'Bạn sửa ngay trong bảng'}</span>
            </div>
            <ImportTable lines={table.lines} errors={table.errors} departments={departments} disabled={busy === 'saving'} onChange={change} />
          </>
        )}
      </div>
      <div className="admin-actions items-center">
        <a href="/api/admin/members/import/template" download className="mr-auto inline-flex min-h-11 items-center gap-2 px-2 font-extrabold text-apc-blue hover:underline max-sm:basis-full max-sm:justify-center">
          <Icon name="download" className="text-[20px]" />
          Tải tệp mẫu
        </a>
        <ModalCloseButton disabled={busy === 'saving'}>Quay lại</ModalCloseButton>
        {table && (
          <Button type="submit" disabled={busy !== null || wrong > 0}>
            <Icon name="upload" className="text-[20px]" />
            {busy === 'saving' ? 'Đang nhập…' : `Nhập ${total} bạn`}
          </Button>
        )}
      </div>
    </form>
  )
}
