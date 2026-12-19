/** Runs the same calls through openapi-fetch and openapi-react and records what each did. */
import createTheirs from "openapi-fetch";

import { createFetchClient } from "../src/fetch.js";

export const BASE = "https://api.test/v1/";

export type Reply = { status?: number; body?: BodyInit | null; headers?: Record<string, string> };
export type Replier = (request: Request) => Reply | Response | Promise<Reply | Response>;

/** A fetch that records each request and answers from `reply`. */
export function recorder(reply: Replier) {
  const seen: { request: Request; custom: unknown; ext: unknown }[] = [];
  const fetch = async (request: Request, ext?: unknown) => {
    seen.push({ request: request.clone(), custom: (request as any).custom, ext });
    const answer = await reply(request);
    if (answer instanceof Response) return answer;
    return new Response(answer.body ?? null, { status: answer.status ?? 200, headers: answer.headers });
  };
  return { fetch, seen };
}

/** Multipart boundaries are random per request. */
const boundaries = (text: string) => text.replace(/formdata-undici-\d+/g, "formdata-undici-BOUNDARY");

async function describeRequest({ request, custom, ext }: { request: Request; custom: unknown; ext: unknown }) {
  return {
    method: request.method,
    url: request.url,
    headers: [...request.headers].map(([k, v]) => [k, boundaries(v)]).sort(),
    body: boundaries(await request.text()),
    redirect: request.redirect,
    cache: request.cache,
    custom,
    ext,
  };
}

async function describeValue(value: unknown): Promise<unknown> {
  if (value instanceof ReadableStream) return { stream: await new Response(value).text() };
  if (value instanceof Blob) return { blob: await value.text(), type: value.type };
  if (value instanceof ArrayBuffer) return { arrayBuffer: [...new Uint8Array(value)] };
  return value;
}

async function describeResult(result: any) {
  if (!result || typeof result !== "object") return { result };
  return {
    keys: Object.keys(result).sort(),
    data: await describeValue(result.data),
    error: await describeValue(result.error),
    status: result.response?.status,
    responseUrl: result.response?.url,
  };
}

export type Run = { requests: unknown[]; result: unknown; thrown: string | undefined; log: unknown[] };

/**
 * Builds a client with each library, makes `call`, and returns both records: what reached the
 * network, what `call` returned or threw, and whatever the call pushed to `log`.
 */
export async function both(
  options: Record<string, unknown>,
  call: (client: any, log: unknown[]) => Promise<unknown>,
  reply: Replier = () => ({ body: "{}", headers: { "Content-Type": "application/json" } }),
): Promise<[theirs: Run, ours: Run]> {
  const runs: Run[] = [];
  for (const create of [createTheirs as any, createFetchClient as any]) {
    const { fetch, seen } = recorder(reply);
    const client = create({ baseUrl: BASE, fetch, ...options });
    const log: unknown[] = [];
    let result: unknown;
    let thrown: string | undefined;
    try {
      result = await describeResult(await call(client, log));
    } catch (error) {
      thrown = String(error);
    }
    runs.push({ requests: await Promise.all(seen.map(describeRequest)), result, thrown, log });
  }
  return runs as [Run, Run];
}
