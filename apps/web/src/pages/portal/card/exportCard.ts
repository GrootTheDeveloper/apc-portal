import { schoolYearOf, yearLabel } from '../../../lib/clubYear'
import { mascotOf } from '../../../lib/mascots'
import { shortName } from '../feed/text'
import { cohortLabel } from '../members/types'
import type { MyCard } from './types'

export const MARK_PIECES = ['/assets/home/mark/mark-red.png', '/assets/home/mark/mark-gold.png', '/assets/home/mark/mark-blue.png']

// Số đo lấy theo thẻ 380×560 trên trang, vẽ gấp đôi cho nét.
const S = 2
const W = 380
const H = 560
const GAP = 24
const DISPLAY = '"Baloo 2"'
const BODY = 'Nunito'
const MONO = '"JetBrains Mono"'
const INK = '#081F3D'

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(`Không tải được ảnh ${src}`))
    img.src = src
  })

function box(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.fillStyle = fill
  ctx.beginPath()
  ctx.roundRect(x, y, w, h, r)
  ctx.fill()
}

/** Một dòng chữ; dài quá `max` thì thu nhỏ cho vừa. */
function text(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, font: string, size: number, fill: string, { align = 'left' as CanvasTextAlign, max = W - 44 } = {}) {
  ctx.font = font.replace('$', `${size}px`)
  const width = ctx.measureText(value).width
  if (width > max) ctx.font = font.replace('$', `${(size * max) / width}px`)
  ctx.fillStyle = fill
  ctx.textAlign = align
  ctx.fillText(value, x, y)
}

/** Vẽ ảnh phủ kín khung, giữ phần trên của ảnh như trên trang (object-position 50% 20%). */
function cover(ctx: CanvasRenderingContext2D, img: HTMLImageElement, w: number, h: number) {
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight)
  const [iw, ih] = [img.naturalWidth * scale, img.naturalHeight * scale]
  ctx.drawImage(img, (w - iw) / 2, (h - ih) * 0.2, iw, ih)
}

/** Một ảnh PNG gồm hai mặt thẻ đứng cạnh nhau. */
export async function exportCardPng(card: MyCard): Promise<Blob> {
  await Promise.all([document.fonts.load(`700 31px ${DISPLAY}`), document.fonts.load(`800 16px ${BODY}`), document.fonts.load(`700 14px ${MONO}`)])
  const [qr, marks, avatar, mascot] = await Promise.all([
    loadImage(`data:image/svg+xml;utf8,${encodeURIComponent(card.qrSvg)}`),
    Promise.all(MARK_PIECES.map(loadImage)),
    card.avatarUrl ? loadImage(card.avatarUrl).catch(() => null) : null,
    loadImage(`/assets/mascot/${mascotOf(card.fullName).file}.webp`),
  ])

  const canvas = document.createElement('canvas')
  canvas.width = (W * 2 + GAP * 3) * S
  canvas.height = (H + GAP * 2) * S
  const ctx = canvas.getContext('2d')!
  ctx.scale(S, S)
  ctx.fillStyle = '#FFFFFF'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  // Mặt mã QR
  ctx.save()
  ctx.translate(GAP, GAP)
  box(ctx, 0, 0, W, H, 24, '#1568C9')
  text(ctx, '// quét để gặp mình', 22, 37, `700 $ ${MONO}`, 14.5, '#FFD36B')
  box(ctx, 47, 78, 286, 286, 22, '#FFFFFF')
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(qr, 65, 96, 250, 250)
  ctx.imageSmoothingEnabled = true
  text(ctx, `Gương mặt APC của ${shortName(card.fullName)}`, W / 2, 420, `700 $ ${DISPLAY}`, 23, '#FFFFFF', { align: 'center' })
  text(ctx, 'Quét mã để mở trang của mình trên web APC', W / 2, 445, `400 $ ${BODY}`, 15, '#DCEAFB', { align: 'center' })
  box(ctx, 22, 486, W - 44, 52, 12, 'rgb(255 255 255 / 0.15)')
  text(ctx, card.shareUrl.replace(/^https?:\/\//, ''), W / 2, 517, `700 $ ${MONO}`, 14, '#FFFFFF', { align: 'center', max: W - 76 })
  ctx.restore()

  // Mặt ảnh
  ctx.translate(GAP * 2 + W, GAP)
  ctx.beginPath()
  ctx.roundRect(0, 0, W, H, 24)
  ctx.clip()
  ctx.fillStyle = '#DCEAFB'
  ctx.fillRect(0, 0, W, H)
  const photoHeight = 426
  ctx.save()
  ctx.beginPath()
  ctx.rect(0, 0, W, photoHeight)
  ctx.clip()
  if (avatar) cover(ctx, avatar, W, photoHeight)
  else {
    const scale = Math.min((W * 0.94) / mascot.naturalWidth, (photoHeight * 0.92) / mascot.naturalHeight)
    const [w, h] = [mascot.naturalWidth * scale, mascot.naturalHeight * scale]
    ctx.drawImage(mascot, (W - w) / 2, photoHeight - h, w, h)
  }
  ctx.restore()
  ctx.fillStyle = INK
  ctx.fillRect(0, photoHeight, W, H - photoHeight)

  box(ctx, 14, 14, 122, 38, 10, '#FFFFFF')
  for (const img of marks) ctx.drawImage(img, 23, 19, 22, 28)
  text(ctx, 'APC · UMT', 53, 38, `700 $ ${MONO}`, 14, INK)
  box(ctx, W - 14 - 98, 14, 98, 27, 13.5, '#F0A202')
  text(ctx, yearLabel(schoolYearOf(new Date())), W - 63, 32, `700 $ ${MONO}`, 14, INK, { align: 'center' })

  text(ctx, card.fullName, 22, 470, `700 $ ${DISPLAY}`, 31, '#FFFFFF')
  if (card.title) text(ctx, card.title, 22, 497, `800 $ ${BODY}`, 16, '#FFD36B')
  const cohort = cohortLabel(card.cohort)
  if (cohort) text(ctx, cohort, 22, 521, `400 $ ${BODY}`, 16, '#DCEAFB')

  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Không xuất được ảnh'))), 'image/png'))
}
