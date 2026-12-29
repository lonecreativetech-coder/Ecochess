import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { AllExceptionsFilter } from './common/http-exception.filter.js';

function validateRuntimeConfig(): void {
  const isProd = process.env.NODE_ENV === 'production';
  const jwtSecret = process.env.JWT_SECRET?.trim() ?? '';
  const hashSecret = process.env.HASH_SECRET?.trim() ?? '';

  if (!jwtSecret || !hashSecret) {
    throw new Error(
      'Missing JWT_SECRET or HASH_SECRET environment variables. Set them before starting the API.',
    );
  }

  if (isProd) {
    if (
      jwtSecret.length < 32 ||
      jwtSecret.startsWith('change-me') ||
      hashSecret.length < 32 ||
      hashSecret.startsWith('change-me')
    ) {
      throw new Error(
        'Production requires high-entropy JWT_SECRET and HASH_SECRET (>= 32 characters).',
      );
    }
    if (process.env.OTP_DELIVERY === 'console') {
      throw new Error(
        'OTP_DELIVERY=console is forbidden in production.',
      );
    }
  }
}

function resolveAllowedOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS?.trim();
  if (raw) {
    return raw
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean);
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('CORS_ORIGINS must be configured in production.');
  }
  return [
    'http://localhost:8081',
    'http://localhost:19006',
    'http://localhost:3000',
  ];
}

async function bootstrap(): Promise<void> {
  validateRuntimeConfig();
  const allowedOrigins = resolveAllowedOrigins();

  const app = await NestFactory.create(AppModule);
  if (process.env.TRUST_PROXY === 'true' || process.env.NODE_ENV === 'production') {
    const instance = app.getHttpAdapter().getInstance();
    if (typeof instance?.set === 'function') {
      instance.set('trust proxy', 1);
    }
  }

  app.setGlobalPrefix('v1');
  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || allowedOrigins.includes(origin)) {
        callback(null, true);
      } else {
        callback(new Error(`Origin ${origin} not allowed by CORS`), false);
      }
    },
    credentials: true,
  });
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();

  const port = Number(process.env.PORT) || 3000;
  await app.listen(port);
}

bootstrap();
