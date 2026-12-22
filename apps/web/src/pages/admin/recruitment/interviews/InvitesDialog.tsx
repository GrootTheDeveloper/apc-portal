import { useState } from 'react'

import { AdminModal } from '../../../../components/AdminModal'
import { Button } from '../../../../components/Button'
import { PersonAvatar } from '../../../../components/PersonAvatar'
import { formatTime } from '../../../../lib/format'
import type { InterviewItem } from '../../../recruitment/types'
import { capitalize, dayLabel } from '../board'
import { InviteButton } from './InviteButton'

/** Vừa lưu lịch xong: nhắn từng bạn. */
export function InvitesDialog({ roundId, interviews, onClose }: { roundId: string; interviews: InterviewItem[]; onClose: () => void }) {
  const [sentAt, setSentAt] = useState<Record<string, string>>({})
  const [error, setError] = useState<string | null>(null)
  return (
    <AdminModal small title="Đã lưu lịch, giờ bạn có thể nhắn cho từng bạn" onClose={onClose}>
      <div className="grid gap-2 px-1 pb-4 sm:px-2">
        {error && (
          <p role="alert" className="admin-note admin-note-red mb-0">
            {error}
          </p>
        )}
        <ul className="grid gap-2">
          {interviews.map((interview) => {
            const { application } = interview
            const sent = sentAt[interview.id]
            return (
              <li key={interview.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] bg-soft px-3 py-2">
                <PersonAvatar name={application.applicantName} size={34} />
                <div className="min-w-0 flex-1 leading-snug">
                  <p className="font-extrabold [overflow-wrap:anywhere]">{application.applicantName}</p>
                  <p className="text-[14.5px] text-muted">{sent ? `Đã nhắn lúc ${formatTime(sent)}` : 'Chưa nhắn'}</p>
                </div>
                <p className="text-right font-extrabold leading-snug text-apc-blue">
                  <span className="font-display text-[18px]">{formatTime(interview.startAt)}</span>
                  <span className="block text-[13px]">{capitalize(dayLabel(interview.startAt))}</span>
                </p>
                {sent ? (
                  <span className="admin-badge admin-badge-blue">Đã nhắn</span>
                ) : (
                  <InviteButton
                    roundId={roundId}
                    interview={interview}
                    applicant={application}
                    onSent={() => {
                      setError(null)
                      setSentAt((current) => ({ ...current, [interview.id]: new Date().toISOString() }))
                    }}
                    onFail={setError}
                  />
                )}
              </li>
            )
          })}
        </ul>
        <p className="mt-1 text-[14.5px] text-muted">Khi bạn bấm Nhắn Zalo, web sẽ chép sẵn tin nhắn có giờ hẹn rồi mở khung chat. Sau khi bạn nhắn xong, dòng đó sẽ tự chuyển sang Đã nhắn.</p>
      </div>
      <div className="admin-actions">
        <Button type="button" variant="outline" onClick={onClose}>
          Đóng
        </Button>
      </div>
    </AdminModal>
  )
}
