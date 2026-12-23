import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'

import { SiteStateContext } from '../hooks/useSite'
import { DEFAULT_SITE } from '../lib/siteText'
import { UmtojLink } from './UmtojLink'

const html = (umtojUrl: string) =>
  renderToStaticMarkup(
    <SiteStateContext value={{ site: { ...DEFAULT_SITE, settings: { ...DEFAULT_SITE.settings, umtojUrl } }, editing: false }}>
      <UmtojLink className="x" external="↗">
        UMTOJ
      </UmtojLink>
    </SiteStateContext>,
  )

test('có địa chỉ thì mở thẻ mới, chưa có thì vẫn giữ nút nhưng bỏ mũi tên', () => {
  expect(DEFAULT_SITE.settings.umtojUrl).toBe('')
  expect(html('https://oj.example.com')).toContain('href="https://oj.example.com"')
  expect(html('https://oj.example.com')).toContain('↗')
  expect(html('')).toContain('<button type="button" aria-haspopup="dialog"')
  expect(html('')).not.toContain('↗')
})
