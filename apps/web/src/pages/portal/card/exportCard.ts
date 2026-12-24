import { shortName } from '../feed/text'
import type { MyCard } from './types'

const MARK_PIECES = ['/assets/home/mark/mark-red.png', '/assets/home/mark/mark-gold.png', '/assets/home/mark/mark-blue.png']

export const CARD_WIDTH = 1080
export const CARD_HEIGHT = 1350
const INK = '#081F3D'
const MUTED = '#4B5B73'
const TITLE = '800 $ "Baloo 2"'
const BODY = '600 $ Nunito'
const STRONG = '800 $ Nunito'

type Look = { page: string; edge: string; field: string; waves: string[]; letter: string }
/** Màu Ban Cố vấn và từng ban; màu ban khớp `departmentLook`. */
const LOOKS: Record<string, Look> = {
  'chuyen-mon': { page: '#DCEAFB', edge: '#0F52A0', field: '#1568C9', waves: ['#3A82D6', '#66A0E3'], letter: '#FFFFFF' },
  'truyen-thong': { page: '#F6DED6', edge: '#9A2A16', field: '#C23B22', waves: ['#D2583F', '#DF7C66'], letter: '#FFFFFF' },
  'su-kien': { page: '#FCEACA', edge: '#B87A00', field: '#F0A202', waves: ['#F7B93A', '#FFD36B'], letter: INK },
  advisor: { page: '#FCEACA', edge: INK, field: INK, waves: ['#F0A202', '#FFD36B'], letter: '#FFFFFF' },
  'nhan-su': { page: '#DFE6F0', edge: '#2B4468', field: INK, waves: ['#2B4468', '#5A7498'], letter: '#FFFFFF' },
}
/** Ban Chủ nhiệm và bạn chưa vào ban: đủ ba màu logo. */
const CLUB: Look = { page: '#F3F6FA', edge: INK, field: INK, waves: ['#C23B22', '#F0A202', '#1568C9'], letter: '#FFFFFF' }

