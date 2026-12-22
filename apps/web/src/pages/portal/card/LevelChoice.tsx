import type { WebLevel } from './types'

const LEVELS = [
  { value: 'NAME_PHOTO', label: 'Chỉ tên và ảnh' },
  { value: 'FULL', label: 'Cả hồ sơ' },
] as const

/** Chọn mức hiện trên web: hai ô tròn lớn, ô đang chọn nền xanh. */
export function LevelChoice({ value, onChange, disabled = false, className = '' }: { value: WebLevel | null; onChange: (level: 'NAME_PHOTO' | 'FULL') => void; disabled?: boolean; className?: string }) {
  return (
    <fieldset className={`grid gap-[9px] ${className}`} disabled={disabled}>
      <legend className="sr-only">Mức hiển thị trên web</legend>
      {LEVELS.map((level) => (
        <label
          key={level.value}
          className={`flex min-h-[50px] cursor-pointer items-center gap-[11px] rounded-xl px-3.5 font-bold transition-colors has-[:disabled]:cursor-default has-[:focus-visible]:outline has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-apc-blue ${value === level.value ? 'bg-apc-blue text-paper' : 'bg-soft text-ink hover:bg-apc-blue-pale'}`}
        >
          <input type="radio" name="web-level" value={level.value} checked={value === level.value} onChange={() => onChange(level.value)} className={`h-5 w-5 shrink-0 ${value === level.value ? 'accent-apc-gold' : 'accent-apc-blue'}`} />
          {level.label}
        </label>
      ))}
    </fieldset>
  )
}
