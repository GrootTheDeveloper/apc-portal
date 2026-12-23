import { useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { keepCode, readCode } from './checkIn'

/** /vao, /check-in/:code và mã sau dấu #: cất mã vào tab rồi về /check-in, để mã không nằm lại trên thanh địa chỉ. */
export function CheckInRedirect() {
  const { code } = useParams()
  const { hash } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    const found = readCode(code ?? hash)
    if (found) keepCode(found)
    navigate('/check-in', { replace: true })
  }, [code, hash, navigate])
  return null
}
