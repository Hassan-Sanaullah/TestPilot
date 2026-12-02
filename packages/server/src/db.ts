/**
 * The database connection.
 *
 * We use SQLite (a single file, no server to install) through Prisma, which
 * gives us a typed client. Every other file imports `prisma` from here to read
 * and write data. `json()` below safely parses the text columns we use to store
 * lists (SQLite has no real JSON column).
 */
import { PrismaClient } from '@prisma/client'
import './config' // ensures DATABASE_URL is set before the client is created

export const prisma = new PrismaClient()

/** Parse a JSON text column, tolerating bad data. */
export function json<T>(text: string | null | undefined, fallback: T): T {
  if (!text) return fallback
  try {
    return JSON.parse(text) as T
  } catch {
    return fallback
  }
}
