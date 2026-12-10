const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

export function parseHttpUrl(input: string): URL | null {
  let url: URL;

  try {
    url = new URL(input);
  } catch {
    return null;
  }

  return ALLOWED_PROTOCOLS.has(url.protocol) ? url : null;
}
