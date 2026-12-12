import "server-only";
import prisma from "./prisma";
import { cookies } from "next/headers";
import { createHash, randomBytes } from "node:crypto";

export const SESSION_COOKIE = "job_app_tracker_session";
const SESSION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export function sessionCookieOptions(expiresAt: Date) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    expires: expiresAt,
  };
}

function hashIdentifier(identifier: string): string {
  return createHash("sha256").update(identifier).digest("hex");
}

export async function createSession(userId: number) {
  const identifier = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);

  await prisma.session.create({
    data: { identifierHash: hashIdentifier(identifier), userId, expiresAt },
  });

  return { identifier, expiresAt };
}

export async function readSession() {
  const cookieStore = await cookies();
  const identifier = cookieStore.get(SESSION_COOKIE)?.value;

  if (!identifier) return null;

  const session = await prisma.session.findUnique({
    where: { identifierHash: hashIdentifier(identifier) },
    include: { user: true },
  });

  if (!session) return null;

  if (session.expiresAt <= new Date()) {
    await prisma.session.deleteMany({ where: { id: session.id } });
    return null;
  }

  return { id: session.user.id, email: session.user.email };
}

export type Session = NonNullable<Awaited<ReturnType<typeof readSession>>>;

export async function deleteSession() {
  const cookieStore = await cookies();
  const identifier = cookieStore.get(SESSION_COOKIE)?.value;

  if (identifier) {
    await prisma.session.deleteMany({
      where: { identifierHash: hashIdentifier(identifier) },
    });
  }

  cookieStore.delete(SESSION_COOKIE);
}
