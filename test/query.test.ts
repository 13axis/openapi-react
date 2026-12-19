/**
 * Differential tests for the query layer. TanStack's hooks are replaced by functions that hand
 * back the options they get, so both libraries' query keys, queryFn and mutationFn can be run
 * directly, over the same openapi-fetch client.
 */
import createTheirsFetch from "openapi-fetch";
import createTheirs from "openapi-react-query";
import { describe, expect, test, vi } from "vitest";

import { createQueryClient } from "../src/query.js";
import { BASE, type Replier, recorder } from "./harness.js";

vi.mock("@tanstack/react-query", () => {
  const capture = (hook: string) => (options: any, queryClient?: unknown) => ({ hook, options, queryClient });
  return {
    useQuery: capture("useQuery"),
    useSuspenseQuery: capture("useSuspenseQuery"),
    useInfiniteQuery: capture("useInfiniteQuery"),
    useMutation: capture("useMutation"),
  };
});

const libraries = { theirs: createTheirs as any, ours: createQueryClient as any };

/** Builds `$api` with each library over a recording fetch, runs `use`, and returns both outcomes. */
async function both(reply: Replier, use: (api: any) => Promise<unknown>) {
  const out: Record<string, unknown> = {};
  for (const [name, create] of Object.entries(libraries)) {
    const { fetch, seen } = recorder(reply);
    const api = create(createTheirsFetch({ baseUrl: BASE, fetch }));
    let value: unknown;
    let thrown: unknown;
    try {
      value = await use(api);
    } catch (error) {
      thrown = error instanceof Error ? `Error: ${error.message}` : error;
    }
    out[name] = { value, thrown, urls: seen.map((s) => `${s.request.method} ${s.request.url}`) };
  }
  expect(out.ours).toEqual(out.theirs);
  return out.theirs as { value: any; thrown: unknown; urls: string[] };
}

const json = (body: unknown, status = 200): Replier => () => ({
  status,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json" },
});

const run = (hooked: { options: any }) =>
  hooked.options.queryFn({ queryKey: hooked.options.queryKey, signal: new AbortController().signal });

describe("queries", () => {
  test("keys, with and without init", async () => {
    const init = { params: { path: { id: "1" } } };
    const result = await both(json({}), async (api) => ({
      bare: api.queryOptions("get", "/pets").queryKey,
      withInit: api.queryOptions("get", "/pets/{id}", init).queryKey,
      empty: api.queryOptions("get", "/pets", {}).queryKey,
      options: Object.keys(api.queryOptions("get", "/pets", undefined, { staleTime: 5 })).sort(),
      hook: api.useQuery("get", "/pets", init, { enabled: false }, "client").options.queryKey,
      queryClient: api.useQuery("get", "/pets", init, {}, "client").queryClient,
      suspense: api.useSuspenseQuery("get", "/pets/{id}", init).hook,
    }));
    expect(result.value.bare).toEqual(["get", "/pets"]);
    expect(result.value.withInit).toEqual(["get", "/pets/{id}", init]);
  });

  test("queryFn: data, errors and empty replies", async () => {
    const call = (api: any) => run(api.useQuery("get", "/pets/{id}", { params: { path: { id: "1" } } }));
    const ok = await both(json({ id: "1" }), call);
    expect(ok.value).toEqual({ id: "1" });
    expect(ok.urls).toEqual(["GET https://api.test/v1/pets/1"]);

    const failed = await both(json({ message: "nope" }, 404), call);
    expect(failed.thrown).toEqual({ message: "nope" });

    // A falsy error resolves, as in openapi-react-query.
    await both(() => ({ status: 500, body: "", headers: { "Content-Length": "0" } }), call);
    expect((await both(() => ({ status: 204 }), call)).value).toBeNull();
    expect((await both(() => ({ status: 200, body: "", headers: { "Content-Length": "0" } }), call)).value).toBeNull();
    await both(() => ({ status: 200, body: "" }), call);
    await both(() => ({ status: 500, body: "plain" }), call);
  });

  test("the signal reaches fetch, and init keys are kept", async () => {
    const result = await both(json({}), async (api) => {
      const hooked = api.useQuery("get", "/pets", { params: { query: { q: "x" } }, headers: { "X-A": "1" } });
      const controller = new AbortController();
      const data = await hooked.options.queryFn({ queryKey: hooked.options.queryKey, signal: controller.signal });
      return data;
    });
    expect(result.urls).toEqual(["GET https://api.test/v1/pets?q=x"]);
  });
});

describe("infinite queries", () => {
  test("the page param is merged into the query", async () => {
    const result = await both(json({ items: [] }), async (api) => {
      const hooked = api.useInfiniteQuery(
        "get",
        "/pets",
        { params: { query: { limit: 10 } } },
        { pageParamName: "page", initialPageParam: 0, getNextPageParam: () => undefined },
        "client",
      );
      const { queryFn, queryKey, pageParamName, ...rest } = hooked.options;
      const page = await queryFn({ queryKey, pageParam: 3, signal: new AbortController().signal });
      const first = await queryFn({ queryKey, signal: new AbortController().signal });
      return { queryKey, pageParamName, rest: Object.keys(rest).sort(), page, first, client: hooked.queryClient };
    });
    expect(result.urls).toEqual([
      "GET https://api.test/v1/pets?limit=10&page=3",
      "GET https://api.test/v1/pets?limit=10&page=0",
    ]);
  });

  test("default cursor name, no init, and errors", async () => {
    const call = (api: any) => {
      const hooked = api.useInfiniteQuery("get", "/pets", undefined, { initialPageParam: 0 });
      return hooked.options.queryFn({ queryKey: hooked.options.queryKey, pageParam: 7, signal: undefined });
    };
    expect((await both(json([]), call)).urls).toEqual(["GET https://api.test/v1/pets?cursor=7"]);
    expect((await both(json({ message: "no" }, 400), call)).thrown).toEqual({ message: "no" });
  });
});

describe("mutations", () => {
  test("key, data, errors", async () => {
    const call = (init: unknown) => (api: any) => {
      const hooked = api.useMutation("post", "/pets", { retry: 2 }, "client");
      return Promise.all([
        hooked.options.mutationKey,
        hooked.options.retry,
        hooked.queryClient,
        hooked.options.mutationFn(init),
      ]);
    };
    const ok = await both(json({ id: "1" }), call({ body: { name: "Rex" } }));
    expect(ok.value).toEqual([["post", "/pets"], 2, "client", { id: "1" }]);
    expect((await both(json({ message: "bad" }, 422), call({ body: {} }))).thrown).toEqual({ message: "bad" });
    // No 204 special case in mutations: data stays undefined.
    expect((await both(() => ({ status: 204 }), call(undefined))).value[3]).toBeUndefined();
  });
});

describe("proxies around the client", () => {
  test("methods are looked up per call", async () => {
    const calls: string[] = [];
    for (const create of Object.values(libraries)) {
      const { fetch } = recorder(() => ({ status: 404, body: "" }));
      const client = createTheirsFetch({ baseUrl: BASE, fetch });
      const proxied = new Proxy(client, {
        get(target, method, receiver) {
          const call = Reflect.get(target, method, receiver);
          return async (...args: unknown[]) => {
            calls.push(String(method));
            const out = await call(...args);
            return out.response.ok || out.error ? out : { ...out, error: new Error("empty") };
          };
        },
      });
      const api = create(proxied);
      await expect(run(api.useQuery("get", "/pets"))).rejects.toThrow("empty");
    }
    expect(calls).toEqual(["GET", "GET"]);
  });
});
