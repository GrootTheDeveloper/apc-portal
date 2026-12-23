type CalendarEntry = { title: string; startAt: string; endAt: string; place?: string | null | undefined }

/** Link thêm lịch của Google: mở được trong trình duyệt của Zalo, Facebook, nơi tệp .ics thường bị chặn. Bản của API: apps/api/src/lib/calendar.ts. */
export function calendarUrl({ title, startAt, endAt, place }: CalendarEntry): string {
  const stamp = (value: string) => new Date(value).toISOString().replace(/[-:]|\.\d{3}/g, '')
  const query = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${stamp(startAt)}/${stamp(endAt)}`, ...(place ? { location: place } : {}) })
  return `https://calendar.google.com/calendar/render?${query}`
}
