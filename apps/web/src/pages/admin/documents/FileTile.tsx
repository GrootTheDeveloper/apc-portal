import { Icon } from '../../../components/Icon'
import type { FileKind } from '../../../lib/documents'

const TONES = { red: 'bg-apc-red-pale text-apc-red-deep', blue: 'bg-apc-blue-pale text-apc-blue-deep', gold: 'bg-apc-gold-pale text-[#6b4700]' }

const PLAIN = { red: 'text-apc-red', blue: 'text-apc-blue', gold: 'text-[#8a5a00]' }

/** Ô vuông có biểu tượng loại tệp đứng đầu mỗi dòng tài liệu. `plain` là màu nền khi không tô theo loại tệp. */
export function FileTile({ kind, plain }: { kind: FileKind; plain?: string }) {
  return (
    <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-[10px] ${plain === undefined ? TONES[kind.tone] : `${plain} ${PLAIN[kind.tone]}`}`}>
      <Icon name={kind.icon} className="text-[24px]" />
    </span>
  )
}
