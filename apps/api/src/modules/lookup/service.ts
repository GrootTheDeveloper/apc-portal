import { notFound } from '../../lib/errors.js'
import { lookupGuestRegistration } from '../events/service.js'
import { lookupApplication } from '../recruitment/service.js'
import { LOOKUP_NOT_FOUND, lookupInput } from './input.js'

/** Một ô mã cho cả đơn vào CLB lẫn vé: tìm cả hai nơi cùng lúc nên một lượt gõ chỉ tính là một lượt. */
export async function lookupByCode(rawInput: unknown) {
  const input = lookupInput.parse(rawInput)
  const [application, ticket] = await Promise.all([lookupApplication(input), lookupGuestRegistration(input)])
  if (application) return { kind: 'APPLICATION' as const, ...application }
  if (ticket) return { kind: 'TICKET' as const, ...ticket }
  throw notFound(LOOKUP_NOT_FOUND)
}
