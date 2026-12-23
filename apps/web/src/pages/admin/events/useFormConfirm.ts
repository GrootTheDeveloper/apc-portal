import { useRef, useState } from 'react'

import { ApiError } from '../../../lib/api'
import type { EventFormValues } from './eventForm'

/**
 * Hỏi lại giữa lúc gửi form: `ask(values)` mở hộp và form chờ tới khi hộp đóng. Bấm xác nhận thì gọi `save`; API báo sai ô
 * hoặc có bản mới hơn thì hộp đóng và lỗi về đúng ô của form, lỗi khác (mất mạng) thì ở lại hộp để bấm lại.
 */
export function useFormConfirm(save: (values: EventFormValues) => Promise<void>) {
  const [asked, setAsked] = useState<{ values: EventFormValues; finish: () => void; fail: (error: unknown) => void } | null>(null)
  const failure = useRef<ApiError | null>(null)
  return {
    asking: asked?.values ?? null,
    ask: (values: EventFormValues) =>
      new Promise<void>((finish, fail) => {
        failure.current = null
        setAsked({ values, finish, fail })
      }),
    /** gắn thẳng vào `<ConfirmDialog>` */
    dialog: {
      open: asked !== null,
      reason: 'none' as const,
      onConfirm: async () => {
        try {
          await save(asked!.values)
        } catch (caught) {
          if (!(caught instanceof ApiError) || (caught.status !== 422 && caught.status !== 409)) throw caught
          failure.current = caught
        }
      },
      // Hộp đóng rồi mới báo lỗi, để con trỏ vào được ô sai của form.
      onClose: () => {
        if (failure.current) asked?.fail(failure.current)
        else asked?.finish()
        setAsked(null)
      },
    },
  }
}
