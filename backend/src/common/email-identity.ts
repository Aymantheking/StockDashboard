import { BadRequestException, ConflictException } from "@nestjs/common"
import { ObjectLiteral, Repository } from "typeorm"

// The corporate email key folds ASCII letters only; non-ASCII local-part bytes
// remain distinct rather than relying on locale-dependent Unicode case mappings.
export const EMAIL_EDGE_WHITESPACE = "\u0009\u000a\u000b\u000c\u000d\u0020\u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff"
export function emailKeySql(column: string) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_.]*$/.test(column)) throw new Error("Invalid internal email column")
  return `translate(btrim(${column}, '${EMAIL_EDGE_WHITESPACE}'), 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', 'abcdefghijklmnopqrstuvwxyz') COLLATE \"C\"`
}
export const emailKey = (value: unknown): string => typeof value === "string" ? value.trim().replace(/[A-Z]/g, letter => letter.toLowerCase()) : ""
export function normalizedEmail(value: unknown): string {
  const email = emailKey(value)
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new BadRequestException("A valid email is required")
  return email
}
/** Email matching selects candidates, not proof of ownership. Verification remains mandatory. */
export async function uniqueEmailMatch<T extends ObjectLiteral>(repository: Repository<T>, email: string): Promise<T | null> {
  const matches = await repository.createQueryBuilder("identity").where(`${emailKeySql("identity.email")} = :email`, { email: emailKey(email) }).getMany()
  if (matches.length > 1) throw new ConflictException("Ambiguous identity; contact Admin for a reviewed correction")
  return matches[0] || null
}
