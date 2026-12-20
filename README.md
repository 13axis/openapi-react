# @axisma/openapi-react

Fetch and TanStack Query clients typed by the `Routes` map that
[@axisma/openapi-tsgen](../openapi-tsgen) generates. They are drop-in replacements for openapi-fetch 0.17 and openapi-react-query 0.5:

- **Runtime:** the same, ported line for line.
- **Call signatures:** the same.
- **Type-checking:** much cheaper. Each call reads `Routes[method][path]` instead of running
  openapi-fetch's conditional types over every path.

## Migrating

```ts
import { createFetchClient, createQueryClient, type WithPaths } from "@axisma/openapi-react";
import type { paths, Routes } from "./api-types.js";

export const fetchClient = createFetchClient<Routes>({ baseUrl });
export const $api = createQueryClient(fetchClient);
```

Hand-written path maps merged into `paths` keep their exact types: pick them out of the merged
map and let `WithPaths` compute their routes. This works whether the map replaces generated
paths (`Omit<paths, …> & Extra`) or intersects with them (`paths & Extra`):

```ts
type ApiPaths = Omit<paths, "/legacy" | keyof Extra> & Extra & More;
type ApiRoutes = WithPaths<Routes, Pick<ApiPaths, keyof (Extra & More)>, "/legacy">;
```

Coming from openapi-fetch 0.13 / openapi-react-query 0.3, a query on a route answering 204
now resolves `data` to `null`, not `undefined`. Before migrating, look for code that tests
query data with `=== undefined` (a falsy check such as `if (!data)` is unaffected).

## What was verified

- **Runtime:** differential tests (`pnpm test`) run every case through openapi-fetch /
  openapi-react-query and through this package, comparing requests, middleware calls,
  results and errors.
- **Hooks:** `test/hooks.test.ts` renders both query clients with real TanStack Query and
  React, and requires the same hook states, cache contents and requests. It covers
  `useQuery` (errors, 204, `select`, `enabled`, cancelling), `useSuspenseQuery` with an error
  boundary, `useInfiniteQuery` paging, `useMutation` callbacks, and app code driving the cache
  by key (`invalidateQueries`, `fetchQuery`, `ensureQueryData`, `setQueryData`, `useQueries`).
- **Types:** `pnpm check` compiles calls through both libraries and requires the same types.
- **Production apps**, type-checked before and after migrating:
  - a 192-path app (TS 7.1): 0 errors before and after; instantiations 2.94M → 1.85M;
    check time 1.9 s → 1.5–1.7 s;
  - a 1,480-path app (TS 7.0): the same errors before and after; instantiations
    15.1M → 10.0M; check time 40–43 s → 18–19 s;
  - 10 more apps: the same errors before and after; instantiations 18–38% fewer. One had
    2 new errors, from a union of paths (below), and none once it typed the stored queries
    as `UseQueryResult<unknown, unknown>`.

## Differences from openapi-fetch

- **Runtime versions:** the runtime is openapi-fetch 0.17 / openapi-react-query 0.5.4. An app
  on 0.13 / 0.3 gets their fixes:
  - an empty JSON body without `Content-Length` resolves instead of throwing;
  - a 204 inside a query resolves to `null`;
  - per-request `middleware`, `pathSerializer` and `Request`.
- **Readable / Writable:** `data` and `body` are the generated types as they are. openapi-fetch
  0.17 wraps them in `Readable<>`/`Writable<>`, which changes a few shapes:
  - tuples become arrays;
  - `Record<string, never>` becomes `{}`;
  - properties typed exactly `null` are dropped;
  - a `Record<string, never>` body also accepts `{ key: undefined }` (calls that pass `{}`
    are accepted by both).
- **A union of paths** (`$api.useMutation("post", PATHS[mode])`):
  - `body` takes any of the paths' bodies, as in openapi-fetch.
  - `data`, `error` and `body` keep every path's types. openapi-fetch keeps only the status
    codes and media types all the paths share, often none, so its data and error are `never`:
    a failed query's `error` is typed `null` while it holds the response body.
  - This is deliberate, and the one place where code written against openapi-fetch can stop
    compiling: storing such a query in a `UseQueryResult` (whose error is `Error | null`) now
    needs `UseQueryResult<unknown, unknown>`, or the real error type.
  - Everything openapi-fetch accepts is accepted, except a per-request `bodySerializer`
    written for the narrower body.
- **Not ported:**
  - the `Media` type parameter (routes cover every `*/*` media type);
  - `createPathBasedClient` / `wrapAsPathBasedClient`.
