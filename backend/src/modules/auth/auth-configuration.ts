/** Shared by startup validation, token issuance and Passport verification. */
export function jwtConfiguration(config: { get(key: string): unknown }) {
  const secret = config.get("JWT_SECRET")
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32 ||
      secret !== secret.trim() || new Set(secret).size < 8 ||
      /replace[-_ ]|change[-_ ]?me|local-dev-secret/i.test(secret)) {
    throw new Error("JWT_SECRET must be explicitly configured with a cryptographically generated secret of at least 32 bytes; placeholders are not allowed")
  }
  return { secret, expiresIn: "8h" as const, algorithm: "HS256" as const }
}

export function validateAuthenticationEnvironment(environment: Record<string, unknown>) {
  jwtConfiguration({ get: key => environment[key] })
  return environment
}
