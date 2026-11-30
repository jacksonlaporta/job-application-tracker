import { connection, NextResponse, type NextRequest } from "next/server";
import * as client from "openid-client";
import { logger } from "@/app/lib/logger";
import { LOGIN_COOKIE, parseLoginAttempt } from "@/app/lib/login-attempt";
import { getAppUrl, getCallbackUrl, getOidcConfig } from "@/app/lib/oidc";
import prisma from "@/app/lib/prisma";
import {
  createSession,
  SESSION_COOKIE,
  sessionCookieOptions,
} from "@/app/lib/session";

function withoutLoginCookie(response: NextResponse): NextResponse {
  response.cookies.set(LOGIN_COOKIE, "", { path: "/auth", maxAge: 0 });
  return response;
}

function signInFailed(): NextResponse {
  return withoutLoginCookie(
    new NextResponse("Sign-in failed. Please try again.", { status: 400 }),
  );
}

export async function GET(request: NextRequest) {
  await connection();

  const attempt = parseLoginAttempt(request.cookies.get(LOGIN_COOKIE)?.value);
  if (!attempt) {
    return signInFailed();
  }

  try {
    const currentUrl = new URL(getCallbackUrl());
    currentUrl.search = request.nextUrl.search;

    const config = await getOidcConfig();
    const tokens = await client.authorizationCodeGrant(config, currentUrl, {
      pkceCodeVerifier: attempt.codeVerifier,
      expectedState: attempt.state,
    });

    const claims = tokens.claims();
    if (
      !claims ||
      typeof claims.email !== "string" ||
      typeof claims.sub !== "string"
    ) {
      return signInFailed();
    }

    const user = await prisma.user.upsert({
      where: { cognitoSub: claims.sub },
      update: { email: claims.email },
      create: { cognitoSub: claims.sub, email: claims.email },
    });

    const { identifier, expiresAt } = await createSession(user.id);

    const response = NextResponse.redirect(new URL("/", getAppUrl()));
    response.cookies.set(
      SESSION_COOKIE,
      identifier,
      sessionCookieOptions(expiresAt),
    );

    return withoutLoginCookie(response);
  } catch (error) {
    logger.error("auth.callback.failed", { error });
    return signInFailed();
  }
}
