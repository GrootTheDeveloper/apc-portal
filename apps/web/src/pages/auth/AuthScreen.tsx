import type { ReactNode } from 'react'

import { Icon } from '../../components/Icon'

/** Khung một cột của các màn vào cổng: điện thoại tràn màn, màn rộng là một khối trắng trên nền nhạt. */
export function AuthScreen({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-[calc(100svh-72px)] md:bg-soft md:py-12">
      <div className="mx-auto w-full max-w-[420px] bg-paper px-[18px] pb-16 pt-7 md:rounded-[26px] md:px-7 md:pb-9">{children}</div>
    </main>
  )
}

/** Lỗi không thuộc ô nào: mất mạng, thử quá nhiều lần, lỗi máy chủ. */
export function FormAlert({ message }: { message: string }) {
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-xl bg-apc-red-pale px-3.5 py-3 font-bold text-apc-red-deep">
      <Icon name="error" className="mt-0.5 text-[20px]" />
      {message}
    </p>
  )
}
