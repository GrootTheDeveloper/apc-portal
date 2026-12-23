import { Navigate, useLocation } from 'react-router-dom'

import { Seo } from '../../../components/Seo'
import { applyPath, useSiteContext } from '../../../layouts/siteData'
import { RemindScreen } from './RemindScreen'

/** Ghi tên nhận nhắc khi mở đợt tuyển (PAGE-PUB-22). Đang có đợt mở thì sang nộp đơn luôn. */
export function RemindPage() {
  const { round } = useSiteContext()
  const { state } = useLocation()
  if (round && !state) return <Navigate to={applyPath(round)} replace />
  return (
    <>
      <Seo title="Nhắc mình khi mở đợt tuyển" description="Để lại tên và số Zalo, khi mở đợt tuyển mới APC sẽ nhắn bạn." path="/recruitment/remind" />
      <RemindScreen />
    </>
  )
}
