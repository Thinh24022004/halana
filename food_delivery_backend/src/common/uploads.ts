/**
 * Local image uploads (stored in ./uploads, served at /uploads/*).
 * Swap for Cloudinary/S3 in production by changing this file only.
 */
import { BadRequestException } from '@nestjs/common'
import { diskStorage } from 'multer'
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import { config } from './config'

export const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads')
fs.mkdirSync(UPLOAD_DIR, { recursive: true })

const ALLOWED: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
}

export const imageUploadOptions = {
  storage: diskStorage({
    destination: UPLOAD_DIR,
    // Random name + extension from the MIME type (never from the client's file name)
    filename: (_req: unknown, file: Express.Multer.File, cb: (e: Error | null, name: string) => void) =>
      cb(null, `${crypto.randomUUID()}${ALLOWED[file.mimetype] ?? '.bin'}`),
  }),
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (_req: unknown, file: Express.Multer.File, cb: (e: Error | null, ok: boolean) => void) => {
    if (!ALLOWED[file.mimetype]) return cb(new BadRequestException('Only JPG, PNG, WEBP or GIF images are allowed'), false)
    cb(null, true)
  },
}

export function publicFileUrl(file: Express.Multer.File): string {
  return `${config.publicUrl}/uploads/${path.basename(file.filename)}`
}
