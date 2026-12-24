import type { FastifyRequest } from 'fastify'
import * as OTPAuth from 'otpauth'
import qrcode from 'qrcode'
import { z } from 'zod'

import type { AppConfig } from '../../config.js'
import { db } from '../../db/client.js'
import { conflict, forbidden } from '../../lib/errors.js'
import {
  decryptTotpSecret,
  encryptTotpSecret,
  generateRecoveryCodes,
  hashRecoveryCode,
} from '../../lib/totpCrypto.js'
import { effectiveRoleWindow, NEEDS_TWO_FACTOR } from '../accounts/privileged.js'
import { audit, AUDIT_ACTIONS, AuditCategory, AuditResult } from '../audit/service.js'
import { fieldError, passwordString } from './password-policy.js'
import { denied } from './rbac.js'
import { auditFailure, clearAttempts, giveBackAttempt, requirePassword, startAttempt, twoFactorStep } from './service.js'
import { markSessionTwoFactorVerified } from './session.js'

const ALREADY_ENABLED = 'Tài khoản này đã bật xác minh 2 bước rồi.'
const WRONG_CODE = 'Mã chưa đúng hoặc đã đổi. Bạn nhập lại 6 số đang hiện trong ứng dụng nhé.'

export const setupTwoFactorSchema = z.object({
  password: passwordString(1024).pipe(z.string().min(1, 'Bạn nhập mật khẩu đang dùng nhé.')),
})

export const confirmTwoFactorSchema = z.object({
  code: z.string().trim().regex(/^\d{6}$/, 'Mã gồm 6 số, bạn nhập đủ nhé.'),
})

export const verifyTwoFactorSchema = z.object({
  code: z.string().trim().min(6, 'Bạn nhập mã 6 số hoặc mã dự phòng nhé.').max(32),
})

/** Chỉ người giữ (hoặc đang chờ nhận) vai Ban Chủ nhiệm, Kỹ thuật mới bật được (docs/02 §8.2). */
async function requireSetupStep(userId: string, request: FastifyRequest) {
  if ((await twoFactorStep(userId, false, new Date())) !== 'setup') {
    throw await denied(request, forbidden('Xác minh 2 bước hiện chỉ dành cho Ban Chủ nhiệm và Kỹ thuật.'))
  }
}

/**
 * Bước 1: Xác minh lại mật khẩu và khởi tạo secret TOTP cùng mã QR (FLOW-27).
 */
export async function initiateTwoFactorSetup(
  userId: string,
  password: string,
  config: AppConfig,
  request: FastifyRequest,
) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, email: true, passwordHash: true, totpEnabledAt: true },
  })

  if (user.totpEnabledAt) throw conflict(ALREADY_ENABLED)
  await requireSetupStep(userId, request)
  await requirePassword(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_SETUP, user, password, 'password')

  // Sinh secret mới ngẫu nhiên bằng CSPRNG
  const secretInstance = new OTPAuth.Secret({ size: 20 })
  const base32Secret = secretInstance.base32

  const totp = new OTPAuth.TOTP({
    issuer: 'APC Portal',
    label: user.email,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: secretInstance,
  })

  const otpauthUri = totp.toString()
  const qrCodeDataUrl = await qrcode.toDataURL(otpauthUri, {
    margin: 0, // khung bao quanh trên web đã chừa lề
    width: 420,
    color: { dark: '#081F3D', light: '#F3F6FA' },
  })

  // Lưu secret đã mã hóa tạm thời (chưa kích hoạt vì totpEnabledAt vẫn là null)
  const encryptedSecret = encryptTotpSecret(base32Secret, config.TOTP_ENCRYPTION_KEY)
  // Điều kiện nằm ngay trong lệnh ghi: vừa bật xong ở tab khác thì không được ghi đè secret đang dùng.
  const saved = await db.user.updateMany({ where: { id: userId, totpEnabledAt: null }, data: { totpSecret: encryptedSecret } })
  if (saved.count === 0) throw conflict(ALREADY_ENABLED)

  return {
    qrCodeDataUrl,
    manualKey: base32Secret,
  }
}

/**
 * Bước 2: Xác nhận mã 6 số đầu tiên -> Kích hoạt 2FA, sinh 10 mã khôi phục (FLOW-27).
 */
