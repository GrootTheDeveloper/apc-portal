// Kiểu ô nhập dùng chung cho mọi form (đăng nhập, mật khẩu, quản trị). Tách file riêng như buttonClass.ts.

/** Ô nhập: viền mảnh màu xám, focus đổi sang viền xanh kèm quầng (tín hiệu focus duy nhất của form, DESIGN.md); lỗi viền đỏ. */
export const inputClass =
  'field w-full rounded-[10px] bg-paper px-4 py-3 text-[17px] text-ink shadow-[inset_0_0_0_1.5px_#8093AD] outline-none transition-shadow focus:shadow-[inset_0_0_0_2px_#1568C9,0_0_0_4px_rgba(21,104,201,0.2)] disabled:opacity-60 aria-[invalid=true]:shadow-[inset_0_0_0_2px_#C23B22]'

/** Nhãn bọc ô nhập (chữ code nhỏ, ô nằm ngay dưới). */
export const labelClass = 'field-label flex flex-col gap-2 font-code text-[13px] font-bold'

/** Một lựa chọn bấm được (ô tròn, ô vuông): viền mảnh; đang chọn thì viền xanh trên nền xanh nhạt. */
export const choiceClass = (checked: boolean) =>
  `flex cursor-pointer gap-3 rounded-[10px] px-3.5 py-2 transition-shadow has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue ${
    checked ? 'bg-apc-blue-pale shadow-[inset_0_0_0_2px_#1568C9]' : 'bg-paper shadow-[inset_0_0_0_1.5px_#8093AD] hover:bg-soft'
  }`
