import { Navigate, useParams } from 'react-router-dom'

/** `/m/<mã>` in trên thẻ thành viên: chuyển sang trang Gương mặt của người đó. */
export function ShortLink() {
  const { code = '' } = useParams()
  return <Navigate to={`/people/${encodeURIComponent(code)}`} replace />
}
