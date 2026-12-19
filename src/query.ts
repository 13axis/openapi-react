/**
 * TanStack Query hooks over a `Client<Routes>`. The runtime is openapi-react-query 0.5.4's
 * (MIT), unchanged: same query keys, same throw rules, same infinite-query paging. The types
 * keep its generics (so `select` and option inference behave the same) and read each route
 * from `Routes` instead of deriving it from `paths`.
 */
import {
  type InfiniteData,
  type QueryClient,
  type SkipToken,
  type UseInfiniteQueryOptions,
  type UseInfiniteQueryResult,
  type UseMutationOptions,
  type UseMutationResult,
  type UseQueryOptions,
  type UseQueryResult,
  type UseSuspenseQueryOptions,
  type UseSuspenseQueryResult,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useSuspenseQuery,
} from "@tanstack/react-query";

import type { Client, MaybeOptionalInit, ParseAsResponse } from "./fetch.js";
import type { Get, HttpMethod, PathsOf, RouteAt } from "./routes.js";

type InferSelectReturnType<TData, TSelect> = TSelect extends (data: TData) => infer R ? R : TData;

type InitWithUnknowns<Init> = Init & { [key: string]: unknown };

/** What openapi-react-query's `Required<FetchResponse<…>>` holds: `data` parsed per `Init`, and `error`. */
type RouteResponse<E, Init> = { data: ParseAsResponse<Get<E, "data">, Init>; error: Get<E, "error"> };

/** `[init, ...rest]`, with `init` required only when the route needs params or a body. */
type InitArgs<E, Init, Rest extends unknown[]> =
  Get<E, "initRequired"> extends true ? [InitWithUnknowns<Init>, ...Rest] : [InitWithUnknowns<Init>?, ...Rest];

export type QueryKey<
  R,
  M extends HttpMethod,
  P extends PathsOf<R, M>,
  Init = MaybeOptionalInit<RouteAt<R, M, P>>,
> = Init extends undefined ? readonly [M, P] : readonly [M, P, Init];

export type QueryOptionsFunction<R> = <
  M extends HttpMethod,
  P extends PathsOf<R, M>,
  Init extends MaybeOptionalInit<RouteAt<R, M, P>>,
  Response extends RouteResponse<RouteAt<R, M, P>, Init>,
  Options extends Omit<
    UseQueryOptions<
      Response["data"],
      Response["error"],
      InferSelectReturnType<Response["data"], Options["select"]>,
      QueryKey<R, M, P>
    >,
    "queryKey" | "queryFn"
  >,
>(
  method: M,
  path: P,
  ...[init, options]: InitArgs<RouteAt<R, M, P>, Init, [Options?]>
) => NoInfer<
  Omit<
    UseQueryOptions<
      Response["data"],
      Response["error"],
      InferSelectReturnType<Response["data"], Options["select"]>,
      QueryKey<R, M, P>
    >,
    "queryFn"
  > & {
    queryFn: Exclude<
      UseQueryOptions<
        Response["data"],
        Response["error"],
        InferSelectReturnType<Response["data"], Options["select"]>,
        QueryKey<R, M, P>
      >["queryFn"],
      SkipToken | undefined
    >;
  }
>;

export type UseQueryMethod<R> = <
  M extends HttpMethod,
  P extends PathsOf<R, M>,
  Init extends MaybeOptionalInit<RouteAt<R, M, P>>,
  Response extends RouteResponse<RouteAt<R, M, P>, Init>,
  Options extends Omit<
    UseQueryOptions<
      Response["data"],
      Response["error"],
      InferSelectReturnType<Response["data"], Options["select"]>,
      QueryKey<R, M, P>
    >,
    "queryKey" | "queryFn"
  >,
>(
  method: M,
  url: P,
  ...[init, options, queryClient]: InitArgs<RouteAt<R, M, P>, Init, [Options?, QueryClient?]>
) => UseQueryResult<InferSelectReturnType<Response["data"], Options["select"]>, Response["error"]>;

export type UseSuspenseQueryMethod<R> = <
  M extends HttpMethod,
  P extends PathsOf<R, M>,
  Init extends MaybeOptionalInit<RouteAt<R, M, P>>,
  Response extends RouteResponse<RouteAt<R, M, P>, Init>,
  Options extends Omit<
    UseSuspenseQueryOptions<
      Response["data"],
      Response["error"],
      InferSelectReturnType<Response["data"], Options["select"]>,
      QueryKey<R, M, P>
    >,
    "queryKey" | "queryFn"
  >,
>(
  method: M,
  url: P,
  ...[init, options, queryClient]: InitArgs<RouteAt<R, M, P>, Init, [Options?, QueryClient?]>
) => UseSuspenseQueryResult<InferSelectReturnType<Response["data"], Options["select"]>, Response["error"]>;