type Ctx = CanvasRenderingContext2D
type Box = { x: number; y: number; w: number; h: number }
type Picture = { image: CanvasImageSource; w: number; h: number }

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Không tải được ảnh ${src}`))
    img.src = src
  })

/** Chờ phông của trang; tệp khai phông về sau thì `load` trả danh sách rỗng nên phải hỏi lại, quá 6 giây thì vẽ bằng phông của máy. */
async function fontsReady(sample: string) {
  for (let turn = 0; turn < 40; turn++) {
    const faces = await Promise.all([TITLE, BODY, STRONG].map((font) => document.fonts.load(font.replace('$', '40px'), sample).catch(() => [])))
    if (faces.every((list) => list.length > 0)) return
    await new Promise((resolve) => setTimeout(resolve, 150))
  }
}

function round(ctx: Ctx, { x, y, w, h }: Box, r: number, fill: string) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

function widthOf(ctx: Ctx, value: string, font: string, size: number) {
  ctx.font = font.replace('$', `${size}px`)
  return ctx.measureText(value).width
}

/** Một dòng chữ; dài quá `max` thì thu nhỏ cho vừa. */
function text(ctx: Ctx, value: string, x: number, y: number, font: string, size: number, fill: string, max = 744) {
  const width = widthOf(ctx, value, font, size)
  if (width > max) ctx.font = font.replace('$', `${(size * max) / width}px`)
  ctx.fillStyle = fill
  ctx.fillText(value, x, y)
}

/** Chia một câu thành tối đa hai dòng; dòng hai còn dài thì `text` tự thu nhỏ. */
function twoLines(ctx: Ctx, value: string, font: string, size: number, max: number) {
  if (widthOf(ctx, value, font, size) <= max) return [value]
  const words = value.split(/\s+/)
  let first = words.shift()!
  while (words.length && widthOf(ctx, `${first} ${words[0]}`, font, size) <= max) first += ` ${words.shift()}`
  return words.length ? [first, words.join(' ')] : [first]
}

/** Cắt bỏ phần trong suốt quanh ảnh đã tách nền để người đứng sát đáy khung. */
function trim(img: HTMLImageElement): Picture {
  const side = 200
  const probe = Object.assign(document.createElement('canvas'), { width: side, height: side }).getContext('2d', { willReadFrequently: true })!
  probe.drawImage(img, 0, 0, side, side)
  const { data } = probe.getImageData(0, 0, side, side)
  let [left, top, right, bottom] = [side, side, 0, 0]
  for (let y = 0; y < side; y++)
    for (let x = 0; x < side; x++)
      if (data[(y * side + x) * 4 + 3]! > 40) [left, top, right, bottom] = [Math.min(left, x), Math.min(top, y), Math.max(right, x + 1), Math.max(bottom, y + 1)]
  if (right <= left) return { image: img, w: img.naturalWidth, h: img.naturalHeight }
  const [sx, sy] = [img.naturalWidth / side, img.naturalHeight / side]
  const [w, h] = [(right - left) * sx, (bottom - top) * sy]
  const cut = Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) })
  cut.getContext('2d')!.drawImage(img, -left * sx, -top * sy)
  return { image: cut, w, h }
}

/** Nền màu ban với các lớp sóng, phủ kín khung w×h. */
function drawWaves(ctx: Ctx, w: number, h: number, look: Look) {
  ctx.save()
  ctx.scale(w / 792, h / 664)
  ctx.fillStyle = look.field
  ctx.fillRect(0, 0, 792, 664)
  look.waves.forEach((color, index) => {
    const y = 250 + (index * 380) / look.waves.length
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.bezierCurveTo(140, y - 115, 280, y - 98, 400, y - 5)
    ctx.bezierCurveTo(520, y + 88, 650, y + 122, 792, y - 35)
    ctx.lineTo(792, 664)
    ctx.lineTo(0, 664)
    ctx.fill()
  })
  ctx.restore()
}

/** Khung ảnh: ảnh còn nền phủ kín; ảnh tách nền đứng trước lớp sóng; chưa có ảnh thì chữ cái đầu của tên. */
function drawPhoto(ctx: Ctx, box: Box, look: Look, card: MyCard, avatar: HTMLImageElement | null) {
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(box.x, box.y, box.w, box.h, 44)
  ctx.clip()
  ctx.translate(box.x, box.y)
  if (avatar && !card.avatarCutout) {
    const scale = Math.max(box.w / avatar.naturalWidth, box.h / avatar.naturalHeight)
    const [w, h] = [avatar.naturalWidth * scale, avatar.naturalHeight * scale]
    ctx.drawImage(avatar, (box.w - w) / 2, (box.h - h) * 0.2, w, h)
  } else {
    drawWaves(ctx, box.w, box.h, look)
    if (avatar) {
      const { image, w, h } = trim(avatar)
      const scale = Math.min((box.h - 64) / h, (box.w - 40) / w)
      ctx.drawImage(image, (box.w - w * scale) / 2, box.h - h * scale, w * scale, h * scale)
    } else {
      // Safari cũ bỏ phông của trang khi cỡ chữ quá lớn, nên vẽ cỡ 100 rồi phóng.
      ctx.textAlign = 'center'
      ctx.translate(box.w / 2, box.h / 2 + 150)
      ctx.scale(4.4, 4.4)
      text(ctx, card.fullName.trim().split(/\s+/).at(-1)!.charAt(0).toUpperCase(), 0, 0, TITLE, 100, look.letter)
    }
  }
  ctx.restore()
}

export type CardSides = { front: Blob; back: Blob }

/** Hai mặt thẻ thành viên, dùng cho cả trang Thẻ của tôi lẫn tệp tải về. Không có MSSV vì ảnh này được đăng lên mạng. */
export async function drawCard(card: MyCard): Promise<CardSides> {
  const [qr, marks, avatar] = await Promise.all([
    // Hình vector không ghi cỡ thì trình duyệt coi là 300x150, vẽ vào khung vuông sẽ bị bóp.
    card.qrSvg ? loadImage(`data:image/svg+xml;utf8,${encodeURIComponent(card.qrSvg.replace(/<svg(?![^>]*\swidth=)/, '<svg width="720" height="720"'))}`) : null,
    Promise.all(MARK_PIECES.map(loadImage)),
    card.avatarUrl ? loadImage(card.avatarUrl).catch(() => null) : null,
    fontsReady(card.fullName),
  ])
  const look = LOOKS[card.team ?? ''] ?? CLUB
  const [front, back] = await Promise.all([paint((ctx) => drawFront(ctx, card, look, qr, marks, avatar)), paint((ctx) => drawBack(ctx, card, look, qr, marks))])
  return { front, back }
}

function paint(draw: (ctx: Ctx) => void): Promise<Blob> {
  const canvas = Object.assign(document.createElement('canvas'), { width: CARD_WIDTH, height: CARD_HEIGHT })
  draw(canvas.getContext('2d')!)
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Không xuất được ảnh'))), 'image/png'))
}

/** Nền ngoài và tấm thẻ trắng, giống nhau ở hai mặt. */
function drawBase(ctx: Ctx, card: MyCard, look: Look) {
  // Người giữ chức: sóng màu ban tràn cả tấm; thành viên: nền nhạt.
  if (card.lead) drawWaves(ctx, CARD_WIDTH, CARD_HEIGHT, look)
  else {
    ctx.fillStyle = look.page
    ctx.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT)
  }
  round(ctx, { x: 120, y: 108, w: 840, h: 1150 }, 64, card.lead ? INK : look.edge)
  round(ctx, { x: 120, y: 90, w: 840, h: 1150 }, 64, '#FFFFFF')
}

/** Mặt sau: mã QR lớn trên nền sóng. Trang đang ẩn thì chưa có mã, chỉ có logo và tên CLB. */
function drawBack(ctx: Ctx, card: MyCard, look: Look, qr: HTMLImageElement | null, marks: HTMLImageElement[]) {
  drawBase(ctx, card, look)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(144, 114, 792, 1102, 44)
  ctx.clip()
  ctx.translate(144, 114)
  drawWaves(ctx, 792, 1102, look)
  ctx.restore()

  ctx.textAlign = 'center'
  const middle = CARD_WIDTH / 2
  if (!qr) {
    round(ctx, { x: 240, y: 365, w: 600, h: 600 }, 56, '#FFFFFF')
    for (const img of marks) ctx.drawImage(img, middle - 121, 420, 242, 300)
    text(ctx, 'APC UMT', middle, 830, TITLE, 76, INK, 520)
    text(ctx, 'CLB Lập trình Ứng dụng', middle, 885, BODY, 34, MUTED, 520)
    return
  }
  round(ctx, { x: 220, y: 270, w: 640, h: 790 }, 56, '#FFFFFF')
  ctx.drawImage(qr, 280, 330, 520, 520)
  text(ctx, `Quét để gặp ${shortName(card.fullName)}`, middle, 942, TITLE, 52, INK, 540)
  for (const img of marks) ctx.drawImage(img, middle - 96, 972, 42, 52)
  ctx.textAlign = 'left'
  text(ctx, 'APC UMT', middle - 40, 1010, STRONG, 32, MUTED)
}

function drawFront(ctx: Ctx, card: MyCard, look: Look, qr: HTMLImageElement | null, marks: HTMLImageElement[], avatar: HTMLImageElement | null) {
  drawBase(ctx, card, look)
  const x = 168
  const about = card.tagline ? `“${card.tagline}”` : card.major
  const lines = about ? twoLines(ctx, about, BODY, 32, 744) : []
  // Câu giới thiệu hai dòng thì khung ảnh nhường chỗ.
  const photo = { x: 144, y: 114, w: 792, h: lines.length > 1 ? 624 : 664 }
  drawPhoto(ctx, photo, look, card, avatar)

  let y = photo.y + photo.h + 88
  text(ctx, card.fullName, x, y, TITLE, 72, INK)
  y += 12
  for (const line of lines) text(ctx, line, x, (y += 40), BODY, 32, MUTED)
  y += 20

  let left = x
  const rank = !card.lead ? { fill: INK, ink: '#FFFFFF' } : card.team === 'su-kien' ? { fill: '#C23B22', ink: '#FFFFFF' } : { fill: '#F0A202', ink: INK }
  const pills = [
    { label: card.gen && `Gen ${card.gen}`, fill: INK, ink: '#FFFFFF' },
    { label: card.title, ...rank },
  ]
  for (const { label, fill, ink } of card.lead ? pills.reverse() : pills) {
    if (!label) continue
    const room = x + 744 - left - 52
    const width = Math.min(widthOf(ctx, label, STRONG, 29), room)
    round(ctx, { x: left, y, w: width + 52, h: 58 }, 29, fill)
    text(ctx, label, left + 26, y + 39, STRONG, 29, ink, room)
    left += width + 66
  }

  ctx.fillStyle = INK
  ctx.fillRect(x, 1022, 744, 4)
  for (const img of marks) ctx.drawImage(img, x, 1080, 81, 100)
  text(ctx, 'APC UMT', x + 104, 1128, TITLE, 38, INK)
  text(ctx, qr ? 'Quét để xem trang của mình' : 'CLB Lập trình Ứng dụng', x + 104, 1164, BODY, 27, MUTED, 430)
  if (qr) ctx.drawImage(qr, x + 744 - 180, 1042, 180, 180)
}
