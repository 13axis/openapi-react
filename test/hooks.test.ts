// @vitest-environment jsdom
/**
 * The query layer under real TanStack Query and React: hooks rendered with a real QueryClient,
 * over a recording fetch. Each scenario runs once with openapi-react-query and once with ours;
 * the hook states they went through, what the cache holds and what reached the network must be
 * the same, besides the expectations each test states.
 */
import { QueryClient, QueryClientProvider, useQueries } from "@tanstack/react-query";
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import createTheirsFetch from "openapi-fetch";
import createTheirs from "openapi-react-query";
import { Component, createElement, type ReactNode, Suspense } from "react";
import { afterEach, describe, expect, test } from "vitest";

import { createQueryClient } from "../src/query.js";
import { BASE, type Replier, recorder } from "./harness.js";

afterEach(cleanup);

const libraries = { theirs: createTheirs as any, ours: createQueryClient as any };

type Ctx = {
  api: any;
  queryClient: QueryClient;
  wrapper: (props: { children: ReactNode }) => ReactNode;
  requests: Request[];
};

/** Runs `scenario` with each library and returns openapi-react-query's outcome, once both agree. */
async function both(reply: Replier, scenario: (ctx: Ctx) => Promise<unknown>) {
  const out: Record<string, unknown> = {};
  for (const [name, create] of Object.entries(libraries)) {
    const requests: Request[] = [];
    const { fetch, seen } = recorder((request) => {
      requests.push(request);
      return reply(request);
    });
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const api = create(createTheirsFetch({ baseUrl: BASE, fetch }));
    const wrapper = ({ children }: { children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children);
    const result = await scenario({ api, queryClient, wrapper, requests });
    out[name] = { result, requests: seen.map((s) => `${s.request.method} ${s.request.url}`) };
    cleanup();
    queryClient.clear();
  }
  expect(out.ours).toEqual(out.theirs);
  return out.theirs as { result: any; requests: string[] };
}

const json =
  (body: unknown, status = 200): Replier =>
  () => ({ status, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } });

/** Answers by path. */
const routes =
  (table: Record<string, unknown>): Replier =>
  (request) => {
    const { pathname, search } = new URL(request.url);
    return json(table[pathname.replace("/v1", "")] ?? { search })(request);
  };

/** Renders `use` as a hook and records each distinct state it renders with. */
function track<T extends { status: string; fetchStatus?: string; data?: unknown; error?: unknown }>(
  use: () => T,
  wrapper?: Ctx["wrapper"],
) {
  const states: unknown[] = [];
  const hook = renderHook(
    () => {
      const r = use();
      const state = { status: r.status, fetchStatus: r.fetchStatus, data: r.data, error: r.error };
      if (JSON.stringify(states.at(-1)) !== JSON.stringify(state)) states.push(state);
      return r;
    },
    wrapper ? { wrapper } : {},
  );
  return { hook, states };
}

const init = { params: { path: { id: "1" } } };

