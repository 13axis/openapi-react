/**
 * The `Routes` map openapi-tsgen generates, and the types that read it.
 *
 * `Routes[method][path]` holds what openapi-fetch's conditional types derive at every call
 * site: `{ init; initRequired; data; error }`. Reading an entry is one indexed access, so the
 * cost of a call no longer grows with the number of paths in the spec.
 */

export type HttpMethod = "get" | "put" | "post" | "delete" | "options" | "head" | "patch" | "trace";

/** One entry of `Routes`, as openapi-tsgen writes it. */
export interface Route {
  init: { params?: unknown; body?: unknown };
  initRequired: boolean;
  data: unknown;
  error: unknown;
}

/** `T[K]`, or `never` when `T` has no `K`. No constraint on `T`: checking one would walk every path. */
export type Get<T, K extends PropertyKey> = T extends { [k in K]: infer V } ? V : never;

/** The routes of one method; `{}` when the spec has none. */
export type MethodRoutes<R, M extends HttpMethod> = M extends keyof R ? R[M] : {};

/** Every path with an `M` operation. */
export type PathsOf<R, M extends HttpMethod> = keyof MethodRoutes<R, M>;

/** The route entry of `M path`. */
export type RouteAt<R, M extends HttpMethod, P> = P extends keyof MethodRoutes<R, M> ? MethodRoutes<R, M>[P] : never;

// ---- From openapi-typescript-helpers 0.1.0 (MIT), so `RoutesFromPaths` derives what
// ---- openapi-fetch derives. Only used on hand-written path maps, never on the generated one.

type OkStatus = 200 | 201 | 202 | 203 | 204 | 206 | 207 | "2XX";
// prettier-ignore
type ErrorStatus = 500 | 501 | 502 | 503 | 504 | 505 | 506 | 507 | 508 | 510 | 511 | "5XX" | 400 | 401 | 402 | 403 | 404 | 405 | 406 | 407 | 408 | 409 | 410 | 411 | 412 | 413 | 414 | 415 | 416 | 417 | 418 | 420 | 421 | 422 | 423 | 424 | 425 | 426 | 427 | 428 | 429 | 430 | 431 | 444 | 450 | 451 | 497 | 498 | 499 | "4XX" | "default";
export type MediaType = `${string}/${string}`;
type FilterKeys<Obj, Matchers> = Obj[keyof Obj & Matchers];
type ResponseObjectMap<T> = T extends { responses: any } ? T["responses"] : unknown;
type ResponseContent<T> = T extends { content: any } ? T["content"] : unknown;
type OperationRequestBody<T> = "requestBody" extends keyof T ? T["requestBody"] : never;
type PickRequestBody<T> = "requestBody" extends keyof T ? Pick<T, "requestBody"> : never;
type IsOperationRequestBodyOptional<T> = RequiredKeysOf<PickRequestBody<T>> extends never ? true : false;
type OperationRequestBodyMediaContent<T> =
  IsOperationRequestBodyOptional<T> extends true
    ? ResponseContent<NonNullable<OperationRequestBody<T>>> | undefined
    : ResponseContent<OperationRequestBody<T>>;
type OperationRequestBodyContent<T> =
  FilterKeys<OperationRequestBodyMediaContent<T>, MediaType> extends never
    ? FilterKeys<NonNullable<OperationRequestBodyMediaContent<T>>, MediaType> | undefined
    : FilterKeys<OperationRequestBodyMediaContent<T>, MediaType>;
type GetResponseContent<
  T extends Record<string | number, any>,
  Media extends MediaType = MediaType,
  ResponseCode extends keyof T = keyof T,
> = ResponseCode extends keyof T
  ? {
      [K in ResponseCode]: T[K]["content"] extends Record<string, any>
        ? FilterKeys<T[K]["content"], Media> extends never
          ? T[K]["content"]
          : FilterKeys<T[K]["content"], Media>
        : K extends keyof T
          ? T[K]["content"]
          : never;
    }[ResponseCode]
  : never;
type SuccessResponse<T extends Record<string | number, any>> = GetResponseContent<T, MediaType, OkStatus>;
type ErrorResponse<T extends Record<string | number, any>> = GetResponseContent<T, MediaType, ErrorStatus>;
type RequiredKeysOfHelper<T> = { [K in keyof T]: {} extends Pick<T, K> ? never : K }[keyof T];
export type RequiredKeysOf<T> = RequiredKeysOfHelper<T> extends undefined ? never : RequiredKeysOfHelper<T>;
type ParamsOption<T> = T extends { parameters: any }
  ? RequiredKeysOf<T["parameters"]> extends never
    ? { params?: T["parameters"] }
    : { params: T["parameters"] }
  : { params?: { query?: Record<string, unknown> } };
type RequestBodyOption<T> =
  OperationRequestBodyContent<T> extends never
    ? { body?: never }
    : IsOperationRequestBodyOptional<T> extends true
      ? { body?: OperationRequestBodyContent<T> }
      : { body: OperationRequestBodyContent<T> };

// ---- end of the openapi-typescript-helpers port

/** `responses`, or `never` when there are none: what `GetResponseContent<unknown>` comes to. */
type Responses<Op> = ResponseObjectMap<Op> extends infer M extends Record<string | number, any> ? M : never;

/** The route entry openapi-tsgen would write for one openapi-typescript operation object. */
export type RouteFromOperation<Op> = {
  init: ParamsOption<Op> & RequestBodyOption<Op>;
  initRequired: RequiredKeysOf<ParamsOption<Op> & RequestBodyOption<Op>> extends never ? false : true;
  data: SuccessResponse<Responses<Op>>;
  error: ErrorResponse<Responses<Op>>;
};

/**
 * Routes for a hand-written, openapi-typescript-style `paths` map: what openapi-tsgen generates
 * for a spec, computed by the checker instead. Meant for a few extra paths; for a whole spec,
 * generate `Routes`.
 */
export type RoutesFromPaths<Paths> = {
  [M in HttpMethod]: {
    [P in keyof Paths as Paths[P] extends { [K in M]: any } ? P : never]: RouteFromOperation<Get<Paths[P], M>>;
  };
};

/**
 * `Routes` with hand-written paths merged in. A path in `Paths`, or named in `Drop`, loses all
 * of its generated operations first, as `Omit<paths, keyof Paths | Drop> & Paths` would do.
 *
 *     type ApiRoutes = WithPaths<Routes, ExtraPaths, "/legacy">;
 */
export type WithPaths<R, Paths, Drop extends PropertyKey = never> = {
  [M in HttpMethod]: Omit<MethodRoutes<R, M>, keyof Paths | Drop> & RoutesFromPaths<Paths>[M];
};
