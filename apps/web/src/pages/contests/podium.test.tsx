import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'

import { Podium } from './ContestPage'

const html = (...names: string[]) => renderToStaticMarkup(<Podium prizes={names.map((name) => ({ name, quantity: 1 }))} twoRounds />)

test('ít hơn ba giải thì không vẽ bục trống, không hứa thêm giải', () => {
  const one = html('Nhất')
  expect(one.match(/rounded-t-\[18px\]/g)).toHaveLength(1)
  expect(one).not.toContain('Nhì')
  expect(one).not.toContain('Thêm giải')
  expect(html('Nhất', 'Nhì').match(/rounded-t-\[18px\]/g)).toHaveLength(2)
  expect(html().match(/rounded-t-\[18px\]/g)).toHaveLength(3)
})