describe("useQuery", () => {
  test("loads, caches under the openapi-react-query key", async () => {
    const out = await both(json({ id: "1", name: "Rex" }), async ({ api, queryClient, wrapper }) => {
      const { hook, states } = track(() => api.useQuery("get", "/pets/{id}", init), wrapper);
      await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
      return { states, cached: queryClient.getQueryData(["get", "/pets/{id}", init]) };
    });
    expect(out.result.states).toEqual([
      { status: "pending", fetchStatus: "fetching", data: undefined, error: null },
      { status: "success", fetchStatus: "idle", data: { id: "1", name: "Rex" }, error: null },
    ]);
    expect(out.result.cached).toEqual({ id: "1", name: "Rex" });
    expect(out.requests).toEqual(["GET https://api.test/v1/pets/1"]);
  });

  test("an error response is the query's error", async () => {
    const out = await both(json({ message: "not found" }, 404), async ({ api, wrapper }) => {
      const { hook, states } = track(() => api.useQuery("get", "/pets/{id}", init), wrapper);
      await waitFor(() => expect(hook.result.current.isError).toBe(true));
      return { states, failureCount: hook.result.current.failureCount };
    });
    expect(out.result.states.at(-1)).toEqual({ status: "error", fetchStatus: "idle", error: { message: "not found" } });
    expect(out.result.failureCount).toBe(1);
  });

  test("204 caches null", async () => {
    const out = await both(
      () => ({ status: 204 }),
      async ({ api, queryClient, wrapper }) => {
        const { hook } = track(() => api.useQuery("get", "/pets"), wrapper);
        await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
        return { data: hook.result.current.data, cached: queryClient.getQueryData(["get", "/pets"]) };
      },
    );
    expect(out.result).toEqual({ data: null, cached: null });
  });

  test("select shapes the data, the cache keeps the response", async () => {
    const out = await both(json([{ id: "1" }, { id: "2" }]), async ({ api, queryClient, wrapper }) => {
      const select = (pets: { id: string }[]) => pets.map((p) => p.id);
      const { hook } = track(() => api.useQuery("get", "/pets", undefined, { select }), wrapper);
      await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
      return { data: hook.result.current.data, cached: queryClient.getQueryData(["get", "/pets"]) };
    });
    expect(out.result).toEqual({ data: ["1", "2"], cached: [{ id: "1" }, { id: "2" }] });
  });

  test("enabled: false waits for refetch", async () => {
    const out = await both(json({ id: "1" }), async ({ api, wrapper, requests }) => {
      const { hook, states } = track(() => api.useQuery("get", "/pets/{id}", init, { enabled: false }), wrapper);
      const before = requests.length;
      await act(() => hook.result.current.refetch());
      await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
      return { before, states };
    });
    expect(out.result.before).toBe(0);
    expect(out.result.states.at(-1)).toMatchObject({ status: "success", data: { id: "1" } });
  });

  test("a QueryClient passed as an argument, with no provider", async () => {
    const out = await both(json({ id: "1" }), async ({ api, queryClient }) => {
      const { hook } = track(() => api.useQuery("get", "/pets/{id}", init, {}, queryClient));
      await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
      return queryClient.getQueryData(["get", "/pets/{id}", init]);
    });
    expect(out.result).toEqual({ id: "1" });
  });

  test("cancelQueries aborts the request", async () => {
    const out = await both(
      (request) =>
        new Promise((_, reject) => request.signal.addEventListener("abort", () => reject(request.signal.reason))),
      async ({ api, queryClient, wrapper, requests }) => {
        const { hook, states } = track(() => api.useQuery("get", "/pets"), wrapper);
        await waitFor(() => expect(requests).toHaveLength(1));
        await act(() => queryClient.cancelQueries({ queryKey: ["get", "/pets"] }));
        await waitFor(() => expect(hook.result.current.fetchStatus).toBe("idle"));
        return { aborted: requests[0]!.signal.aborted, states };
      },
    );
    expect(out.result.aborted).toBe(true);
    expect(out.result.states.at(-1)).toEqual({ status: "pending", fetchStatus: "idle", error: null });
  });
});