export async function confirmTwoFactorSetup(
  userId: string,
  sessionId: string,
  code: string,
  config: AppConfig,
  request: FastifyRequest,
) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { username: true, totpSecret: true, totpEnabledAt: true },
  })

  if (user.totpEnabledAt) throw conflict(ALREADY_ENABLED)
  // Kiểm lại vai: có thể vừa bị thu hồi giữa lúc quét mã và lúc nhập mã.
  await requireSetupStep(userId, request)
  if (!user.totpSecret) throw conflict('Bạn quét mã trước rồi mới nhập 6 số nhé.')

  const base32Secret = decryptTotpSecret(user.totpSecret, config.TOTP_ENCRYPTION_KEY)
  const totp = new OTPAuth.TOTP({
    issuer: 'APC Portal',
    label: user.username,
    algorithm: 'SHA1',
    digits: 6,
    period: 30,
    secret: OTPAuth.Secret.fromBase32(base32Secret),
  })

  const attempt = await startAttempt(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_SETUP, userId)
  const delta = totp.validate({ token: code, window: 1 })
  if (delta === null) {
    await auditFailure(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_SETUP, userId, 'Mã 6 số chưa đúng', attempt.locked)
    throw fieldError('code', WRONG_CODE)
  }
  // Mã đúng thì không phải lượt sai, kể cả khi lượt này về sau và nhận 409.
  await giveBackAttempt(userId, attempt)

  const timeStep = BigInt(Math.floor(Date.now() / 1000 / 30) + delta)
  const recoveryCodes = generateRecoveryCodes(10)

  await db.$transaction(async (tx) => {
    // 1. Kích hoạt TOTP trên tài khoản
    const enabled = await tx.user.updateMany({
      where: { id: userId, totpEnabledAt: null, totpSecret: user.totpSecret },
      data: {
        totpEnabledAt: new Date(),
        totpLastTimeStep: timeStep,
        failedLoginAttempts: 0,
        lockoutUntil: null,
      },
    })
    // Bấm hai lần hoặc hai tab: lượt sau không được thay bộ mã dự phòng mà lượt trước vừa đưa ra.
    if (enabled.count === 0) throw conflict(ALREADY_ENABLED)

    // 2. Lưu hash của 10 mã khôi phục
    await tx.twoFactorRecoveryCode.deleteMany({ where: { userId } })
    for (const rawCode of recoveryCodes) {
      await tx.twoFactorRecoveryCode.create({
        data: {
          userId,
          codeHash: hashRecoveryCode(rawCode, config.TOTP_ENCRYPTION_KEY),
        },
      })
    }

    // 3. Chuyển vai trò đặc quyền (BOARD, TECH_ADMIN, TESTER) từ PENDING sang ACTIVE (RP-13, FLOW-27). Lời giao vai đã quá hạn thì
    // thôi: vai đặc quyền đang ACTIVE không tự tắt khi quá hạn, nên không được bật lên từ một nhiệm kỳ cũ.
    await tx.userRole.updateMany({
      where: {
        userId,
        role: { in: [...NEEDS_TWO_FACTOR] },
        status: 'PENDING',
        ...effectiveRoleWindow(new Date()),
      },
      data: {
        status: 'ACTIVE',
      },
    })

    // 4. Thu hồi các phiên khác; phiên đang thao tác vừa chứng minh có mã đúng nên coi như đã qua 2 lớp
    await tx.session.updateMany({
      where: { userId, revokedAt: null, id: { not: sessionId } },
      data: { revokedAt: new Date() },
    })
    await markSessionTwoFactorVerified(sessionId, tx)

    // 5. Ghi nhật ký thao tác
    await audit(
      request,
      {
        action: AUDIT_ACTIONS.AUTH_TWO_FACTOR_SETUP,
        targetType: 'USER',
        targetId: userId,
        category: AuditCategory.SECURITY,
        result: AuditResult.SUCCESS,
        reason: 'Đã bật xác minh 2 bước',
      },
      tx,
    )
  })

  // Trả về danh sách 10 mã khôi phục dạng rõ (chỉ hiển thị một lần duy nhất)
  return { recoveryCodes }
}

/**
 * Xác thực 2 lớp khi đăng nhập: nhận mã TOTP 6 số hoặc mã khôi phục. Sai mã trả 422 gắn vào ô `code`, không trả
 * 401: web coi mọi 401 là phiên đã hết và đưa về trang đăng nhập.
 * Sai 5 lần thì khóa theo tài khoản, chung bộ đếm với mật khẩu (`startAttempt`).
 */
