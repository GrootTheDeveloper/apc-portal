import { useState } from 'react'
import { useParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { MailingComposer } from './MailingComposer'
import { SentMailing } from './SentMailing'
import type { Mailing } from './types'

/** Một thư: `new` hoặc nháp thì soạn, đã gửi thì chỉ đọc. */
export function AdminMailingPage() {
  const { id = 'new' } = useParams()
  // Thư vừa lưu lần đầu: dùng luôn phần đang có trên màn, không tải lại.
  const [created, setCreated] = useState('')
  const fresh = created === id
  const loaded = useApi<Mailing>(id === 'new' || fresh ? null : `/admin/mailings/${id}`)
  const mailing = loaded.data ?? null

  function reload() {
    if (fresh) setCreated('')
    else loaded.reload()
  }

  return (
    <main>
      <Seo title="Soạn thư" description="Soạn thư gửi từ CLB APC." path="/admin/mailings" robots="noindex, nofollow" />
      <h1 className="sr-only">Soạn thư</h1>
      <AsyncState loading={loaded.loading} error={loaded.error} empty={false} skeleton="record" onRetry={loaded.reload}>
        {mailing?.status === 'SENT' ? (
          <SentMailing mailing={mailing} />
        ) : (
          // Nháp tải lại có bản mới thì dựng lại ô soạn.
          <MailingComposer key={mailing ? `${id}:${mailing.updatedAt}` : 'new'} mailing={mailing} onCreated={setCreated} onReload={reload} />
        )}
      </AsyncState>
    </main>
  )
}
