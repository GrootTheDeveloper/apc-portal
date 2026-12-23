import { useState, type CSSProperties } from 'react'
import { Eyebrow } from '../../../components/Eyebrow'
import { useSiteText } from '../../../hooks/useSite'
import { uploadedImage } from '../../../lib/image'

// Bốn chặng từ ý tưởng tới sản phẩm; tên và lời của từng chặng là `activities.title1`, `activities.text1`…
const STAGES = [
  {
    stage: 'learn',
    img: '/assets/home/photos/workshop.jpg',
    alt: 'Tranh 3D: linh vật Nắng đứng trên chiếc laptop đang bay, giơ hai nắm tay, Lửa và Sóng bay hai bên cùng reo mừng',
  },
  {
    stage: 'practice',
    img: '/assets/home/photos/contest.jpg',
    alt: 'Tranh 3D: ba linh vật Lửa, Nắng, Sóng bay trên đường đua đỏ, vàng, xanh, Lửa giơ chiếc cúp vàng tỏa sáng, xung quanh là dấu tích xanh và biểu đồ cột',
  },
  {
    stage: 'build',
    img: '/assets/home/photos/teamwork.jpg',
    alt: 'Tranh 3D: ba linh vật Lửa, Nắng, Sóng cùng ráp một ứng dụng khổng lồ bằng các khối đỏ, vàng, xanh giữa trời, cờ biểu tượng APC cắm trên đỉnh',
  },
  {
    stage: 'ship',
    img: '/assets/home/photos/demoday.jpg',
    alt: 'Tranh 3D: ba linh vật Lửa, Nắng, Sóng reo mừng trên bệ phóng có tượng biểu tượng APC, một tên lửa bay vọt lên giữa pháo giấy ba màu',
  },
]

const delay = (ms: number) => ({ '--d': `${ms}ms` }) as CSSProperties

export function ActivitiesSection() {
  const t = useSiteText('home')
  const [active, setActive] = useState(0)
  // Ảnh lớn chỉ tải khi bạn sắp mở chặng đó (rê chuột, chạm hoặc Tab tới).
  const [seen, setSeen] = useState([0])
  const see = (index: number) => setSeen((now) => (now.includes(index) ? now : [...now, index]))
  // Ảnh đang hiện chỉ đổi khi ảnh mới đã tải xong, để ô ảnh không trống lúc chờ.
  const [loaded, setLoaded] = useState([0])
  const [photo, setPhoto] = useState(0)
  if (photo !== active && loaded.includes(active)) setPhoto(active)
  const current = STAGES[active]

  return (
    <section id="activities" className="screen relative grid overflow-hidden bg-ink text-paper lg:grid-cols-2">
      {/* Ảnh của chặng đang chọn, tràn sát mép phải */}
      <div className="relative aspect-[4/3] overflow-hidden max-sm:hidden lg:order-2 lg:aspect-auto">
        {STAGES.map((item, index) => seen.includes(index) && (
          <img
            key={item.stage}
            alt={index === photo ? item.alt : ''}
            className={`stage-photo absolute inset-0 h-full w-full object-cover object-[50%_5%] ${index === photo ? 'is-on' : ''}`}
            height={1402}
            loading="lazy"
            onLoad={() => setLoaded((now) => [...now, index])}
            {...uploadedImage(item.img, '(min-width: 1024px) 50vw, 100vw')}
            width={1122}
          />
        ))}
        <p aria-hidden className="absolute bottom-4 left-4 rounded-lg bg-ink/85 px-3 py-1.5 font-code text-[14px] font-bold">
          stage {active + 1}/{STAGES.length} · <span className="text-apc-gold">{current.stage}</span>
        </p>
      </div>

      <div className="flex items-center px-4 py-8 sm:py-[42px] lg:py-[clamp(40px,8vh,88px)] md:px-8 lg:pl-[max(32px,calc((100vw-1520px)/2+32px))] lg:pr-16">
        <div className="w-full max-w-[620px]">
          <Eyebrow data-rv className="text-apc-gold-soft">
            learn → practice → build → ship
          </Eyebrow>
          <h2
            data-rv
            className="mt-3 font-display text-[clamp(40px,min(4.8vw,8vh),76px)] font-extrabold leading-[0.95] tracking-[-0.03em]"
            style={delay(60)}
          >
            {t('activities.title')} <span className="text-apc-gold">{t('activities.mark')}</span>
          </h2>
          <p data-rv className="mt-4 max-w-[46ch] text-[clamp(16px,2.2vh,18px)] leading-normal text-paper/85" style={delay(120)}>
            {t('activities.text')}
          </p>

          {/* Điện thoại: cả bốn chặng mở sẵn, mỗi chặng một ảnh nhỏ. */}
          <ol className="mt-5 grid gap-5 sm:hidden">
            {STAGES.map((item, index) => (
              <li key={item.stage} data-rv className="flex items-start gap-3.5">
                <img alt="" loading="lazy" {...uploadedImage(item.img, '96px')} width={96} height={96} className="h-24 w-24 shrink-0 rounded-2xl object-cover object-[50%_5%]" />
                <div className="min-w-0">
                  <p className="font-display text-[25px] font-extrabold leading-none text-apc-gold">{item.stage}</p>
                  <b className="mt-1 block leading-snug">{t(`activities.title${index + 1}`)}</b>
                  <p className="mt-0.5 text-[16px] leading-normal text-paper/85">{t(`activities.text${index + 1}`)}</p>
                </div>
              </li>
            ))}
          </ol>

          <ol data-rv className="stages max-sm:hidden mt-[clamp(20px,4vh,40px)] border-t border-paper/20" style={delay(180)}>
            {STAGES.map((item, index) => {
              const on = index === active
              return (
                <li key={item.stage} className="relative border-b border-paper/20">
                  <button
                    type="button"
                    aria-controls={`stage-${item.stage}`}
                    aria-expanded={on}
                    className={`stage-row flex w-full items-baseline gap-4 py-[clamp(10px,1.9vh,18px)] text-left ${on ? 'is-on' : ''}`}
                    onClick={() => { see(index); setActive(index) }}
                    onFocus={() => see(index)}
                    onPointerEnter={() => see(index)}
                  >
                    <span className="w-7 shrink-0 font-code text-[14px] font-bold text-paper/50">{String(index + 1).padStart(2, '0')}</span>
                    <span className="stage-word font-display text-[clamp(28px,min(3.2vw,5.4vh),46px)] font-extrabold leading-none">
                      {item.stage}
                    </span>
                    <span className="ml-auto text-right text-[clamp(14px,1.1vw,17px)] font-bold text-paper/70">{t(`activities.title${index + 1}`)}</span>
                  </button>
                  <div id={`stage-${item.stage}`} className={`stage-body ${on ? 'is-on' : ''}`}>
                    <div className="overflow-hidden">
                      <p className="pb-[clamp(12px,2vh,20px)] pl-11 text-[clamp(15px,2.1vh,17px)] leading-normal text-paper/85">{t(`activities.text${index + 1}`)}</p>
                    </div>
                  </div>
                </li>
              )
            })}
          </ol>
        </div>
      </div>
    </section>
  )
}
