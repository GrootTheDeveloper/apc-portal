import { useId } from 'react'

type SwitchProps = {
  label: string
  /** dòng giải thích; có thì cả hàng thành một khung bấm được, công tắc nằm bên phải */
  note?: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
}

/** Công tắc bật tắt, bấm là đổi ngay nên không đi kèm nút Lưu. `label` nói rõ bật thì có gì. */
export function Switch({ label, note, checked, onChange, disabled = false }: SwitchProps) {
  const id = useId()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={note ? label : undefined}
      aria-describedby={note ? id : undefined}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`switch ${note ? 'switch-row' : ''}`}
    >
      <span aria-hidden />
      {note ? (
        <b className="min-w-0 flex-1 font-extrabold">
          {label}
          <small id={id} className="block text-[14.5px] font-normal text-muted">
            {note}
          </small>
        </b>
      ) : (
        label
      )}
    </button>
  )
}
