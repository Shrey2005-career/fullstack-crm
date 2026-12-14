import { useEffect, useState } from "react";
import { apiRequest } from "./client";

type Result<T> = { path: string; attempt: number } & (
  { status: "ready"; data: T } | { status: "error"; error: Error }
);

export function useResource<T>(path: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result<T>>();
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<T>(path, { signal: controller.signal }).then(
      data => { if (!controller.signal.aborted) setResult({ path, attempt, status: "ready", data }); },
      error => { if (!controller.signal.aborted) setResult({ path, attempt, status: "error", error }); },
    );
    return () => controller.abort();
  }, [path, attempt]);
  return {
    result: result?.path === path && result.attempt === attempt ? result : undefined,
    retry: () => setAttempt(value => value + 1),
  };
}
