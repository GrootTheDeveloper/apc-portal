import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { FilterSelect } from '../../../components/FilterSelect'
import { Seo } from '../../../components/Seo'
import { useApi } from '../../../hooks/useApi'
import { useUnsaved } from '../../../hooks/useUnsaved'
import { MessageEditor } from './MessageEditor'
import { MessagePreview } from './MessagePreview'
import { type Draft, GROUP_LABEL, type MessageItem } from './types'

const without = <T,>(record: Record<string, T>, key: string) => Object.fromEntries(Object.entries(record).filter(([name]) => name !== key))

/** Mẫu lời nhắn (NTF-06): một mẫu dùng cho cả email và tin Zalo. */
export function AdminMessageTemplatesPage() {
  const list = useApi<{ items: MessageItem[] }>('/admin/message-templates')
  const [params, setParams] = useSearchParams()
  // Đổi qua lại giữa các mẫu không mất phần đang sửa.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  // Lời vừa lưu, dùng ngay không chờ tải lại danh sách.
  const [saved, setSaved] = useState<Record<string, Partial<MessageItem>>>({})
  const items = (list.data?.items ?? []).map((entry) => ({ ...entry, ...saved[entry.key] }))
  const item = items.find((entry) => entry.key === params.get('key')) ?? items[0]

  const changed = (entry: MessageItem) => {
    const draft = drafts[entry.key]
    return !!draft && (draft.subject !== entry.subject || draft.body !== entry.body)
  }
  useUnsaved(items.some(changed))

  const draft = item && (drafts[item.key] ?? { subject: item.subject, body: item.body, updatedAt: item.updatedAt })
  const groups = Object.entries(GROUP_LABEL).map(([group, label]) => ({ label, items: items.filter((entry) => entry.group === group) }))
  const select = (key: string) => setParams({ key }, { replace: true })

  return (
    <main>
      <Seo title="Mẫu lời nhắn" description="Lời email và tin Zalo dùng chung của CLB APC." path="/admin/message-templates" robots="noindex, nofollow" />
      <h1 className="sr-only">Mẫu lời nhắn</h1>
      <AsyncState loading={list.loading} error={list.error} empty={!item} emptyText="Chưa có mẫu nào" onRetry={list.reload}>
        {item && draft && (
          <div className="message-layout">
            <div className="lg:hidden">
              <FilterSelect label="Mẫu lời nhắn" value={item.key} onChange={select}>
                {groups.map((group) => (
                  <optgroup key={group.label} label={group.label}>
                    {group.items.map((entry) => (
                      <option key={entry.key} value={entry.key}>{entry.label}{changed(entry) ? ' (chưa lưu)' : ''}</option>
                    ))}
                  </optgroup>
                ))}
              </FilterSelect>
            </div>
            <nav aria-label="Danh sách mẫu" className="admin-panel message-list !rounded-[14px]">
              {groups.map((group) => (
                <div key={group.label}>
                  <h2>{group.label}</h2>
                  {group.items.map((entry) => (
                    <Link key={entry.key} to={`?key=${entry.key}`} replace aria-current={entry.key === item.key ? 'page' : undefined}>
                      <b>{entry.label}</b>
                      <span>{changed(entry) ? 'Chưa lưu' : entry.sentWhen}</span>
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
            <MessageEditor
              key={item.key}
              item={item}
              draft={draft}
              dirty={changed(item)}
              onChange={(next) => setDrafts((current) => ({ ...current, [item.key]: next }))}
              onSaved={(next) => {
                setSaved((current) => ({ ...current, [item.key]: { ...next, isDefault: false } }))
                setDrafts((current) => without(current, item.key))
              }}
              onDiscard={(reload) => {
                setDrafts((current) => without(current, item.key))
                if (!reload) return
                setSaved((current) => without(current, item.key))
                list.reload()
              }}
            />
            <MessagePreview key={`preview-${item.key}`} item={item} subject={draft.subject} body={draft.body} dirty={changed(item)} />
          </div>
        )}
      </AsyncState>
    </main>
  )
}
