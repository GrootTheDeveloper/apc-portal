import { describe, expect, it } from 'vitest'

import { hasMark, insertLink, joinPost, parseInline, parsePost, splitPost, type TextEdit, toggleLines, toggleMark, postHeadings } from './postText'

const apply = (text: string, edit: TextEdit) => text.slice(0, edit.from) + edit.insert + text.slice(edit.to)

describe('parseInline', () => {
  it('reads bold, italic, links and nesting', () => {
    expect(parseInline('a **b** *c*')).toEqual(['a ', { mark: 'bold', children: ['b'] }, ' ', { mark: 'italic', children: ['c'] }])
    expect(parseInline('***x***')).toEqual([{ mark: 'bold', children: [{ mark: 'italic', children: ['x'] }] }])
    expect(parseInline('[**APC**](https://apc.vn)')).toEqual([{ href: 'https://apc.vn', children: [{ mark: 'bold', children: ['APC'] }] }])
  })

  it('keeps unsafe links and lone stars as plain text', () => {
    expect(parseInline('[x](javascript:alert(1))').join('')).toContain('[x](javascript:alert(1')
    expect(parseInline('2 * 3 * 4')).toEqual(['2 * 3 * 4'])
    expect(parseInline('<b>x</b>')).toEqual(['<b>x</b>'])
  })
})

describe('parsePost', () => {
  it('splits blocks by line prefix and keeps line breaks inside a paragraph', () => {
    const blocks = parsePost('Mở đầu\ndòng hai\n\n## Tiêu đề\nchữ\n- một\n- hai\n> trích\n![chú thích](cm1abc)\n3. ba\n4. bốn')
    expect(blocks).toEqual([
      { type: 'text', children: ['Mở đầu\ndòng hai'] },
      { type: 'heading', children: ['Tiêu đề'] },
      { type: 'text', children: ['chữ'] },
      { type: 'bullets', items: [['một'], ['hai']] },
      { type: 'quote', children: ['trích'] },
      { type: 'image', caption: 'chú thích', fileId: 'cm1abc' },
      { type: 'numbers', start: 3, items: [['ba'], ['bốn']] },
    ])
  })

  it('turns a numbered list into cards only when every item opens with a bold line', () => {
    expect(parsePost('1. **A.** x\n2. **B.** y')[0]).toMatchObject({ type: 'steps', items: [{ title: ['A.'], text: ['x'] }, { title: ['B.'], text: ['y'] }] })
    expect(parsePost('1. **A.** x\n2. y')[0]).toMatchObject({ type: 'numbers' })
  })

  it('ends on any input, including half-typed marks', () => {
    for (const text of ['', '>', '#', '- ', '1.', '![a](b c)', '**', '![](x)\n![](y)', '-\n>\n#']) expect(() => parsePost(text)).not.toThrow()
  })
})

describe('splitPost and joinPost', () => {
  it('round-trips text and images', () => {
    const content = 'Một\n\n![a](id1)\n\nHai\n\nBa\n\n![](id2)'
    expect(splitPost(content)).toEqual({ texts: ['Một', 'Hai\n\nBa', ''], images: [{ fileId: 'id1', caption: 'a' }, { fileId: 'id2', caption: '' }] })
    expect(joinPost(splitPost(content))).toBe(content)
  })

  it('keeps a caption from breaking the image line', () => {
    expect(joinPost({ texts: ['', ''], images: [{ fileId: 'id1', caption: 'a [b]\nc' }] })).toBe('![a b c](id1)')
  })
})

describe('format buttons', () => {
  it('turns bold on and off again', () => {
    const bold = toggleMark('một hai', 4, 7, '**')
    expect(apply('một hai', bold)).toBe('một **hai**')
    expect(hasMark('một **hai**', 8, 8, '**')).toBe(true)
    expect(apply('một **hai**', toggleMark('một **hai**', 8, 8, '**'))).toBe('một hai')
    expect(hasMark('một **hai**', 1, 1, '**')).toBe(false)
  })

  it('leaves spaces and list prefixes outside the marks, line by line', () => {
    expect(apply('- a \nb', toggleMark('- a \nb', 0, 6, '**'))).toBe('- **a** \n**b**')
    expect(toggleMark('', 0, 0, '*')).toEqual({ from: 0, to: 0, insert: '**', select: [1, 1] })
  })

  it('adds, swaps and removes line prefixes', () => {
    expect(apply('a\nb', toggleLines('a\nb', 0, 3, '- '))).toBe('- a\n- b')
    expect(apply('- a', toggleLines('- a', 1, 1, '## '))).toBe('## a')
    expect(apply('x\n## a', toggleLines('x\n## a', 4, 4, '## '))).toBe('x\na')
  })

  it('selects what is left to fill in a link', () => {
    const edit = insertLink('xem đây', 4, 7)
    const text = apply('xem đây', edit)
    expect(text).toBe('xem [đây](https://)')
    expect(text.slice(...edit.select)).toBe('https://')
    expect(apply('https://a.vn', insertLink('https://a.vn', 0, 12))).toBe('[](https://a.vn)')
  })
})

it('lists the headings as plain text, in order', () => {
  expect(postHeadings('Mở bài\n\n## Giải *chung cuộc*\nx\n## Hai vòng')).toEqual(['Giải chung cuộc', 'Hai vòng'])
})
