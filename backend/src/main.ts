import { ConfigModule } from "@nestjs/config";
import { NestFactory } from '@nestjs/core';
import { securityConfiguration, configureHttpSecurity } from './common/http-security';

async function bootstrap() {
  // Fail configuration before loading AppModule or attempting a DB connection.
  await ConfigModule.forRoot();
  const config = securityConfiguration(process.env);
  const { AppModule } = await import('./app.module');
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.setGlobalPrefix('api');
  configureHttpSecurity(app, config);
  await app.listen(config.backendPort);
}
bootstrap();
