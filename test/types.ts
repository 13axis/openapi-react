/**
 * Type tests, checked by `tsc -p tsconfig.json`: every call is made through openapi-react and
 * through openapi-fetch / openapi-react-query, and the results must agree. Mutual
 * assignability rather than identity, because openapi-fetch 0.17 wraps data in `Readable<>`.
 */
import { type InfiniteData, QueryClient } from "@tanstack/react-query";
import type { Client as TheirClient } from "openapi-fetch";
import type { OpenapiQueryClient as TheirQueryClient } from "openapi-react-query";

import type { Client, OpenapiQueryClient, QueryKey, RoutesFromPaths, WithPaths } from "../src/index.js";
import type { ExtraPaths, Pet, paths } from "./paths.js";

type Mutual<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
/** Compiles only when `A` and `B` accept the same values. */
declare function same<A, B>(proof: Mutual<A, B>): void;
/** Compiles only when `A` and `B` are the same type. */
declare function equal<A, B>(proof: Equal<A, B>): void;
/** Compiles only when every `Theirs` value is also an `Ours`. */
declare function accepts<Theirs, Ours>(proof: [Theirs] extends [Ours] ? true : false): void;

type Routes = RoutesFromPaths<paths>;
declare const ours: Client<Routes>;
declare const theirs: TheirClient<paths>;

// ---- fetch client ----------------------------------------------------------------------------

export async function fetchCalls() {
  const list = await ours.GET("/pets");
  const listTheirs = await theirs.GET("/pets");
  same<typeof list, typeof listTheirs>(true);
  equal<typeof list.data, { items: Pet[]; next: number | null } | undefined>(true);

  const query = { params: { query: { limit: 10, tags: ["a"], filter: { name: "x" } } } };
  same<Awaited<ReturnType<typeof ours.GET<"/pets", typeof query>>>, typeof listTheirs>(true);

  const one = await ours.GET("/pets/{id}", { params: { path: { id: "1" }, query: { expand: true } } });
  const oneTheirs = await theirs.GET("/pets/{id}", { params: { path: { id: "1" }, query: { expand: true } } });
  same<typeof one, typeof oneTheirs>(true);
  if (one.error) equal<typeof one.error, { message: string }>(true);
  else equal<typeof one.data, Pet>(true);

  const stream = await ours.GET("/pets/{id}", { params: { path: { id: "1" } }, parseAs: "stream" });
  const streamTheirs = await theirs.GET("/pets/{id}", { params: { path: { id: "1" } }, parseAs: "stream" });
  same<typeof stream.data, typeof streamTheirs.data>(true);
  equal<typeof stream.data, ReadableStream<Uint8Array<ArrayBuffer>> | null | undefined>(true);

  const text = await ours.GET("/pets/{id}", { params: { path: { id: "1" } }, parseAs: "text" });
  equal<typeof text.data, string | undefined>(true);

  const put = await ours.PUT("/pets/{id}", {
    params: { path: { id: "1" }, header: { "x-version": "2" } },
    body: { name: "Rex" },
  });
  const putTheirs = await theirs.PUT("/pets/{id}", {
    params: { path: { id: "1" }, header: { "x-version": "2" } },
    body: { name: "Rex" },
  });
  same<typeof put, typeof putTheirs>(true);
  equal<typeof put.data, undefined>(true);

  const created = await ours.POST("/pets");
  const createdTheirs = await theirs.POST("/pets");
  same<typeof created, typeof createdTheirs>(true);
  await ours.POST("/pets", { body: { name: "Rex" } });
  await ours.POST("/pets", { body: { file: "x" } });

  const removed = await ours.DELETE("/pets/{id}", { params: { path: { id: "1" } } });
  same<typeof removed, Awaited<ReturnType<typeof theirs.DELETE<"/pets/{id}", { params: { path: { id: string } } }>>>>(
    true,
  );

  const health = await ours.GET("/health");
  equal<typeof health.data, string | undefined>(true);

  const viaRequest = await ours.request("get", "/pets/{id}", { params: { path: { id: "1" } } });
  same<typeof viaRequest, typeof oneTheirs>(true);

  // Extra keys are allowed, as in openapi-fetch.
  await ours.GET("/pets", { cache: "no-store", custom: 1 });

  // @ts-expect-error path params are required
  await ours.GET("/pets/{id}");
  // @ts-expect-error unknown path
  await ours.GET("/nope");
  // @ts-expect-error no POST on this path
  await ours.POST("/pets/{id}", {});
  // @ts-expect-error the body is required
  await ours.PUT("/pets/{id}", { params: { path: { id: "1" }, header: { "x-version": "2" } } });
  // @ts-expect-error wrong body
  await ours.POST("/pets", { body: { name: 1 } });
  // @ts-expect-error missing path param
  await ours.GET("/pets/{id}", { params: { path: {} } });
}

// ---- query client ----------------------------------------------------------------------------

declare const q: OpenapiQueryClient<Routes>;
declare const theirsQ: TheirQueryClient<paths>;

