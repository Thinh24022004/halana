import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common'
import type { Response } from 'express'

/**
 * Uniform error body: { statusCode, error, message, ...extra }.
 * The frontend reads `error` in some places (auth, checkout) and `message` in others.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>()

    if (exception instanceof HttpException) {
      const status = exception.getStatus()
      const body = exception.getResponse()
      let message = exception.message
      let extra: Record<string, unknown> = {}
      if (typeof body === 'string') {
        message = body
      } else if (body && typeof body === 'object') {
        const b = body as Record<string, unknown>
        const m = b.message
        message = Array.isArray(m) ? m.join('; ') : typeof m === 'string' ? m : message
        const { message: _m, error: _e, statusCode: _s, ...rest } = b
        extra = rest
      }
      res.status(status).json({ statusCode: status, error: message, message, ...extra })
      return
    }

    // Errors from Express middleware (body-parser: body too large -> 413, malformed JSON -> 400)
    // carry their own 4xx status; they are the client's fault, not a server crash.
    const e = exception as { status?: unknown; statusCode?: unknown; expose?: unknown; type?: unknown }
    const mwStatus = Number(e?.status ?? e?.statusCode)
    if (Number.isInteger(mwStatus) && mwStatus >= 400 && mwStatus < 500) {
      const message =
        mwStatus === 413 ? 'Request is too large' : e.type === 'entity.parse.failed' ? 'Malformed JSON body' : 'Bad request'
      res.status(mwStatus).json({ statusCode: mwStatus, error: message, message })
      return
    }

    console.error('[unhandled]', exception)
    res.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      statusCode: 500,
      error: 'Internal server error',
      message: 'Internal server error',
    })
  }
}
