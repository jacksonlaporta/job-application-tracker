const TLS_PARAMETERS = "uselibpqcompat=true&sslmode=require";

export function databaseUrl(): string | undefined {
  if (process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const settings = {
    DATABASE_HOST: process.env.DATABASE_HOST,
    DATABASE_PORT: process.env.DATABASE_PORT,
    DATABASE_USER: process.env.DATABASE_USER,
    DATABASE_PASSWORD: process.env.DATABASE_PASSWORD,
    DATABASE_NAME: process.env.DATABASE_NAME,
  };

  const missing = Object.entries(settings)
    .filter(([, value]) => !value)
    .map(([variable]) => variable);

  if (missing.length === Object.keys(settings).length) {
    return undefined;
  }

  if (missing.length > 0) {
    throw new Error(
      `The database settings are incomplete. Missing: ${missing.join(", ")}.`,
    );
  }

  const {
    DATABASE_HOST: host,
    DATABASE_PORT: port,
    DATABASE_USER: user,
    DATABASE_PASSWORD: password,
    DATABASE_NAME: name,
  } = settings as Record<keyof typeof settings, string>;

  return `postgresql://${user}:${encodeURIComponent(password)}@${host}:${port}/${name}?${TLS_PARAMETERS}`;
}
