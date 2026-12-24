import { schoolYearOf } from '../../lib/clubYear.js'
import type { Works } from '../achievements/works.js'

type JourneyEvent = Pick<Works['organized'][number], 'key' | 'slug' | 'title' | 'eventType' | 'coverImageUrl' | 'label' | 'note'>
type JourneyYear = { year: number; title: string | null; organized: JourneyEvent[]; joined: { at: Date; department: string | null } | null }
type JourneyProject = Omit<Works['projects'][number], 'active' | 'at'>
export type Journey = {
  pins: string[]
  awards: { key: string; title: string; organizer: string; year: number; month: number | null; fromClub: boolean }[]
  projects: JourneyProject[]
  years: JourneyYear[]
}

export const EMPTY_JOURNEY: Journey = { pins: [], awards: [], projects: [], years: [] }

type Person = {
  pins: string[]
  hidden: string[]
  joinedAt: Date | null
  /** Chức danh theo năm học, chỉ có năm bạn ấy giữ vai. */
  titles: Map<number, string>
  /** Ban theo năm học, đã viết đủ "Ban X". */
  departments: Map<number, string>
}

/** Phần Hành trình khách thấy. Mục bị ẩn hoặc giải chưa xác nhận thì bỏ hẳn từ đây, không để lại con số nào. */
export function buildJourney(works: Works, { pins, hidden, joinedAt, titles, departments }: Person): Journey {
  const visible = ({ key }: { key: string }) => !hidden.includes(key)
  const awards = works.awards.filter((award) => award.status === 'APPROVED' && visible(award))
  const projects = works.projects.filter(visible)
  const organized = works.organized.filter(visible)
  const shown = new Set([...awards, ...projects, ...organized].map(({ key }) => key))
  const joinedYear = joinedAt && schoolYearOf(joinedAt)

  const years = new Set([...titles.keys(), ...organized.map((event) => schoolYearOf(event.startAt)), ...(joinedYear === null ? [] : [joinedYear])])
  return {
    pins: pins.filter((key) => shown.has(key)).slice(0, 3),
    awards: awards.map(({ key, title, organizer, year, month, fromClub }) => ({ key, title, organizer, year, month, fromClub })),
    projects: projects.map(({ key, slug, title, summary, stage, stageNote, thumbnailUrl, part }) => ({ key, slug, title, summary, stage, stageNote, thumbnailUrl, part })),
    years: [...years]
      .sort((a, b) => b - a)
      .map((year) => {
        const department = departments.get(year) ?? null
        return {
          year,
          title: titles.get(year) ?? (department && `Thành viên ${department}`),
          organized: organized.flatMap(({ startAt, key, slug, title, eventType, coverImageUrl, label, note }) =>
            schoolYearOf(startAt) === year ? [{ key, slug, title, eventType, coverImageUrl, label, note }] : [],
          ),
          joined: joinedAt && year === joinedYear ? { at: joinedAt, department } : null,
        }
      }),
  }
}
