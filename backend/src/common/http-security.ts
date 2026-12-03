import { INestApplication, ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from "@nestjs/common"
import { json, urlencoded, Request, Response } from "express"
import helmet from "helmet"
import { rateLimit, ipKeyGenerator, MemoryStore } from "express-rate-limit"
import { createHmac, randomBytes, randomUUID } from "node:crypto"
import { isIP } from "node:net"
import { emailKey } from "./email-identity"

type Environment = Record<string, string | undefined>
export function securityConfiguration(env: Environment) {
  const production = env.NODE_ENV === "production"
  if (production) {
    for (const key of ["DB_HOST", "DB_USERNAME", "DB_DATABASE"]) if (!env[key]?.trim()) throw new Error(`${key} must be explicitly configured in production`)
    if (!env.DB_PASSWORD || env.DB_PASSWORD.length < 16 || /^(postgres|password|change[-_ ]?me|replace)/i.test(env.DB_PASSWORD)) throw new Error("Production DB_PASSWORD requires an explicit non-default strong value; no credentials are rotated automatically")
  }
  const origins = (env.CORS_ORIGIN ?? (production ? "" : "http://localhost:5173,http://localhost")).split(",").map(value => value.trim()).filter(Boolean)
  if (!origins.length) throw new Error("CORS_ORIGIN must explicitly list allowed browser origins")
  for (const value of origins) {
    let url: URL
    try { url = new URL(value) } catch { throw new Error("CORS_ORIGIN must contain valid HTTP origins") }
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== value || url.username || url.password) throw new Error("CORS_ORIGIN requires exact HTTP origins without paths or wildcards")
    if (production && url.protocol !== "https:" && !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) throw new Error("Production CORS origins require HTTPS except local HTTP development")
  }
  const proxies = (env.TRUSTED_PROXY_CIDRS || "").split(",").map(value => value.trim()).filter(Boolean)
  for (const value of proxies) {
    const [address, mask, extra] = value.split("/"), family = isIP(address), bits = family === 4 ? 32 : 128
    if (!family || extra !== undefined || (mask !== undefined && (!/^\d+$/.test(mask) || Number(mask) < 1 || Number(mask) > bits))) throw new Error("TRUSTED_PROXY_CIDRS requires explicit IPs or bounded CIDRs; unrestricted trust is forbidden")
  }
  const number = (key: string, fallback: number, maximum: number) => {
    const value = env[key] === undefined ? fallback : Number(env[key])
    if (!Number.isInteger(value) || value < 1 || value > maximum) throw new Error(`${key} must be a positive bounded integer`)
    return value
  }
  return { origins, proxies,
    backendPort: number("BACKEND_PORT", 3000, 65535),
    dbPort: number("DB_PORT", 5432, 65535),
    windowMs: number("AUTH_RATE_WINDOW_MS", 900000, 3600000),
    loginIp: number("AUTH_LOGIN_IP_LIMIT", 300, 10000), loginAccount: number("AUTH_LOGIN_ACCOUNT_LIMIT", 20, 1000),
    registerIp: number("AUTH_REGISTER_IP_LIMIT", 60, 10000), registerAccount: number("AUTH_REGISTER_ACCOUNT_LIMIT", 5, 1000),
    maxRateKeys: number("AUTH_RATE_MAX_KEYS", 10000, 100000),
    bodyLimit: number("API_BODY_LIMIT_BYTES", 5242880, 10485760),
  }
}

@Catch()
export class SafeHttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger("HttpSecurity")
  catch(error: unknown, host: ArgumentsHost) {
    const response = host.switchToHttp().getResponse<Response>()
    const status = error instanceof HttpException ? error.getStatus() : [400, 413].includes((error as {status?:number})?.status || 0) ? (error as {status:number}).status : 500
    if (status >= 500) {
      const requestId = response.getHeader("X-Request-Id") ?? randomUUID()
      this.logger.error({ event: "request_failed", requestId, status, exception: error instanceof Error ? error.constructor.name : "Unknown" })
      response.status(500).json({ statusCode: 500, message: "Internal server error", requestId }); return
    }
    const body = error instanceof HttpException ? error.getResponse() : { statusCode: status, message: status === 413 ? "Request body too large" : "Malformed request body" }
    response.status(status).json(typeof body === "string" ? { statusCode: status, message: body } : body)
  }
}

/** Hard cap without eviction: saturation rejects new identities until entries expire. */
export class BoundedAuthMemoryStore extends MemoryStore {
  constructor(private readonly maximumKeys: number) { super() }
  async increment(key: string) {
    // Both maps are public in the pinned middleware Store implementation. Allocation
    // inside super.increment is synchronous, so concurrent requests cannot race the cap.
    if (!this.current.has(key) && !this.previous.has(key) && this.current.size + this.previous.size >= this.maximumKeys) {
      return { totalHits: Number.MAX_SAFE_INTEGER, resetTime: new Date(Date.now() + this.windowMs) }
    }
    return super.increment(key)
  }
}

/** Shared by production bootstrap and isolated HTTP/browser regression harnesses. */
export function configureHttpSecurity(app: INestApplication, config: ReturnType<typeof securityConfiguration>) {
  const express = app.getHttpAdapter().getInstance()
  express.disable("x-powered-by")
  express.set("trust proxy", config.proxies.length ? config.proxies : false)
  app.use((_request: Request, response: Response, next: () => void) => {
    response.setHeader("X-Request-Id", randomUUID())
    next()
  })
  app.use(helmet({ strictTransportSecurity: false, xFrameOptions: { action: "deny" }, contentSecurityPolicy: { useDefaults: false, directives: { defaultSrc: ["'none'"], baseUri: ["'none'"], frameAncestors: ["'none'"] } } }))
  app.use(json({ limit: config.bodyLimit }), urlencoded({ extended: false, limit: config.bodyLimit, parameterLimit: 100 }))
  app.enableCors({ origin: (origin: string | undefined, callback: (error: Error | null, allowed?: boolean) => void) => callback(null, !origin || config.origins.includes(origin)), credentials: false, methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"], allowedHeaders: ["Authorization", "Content-Type"], maxAge: 600 })
  const salt = randomBytes(32)
  const pairKey = (req: Request) => createHmac("sha256", salt).update(`${ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown")}\0${emailKey(req.body?.email)}`).digest("hex")
  const limits = (ip: number, account: number) => [
    rateLimit({ store: new BoundedAuthMemoryStore(config.maxRateKeys), windowMs: config.windowMs, limit: ip, keyGenerator: req => ipKeyGenerator(req.ip || req.socket.remoteAddress || "unknown"), standardHeaders: "draft-8", legacyHeaders: false, message: { statusCode: 429, message: "Too many authentication attempts. Please try again later." } }),
    rateLimit({ store: new BoundedAuthMemoryStore(config.maxRateKeys), windowMs: config.windowMs, limit: account, keyGenerator: pairKey, standardHeaders: "draft-8", legacyHeaders: false, message: { statusCode: 429, message: "Too many authentication attempts. Please try again later." } }),
  ]
  // Regex routes also cover trailing slashes. No password-recovery endpoint exists.
  app.use(/^\/api\/auth\/login\/?$/i, ...limits(config.loginIp, config.loginAccount))
  app.use(/^\/api\/auth\/register\/?$/i, ...limits(config.registerIp, config.registerAccount))
  app.useGlobalFilters(new SafeHttpExceptionFilter())
}
