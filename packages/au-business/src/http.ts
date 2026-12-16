import type { RegisterError, RegisterErrorCode, RegisterErrorOptions } from "./errors";

/** The subset of `fetch` the clients use, so tests and other runtimes can pass their own. */
export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

type ErrorFactory = (
  code: RegisterErrorCode,
  message: string,
  options?: RegisterErrorOptions,
) => RegisterError;

/** The global fetch, called as a plain function (Workers needs the right `this`). */
export function defaultFetch(): FetchLike {
  return (input, init) => globalThis.fetch(input, init);
}

/** A response with its body already read. */
export interface TextResponse {
  status: number;
  ok: boolean;
  headers: Headers;
  text: string;
}

/**
 * Fetch and read the body, with one timeout covering both. Network failures
 * become "unavailable" and the timeout becomes "timeout". The URL is never put
 * in the message, because it may hold a credential.
 */
export async function fetchText(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit,
  timeoutMs: number,
  makeError: ErrorFactory,
  registerName: string,
): Promise<TextResponse> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(makeError("timeout", `${registerName} did not answer within ${timeoutMs} ms`));
    }, timeoutMs);
  });
  const request = (async (): Promise<TextResponse> => {
    let response: Response;
    try {
      response = await fetchFn(url, { ...init, signal: controller.signal });
      const text = await response.text();
      return { status: response.status, ok: response.ok, headers: response.headers, text };
    } catch (error) {
      throw makeError("unavailable", `${registerName} could not be reached`, { cause: error });
    }
  })();
  try {
    return await Promise.race([request, timeout]);
  } finally {
    clearTimeout(timer);
    // The loser of the race may reject later; nothing is waiting for it.
    request.catch(() => undefined);
  }
}

/** Map an HTTP status to an error code. */
export function codeForStatus(status: number): RegisterErrorCode {
  if (status === 401 || status === 403) return "auth";
  if (status === 404) return "not-found";
  if (status === 429) return "rate-limited";
  if (status === 400 || status === 422) return "invalid";
  return "unavailable";
}

/**
 * Read a Retry-After header as milliseconds from `now`: either delay-seconds
 * ("120") or an HTTP date. `undefined` when it is missing or unreadable; a
 * date in the past gives 0.
 */
export function retryAfterMs(headers: Headers, now: number = Date.now()): number | undefined {
  const value = headers.get("retry-after")?.trim();
  if (value === undefined || value === "") return undefined;
  if (/^\d+$/.test(value)) return Number(value) * 1000;
  const when = Date.parse(value);
  return Number.isNaN(when) ? undefined : Math.max(0, when - now);
}