describe("the cache, from app code", () => {
  test("invalidating a path prefix refetches every init of that path, and nothing else", async () => {
    const out = await both(routes({ "/owners": [] }), async ({ api, queryClient, wrapper, requests }) => {
      const a = track(() => api.useQuery("get", "/pets", { params: { query: { q: "a" } } }), wrapper);
      const b = track(() => api.useQuery("get", "/pets", { params: { query: { q: "b" } } }), wrapper);
      const o = track(() => api.useQuery("get", "/owners"), wrapper);
      await waitFor(() => [a, b, o].forEach((t) => expect(t.hook.result.current.isSuccess).toBe(true)));
      const before = requests.length;
      await act(() => queryClient.invalidateQueries({ queryKey: ["get", "/pets"] }));
      return { before, after: requests.length };
    });
    expect(out.result).toEqual({ before: 3, after: 5 });
    expect(out.requests.slice(3).sort()).toEqual([
      "GET https://api.test/v1/pets?q=a",
      "GET https://api.test/v1/pets?q=b",
    ]);
  });

  test("queryOptions feeds fetchQuery, ensureQueryData, setQueryData and useQueries", async () => {
    const out = await both(routes({ "/pets/1": { id: "1" }, "/pets/2": { id: "2" } }), async (ctx) => {
      const { api, queryClient, wrapper, requests } = ctx;
      const one = api.queryOptions("get", "/pets/{id}", init);
      const fetched = await queryClient.fetchQuery(one);
      const ensured = await queryClient.ensureQueryData(one); // cached: no request
      const two = api.queryOptions("get", "/pets/{id}", { params: { path: { id: "2" } } }, { staleTime: Infinity });
      queryClient.setQueryData(two.queryKey, { id: "2", seeded: true });
      const { result } = renderHook(() => useQueries({ queries: [one, two] }), { wrapper });
      await waitFor(() => expect(result.current.every((q) => q.isSuccess)).toBe(true));
      return { fetched, ensured, list: result.current.map((q) => q.data), requests: requests.length };
    });
    expect(out.result.fetched).toEqual({ id: "1" });
    expect(out.result.ensured).toEqual({ id: "1" });
    expect(out.result.list).toEqual([{ id: "1" }, { id: "2", seeded: true }]);
  });
});

class Boundary extends Component<{ children?: ReactNode; log: unknown[] }, { error?: unknown }> {
  override state: { error?: unknown } = {};
  static getDerivedStateFromError(error: unknown) {
    return { error };
  }
  override render() {
    if (this.state.error !== undefined) {
      this.props.log.push({ caught: this.state.error });
      return "failed";
    }
    return this.props.children;
  }
}

describe("useSuspenseQuery", () => {
  const view = (api: any, log: unknown[]) => {
    function Pet() {
      const { data } = api.useSuspenseQuery("get", "/pets/{id}", init);
      log.push({ data });
      return `pet ${data.id}`;
    }
    return createElement(Boundary, { log }, createElement(Suspense, { fallback: "loading" }, createElement(Pet)));
  };

  test("suspends, then renders the data", async () => {
    const out = await both(json({ id: "1" }), async ({ api, wrapper }) => {
      const log: unknown[] = [];
      const screen = render(view(api, log), { wrapper });
      const first = screen.container.textContent;
      await waitFor(() => expect(screen.container.textContent).toBe("pet 1"));
      return { first, log };
    });
    expect(out.result.first).toBe("loading");
    expect(out.result.log).toContainEqual({ data: { id: "1" } });
  });

  test("an error response reaches the error boundary", async () => {
    const quiet = console.error;
    console.error = () => {}; // React reports caught errors
    try {
      const out = await both(json({ message: "gone" }, 410), async ({ api, wrapper }) => {
        const log: unknown[] = [];
        const screen = render(view(api, log), { wrapper });
        await waitFor(() => expect(screen.container.textContent).toBe("failed"));
        return log.at(-1);
      });
      expect(out.result).toEqual({ caught: { message: "gone" } });
    } finally {
      console.error = quiet;
    }
  });
});

