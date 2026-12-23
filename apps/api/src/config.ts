import { isIP } from 'node:net'

import { z } from 'zod'

/** Khóa TOTP mẫu (trùng .env.example), công khai trong repo nên cấm ở production. */
const LOCAL_TOTP_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

/** Giá trị chỉ dùng ở máy phát triển và CI, công khai trong repo: production thiếu biến hoặc để trống là không khởi động. */
const LOCAL_ONLY = {
  WEB_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://apc:apc_local_only@localhost:5432/apc_portal',
  S3_ENDPOINT: 'http://localhost:9000',
  S3_ACCESS_KEY: 'apc_local',
  S3_SECRET_KEY: 'apc_local_only',
} as const

/** Một IP hoặc dải CIDR cụ thể. Không nhận `true`, `*`, số hop hay dải /0: tin mọi nguồn thì client giả được IP. */
function isProxyAddress(value: string) {
  const [address = '', prefix, ...rest] = value.split('/')
  const version = isIP(address)
  if (!version || rest.length > 0) return false
  if (prefix === undefined) return true
  return /^\d+$/.test(prefix) && Number(prefix) >= 1 && Number(prefix) <= (version === 4 ? 32 : 128)
}

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_HOST: z.string().default('127.0.0.1'),
  API_PORT: z.coerce.number().int().positive().default(3000),
  // Địa chỉ Nginx (IP/CIDR, cách nhau dấu phẩy). Chỉ request đến từ đây mới được dùng X-Forwarded-*; trống = không tin ai.
  // Sai hoặc thiếu ở production thì `request.ip` là IP của Nginx: rate limit, sessions, audit đều ghi sai (O4).
  TRUST_PROXY: z
    .string()
    .default('')
    .transform((value) => value.split(',').map((item) => item.trim()).filter(Boolean))
    .refine((items) => items.every(isProxyAddress), 'TRUST_PROXY chỉ nhận địa chỉ IP hoặc dải CIDR, cách nhau dấu phẩy.'),
  WEB_URL: z.url().default(LOCAL_ONLY.WEB_URL),
  DATABASE_URL: z.string().default(LOCAL_ONLY.DATABASE_URL),
  // Email (docs/06 §5 mục 4): local gửi vào Mailpit, production dùng Brevo. Thiếu SMTP_FROM thì email chuyển FAILED.
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  SMTP_FROM: z.string().default(''),
  // Kho tệp qua S3 API (docs/06 §5): local là SeaweedFS, production là Cloudflare R2 (S3_REGION=auto).
  S3_ENDPOINT: z.url().default(LOCAL_ONLY.S3_ENDPOINT),
  S3_ACCESS_KEY: z.string().default(LOCAL_ONLY.S3_ACCESS_KEY),
  S3_SECRET_KEY: z.string().default(LOCAL_ONLY.S3_SECRET_KEY),
  S3_BUCKET: z.string().trim().default('apc-portal'),
  S3_REGION: z.string().default('auto'),
  // Quét mã độc tệp tải lên (SEC-15): `clamav` gửi tới clamd, `skip` coi mọi tệp là sạch (chỉ local/CI).
  FILE_SCAN_MODE: z.enum(['clamav', 'skip']).default('skip'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  // Dịch vụ thu nhỏ ảnh (apps/media). Trống thì ảnh tải lên được lưu nguyên bản.
  MEDIA_URL: z.union([z.literal(''), z.url()]).default(''),
  // Tệp mà tác vụ sao lưu ghi tên bản đã xác minh. Trống thì trang Hệ thống báo chưa nối.
  BACKUP_STATUS_FILE: z.string().default(''),
  // Bản đang chạy, chỉ người giữ quyền kỹ thuật thấy.
  IMAGE_TAG: z.string().default(''),
  // Khóa mã hóa secret TOTP và băm mã khôi phục (B3, SEC-16): hex 64 ký tự (32 byte). Giá trị mặc định chỉ dùng
  // local/CI; production dùng khóa này thì API không khởi động (refine bên dưới).
  TOTP_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-f]{64}$/i, 'TOTP_ENCRYPTION_KEY phải là chuỗi hex 64 ký tự (32 byte).')
    .default(LOCAL_TOTP_KEY),
  // Ngưỡng chặn dò mã của khách (SEC-05, cùng quy tắc R4): sai email/mã quá N lần trong 15 phút
  // thì chặn 15 phút (429). Nâng số này khi chạy e2e để luồng test không dính 429.
  LOOKUP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  // Số lượt nộp đơn, ghi tên chờ nhắc từ một địa chỉ mạng trong 15 phút. Cả phòng Ngày hội dùng chung wifi là một địa chỉ.
  APPLY_MAX_PER_IP: z.coerce.number().int().positive().default(100),
  // RP-06, RP-07: không khóa/ngừng hoạt động/thu hồi làm số BOARD hoặc TECH_ADMIN đang hoạt động dưới 2.
  // Chỉ bật sau khi production phát hành (giai đoạn bootstrap trước đó được ngoại lệ, RP-15). A5, A6.
  ENFORCE_PRIVILEGED_MINIMUM: z.stringbool().default(false),
}).refine((env) => env.NODE_ENV !== 'production' || env.FILE_SCAN_MODE === 'clamav', {
  // API không khởi động ở production khi chưa bật quét mã độc (D2).
  message: 'Production bắt buộc FILE_SCAN_MODE=clamav.',
  path: ['FILE_SCAN_MODE'],
}).refine((env) => env.NODE_ENV !== 'production' || env.TOTP_ENCRYPTION_KEY.toLowerCase() !== LOCAL_TOTP_KEY, {
  message: 'Production bắt buộc đặt TOTP_ENCRYPTION_KEY riêng, không dùng khóa mẫu.',
  path: ['TOTP_ENCRYPTION_KEY'],
}).superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return
  for (const key of Object.keys(LOCAL_ONLY) as (keyof typeof LOCAL_ONLY)[]) {
    if (!env[key] || env[key] === LOCAL_ONLY[key]) {
      ctx.addIssue({ code: 'custom', path: [key], message: `Production bắt buộc đặt ${key}, không dùng giá trị mẫu.` })
    }
  }
  if (!env.S3_BUCKET) ctx.addIssue({ code: 'custom', path: ['S3_BUCKET'], message: 'Production bắt buộc đặt S3_BUCKET.' })
})

export type AppConfig = z.infer<typeof environmentSchema>

/** Đã gửi được email thật. Production còn cần tài khoản SMTP, vì tệp cấu hình mẫu điền sẵn địa chỉ gửi. */
export const canSendEmail = (config: AppConfig) =>
  config.SMTP_FROM !== '' && (config.NODE_ENV !== 'production' || (config.SMTP_USER !== '' && config.SMTP_PASSWORD !== ''))

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  return environmentSchema.parse(environment)
}
