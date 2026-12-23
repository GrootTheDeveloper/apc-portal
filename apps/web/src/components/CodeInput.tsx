const LOOKS = {
  /** trong một khối của trang */
  small: { gap: 'gap-1.5', box: 'h-[50px] border-2 bg-paper text-[24px] text-ink', invalid: 'border-apc-red', current: 'border-[#5B6B80] group-focus-within:border-apc-blue group-focus-within:ring-4 group-focus-within:ring-apc-blue/40', idle: 'border-[#7E90A8]' },
  /** ô chính của màn */
  medium: { gap: 'gap-2', box: 'h-[58px] text-[26px]', invalid: 'text-apc-red-deep shadow-[inset_0_0_0_2px_#C23B22]', current: 'shadow-[inset_0_0_0_1.5px_#8093AD] group-focus-within:shadow-[inset_0_0_0_2px_#1568C9,0_0_0_4px_rgba(21,104,201,0.2)]', idle: 'shadow-[inset_0_0_0_1.5px_#8093AD]' },
  large: { gap: 'gap-2', box: 'h-[68px] text-[30px]', invalid: 'text-apc-red-deep shadow-[inset_0_0_0_2px_#C23B22]', current: 'shadow-[inset_0_0_0_1.5px_#8093AD] group-focus-within:shadow-[inset_0_0_0_2px_#1568C9,0_0_0_4px_rgba(21,104,201,0.2)]', idle: 'shadow-[inset_0_0_0_1.5px_#8093AD]' },
}

type CodeInputProps = {
  value: string
  onChange: (value: string) => void
  label: string
  look?: keyof typeof LOOKS
  /** tách 3 và 3 số, như mã đọc trên màn chiếu */
  split?: boolean
  invalid?: boolean
  describedBy?: string | undefined
  /** gợi ý mã của điện thoại; mã đọc trên màn chiếu thì không gợi ý được */
  autoComplete?: 'one-time-code' | 'off'
  autoFocus?: boolean
}

/**
 * Ô nhập mã 6 số chia thành từng ô. Thật ra là một ô nhập trong suốt phủ lên các ô vẽ, nên dán cả mã, gợi ý mã của điện
 * thoại, phím xóa và trình đọc màn hình đều chạy như ô thường. Dán "482 917" cũng nhận; không đặt maxLength vì trình duyệt
 * sẽ cắt trước khi bỏ được dấu cách.
 */
export function CodeInput({ value, onChange, label, look = 'small', split = false, invalid = false, describedBy, autoComplete = 'one-time-code', autoFocus = false }: CodeInputProps) {
  const { gap, box, ...tone } = LOOKS[look]
  return (
    <span className={`group relative flex ${gap}`}>
      {Array.from({ length: 6 }, (_, index) => (
        <span
          key={index}
          aria-hidden
          className={`grid flex-1 place-items-center rounded-xl font-display font-extrabold leading-none transition-shadow ${box} ${split && index === 3 ? 'ml-2.5' : ''} ${
            invalid ? tone.invalid : index === Math.min(value.length, 5) ? tone.current : tone.idle
          }`}
        >
          {value[index]}
        </span>
      ))}
      <input
        name="code"
        type="text"
        aria-label={label}
        aria-invalid={invalid}
        aria-describedby={describedBy}
        inputMode="numeric"
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        value={value}
        onChange={(event) => {
          const digits = event.target.value.replace(/\D/g, '')
          // Mã vừa báo sai còn đủ 6 số: gõ tiếp là nhập lại từ đầu.
          onChange(invalid && value.length === 6 && digits.length > 6 ? digits.slice(6, 12) : digits.slice(0, 6))
        }}
        // Dán đủ một mã thì thay hẳn mã cũ, không nối vào sau.
        onPaste={(event) => event.clipboardData.getData('text').replace(/\D/g, '').length >= 6 && event.currentTarget.select()}
        // Con trỏ luôn ở cuối, khớp với ô đang sáng viền.
        onSelect={({ currentTarget: input }) => {
          const end = input.value.length
          if (input.selectionStart === input.selectionEnd && input.selectionEnd !== end) input.setSelectionRange(end, end)
        }}
        className="absolute inset-0 h-full w-full cursor-text rounded-xl bg-transparent text-[16px] text-transparent caret-transparent opacity-0"
      />
    </span>
  )
}
