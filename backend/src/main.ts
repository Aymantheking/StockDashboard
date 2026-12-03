import { ConfigModule } from "@nestjs/config";
import { Logger } from "@nestjs/common";
import { NestFactory } from '@nestjs/core';
import { securityConfiguration, configureHttpSecurity } from './common/http-security';
import { validateAuthenticationEnvironment } from './modules/auth/auth-configuration';

const logger = new Logger("Startup");
let stage = "configuration";

async function bootstrap() {
  // Fail configuration before loading AppModule or attempting a DB connection.
  await ConfigModule.forRoot();
  validateAuthenticationEnvironment(process.env);
  const config = securityConfiguration(process.env);
  stage = "database_bootstrap";
  logger.log({ event: "database_bootstrap_started" });
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule, { bodyParser: false, abortOnError: false });
  stage = "http_listen";
  app.setGlobalPrefix('api');
  configureHttpSecurity(app, config);
  await app.listen(config.backendPort);
  logger.log({ event: "api_listening", port: config.backendPort });
}

void bootstrap().catch((error: unknown) => {
  const setting = stage === "configuration" && error instanceof Error
    ? /^(?:Production )?(JWT_SECRET|DB_HOST|DB_USERNAME|DB_DATABASE|DB_PASSWORD|DB_PORT|CORS_ORIGIN|TRUSTED_PROXY_CIDRS|BACKEND_PORT|API_BODY_LIMIT_BYTES|AUTH_[A-Z_]+)\b/.exec(error.message)?.[1]
    : undefined;
  logger.error({ event: "startup_failed", stage, ...(setting ? { setting } : {}) });
  process.exit(1);
});