describe("useInfiniteQuery", () => {
  test("pages through with the page param in the query", async () => {
    const reply: Replier = (request) => {
      const page = Number(new URL(request.url).searchParams.get("page"));
      return json({ items: [page * 2, page * 2 + 1], next: page < 2 ? page + 1 : null })(request);
    };
    const out = await both(reply, async ({ api, wrapper }) => {
      const { hook } = track(
        () =>
          api.useInfiniteQuery(
            "get",
            "/pets",
            { params: { query: { limit: 2 } } },
            { pageParamName: "page", initialPageParam: 0, getNextPageParam: (last: any) => last.next },
          ),
        wrapper,
      );
      await waitFor(() => expect(hook.result.current.isSuccess).toBe(true));
      // fetchNextPage resolves when the request is done, which can be before React renders
      // the new page: wait for each page to show before reading or fetching the next one.
      for (const pages of [2, 3]) {
        await act(() => hook.result.current.fetchNextPage());
        await waitFor(() => {
          expect(hook.result.current.data.pages).toHaveLength(pages);
          expect(hook.result.current.isFetching).toBe(false);
        });
      }
      const { data, hasNextPage } = hook.result.current;
      return { pages: data.pages.map((p: any) => p.items), pageParams: data.pageParams, hasNextPage };
    });
    expect(out.result).toEqual({ pages: [[0, 1], [2, 3], [4, 5]], pageParams: [0, 1, 2], hasNextPage: false });
    expect(out.requests).toEqual([
      "GET https://api.test/v1/pets?limit=2&page=0",
      "GET https://api.test/v1/pets?limit=2&page=1",
      "GET https://api.test/v1/pets?limit=2&page=2",
    ]);
  });
});

describe("useMutation", () => {
  test("callbacks get the data, the error body and the init as variables", async () => {
    const reply: Replier = async (request) => {
      const body = await request.json();
      return body.name ? json({ id: "9", ...body }, 201)(request) : json({ message: "name required" }, 422)(request);
    };
    const out = await both(reply, async ({ api, wrapper }) => {
      const log: unknown[] = [];
      const { result } = renderHook(
        () =>
          api.useMutation("post", "/pets", {
            onSuccess: (data: unknown, variables: unknown) => log.push({ success: data, variables }),
            onError: (error: unknown, variables: unknown) => log.push({ error, variables }),
          }),
        { wrapper },
      );
      await act(() => result.current.mutateAsync({ body: { name: "Rex" } }));
      await waitFor(() => expect(result.current.isSuccess).toBe(true));
      const okState = { status: result.current.status, data: result.current.data };
      let rejected: unknown;
      await act(() => result.current.mutateAsync({ body: {} }).catch((e: unknown) => (rejected = e)));
      await waitFor(() => expect(result.current.isError).toBe(true));
      return { log, okState, rejected, error: result.current.error, variables: result.current.variables };
    });
    expect(out.result.okState).toEqual({ status: "success", data: { id: "9", name: "Rex" } });
    expect(out.result.log).toEqual([
      { success: { id: "9", name: "Rex" }, variables: { body: { name: "Rex" } } },
      { error: { message: "name required" }, variables: { body: {} } },
    ]);
    expect(out.result.rejected).toEqual({ message: "name required" });
    expect(out.result.variables).toEqual({ body: {} });
  });

  test("invalidate on success, with a QueryClient passed as an argument", async () => {
    const out = await both(
      (request) => json(request.method === "POST" ? { id: "9" } : [{ id: "9" }])(request),
      async ({ api, queryClient, requests }) => {
        const list = track(() => api.useQuery("get", "/pets", undefined, {}, queryClient));
        await waitFor(() => expect(list.hook.result.current.isSuccess).toBe(true));
        const { result } = renderHook(() =>
          api.useMutation(
            "post",
            "/pets",
            { onSuccess: () => queryClient.invalidateQueries({ queryKey: ["get", "/pets"] }) },
            queryClient,
          ),
        );
        await act(() => result.current.mutateAsync({ body: { name: "Rex" } }));
        await waitFor(() => expect(requests).toHaveLength(3));
        return { mutationKey: queryClient.getMutationCache().getAll()[0]?.options.mutationKey };
      },
    );
    expect(out.result.mutationKey).toEqual(["post", "/pets"]);
    expect(out.requests).toEqual([
      "GET https://api.test/v1/pets",
      "POST https://api.test/v1/pets",
      "GET https://api.test/v1/pets",
    ]);
  });
});
