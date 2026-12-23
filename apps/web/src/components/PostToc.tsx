import { useEffect, useState } from 'react'

import { headingId, postHeadings } from '../lib/postText'

/** Mục lục của bài, đứng yên bên trái trên màn rộng; mục đang đọc được tô đậm. */
export function PostToc({ content, className = '' }: { content: string; className?: string }) {
  const headings = postHeadings(content)
  const [active, setActive] = useState(0)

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
      <p className="font-display text-[20px] font-extrabold">Trong bài này</p>
      <ol className="mt-3 border-l-[3px] border-[#D5DDE8]">
        {headings.map((heading, index) => (
          <li key={index}>
            <a
              href={`#${headingId(index)}`}
              aria-current={index === active ? 'true' : undefined}
              onClick={(event) => {
                event.preventDefault()
                document.getElementById(headingId(index))?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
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
