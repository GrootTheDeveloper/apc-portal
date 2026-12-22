import type { CSSProperties } from 'react'

const VALUES = [
  { title: 'Học bằng cách làm', text: 'Khi tham gia, bạn sẽ cùng làm dự án thật và có công việc thật.', rule: 'border-apc-red' },
  { title: 'Có người kèm', text: 'Mỗi tuần tụi mình gặp nhau một buổi, có anh chị khóa trước ngồi cạnh kèm bạn.', rule: 'border-apc-gold' },
  { title: 'Không cần giỏi sẵn', text: 'Nếu bạn thích làm ra một thứ gì đó chạy được thì đã đủ để bắt đầu rồi.', rule: 'border-apc-blue' },
]

export function ValuesSection() {
  return (
    <section aria-label="Ở APC bạn sẽ thấy" className="px-4 pt-[92px] md:px-8 lg:pt-[124px]">
      <ul className="mx-auto grid w-full max-w-container-max gap-3.5 md:grid-cols-3 lg:gap-[30px]">
        {VALUES.map((value, index) => (
          <li key={value.title} data-rv className={`border-t-[5px] pt-2.5 lg:pt-3.5 ${value.rule}`} style={{ '--d': `${index * 80}ms` } as CSSProperties}>
            <h2 className="mb-1 font-display text-[24px] font-extrabold leading-[1.05] tracking-[-0.015em] lg:text-[30px]">{value.title}</h2>
            <p className="text-[16.5px] leading-normal lg:text-[18px]">{value.text}</p>
          </li>
        ))}
      </ul>
    </section>
  )
}
