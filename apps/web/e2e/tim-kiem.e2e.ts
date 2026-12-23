import { expect, test } from '@playwright/test'

import { noOverflow } from './helpers.js'

const emptySearch = { news: [], events: [], projects: [] }
const searchResults = {
  news: [{ id: 'news-id', title: 'Tin tìm kiếm', slug: 'd3-search-news', summary: 'Tóm tắt', thumbnailUrl: null, category: 'Chia sẻ', publishedAt: null }],
  events: [{ slug: 'd3-search-event', title: 'Sự kiện tìm kiếm', coverImageUrl: null, eventType: 'Workshop', status: 'PUBLISHED', startAt: '2099-01-01T10:00:00.000Z', endAt: '2099-01-01T12:00:00.000Z', location: 'UMT', onlineUrl: null }],
  projects: [{ id: 'project-id', title: 'Dự án tìm kiếm', slug: 'd3-search-project', summary: 'Mô tả', stage: 'RUNNING', stageNote: null, thumbnailUrl: null, technologies: [], projectUrl: null, sourceUrl: null, publishedAt: null }],
}

const detailCases = [
  {
    title: 'tin tức',
    href: '/news/d3-search-news',
    apiPath: '**/api/public/news/d3-search-news',
    detail: { ...searchResults.news[0], content: 'Nội dung', metaTitle: null, metaDescription: null },
  },
  {
    title: 'sự kiện',
    href: '/events/d3-search-event',
    apiPath: '**/api/public/events/d3-search-event',
    detail: {
      id: 'event-id', ...searchResults.events[0], description: 'Mô tả', departmentName: null, departmentDescription: null, contactPoint: null,
      registrationOpensAt: null, registrationClosesAt: null, capacity: null, registeredCount: 0, needsSeat: true, isOnline: false, allowGuestRegistration: true,
      cancelReason: null, isPostponed: false, postponeReason: null, agenda: [], questions: [], partner: null, speaker: null, speakerNote: null,
      arriveAt: null, bringNote: null, mapUrl: null, recapSlug: null, publicNote: null, summary: null,
    },
  },
  {
    title: 'dự án',
    href: '/projects/d3-search-project',
    apiPath: '**/api/public/projects/d3-search-project',
    detail: { ...searchResults.projects[0], problem: 'Mô tả', features: [], memberCount: 0, members: [] },
  },
]

test('ô tìm ở trang không tìm thấy chuyển từ khóa sang /search', async ({ page }) => {
  await page.route('**/api/public/search*', (route) =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(emptySearch) }),
  )

  await page.goto('/trang-khong-co')
  const search = page.getByRole('searchbox', { name: 'Tìm sự kiện, tin tức, thành viên' })
  await search.fill('workshop')
  await search.press('Enter')

  await expect(page).toHaveURL(/\/search\?q=workshop$/)
})

test('bạn mới gõ "gia nhập" thì thấy ngay trang nộp đơn, dù không có bài nào tên như vậy', async ({ page }) => {
  await page.route('**/api/public/search*', (route) => route.fulfill({ json: emptySearch }))
  await page.goto('/search?q=gia%20nh%E1%BA%ADp')
  await page.getByRole('main').getByRole('link', { name: 'Gia nhập APC' }).click()
  await expect(page).toHaveURL(/\/recruitment$/)
})

test.describe('Tìm kiếm công khai (D3)', () => {
  for (const scenario of detailCases) {
    test(`từ trang chi tiết ${scenario.title} quay lại vẫn giữ từ khóa`, async ({ page }) => {
      await page.route('**/api/public/search*', (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(searchResults) }),
      )
      await page.route(scenario.apiPath, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(scenario.detail) }),
      )

      await page.goto('/search?q=needle')
      await page.locator(`a[href="${scenario.href}"]`).click()
      await expect(page).toHaveURL(scenario.href)
      await page.locator('a[href="/search?q=needle"]').last().click()

      await expect(page).toHaveURL(/\/search\?q=needle$/)
    })
  }

  test('kết quả chia nhóm có số đếm, kèm ban và người khớp tên không dấu; chưa gõ gì thì chưa tìm', async ({ page }) => {
    await page.route('**/api/public/search*', (route) => route.fulfill({ json: searchResults }))
    await page.route('**/api/public/members', (route) =>
      route.fulfill({
        json: {
          memberCount: 14,
          board: [],
          departments: [{ code: 'chuyen-mon', name: 'Ban Chuyên môn', description: 'Hỗ trợ bạn mới và ra đề contest', memberCount: 14, items: [] }],
          alumni: [],
        },
      }),
    )
    let calls = 0
    page.on('request', (request) => request.url().includes('/api/public/search') && calls++)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/search')
    const box = page.getByRole('main').getByRole('searchbox')
    await expect(box).toBeFocused()
    expect(calls).toBe(0)

    await box.fill('chuyen mon')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/\/search\?q=chuyen\+mon$/)
    await expect(page.getByRole('main').getByRole('heading', { level: 2 })).toHaveText([/^Sự kiện\s*1/, /^Tin tức\s*1/, /^Dự án\s*1/, /^Ban và thành viên\s*1/])
    await expect(page.getByRole('link', { name: /Ban Chuyên môn/ })).toHaveAttribute('href', '/people?ban=chuyen-mon')
    await expect(page.getByText('14 bạn, hỗ trợ bạn mới và ra đề contest')).toBeVisible()
    await noOverflow(page)
  })

  test('không có kết quả hiện nút xóa từ khóa và xóa q khỏi URL', async ({ page }) => {
    await page.route('**/api/public/search*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(emptySearch) }),
    )

    await page.goto('/search?q=khong-co-ket-qua')

    await expect(page.getByRole('heading', { name: 'Không tìm thấy “khong-co-ket-qua”' })).toBeVisible()
    await page.getByRole('button', { name: 'Xóa từ khóa' }).click()

    await expect(page).toHaveURL(/\/search$/)
    await expect(page.getByRole('main').getByRole('searchbox')).toHaveValue('')
  })

  test('lỗi tải kết quả vẫn giữ từ khóa trên URL', async ({ page }) => {
    await page.route('**/api/public/search*', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'internal_error', message: 'Không thể tải kết quả tìm kiếm.' }),
      }),
    )

    await page.goto('/search?q=tu-khoa-can-giu')

    await expect(page.getByRole('alert')).toContainText('Lỗi này do tụi mình')
    await expect(page).toHaveURL(/\/search\?q=tu-khoa-can-giu$/)
    await expect(page.getByRole('main').getByRole('searchbox')).toHaveValue('tu-khoa-can-giu')
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', 'noindex, follow')
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/search$/)
  })
})
