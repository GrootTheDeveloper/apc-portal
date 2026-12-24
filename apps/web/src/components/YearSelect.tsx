import { useLocation, useSearchParams } from 'react-router-dom'

import { useSchoolYear } from '../hooks/useSchoolYear'
import { schoolYearOptions, yearLabel } from '../lib/clubYear'
import { Icon } from './Icon'

type YearSelectProps = {
  /** năm đang xem, khi trang không giữ năm ở `?year=` hoặc năm mặc định do API trả về */
  value?: number
  onChange?: (year: number) => void
  /** các năm để chọn kèm tình trạng, vd "đã chốt"; trống thì tự liệt kê từ năm hiện tại lùi về */
  options?: readonly { year: number; note?: string }[]
  /** danh sách mặc định gồm mọi năm: chưa có `?year=` thì ô ghi "Mọi năm học", chọn lại dòng này là bỏ lọc năm */
  anyYear?: boolean
}

/** Ô chọn năm học, tự ghi `?year=` và đưa danh sách về trang 1. Trang đọc năm bằng `useSchoolYear()`. */
export function YearSelect({ value, onChange, options, anyYear = false }: YearSelectProps) {
  const [params, setParams] = useSearchParams()
  const { state } = useLocation()
  const urlYear = useSchoolYear()
  const year = value ?? urlYear
  return (
    <label className="select-pale">
      <Icon name="calendar_month" className="text-[20px]" />
      <span className="sr-only">Năm học</span>
      {/* Lựa chọn có kèm tình trạng dài hơn chữ trên ô, nên giữ ô vừa đúng "Năm học 2026-2027". */}
      <select
        className="w-[188px]"
        value={anyYear && !params.has('year') ? '' : year}
        onChange={(event) => {
          if (onChange) return onChange(Number(event.target.value))
          const next = new URLSearchParams(params)
          if (event.target.value) next.set('year', event.target.value)
          else next.delete('year')
          next.delete('page')
          // Từ khóa đang tìm của vài danh sách nằm trong `state`.
          setParams(next, { state })
        }}
      >
        {anyYear && <option value="">Mọi năm học</option>}
        {(options ?? schoolYearOptions(year).map((option) => ({ year: option, note: undefined }))).map((option) => (
          <option key={option.year} value={option.year}>
            Năm học {yearLabel(option.year)}
            {/* Năm đang chọn để gọn, vì chữ này cũng là chữ trên ô. */}
            {option.note && option.year !== year ? `, ${option.note}` : ''}
          </option>
        ))}
      </select>
      <Icon name="arrow_drop_down" className="text-[22px]" />
    </label>
  )
}
