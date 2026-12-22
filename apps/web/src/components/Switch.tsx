/** Công tắc bật tắt, bấm là đổi ngay nên không đi kèm nút Lưu. `label` nói rõ bật thì có gì. */
export function Switch({ label, checked, onChange, disabled = false }: { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="switch">
      <span aria-hidden />
      {label}
    </button>
  )
}
