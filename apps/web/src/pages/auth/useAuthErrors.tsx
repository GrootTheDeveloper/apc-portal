import { type ReactNode, useState } from 'react'

import { WaitState } from '../../components/WaitState'
import { useFormErrors } from '../../hooks/useFormErrors'
import { ApiError } from '../../lib/api'
import { FormAlert, TemporaryPasswordExpired } from './AuthScreen'

/**
 * `useFormErrors` cho các màn vào cổng: `alert` là khối báo lỗi không thuộc ô nào (bị chặn tạm vì thử nhiều lần quá, mất
 * mạng, lỗi máy chủ), `expired` là khối báo mật khẩu tạm hết hạn.
 */
export function useAuthErrors() {
  const errors = useFormErrors()
  const [special, setSpecial] = useState<ApiError | null>(null)
  const expired = special?.code === 'temporary_password_expired'

  let alert: ReactNode = null
  if (special && !expired)
    alert = (
      <div role="alert">
        <WaitState seconds={special.retryAfter} text={special.message} />
      </div>
    )
  else if (errors.message && Object.keys(errors.fields).length === 0)
    alert = <FormAlert message={errors.message} />

  return {
    ...errors,
    alert,
    expired: expired && <TemporaryPasswordExpired />,
    fail(caught: unknown) {
      if (caught instanceof ApiError && (caught.status === 429 || caught.code === 'temporary_password_expired')) setSpecial(caught)
      else errors.fail(caught)
    },
    reset() {
      setSpecial(null)
      errors.reset()
    },
  }
}
