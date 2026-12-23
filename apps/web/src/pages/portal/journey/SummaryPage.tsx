import { Link } from 'react-router-dom'

import { AsyncState } from '../../../components/AsyncState'
import { Button } from '../../../components/Button'
import { Icon } from '../../../components/Icon'
import { useApi } from '../../../hooks/useApi'
import { useAuth } from '../../../hooks/useAuth'
import { usePrint } from '../../../hooks/usePrint'
import { type MyProfile, myTitle } from '../../../layouts/myProfile'
import { yearLabel } from '../../../lib/clubYear'
import { formatDate } from '../../../lib/format'
import { monthYear, studentLine } from '../../certificates/paper'
import '../../certificates/paper.css'
import { departmentLabel } from '../feed/text'
import { type JourneyData, yearStats } from './journey'

type Profile = MyProfile & { fullName: string; className: string | null; memberStatus: string; skills: string[]; projects: { id: string; title: string; part: string | null }[] }

/** PAGE-MEM: bản tóm tắt hoạt động một trang A4 để kèm hồ sơ xin việc, tải bằng hộp in của trình duyệt. */
export function SummaryPage() {
  const profile = useApi<Profile>('/portal/me/profile')
  const journey = useApi<JourneyData>('/portal/me/journey')
  const ready = !!profile.data && !!journey.data
  return (
    <main className="mx-auto max-w-[800px]">
      <AsyncState
        loading={profile.loading || journey.loading}
        skeleton="record"
        error={profile.error ?? journey.error}
        empty={!ready}
        onRetry={() => {
          profile.reload()
          journey.reload()
        }}
      >
        {profile.data && journey.data && <Summary profile={profile.data} journey={journey.data} />}
      </AsyncState>
    </main>
  )
}

function Summary({ profile, journey }: { profile: Profile; journey: JourneyData }) {
  const { user } = useAuth()
  const print = usePrint(true)
  const present = journey.items.filter((item) => item.state === 'PRESENT')
  const years = [...new Set(present.map((item) => item.year))]
  const { rate } = yearStats(journey.items)
  const title = profile.memberStatus === 'ALUMNI' ? 'Cựu thành viên' : myTitle(user, profile)
  const line = [studentLine({ studentId: profile.studentId, className: profile.className }), title, title.includes('ban ') || !profile.department ? null : departmentLabel(profile.department.name)].filter(Boolean).join(', ')
  return (
    <>
      <div className="mb-3.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-[320px]">
          <Link to="/portal/journey?tab=certificates" className="inline-flex min-h-11 items-center gap-1.5 font-extrabold text-apc-blue max-lg:hidden">
            <Icon name="arrow_back" className="text-[20px]" />
            Giấy của bạn
          </Link>
          <h1 className="font-display text-[29px] font-extrabold leading-[1.05] lg:text-[40px]">Bản tóm tắt hoạt động</h1>
          <p className="mt-1 text-muted">Trong hộp in, bạn chọn “Lưu thành PDF” để có tệp gửi đi.</p>
        </div>
        <Button type="button" onClick={() => void print()} className="max-sm:w-full">
          <Icon name="download" />
          Tải về
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl border border-[#D5DDE8]">
        <div className="paper-frame print-sheet">
          <article className="paper summary">
            <div className="paper-stripes" aria-hidden>
              <span />
              <span />
              <span />
            </div>
            <div className="paper-body">
              <div className="paper-club">
                <span className="mark-stack">
                  {['red', 'gold', 'blue'].map((color) => (
                    <img key={color} src={`/assets/home/mark/mark-${color}.png`} alt="" />
                  ))}
                </span>
                <p>
                  <b>CLB Lập trình Ứng dụng APC</b>
                  Tóm tắt hoạt động của thành viên
                </p>
              </div>
              <h2 className="!mt-[calc(var(--u)*36)] !max-w-none">{profile.fullName}</h2>
              <p className="paper-id">{line}</p>
              {journey.joinedAt && <p>Vào CLB từ tháng {monthYear(journey.joinedAt)}</p>}
              <ul className="summary-stats">
                <li>
                  <b>{present.length}</b>buổi có mặt
                </li>
                <li>
                  <b>{rate === null ? 'Chưa có' : `${rate}%`}</b>tỷ lệ có mặt
                </li>
                <li>
                  <b>{profile.projects.length}</b>dự án
                </li>
              </ul>
              {/* Mỗi phần có trần số dòng để luôn vừa một trang. */}
              {profile.skills.length > 0 && (
                <>
                  <h3>Kỹ năng</h3>
                  <p>{profile.skills.slice(0, 12).join(', ')}</p>
                </>
              )}
              {profile.projects.length > 0 && (
                <>
                  <h3>Dự án đang làm</h3>
                  <ul className="summary-rows">
                    {profile.projects.slice(0, 4).map((project) => (
                      <li key={project.id}>
                        <span>{project.title}</span>
                        <span>{project.part ?? 'Thành viên'}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {years.length > 0 && (
                <>
                  <h3>Theo năm học</h3>
                  <ul className="summary-rows">
                    {years.slice(0, 5).map((year) => (
                      <li key={year}>
                        <span>{yearLabel(year)}</span>
                        <span>{present.filter((item) => item.year === year).length} buổi có mặt</span>
                      </li>
                    ))}
                  </ul>
                  <h3>Các buổi gần đây</h3>
                  <ul className="summary-rows">
                    {present.slice(0, 6).map((item) => (
                      <li key={item.eventId}>
                        <span>{item.title}</span>
                        <span>{formatDate(item.startAt)}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <p className="summary-foot">Lập ngày {formatDate(new Date())} từ dữ liệu điểm danh của CLB. Bản này để tham khảo, giấy có mã kiểm tra do CLB cấp riêng.</p>
          </article>
        </div>
      </div>
    </>
  )
}
