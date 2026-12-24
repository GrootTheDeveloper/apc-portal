import { useEffect, useState } from 'react'

import { headingId, postHeadings } from '../lib/postText'
import { Icon } from './Icon'

/** Mục lục của bài, đứng yên bên trái trên màn rộng; mục đang đọc được tô đậm. */
export function PostToc({ content, className = '' }: { content: string; className?: string }) {
  const headings = postHeadings(content)
  const [active, setActive] = useState(0)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const update = () => {
      const passed = headings.filter((_, index) => (document.getElementById(headingId(index))?.getBoundingClientRect().top ?? Infinity) < 240).length
      setActive(Math.max(0, passed - 1))
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [headings.length]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <nav aria-label="Trong bài này" className={className}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 w-full items-center justify-between rounded-xl bg-soft px-4 font-extrabold lg:hidden"
      >
        Mục lục
        <Icon name={open ? 'expand_less' : 'expand_more'} />
      </button>
      <p className="hidden font-display text-[20px] font-extrabold lg:block">Trong bài này</p>
      <ol className={`mt-3 border-l-[3px] border-[#D5DDE8] ${open ? '' : 'max-lg:hidden'}`}>
        {headings.map((heading, index) => (
          <li key={index}>
            <a
              href={`#${headingId(index)}`}
              aria-current={index === active ? 'true' : undefined}
              onClick={(event) => {
                const target = document.getElementById(headingId(index))
                if (!target) return
                event.preventDefault()
                target.tabIndex = -1
                target.focus({ preventScroll: true })
                setOpen(false)
                // Đợi mục lục thu lại để cuộn đúng vị trí tiêu đề.
                requestAnimationFrame(() => target.scrollIntoView())
              }}
              className={`-ml-[3px] flex min-h-11 items-center border-l-[3px] py-1.5 pl-4 leading-snug ${index === active ? 'border-apc-red font-extrabold text-ink' : 'border-transparent text-muted hover:text-ink'}`}
            >
              {heading}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  )
}
