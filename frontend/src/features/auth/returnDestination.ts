export function returnDestination(state: unknown, origin: string) {
  const fallback = "/dashboard";
  if (!state || typeof state !== "object" || !("from" in state)) return fallback;
  const path = state.from;
  if (typeof path !== "string" || !/^\/(?!\/)/.test(path) || /[\\\x00-\x1f\x7f]/.test(path)) return fallback;
  const url = new URL(path, origin);
  if (url.origin !== origin || url.pathname.startsWith("//") ||
      /^\/(?:login|register)\/?$/i.test(url.pathname)) return fallback;
  return url.pathname + url.search + url.hash;
}
