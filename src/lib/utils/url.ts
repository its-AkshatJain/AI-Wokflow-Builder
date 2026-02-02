/**
 * Get the base URL for API calls.
 * Works correctly in both browser and server environments.
 */
export function getBaseUrl(): string {
  // Browser: use relative URLs
  if (typeof window !== "undefined") {
    return "";
  }
  // Vercel deployment
  if (process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`;
  }
  // Local development
  return `http://localhost:${process.env.PORT ?? 3000}`;
}

/**
 * Build a full API URL from a path.
 */
export function buildApiUrl(path: string): string {
  const base = getBaseUrl();
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${base}${normalizedPath}`;
}
