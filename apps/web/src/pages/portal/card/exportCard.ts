import { accentOf, idLine, MARK_PIECES, nameFontSize, posterName, schoolYear, SILHOUETTE } from '../../../components/posterData'

type CardData = { fullName: string; studentId: string | null; department: string | null; cohort: string | null; avatarUrl: string | null }

// Số liệu lấy từ thẻ rộng 400px trong thiết kế; vẽ ở khổ 800×1200 nên nhân đôi.
const S = 2
const DISPLAY = '"Baloo 2"'
const MONO = '"JetBrains Mono"'

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Không tải được ảnh ${src}`))
    img.src = src
  })

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number | [number, number, number, number]) {
  ctx.beginPath()
  ctx.roundRect(x * S, y * S, w * S, h * S, typeof r === 'number' ? r * S : r.map((n) => n * S))
}

/** Vẽ một dòng chữ theo hộp dòng của CSS (lineHeight cho trước) để chữ nằm đúng chỗ như trên màn hình. */
function line(ctx: CanvasRenderingContext2D, text: string, x: number, boxTop: number, lineHeight: number, align: CanvasTextAlign = 'left') {
  const m = ctx.measureText(text)
  const baseline = boxTop + (lineHeight - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent) / S) / 2 + m.fontBoundingBoxAscent / S
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, x * S, baseline * S)
}

/** Chữ dọc mờ hai bên (writing-mode: vertical-rl): `up` = đọc từ dưới lên (chữ UMT bên trái). */
function sideWord(ctx: CanvasRenderingContext2D, text: string, columnLeft: number, top: number, up: boolean) {
  const size = 132
  const column = size * 0.85
  ctx.font = `800 ${size * S}px ${DISPLAY}`
  ctx.letterSpacing = `${-0.03 * size * S}px`
  const length = ctx.measureText(text).width / S
  const m = ctx.measureText(text)
  const centerX = columnLeft + column / 2
  // Chữ nằm ngang rồi xoay; đường cơ sở đặt sao cho hộp em nằm giữa cột như trình duyệt làm.
  const shift = (m.fontBoundingBoxAscent - m.fontBoundingBoxDescent) / S / 2
  ctx.save()
  ctx.globalAlpha = 0.22
  ctx.fillStyle = '#ffffff'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'alphabetic'
  if (up) {
    ctx.translate(centerX * S, (top + length) * S)
    ctx.rotate(-Math.PI / 2)
  } else {
    ctx.translate(centerX * S, top * S)
    ctx.rotate(Math.PI / 2)
  }
  ctx.fillText(text, 0, shift * S)
  ctx.restore()
  ctx.letterSpacing = '0px'
}

/** Xuất mặt trước thẻ thành PNG 800×1200, vẽ lại đúng bố cục của MemberPoster bằng Canvas 2D. */
export async function exportCardPng(card: CardData): Promise<Blob> {
  await document.fonts.ready
  await Promise.all([document.fonts.load(`800 40px ${DISPLAY}`), document.fonts.load(`700 14px ${MONO}`)])
  const [marks, avatar] = await Promise.all([
    Promise.all(MARK_PIECES.map(loadImage)),
    card.avatarUrl ? loadImage(card.avatarUrl).catch(() => null) : Promise.resolve(null),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = 400 * S
  canvas.height = 600 * S
  const ctx = canvas.getContext('2d')!

  roundRect(ctx, 0, 0, 400, 600, 24)
  ctx.clip()
  ctx.fillStyle = '#1568C9'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  ctx.fillStyle = '#0F52A0'
  ctx.beginPath()
  ctx.arc(50 * S, 180 * S, 120 * S, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = accentOf(card.fullName)
  ctx.beginPath()
  ctx.arc(365 * S, 345 * S, 95 * S, 0, Math.PI * 2)
  ctx.fill()

  sideWord(ctx, 'UMT', 6, 60, true)
  sideWord(ctx, 'APC', 396 - 132 * 0.85, 60, false)

  ctx.fillStyle = '#ffffff'
  ctx.font = `700 ${12 * S}px ${MONO}`
  line(ctx, '// apc · umt', 22, 20, 18)
  line(ctx, schoolYear(), 378, 20, 18, 'right')

  // Ảnh chân dung hoặc bóng người, trong khung 260×330 tại (70, 70).
  ctx.save()
  roundRect(ctx, 70, 70, 260, 330, [28, 28, 0, 0])
  ctx.clip()
  if (avatar) {
    const scale = Math.max(260 / avatar.naturalWidth, 330 / avatar.naturalHeight)
    const w = avatar.naturalWidth * scale
    const h = avatar.naturalHeight * scale
    ctx.drawImage(avatar, (70 + (260 - w) / 2) * S, (70 + (330 - h) / 2) * S, w * S, h * S)
  } else {
    ctx.translate(70 * S, 70 * S)
    ctx.scale(S, S)
    for (const p of SILHOUETTE) {
      const path = new Path2D(p.d)
      if (p.fill !== 'none') {
        ctx.fillStyle = p.fill
        ctx.fill(path)
      }
      if ('stroke' in p) {
        ctx.strokeStyle = p.stroke
        ctx.lineWidth = p.strokeWidth
        ctx.lineJoin = 'round'
        ctx.stroke(path)
      }
    }
  }
  ctx.restore()

  ctx.fillStyle = '#081F3D'
  ctx.fillRect(0, 404 * S, canvas.width, 196 * S)

  // Khối chữ góc trái dưới, tính từ đáy lên (đáy cách mép 22px): dòng MSSV, dòng ban, rồi khung tên.
  const name = posterName(card.fullName)
  const id = idLine(card.studentId, card.cohort)
  let bottom = 578
  ctx.fillStyle = '#ffffff'
  ctx.font = `700 ${14 * S}px ${MONO}`
  if (id) {
    line(ctx, id, 22, bottom - 21, 21)
    bottom -= 21 + 2
  }
  if (card.department) {
    ctx.fillStyle = '#FFD36B'
    line(ctx, card.department, 22, bottom - 21, 21)
    bottom -= 21 + 10
  }
  const fontSize = nameFontSize(name)
  ctx.font = `800 ${fontSize * S}px ${DISPLAY}`
  const nameWidth = ctx.measureText(name).width / S
  const boxHeight = fontSize + 12
  ctx.fillStyle = '#1568C9'
  roundRect(ctx, 22, bottom - boxHeight, nameWidth + 28, boxHeight, 6)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  line(ctx, name, 36, bottom - boxHeight + 8, fontSize)

  // Ô trắng chứa logo ba mảnh, góc phải dưới.
  ctx.fillStyle = '#ffffff'
  roundRect(ctx, 320, 510, 58, 68, 14)
  ctx.fill()
  for (const img of marks) ctx.drawImage(img, 328 * S, 518 * S, 42 * S, 52 * S)

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Không xuất được ảnh'))), 'image/png'))
}
