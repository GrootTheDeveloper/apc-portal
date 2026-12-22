import type { ButtonHTMLAttributes, ReactNode } from 'react'

import { buttonClass, type ButtonVariant } from './buttonClass'

type ButtonProps = {
  variant?: ButtonVariant
  children: ReactNode
} & ButtonHTMLAttributes<HTMLButtonElement>

/** Nút của toàn trang. Chọn loại nút: DESIGN.md, mục Khối dùng chung. */
export function Button({ variant = 'primary', className, children, ...rest }: ButtonProps) {
  return (
    <button className={buttonClass(variant, className)} {...rest}>
      {children}
    </button>
  )
}