export type UseInfiniteQueryMethod<R> = <
  M extends HttpMethod,
  P extends PathsOf<R, M>,
  Init extends MaybeOptionalInit<RouteAt<R, M, P>>,
  Response extends RouteResponse<RouteAt<R, M, P>, Init>,
  Options extends Omit<
    UseInfiniteQueryOptions<
      Response["data"],
      Response["error"],
      InferSelectReturnType<InfiniteData<Response["data"]>, Options["select"]>,
      QueryKey<R, M, P>,
      unknown
    >,
    "queryKey" | "queryFn"
  > & {
    pageParamName?: string;
  },
>(
  method: M,
  url: P,
  init: InitWithUnknowns<Init>,
  options: Options,
  queryClient?: QueryClient,
) => UseInfiniteQueryResult<
  InferSelectReturnType<InfiniteData<Response["data"]>, Options["select"]>,
  Response["error"]
>;

export type UseMutationMethod<R> = <
  M extends HttpMethod,
  P extends PathsOf<R, M>,
  Init extends MaybeOptionalInit<RouteAt<R, M, P>>,
  Response extends RouteResponse<RouteAt<R, M, P>, Init>,
  TOnMutateResult = unknown,
>(
  method: M,
  url: P,
  options?: Omit<
    UseMutationOptions<Response["data"], Response["error"], Init, TOnMutateResult>,
    "mutationKey" | "mutationFn"
  >,
  queryClient?: QueryClient,
) => UseMutationResult<Response["data"], Response["error"], Init, TOnMutateResult>;

export interface OpenapiQueryClient<R> {
  queryOptions: QueryOptionsFunction<R>;
  useQuery: UseQueryMethod<R>;
  useSuspenseQuery: UseSuspenseQueryMethod<R>;
  useInfiniteQuery: UseInfiniteQueryMethod<R>;
  useMutation: UseMutationMethod<R>;
}

/** `data` of a successful call through a query client: openapi-react-query's `MethodResponse`. */
export type MethodResponse<
  CreatedClient extends OpenapiQueryClient<any>,
  M extends HttpMethod,
  P extends CreatedClient extends OpenapiQueryClient<infer R> ? PathsOf<R, M> : never,
  Options = object,
> = CreatedClient extends OpenapiQueryClient<infer R> ? NonNullable<RouteResponse<RouteAt<R, M, P>, Options>["data"]> : never;

export function createQueryClient<R>(client: Client<R>): OpenapiQueryClient<R> {
  // `client[METHOD]` is looked up per call, so a Proxy around the client keeps working.
  const fetcher = client as unknown as Record<string, (path: string, init?: any) => Promise<any>>;

  const queryFn = async ({ queryKey: [method, path, init], signal }: { queryKey: readonly any[]; signal: AbortSignal }) => {
    const mth = method.toUpperCase();
    const fn = fetcher[mth]!;
    const { data, error, response } = await fn(path, { signal, ...init });
    if (error) {
      throw error;
    }
    if (response.status === 204 || response.headers.get("Content-Length") === "0") {
      return data ?? null;
    }
    return data;
  };

  const queryOptions = (method: string, path: string, ...[init, options]: any[]) => ({
    queryKey: init === undefined ? [method, path] : [method, path, init],
    queryFn,
    ...options,
  });

  return {
    queryOptions,
    useQuery: (method: string, path: string, ...[init, options, queryClient]: any[]) =>
      useQuery(queryOptions(method, path, init, options), queryClient),
    useSuspenseQuery: (method: string, path: string, ...[init, options, queryClient]: any[]) =>
      useSuspenseQuery(queryOptions(method, path, init, options), queryClient),
    useInfiniteQuery: (method: string, path: string, init: any, options: any, queryClient?: QueryClient) => {
      const { pageParamName = "cursor", ...restOptions } = options;
      const { queryKey } = queryOptions(method, path, init);
      return useInfiniteQuery(
        {
          queryKey,
          queryFn: async ({ queryKey: [method2, path2, init2], pageParam = 0, signal }: any) => {
            const mth = method2.toUpperCase();
            const fn = fetcher[mth]!;
            const mergedInit = {
              ...init2,
              signal,
              params: {
                ...(init2?.params || {}),
                query: {
                  ...init2?.params?.query,
                  [pageParamName]: pageParam,
                },
              },
            };
            const { data, error } = await fn(path2, mergedInit);
            if (error) {
              throw error;
            }
            return data;
          },
          ...restOptions,
        },
        queryClient,
      );
    },
    useMutation: (method: string, path: string, options?: any, queryClient?: QueryClient) =>
      useMutation(
        {
          mutationKey: [method, path],
          mutationFn: async (init: any) => {
            const mth = method.toUpperCase();
            const fn = fetcher[mth]!;
            const { data, error } = await fn(path, init);
            if (error) {
              throw error;
            }
            return data;
          },
          ...options,
        },
        queryClient,
      ),
  } as unknown as OpenapiQueryClient<R>;
}

export default createQueryClient;
