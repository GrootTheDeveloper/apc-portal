import { useEffect } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'

import { keepCode, readCode } from './checkIn'

/** /vao, /check-in/:code và mã sau dấu #: cất mã vào tab rồi về /check-in, để mã không nằm lại trên thanh địa chỉ. Gõ /vao không kèm mã thì bỏ mã buổi trước còn nhớ trong tab. */
export function CheckInRedirect() {
  const { code } = useParams()
  const { hash } = useLocation()
  const navigate = useNavigate()
  useEffect(() => {
    keepCode(readCode(code ?? hash))
    navigate('/check-in', { replace: true })
  }, [code, hash, navigate])
  return null
}
