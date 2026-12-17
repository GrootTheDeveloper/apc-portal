import { isIP } from 'node:net'

import { z } from 'zod'

/** Khóa TOTP mẫu (trùng .env.example), công khai trong repo nên cấm ở production. */
const LOCAL_TOTP_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef'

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
  WEB_URL: z.url().default('http://localhost:5173'),
  DATABASE_URL: z.string().default('postgresql://apc:apc_local_only@localhost:5432/apc_portal'),
  // Email (docs/06 §5 mục 4): local gửi vào Mailpit, production dùng Brevo. Thiếu SMTP_FROM thì email chuyển FAILED.
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_SECURE: z.stringbool().default(false),
  SMTP_USER: z.string().default(''),
  SMTP_PASSWORD: z.string().default(''),
  SMTP_FROM: z.string().default(''),
  // Kho tệp qua S3 API (docs/06 §5): local là SeaweedFS, production là Cloudflare R2 (S3_REGION=auto).
  S3_ENDPOINT: z.url().default('http://localhost:9000'),
  S3_ACCESS_KEY: z.string().default('apc_local'),
  S3_SECRET_KEY: z.string().default('apc_local_only'),
  S3_BUCKET: z.string().default('apc-portal'),
  S3_REGION: z.string().default('auto'),
  // Quét mã độc tệp tải lên (SEC-15): `clamav` gửi tới clamd, `skip` coi mọi tệp là sạch (chỉ local/CI).
  FILE_SCAN_MODE: z.enum(['clamav', 'skip']).default('skip'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  // Khóa mã hóa secret TOTP và băm mã khôi phục (B3, SEC-16): hex 64 ký tự (32 byte). Giá trị mặc định chỉ dùng
  // local/CI; production dùng khóa này thì API không khởi động (refine bên dưới).
  TOTP_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-f]{64}$/i, 'TOTP_ENCRYPTION_KEY phải là chuỗi hex 64 ký tự (32 byte).')
    .default(LOCAL_TOTP_KEY),
  // Ngưỡng chặn dò mã của khách (SEC-05, cùng quy tắc R4): sai email/mã quá N lần trong 15 phút
  // thì chặn 15 phút (429). Nâng số này khi chạy e2e để luồng test không dính 429.
  LOOKUP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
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
})

export type AppConfig = z.infer<typeof environmentSchema>

export function loadConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  return environmentSchema.parse(environment)
}
