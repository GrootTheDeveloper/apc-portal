/** Link thêm lịch của Google: mở được trong thư và trong trình duyệt của Zalo, Facebook. Bản của web: apps/web/src/lib/calendar.ts. */
export function calendarUrl({ title, startAt, endAt, place }: { title: string; startAt: Date; endAt: Date; place: string | null }) {
  const stamp = (value: Date) => value.toISOString().replace(/[-:]|\.\d{3}/g, '')
  const query = new URLSearchParams({ action: 'TEMPLATE', text: title, dates: `${stamp(startAt)}/${stamp(endAt)}`, ...(place ? { location: place } : {}) })
  return `https://calendar.google.com/calendar/render?${query}`
}
