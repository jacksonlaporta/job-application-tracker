import "server-only";
import * as client from "openid-client";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing environment variable ${name}`);
  }
  return value;
}

let cachedConfig: Promise<client.Configuration> | undefined;

export function getOidcConfig(): Promise<client.Configuration> {
  cachedConfig ??= client
    .discovery(
      new URL(getCognitoIssuer()),
      getCognitoClientId(),
      getCognitoClientSecret(),
    )
    .then((config) => {
      client.enableNonRepudiationChecks(config);
      return config;
    })
    .catch((error: unknown) => {
      cachedConfig = undefined;
      throw error;
    });
  return cachedConfig;
}

function getCognitoIssuer(): string {
  return requireEnv("COGNITO_ISSUER");
}

function getCognitoClientSecret(): string {
  return requireEnv("COGNITO_CLIENT_SECRET");
}

export function getCognitoDomain(): string {
  return requireEnv("COGNITO_DOMAIN");
}

export function getCognitoClientId(): string {
  return requireEnv("COGNITO_CLIENT_ID");
}

export function getAppUrl(): string {
  return requireEnv("APP_URL");
}

export function getCallbackUrl(): string {
  return `${getAppUrl()}/auth/callback`;
}