export async function verifyTwoFactorChallenge(
  sessionId: string,
  userId: string,
  codeOrRecovery: string,
  config: AppConfig,
  request: FastifyRequest,
) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: {
      id: true,
      username: true,
      totpSecret: true,
      totpEnabledAt: true,
    },
  })

  if (!user.totpSecret || !user.totpEnabledAt) {
    throw conflict('Tài khoản này chưa bật xác minh 2 bước.')
  }
  const attempt = await startAttempt(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_VERIFY, userId)

  const trimmed = codeOrRecovery.trim()
  const isSixDigitOtp = /^\d{6}$/.test(trimmed)

  if (isSixDigitOtp) {
    // Xác thực mã 6 số TOTP
    const base32Secret = decryptTotpSecret(user.totpSecret, config.TOTP_ENCRYPTION_KEY)
    const totp = new OTPAuth.TOTP({
      issuer: 'APC Portal',
      label: user.username,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(base32Secret),
    })

    const delta = totp.validate({ token: trimmed, window: 1 })
    if (delta === null) {
      await auditFailure(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_VERIFY, userId, 'Mã 6 số chưa đúng', attempt.locked)
      throw fieldError('code', WRONG_CODE)
    }

    const timeStep = BigInt(Math.floor(Date.now() / 1000 / 30) + delta)
    // Ghi có điều kiện: hai request cùng một mã chạy song song thì chỉ một request cập nhật được (chống replay).
    const claimed = await db.user.updateMany({
      where: { id: userId, OR: [{ totpLastTimeStep: null }, { totpLastTimeStep: { lt: timeStep } }] },
      data: { totpLastTimeStep: timeStep, failedLoginAttempts: 0, lockoutUntil: null },
    })
    if (claimed.count === 0) {
      // Mã đúng, chỉ là đã dùng (vào hai máy trong 30 giây, gửi lại): không phải dò mã nên không tính lượt sai.
      await giveBackAttempt(userId, attempt)
      await auditFailure(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_VERIFY, userId, 'Mã 6 số này đã được dùng trước đó')
      throw fieldError('code', 'Mã này vừa được dùng rồi. Bạn đợi ứng dụng đổi sang mã mới rồi nhập nhé.')
    }

    await markSessionTwoFactorVerified(sessionId)

    await audit(request, {
      action: AUDIT_ACTIONS.AUTH_TWO_FACTOR_VERIFY,
      targetType: 'USER',
      targetId: userId,
      category: AuditCategory.SECURITY,
      result: AuditResult.SUCCESS,
      reason: 'Đã nhập đúng mã 6 số',
    })

    return
  }

  // Xác thực bằng mã khôi phục (Recovery Code)
  const usedAt = new Date()
  const used = await db.twoFactorRecoveryCode.updateMany({
    where: { userId, codeHash: hashRecoveryCode(trimmed, config.TOTP_ENCRYPTION_KEY), usedAt: null },
    data: { usedAt },
  })

  if (used.count === 0) {
    await auditFailure(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_VERIFY, userId, 'Mã dự phòng chưa đúng hoặc đã dùng rồi', attempt.locked)
    throw fieldError('code', 'Mã dự phòng chưa đúng hoặc đã dùng rồi. Bạn thử mã khác nhé.')
  }

  // FLOW-27: dùng mã khôi phục xong bắt buộc tạo bộ mới, nên bộ cũ hết hiệu lực luôn; /auth/me trả `regenerate`.
  await db.twoFactorRecoveryCode.updateMany({ where: { userId, usedAt: null }, data: { usedAt } })
  await clearAttempts(userId)
  await markSessionTwoFactorVerified(sessionId)

  await audit(request, {
    action: AUDIT_ACTIONS.AUTH_TWO_FACTOR_VERIFY,
    targetType: 'USER',
    targetId: userId,
    category: AuditCategory.SECURITY,
    result: AuditResult.SUCCESS,
    reason: 'Đã đăng nhập bằng mã dự phòng dùng một lần',
  })
}

/** Khối "Xác minh 2 bước" ở trang bảo mật: bật từ khi nào, còn mấy mã dự phòng. */
export async function twoFactorStatus(userId: string) {
  const { totpEnabledAt, _count } = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { totpEnabledAt: true, _count: { select: { recoveryCodes: { where: { usedAt: null } } } } },
  })
  return { enabledAt: totpEnabledAt, unusedRecoveryCodes: _count.recoveryCodes }
}

/**
 * Tạo lại 10 mã khôi phục mới (yêu cầu nhập lại mật khẩu) (FLOW-27).
 */
export async function regenerateRecoveryCodes(
  userId: string,
  password: string,
  config: AppConfig,
  request: FastifyRequest,
) {
  const user = await db.user.findUniqueOrThrow({
    where: { id: userId },
    select: { id: true, passwordHash: true, totpEnabledAt: true },
  })

  if (!user.totpEnabledAt) {
    throw conflict('Tài khoản này chưa bật xác minh 2 bước.')
  }

  await requirePassword(request, AUDIT_ACTIONS.AUTH_TWO_FACTOR_RESET, user, password, 'password')

  const newCodes = generateRecoveryCodes(10)

  await db.$transaction(async (tx) => {
    // Khóa dòng người dùng để hai lệnh cùng lúc chạy lần lượt, nếu không sẽ còn lại hai bộ mã cùng dùng được.
    await tx.$queryRaw`SELECT id FROM users WHERE id = ${userId} FOR UPDATE`
    // Xóa bộ mã cũ và tạo bộ mã mới
    await tx.twoFactorRecoveryCode.deleteMany({ where: { userId } })
    for (const rawCode of newCodes) {
      await tx.twoFactorRecoveryCode.create({
        data: {
          userId,
          codeHash: hashRecoveryCode(rawCode, config.TOTP_ENCRYPTION_KEY),
        },
      })
    }

    await audit(
      request,
      {
        action: AUDIT_ACTIONS.AUTH_TWO_FACTOR_RESET,
        targetType: 'USER',
        targetId: userId,
        category: AuditCategory.SECURITY,
        result: AuditResult.SUCCESS,
        reason: 'Đã tạo lại bộ 10 mã dự phòng mới',
      },
      tx,
    )
  })

  return { recoveryCodes: newCodes }
}