export function queryCalls() {
  const one = q.useQuery("get", "/pets/{id}", { params: { path: { id: "1" } } });
  const oneTheirs = theirsQ.useQuery("get", "/pets/{id}", { params: { path: { id: "1" } } });
  same<typeof one, typeof oneTheirs>(true);
  equal<typeof one.data, Pet | undefined>(true);
  equal<typeof one.error, { message: string } | null>(true);

  const selected = q.useQuery("get", "/pets", {}, { select: (data) => data.items.length });
  const selectedTheirs = theirsQ.useQuery("get", "/pets", {}, { select: (data) => data.items.length });
  same<typeof selected, typeof selectedTheirs>(true);
  equal<typeof selected.data, number | undefined>(true);

  const noInit = q.useQuery("get", "/pets");
  equal<typeof noInit.data, { items: Pet[]; next: number | null } | undefined>(true);

  const suspense = q.useSuspenseQuery("get", "/pets/{id}", { params: { path: { id: "1" } } });
  const suspenseTheirs = theirsQ.useSuspenseQuery("get", "/pets/{id}", { params: { path: { id: "1" } } });
  same<typeof suspense, typeof suspenseTheirs>(true);
  equal<typeof suspense.data, Pet>(true);

  const infinite = q.useInfiniteQuery(
    "get",
    "/pets",
    { params: { query: { limit: 10 } } },
    { getNextPageParam: (last) => last.next, initialPageParam: 0 },
  );
  const infiniteTheirs = theirsQ.useInfiniteQuery(
    "get",
    "/pets",
    { params: { query: { limit: 10 } } },
    { getNextPageParam: (last) => last.next, initialPageParam: 0 },
  );
  same<typeof infinite, typeof infiniteTheirs>(true);
  equal<typeof infinite.data, InfiniteData<{ items: Pet[]; next: number | null }, unknown> | undefined>(true);

  const create = q.useMutation("post", "/pets");
  const createTheirs = theirsQ.useMutation("post", "/pets");
  same<typeof create, typeof createTheirs>(true);
  create.mutate({ body: { name: "Rex" } });
  create.mutate(undefined);

  const update = q.useMutation("put", "/pets/{id}", { onMutate: () => ({ previous: 1 }) });
  const updateTheirs = theirsQ.useMutation("put", "/pets/{id}", { onMutate: () => ({ previous: 1 }) });
  same<typeof update, typeof updateTheirs>(true);
  update.mutate({ params: { path: { id: "1" }, header: { "x-version": "2" } }, body: { name: "Rex" } });
  // @ts-expect-error the route needs params and a body
  update.mutate(undefined);

  // @ts-expect-error path params are required
  q.useQuery("get", "/pets/{id}");
  // @ts-expect-error unknown path
  q.useQuery("get", "/nope");
}

export async function queryOptionsWithTanStack(client: QueryClient) {
  const options = q.queryOptions("get", "/pets/{id}", { params: { path: { id: "1" } } });
  const optionsTheirs = theirsQ.queryOptions("get", "/pets/{id}", { params: { path: { id: "1" } } });
  same<typeof options.queryKey, typeof optionsTheirs.queryKey>(true);

  const pet = await client.ensureQueryData(options);
  equal<typeof pet, Pet>(true);
  await client.invalidateQueries({ queryKey: options.queryKey });

  type Key = QueryKey<Routes, "get", "/pets">;
  equal<
    Key,
    | readonly ["get", "/pets"]
    | readonly ["get", "/pets", NonNullable<Parameters<typeof ours.GET<"/pets", {}>>[0]>]
  >(false);
  const key: Key = ["get", "/pets"];
  void key;
}

// ---- hand-written paths -------------------------------------------------------------------------

type Merged = WithPaths<Routes, ExtraPaths>;
declare const merged: Client<Merged>;
declare const mergedTheirs: TheirClient<Omit<paths, keyof ExtraPaths> & ExtraPaths>;
declare const mergedQ: OpenapiQueryClient<Merged>;
declare const mergedQTheirs: TheirQueryClient<Omit<paths, keyof ExtraPaths> & ExtraPaths>;

export async function withPaths() {
  const one = await merged.GET("/pets/{id}", { params: { path: { id: "1" } } });
  const oneTheirs = await mergedTheirs.GET("/pets/{id}", { params: { path: { id: "1" } } });
  same<typeof one, typeof oneTheirs>(true);
  equal<typeof one.data, (Pet & { owner: string }) | undefined>(true);

  const extra = await merged.POST("/extra", { body: { n: 1 } });
  equal<typeof extra.data, { ok: true } | undefined>(true);

  const list = await merged.GET("/pets");
  equal<typeof list.data, { items: Pet[]; next: number | null } | undefined>(true);

  // A union of paths takes any of their bodies, not the one matching the path, as
  // openapi-fetch's RequestBodyOption does. Deliberate difference: openapi-fetch reads a union
  // through `keyof`, so it keeps only the media types and status codes all the paths share
  // (here none: its data and error are `never`); openapi-react keeps each path's. So it
  // accepts all openapi-fetch accepts, and its results are each path's actual types.
  const path = Math.random() > 0.5 ? ("/pets" as const) : ("/extra" as const);
  const body = Math.random() > 0.5 ? { n: 1 } : { name: "Rex" };
  const either = await merged.POST(path, { body });
  await mergedTheirs.POST(path, { body });
  equal<typeof either.data, Pet | { ok: true } | undefined>(true);
  equal<typeof either.error, { message: string; fields: string[] } | undefined>(true);
  await merged.POST(path, { body: { file: "multipart, on /pets only" } });
  const mutation = mergedQ.useMutation("post", path);
  const mutationTheirs = mergedQTheirs.useMutation("post", path);
  // Except a per-request `bodySerializer`: its parameter is the body, so a wider body makes it
  // narrower. Only on a union of paths; for one path the types are identical (tests above).
  accepts<
    Omit<NonNullable<Parameters<typeof mutationTheirs.mutate>[0]>, "bodySerializer">,
    Omit<NonNullable<Parameters<typeof mutation.mutate>[0]>, "bodySerializer">
  >(true);
  mutation.mutate({ body });

  // @ts-expect-error an override replaces the whole path, as Omit<paths, …> does
  await merged.PUT("/pets/{id}", {});
  // @ts-expect-error the body is required
  await merged.POST("/extra");

  // @ts-expect-error dropped
  await dropped.GET("/health");
}

declare const dropped: Client<WithPaths<Routes, {}, "/health">>;
