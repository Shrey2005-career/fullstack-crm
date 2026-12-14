export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields?: Record<string, string>;

  constructor(status: number, code: string, message: string, fields?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const listeners = new Set<() => void>();
let sessionVersion = 0;

export function onSessionExpired(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const version = sessionVersion;
  const headers = new Headers(options.headers);
  headers.set("Accept", "application/json");
  if (options.body) headers.set("Content-Type", "application/json");
  const response = await fetch("/api/v1" + path, { ...options, headers, credentials: "same-origin" });
  const authEntry = path === "/auth/login" || path === "/auth/register";
  if (!response.ok) {
    if (response.status === 401 && !options.signal?.aborted && !authEntry && path !== "/auth/me" && version === sessionVersion) {
      sessionVersion++;
      listeners.forEach(listener => listener());
    }
    const payload = await response.json().catch(() => undefined);
    throw new ApiError(response.status, payload?.error?.code ?? "REQUEST_FAILED",
      payload?.error?.message ?? "The request failed. Please try again.", payload?.error?.fields);
  }
  if (authEntry || path === "/auth/logout") sessionVersion++;
  if (response.status === 204) return undefined as T;
  return response.json();
}
