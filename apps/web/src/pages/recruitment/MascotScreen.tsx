import type { ReactNode } from 'react'

import { type FormGuide, FormScreen } from '../../components/FormScreen'

type MascotScreenProps = {
  image: string
  width: number
  height: number
  imageClass: string
  title: string
  text: ReactNode
  back?: ReactNode
  children?: ReactNode
  guide?: FormGuide | undefined
  /** Nằm sẵn trong một `<main>` khác. */
  inner?: boolean
}

/** Màn có linh vật của trang tuyển. */
export function MascotScreen({ image, width, height, imageClass, title, text, back, children, guide, inner = false }: MascotScreenProps) {
  const content = (
    <>
      {back}
      <img src={`/assets/mascot/${image}.webp`} alt="" width={width} height={height} className={`mx-auto w-auto ${imageClass}`} />
      <div className="text-center">
        <h1 className="mx-auto max-w-[300px] text-balance font-display text-[33px] font-extrabold leading-[1.05]">{title}</h1>
        <p className="mt-1.5">{text}</p>
      </div>
      {children}
    </>
  )
  if (inner) return <div>{content}</div>
  const column = 'mx-auto w-full max-w-[430px] px-5 pb-16 pt-1 sm:pt-8'
  if (!guide) return <main className={column}>{content}</main>
  return <FormScreen guide={guide} contentClassName={column}>{content}</FormScreen>
}
