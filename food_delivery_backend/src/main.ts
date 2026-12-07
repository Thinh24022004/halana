import 'reflect-metadata'
import { NestFactory } from '@nestjs/core'
import type { NestExpressApplication } from '@nestjs/platform-express'
import { UPLOAD_DIR } from './common/uploads'
import cookieParser from 'cookie-parser'
import { AppModule } from './app.module'
import { AllExceptionsFilter } from './common/http-exception.filter'
import { config } from './common/config'

async function bootstrap() {
  // rawBody: needed to verify Stripe webhook signatures
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true })
  // Do not advertise the framework to scanners
  app.disable('x-powered-by')
  // Uploaded images (food photos, avatars, return evidence)
  app.useStaticAssets(UPLOAD_DIR, { prefix: '/uploads/', maxAge: '7d' })
  app.setGlobalPrefix('api')
  app.use(cookieParser())
  app.useGlobalFilters(new AllExceptionsFilter())
  app.enableCors({
    // APP_URL always; in development any http://localhost:<port> (Next may pick 3000/3002…)
    origin: (origin, cb) => {
      const ok =
        !origin ||
        origin === config.appUrl ||
        (!config.isProduction && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))
      cb(null, ok)
    },
    credentials: true, // refresh_token / guest_token cookies
    allowedHeaders: ['Content-Type', 'Authorization', 'x-account-id', 'x-skip-refresh'],
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  })
  await app.listen(config.port)
  console.log(`HanalaFood API listening on http://localhost:${config.port}/api (CORS: ${config.appUrl})`)
}

void bootstrap()
