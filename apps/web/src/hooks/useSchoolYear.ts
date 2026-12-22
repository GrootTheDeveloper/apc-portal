import { useSearchParams } from 'react-router-dom'

import { parseSchoolYear } from '../lib/clubYear'

/** Năm học đang xem, giữ ở `?year=2026`; chưa chọn thì là năm học hiện tại. Đi cùng `<YearSelect>`. */
export const useSchoolYear = () => parseSchoolYear(useSearchParams()[0].get('year'))
