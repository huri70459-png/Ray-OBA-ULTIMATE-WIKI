import { PrismaClient } from '@prisma/client'

if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32 ||
    !process.env.AUTH_PASSWORD_HASH?.startsWith('scrypt$'))
) {
  throw new Error('AUTH_SECRET (>=32 chars) and AUTH_PASSWORD_HASH are required in production')
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined
}

export const db =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: ['error', 'warn'],
  })

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = db