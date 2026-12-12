import type { FetchLike } from "../src/index";

export const FIXTURES = new URL("./fixtures/", import.meta.url);

export async function fixture(path: string): Promise<string> {
  return Bun.file(new URL(path, FIXTURES)).text();
}

export interface FakeCall {
  url: URL;
  headers: Headers;
}

type Reply = Response | (() => Response | Promise<Response>) | Error;

/**
 * A fake fetch: answers from a queue of replies (or one reply for every call)
 * and records each request. It never touches the network.
 */
export function fakeFetch(replies: Reply | Reply[]): FetchLike & { calls: FakeCall[] } {
  const queue = Array.isArray(replies) ? [...replies] : null;
  const calls: FakeCall[] = [];
  const fn = async (input: string, init?: RequestInit) => {
    calls.push({ url: new URL(input), headers: new Headers(init?.headers) });
    const reply = queue === null ? (replies as Reply) : queue.shift();
    if (reply === undefined) throw new Error("fakeFetch: no reply queued");
    if (reply instanceof Error) throw reply;
    const response = typeof reply === "function" ? await reply() : reply;
    return response.clone();
  };
  return Object.assign(fn, { calls });
}

export function xmlResponse(body: string, status = 200): Response {
  return new Response(body, { status, headers: { "Content-Type": "text/xml; charset=utf-8" } });
}

export function jsonResponse(body: unknown, status = 200): Response {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  return new Response(text, { status, headers: { "Content-Type": "application/json" } });
}

/** A fetch that never answers but honours the abort signal. */
export const hangingFetch: FetchLike = (_input, init) =>
  new Promise((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
  });

/** A fetch that never answers and ignores the abort signal. */
export const deafFetch: FetchLike = () => new Promise(() => undefined);
