import { describe, expect, it } from 'vitest'

import { loadConfig } from './config.js'

const PROD_ENV = {
  NODE_ENV: 'production',
  FILE_SCAN_MODE: 'clamav',
  TOTP_ENCRYPTION_KEY: 'a'.repeat(64),
  WEB_URL: 'https://portal.example.test',
  DATABASE_URL: 'postgresql://apc:rieng@postgres:5432/apc_portal',
  S3_ENDPOINT: 'https://kho.example.test',
  S3_ACCESS_KEY: 'khoa-rieng',
  S3_SECRET_KEY: 'bi-mat-rieng',
}

describe('loadConfig ở production', () => {
  it('đủ biến thì nhận', () => {
    expect(loadConfig(PROD_ENV).NODE_ENV).toBe('production')
  })

  it.each(['WEB_URL', 'DATABASE_URL', 'S3_ENDPOINT', 'S3_ACCESS_KEY', 'S3_SECRET_KEY'])('thiếu %s thì không khởi động', (key) => {
    expect(() => loadConfig({ ...PROD_ENV, [key]: undefined })).toThrow(key)
  })

  it('để trống khóa kho tệp cũng bị chặn; máy phát triển vẫn dùng giá trị mẫu', () => {
    expect(() => loadConfig({ ...PROD_ENV, S3_SECRET_KEY: '' })).toThrow('S3_SECRET_KEY')
    expect(() => loadConfig({ ...PROD_ENV, S3_BUCKET: ' ' })).toThrow('S3_BUCKET')
    expect(loadConfig({ NODE_ENV: 'development' }).S3_SECRET_KEY).toBe('apc_local_only')
  })
})
