export type CalendarEvent = { id: string; title: string; startAt: string; endAt: string; location: string | null; url?: string }

const stamp = (value: string | Date) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '')
const escape = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n')

/** Nội dung tệp lịch .ics: lịch trên điện thoại và máy tính đều mở được, giờ lưu UTC nên máy nào cũng hiện đúng. */
export function icsText(events: readonly CalendarEvent[], now: Date = new Date()): string {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//APC//Portal//VI',
    ...events.flatMap((event) => [
      'BEGIN:VEVENT',
      `UID:${event.id}@apc-portal`,
      `DTSTAMP:${stamp(now)}`,
      // Số lớn hơn lần tải trước: mở lại tệp là buổi đã có trong lịch đổi theo giờ mới.
      `SEQUENCE:${Math.floor(now.getTime() / 1000)}`,
      `DTSTART:${stamp(event.startAt)}`,
      `DTEND:${stamp(event.endAt)}`,
      `SUMMARY:${escape(event.title)}`,
      ...(event.location ? [`LOCATION:${escape(event.location)}`] : []),
      ...(event.url ? [`URL:${event.url}`] : []),
      'END:VEVENT',
    ]),
    'END:VCALENDAR',
    '',
  ].join('\r\n')
}

/** Tải tệp lịch về máy; mở tệp là các buổi vào lịch. */
export function downloadIcs(events: readonly CalendarEvent[], fileName = 'lich-apc.ics') {
  const url = URL.createObjectURL(new Blob([icsText(events)], { type: 'text/calendar;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
