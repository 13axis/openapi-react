/**
 * A fetch client typed by `Routes`. The runtime is openapi-fetch 0.17.0's (MIT), ported line
 * for line, so requests, serialization, middleware and response parsing do not change.
 */
import type { Get, HttpMethod, PathsOf, RouteAt } from "./routes.js";

export type { HttpMethod } from "./routes.js";

// ---- types ----------------------------------------------------------------------------------

/** Options for each client instance */
export interface ClientOptions extends Omit<RequestInit, "headers"> {
  /** set the common root URL for all API requests */
  baseUrl?: string;
  /** custom fetch (defaults to globalThis.fetch) */
  fetch?: (input: Request) => Promise<Response>;
  /** custom Request (defaults to globalThis.Request) */
  Request?: typeof Request;
  /** global querySerializer */
  querySerializer?: QuerySerializer<unknown> | QuerySerializerOptions;
  /** global bodySerializer */
  bodySerializer?: BodySerializer<unknown>;
  /** global pathSerializer */
  pathSerializer?: PathSerializer;
  headers?: HeadersOptions;
  /** RequestInit extension object to pass as 2nd argument to fetch when supported (defaults to undefined) */
  requestInitExt?: Record<string, unknown>;
}

export type HeadersOptions =
  | Required<RequestInit>["headers"]
  | Record<string, string | number | boolean | (string | number | boolean)[] | null | undefined>;

/** The query parameters of route `E`. */
type QueryOf<E> =
  Get<E, "init"> extends { params?: infer P }
    ? NonNullable<P> extends { query?: infer Q }
      ? NonNullable<Q>
      : Record<string, unknown>
    : Record<string, unknown>;

export type QuerySerializer<E> = (query: unknown extends E ? Record<string, unknown> : QueryOf<E>) => string;

/** @see https://swagger.io/docs/specification/serialization/#query */
export type QuerySerializerOptions = {
  /** Set serialization for arrays. @see https://swagger.io/docs/specification/serialization/#query */
  array?: {
    /** default: "form" */
    style: "form" | "spaceDelimited" | "pipeDelimited";
    /** default: true */
    explode: boolean;
  };
  /** Set serialization for objects. @see https://swagger.io/docs/specification/serialization/#query */
  object?: {
    /** default: "deepObject" */
    style: "form" | "deepObject";
    /** default: true */
    explode: boolean;
  };
  /**
   * The `allowReserved` keyword specifies whether the reserved characters
   * `:/?#[]@!$&'()*+,;=` in parameter values are allowed to be sent as they
   * are, or should be percent-encoded. By default, allowReserved is `false`,
   * and reserved characters are percent-encoded.
   * @see https://swagger.io/docs/specification/serialization/#query
   */
  allowReserved?: boolean;
};

/** The request body of route `E`. Indexed, not inferred: inference drops the `undefined` of `body?:`. */
type BodyOf<E> = Get<E, "init"> extends infer I extends { body?: unknown } ? I["body"] : never;

export type BodySerializer<E> = (body: unknown extends E ? any : BodyOf<E>) => any;

export type PathSerializer = (pathname: string, pathParams: Record<string, unknown>) => string;

type BodyType<T = unknown> = {
  json: T;
  text: Awaited<ReturnType<Response["text"]>>;
  blob: Awaited<ReturnType<Response["blob"]>>;
  arrayBuffer: Awaited<ReturnType<Response["arrayBuffer"]>>;
  stream: Response["body"];
};
export type ParseAs = keyof BodyType;
export type ParseAsResponse<T, Options> = Options extends { parseAs: ParseAs } ? BodyType<T>[Options["parseAs"]] : T;

export type RequestOptions<E> = {
  baseUrl?: string;
  querySerializer?: QuerySerializer<E> | QuerySerializerOptions;
  bodySerializer?: BodySerializer<E>;
  pathSerializer?: PathSerializer;
  parseAs?: ParseAs;
  fetch?: ClientOptions["fetch"];
  headers?: HeadersOptions;
  middleware?: Middleware[];
};

/**
 * `params` and `body` as openapi-fetch types them when `E` is a union of routes (a call on a
 * union of paths): its `ParamsOption` distributes over the union, its `RequestBodyOption` does
 * not, so `body` takes any of the routes' bodies, whichever path is called.
 */
type InitOf<E> = (E extends unknown ? Pick<Get<E, "init">, "params" & keyof Get<E, "init">> : never) &
  Pick<Get<E, "init">, "body" & keyof Get<E, "init">>;

/** Everything a call to route `E` accepts: openapi-fetch's `FetchOptions`. */
export type FetchOptions<E> = InitOf<E> & RequestOptions<E> & Omit<RequestInit, "body" | "headers">;

/** `FetchOptions`, or `undefined` when the route needs no params or body: openapi-fetch's `MaybeOptionalInit`. */
export type MaybeOptionalInit<E> = Get<E, "initRequired"> extends true ? FetchOptions<E> : FetchOptions<E> | undefined;

/** The init argument: optional when the route needs nothing, and open to extra keys. */
export type InitParam<E, Init> =
  Get<E, "initRequired"> extends true ? [Init & { [key: string]: unknown }] : [(Init & { [key: string]: unknown })?];

export type FetchResponse<E, Options> =
  | {
      data: ParseAsResponse<Get<E, "data">, Options>;
      error?: never;
      response: Response;
    }
  | {
      data?: never;
      error: Get<E, "error">;
      response: Response;
    };

export type MergedOptions<T = unknown> = {
  baseUrl: string;
  parseAs: ParseAs;
  querySerializer: QuerySerializer<T>;
  bodySerializer: BodySerializer<T>;
  pathSerializer: PathSerializer;
  fetch: typeof globalThis.fetch;
};

export interface MiddlewareRequestParams {
  query?: Record<string, unknown>;
  header?: Record<string, unknown>;
  path?: Record<string, unknown>;
  cookie?: Record<string, unknown>;
}

export interface MiddlewareCallbackParams {
  /** Current Request object */
  request: Request;
  /** The original OpenAPI schema path (including curly braces) */
  readonly schemaPath: string;
  /** OpenAPI parameters as provided from openapi-fetch */
  readonly params: MiddlewareRequestParams;
  /** Unique ID for this request */
  readonly id: string;
  /** createClient options (read-only) */
  readonly options: MergedOptions;
}

type MiddlewareOnRequest = (
  options: MiddlewareCallbackParams,
) => void | Request | Response | undefined | Promise<Request | Response | undefined | void>;
type MiddlewareOnResponse = (
  options: MiddlewareCallbackParams & { response: Response },
) => void | Response | undefined | Promise<Response | undefined | void>;
type MiddlewareOnError = (
  options: MiddlewareCallbackParams & { error: unknown },
) => void | Response | Error | Promise<void | Response | Error>;

export type Middleware =
  | { onRequest: MiddlewareOnRequest; onResponse?: MiddlewareOnResponse; onError?: MiddlewareOnError }
  | { onRequest?: MiddlewareOnRequest; onResponse: MiddlewareOnResponse; onError?: MiddlewareOnError }
  | { onRequest?: MiddlewareOnRequest; onResponse?: MiddlewareOnResponse; onError: MiddlewareOnError };

export type ClientMethod<R, M extends HttpMethod> = <
  P extends PathsOf<R, M>,
  Init extends MaybeOptionalInit<RouteAt<R, M, P>>,
>(
  url: P,
  ...init: InitParam<RouteAt<R, M, P>, Init>
) => Promise<FetchResponse<RouteAt<R, M, P>, Init>>;

export type ClientRequestMethod<R> = <
  M extends HttpMethod,
  P extends PathsOf<R, M>,
  Init extends MaybeOptionalInit<RouteAt<R, M, P>>,
>(
  method: M,
  url: P,
  ...init: InitParam<RouteAt<R, M, P>, Init>
) => Promise<FetchResponse<RouteAt<R, M, P>, Init>>;

export interface Client<R> {
  request: ClientRequestMethod<R>;
  /** Call a GET endpoint */
  GET: ClientMethod<R, "get">;
  /** Call a PUT endpoint */
  PUT: ClientMethod<R, "put">;
  /** Call a POST endpoint */
  POST: ClientMethod<R, "post">;
  /** Call a DELETE endpoint */
  DELETE: ClientMethod<R, "delete">;
  /** Call a OPTIONS endpoint */
  OPTIONS: ClientMethod<R, "options">;
  /** Call a HEAD endpoint */
  HEAD: ClientMethod<R, "head">;
  /** Call a PATCH endpoint */
  PATCH: ClientMethod<R, "patch">;
  /** Call a TRACE endpoint */
  TRACE: ClientMethod<R, "trace">;
  /** Register middleware */
  use(...middleware: Middleware[]): void;
  /** Unregister middleware */
  eject(...middleware: Middleware[]): void;
}

/** `data` of a successful call: openapi-fetch's `MethodResponse`. */
export type MethodResponse<R, M extends HttpMethod, P extends PathsOf<R, M>, Options = {}> = NonNullable<
  FetchResponse<RouteAt<R, M, P>, Options>["data"]
>;

// ---- runtime --------------------------------------------------------------------------------

const PATH_PARAM_RE = /\{[^{}]+\}/g;

const supportsRequestInitExt = () => {
  return (
    typeof process === "object" &&
    Number.parseInt(process?.versions?.node?.substring(0, 2) as string) >= 18 &&
    (process.versions as Record<string, string | undefined>).undici
  );
};

declare const process: { versions?: Record<string, string | undefined> } | undefined;

/** A cheap, non-cryptographic random ID. */
export function randomID(): string {
  return Math.random().toString(36).slice(2, 11);
}

export function createFetchClient<R>(clientOptions?: ClientOptions): Client<R> {
  let {
    baseUrl = "",
    Request: CustomRequest = globalThis.Request,
    fetch: baseFetch = globalThis.fetch,
    querySerializer: globalQuerySerializer,
    bodySerializer: globalBodySerializer,
    pathSerializer: globalPathSerializer,
    headers: baseHeaders,
    requestInitExt = undefined,
    ...baseOptions
  } = { ...clientOptions };
  requestInitExt = supportsRequestInitExt() ? requestInitExt : undefined;
  baseUrl = removeTrailingSlash(baseUrl);
  const globalMiddlewares: Middleware[] = [];

  async function coreFetch(schemaPath: string, fetchOptions: any): Promise<any> {
    const {
      baseUrl: localBaseUrl,
      fetch = baseFetch,
      Request = CustomRequest,
      headers,
      params = {},
      parseAs = "json",
      querySerializer: requestQuerySerializer,
      bodySerializer = globalBodySerializer ?? defaultBodySerializer,
      pathSerializer: requestPathSerializer,
      body,
      middleware: requestMiddlewares = [],
      ...init
    } = fetchOptions || {};
    let finalBaseUrl = baseUrl;
    if (localBaseUrl) {
      finalBaseUrl = removeTrailingSlash(localBaseUrl) ?? baseUrl;
    }
    let querySerializer =
      typeof globalQuerySerializer === "function"
        ? globalQuerySerializer
        : createQuerySerializer(globalQuerySerializer);
    if (requestQuerySerializer) {
      querySerializer =
        typeof requestQuerySerializer === "function"
          ? requestQuerySerializer
          : createQuerySerializer({
              ...(typeof globalQuerySerializer === "object" ? globalQuerySerializer : {}),
              ...requestQuerySerializer,
            });
    }
    const pathSerializer = requestPathSerializer || globalPathSerializer || defaultPathSerializer;
    const serializedBody =
      body === undefined
        ? undefined
        : (bodySerializer as any)(
            body,
            // bodySerializer() needs all headers so we aren't dropping ones set by the user; its
            // result also sets the lowest-priority Content-Type, so headers are merged again below.
            mergeHeaders(baseHeaders, headers, params.header),
          );
    const finalHeaders = mergeHeaders(
      // with no body, don't set Content-Type; for FormData the browser sets it with the boundary
      serializedBody === undefined || serializedBody instanceof FormData
        ? {}
        : {
            "Content-Type": "application/json",
          },
      baseHeaders,
      headers,
      params.header,
    );
    const finalMiddlewares: Middleware[] = [...globalMiddlewares, ...requestMiddlewares];
    const requestInit: RequestInit = {
      redirect: "follow",
      ...baseOptions,
      ...init,
      body: serializedBody,
      headers: finalHeaders,
    };
    let id: string | undefined;
    let options: MergedOptions | undefined;
    let request: Request = new Request(
      createFinalURL(schemaPath, { baseUrl: finalBaseUrl, params, querySerializer, pathSerializer }),
      requestInit,
    );
    let response: Response | undefined;
    // Add custom parameters to the Request object
    for (const key in init) {
      if (!(key in request)) {
        (request as any)[key] = init[key];
      }
    }
    if (finalMiddlewares.length) {
      id = randomID();
      options = Object.freeze({
        baseUrl: finalBaseUrl,
        fetch,
        parseAs,
        querySerializer,
        bodySerializer,
        pathSerializer,
      });
      for (const m of finalMiddlewares) {
        if (m && typeof m === "object" && typeof m.onRequest === "function") {
          const result = await m.onRequest({
            request,
            schemaPath,
            params,
            options,
            id,
          });
          if (result) {
            if (result instanceof Request) {
              request = result as Request;
            } else if (result instanceof Response) {
              response = result;
              break;
            } else {
              throw new Error("onRequest: must return new Request() or Response() when modifying the request");
            }
          }
        }
      }
    }
    if (!response) {
      try {
        response = await fetch(request, requestInitExt);
      } catch (error2) {
        let errorAfterMiddleware: unknown = error2;
        if (finalMiddlewares.length) {
          for (let i = finalMiddlewares.length - 1; i >= 0; i--) {
            const m = finalMiddlewares[i];
            if (m && typeof m === "object" && typeof m.onError === "function") {
              const result = await m.onError({
                request,
                error: errorAfterMiddleware,
                schemaPath,
                params,
                options: options!,
                id: id!,
              });
              if (result) {
                if (result instanceof Response) {
                  errorAfterMiddleware = undefined;
                  response = result;
                  break;
                }
                if (result instanceof Error) {
                  errorAfterMiddleware = result;
                  continue;
                }
                throw new Error("onError: must return new Response() or instance of Error");
              }
            }
          }
        }
        if (errorAfterMiddleware) {
          throw errorAfterMiddleware;
        }
      }
      if (finalMiddlewares.length) {
        for (let i = finalMiddlewares.length - 1; i >= 0; i--) {
          const m = finalMiddlewares[i];
          if (m && typeof m === "object" && typeof m.onResponse === "function") {
            const result = await m.onResponse({
              request,
              response: response!,
              schemaPath,
              params,
              options: options!,
              id: id!,
            });
            if (result) {
              if (!(result instanceof Response)) {
                throw new Error("onResponse: must return new Response() when modifying the response");
              }
              response = result;
            }
          }
        }
      }
    }
    const res = response!;
    const contentLength = res.headers.get("Content-Length");
    if (
      res.status === 204 ||
      request.method === "HEAD" ||
      (contentLength === "0" && !res.headers.get("Transfer-Encoding")?.includes("chunked"))
    ) {
      return res.ok ? { data: undefined, response: res } : { error: undefined, response: res };
    }
    if (res.ok) {
      const getResponseData = async () => {
        if (parseAs === "stream") {
          return res.body;
        }
        if (parseAs === "json" && !contentLength) {
          const raw = await res.text();
          return raw ? JSON.parse(raw) : undefined;
        }
        return await (res as any)[parseAs]();
      };
      return { data: await getResponseData(), response: res };
    }
    let error: unknown = await res.text();
    try {
      error = JSON.parse(error as string);
    } catch {
      // not JSON: keep the text
    }
    return { error, response: res };
  }

  return {
    request(method: string, url: string, init?: object) {
      return coreFetch(url, { ...init, method: method.toUpperCase() });
    },
    /** Call a GET endpoint */
    GET(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "GET" });
    },
    /** Call a PUT endpoint */
    PUT(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "PUT" });
    },
    /** Call a POST endpoint */
    POST(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "POST" });
    },
    /** Call a DELETE endpoint */
    DELETE(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "DELETE" });
    },
    /** Call a OPTIONS endpoint */
    OPTIONS(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "OPTIONS" });
    },
    /** Call a HEAD endpoint */
    HEAD(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "HEAD" });
    },
    /** Call a PATCH endpoint */
    PATCH(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "PATCH" });
    },
    /** Call a TRACE endpoint */
    TRACE(url: string, init?: object) {
      return coreFetch(url, { ...init, method: "TRACE" });
    },
    /** Register middleware */
    use(...middleware: Middleware[]) {
      for (const m of middleware) {
        if (!m) {
          continue;
        }
        if (typeof m !== "object" || !("onRequest" in m || "onResponse" in m || "onError" in m)) {
          throw new Error("Middleware must be an object with one of `onRequest()`, `onResponse() or `onError()`");
        }
        globalMiddlewares.push(m);
      }
    },
    /** Unregister middleware */
    eject(...middleware: Middleware[]) {
      for (const m of middleware) {
        const i = globalMiddlewares.indexOf(m);
        if (i !== -1) {
          globalMiddlewares.splice(i, 1);
        }
      }
    },
  } as unknown as Client<R>;
}

export default createFetchClient;

// ---- serializers ----------------------------------------------------------------------------

/** Serialize primitive params to string */
export function serializePrimitiveParam(name: string, value: any, options?: { allowReserved?: boolean }): string {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "object") {
    throw new Error(
      "Deeply-nested arrays/objects aren\u2019t supported. Provide your own `querySerializer()` to handle these.",
    );
  }
  return `${name}=${options?.allowReserved === true ? value : encodeURIComponent(value)}`;
}

/** Serialize object param to string */
export function serializeObjectParam(
  name: string,
  value: any,
  options: {
    style: "simple" | "label" | "matrix" | "form" | "deepObject";
    explode: boolean;
    allowReserved?: boolean;
  },
): string {
  if (!value || typeof value !== "object") {
    return "";
  }
  const values: string[] = [];
  const joiner =
    (
      {
        simple: ",",
        label: ".",
        matrix: ";",
      } as Record<string, string>
    )[options.style] || "&";
  if (options.style !== "deepObject" && options.explode === false) {
    for (const k in value) {
      values.push(k, options.allowReserved === true ? value[k] : encodeURIComponent(value[k]));
    }
    // values are always joined by comma in explode: false (but joiner can prefix)
    const final2 = values.join(",");
    switch (options.style) {
      case "form": {
        return `${name}=${final2}`;
      }
      case "label": {
        return `.${final2}`;
      }
      case "matrix": {
        return `;${name}=${final2}`;
      }
      default: {
        return final2;
      }
    }
  }
  for (const k in value) {
    const finalName = options.style === "deepObject" ? `${name}[${k}]` : k;
    values.push(serializePrimitiveParam(finalName, value[k], options));
  }
  const final = values.join(joiner);
  return options.style === "label" || options.style === "matrix" ? `${joiner}${final}` : final;
}

/** Serialize array param to string */
export function serializeArrayParam(
  name: string,
  value: any,
  options: {
    style: "simple" | "label" | "matrix" | "form" | "spaceDelimited" | "pipeDelimited";
    explode: boolean;
    allowReserved?: boolean;
  },
): string {
  if (!Array.isArray(value)) {
    return "";
  }
  if (options.explode === false) {
    // for arrays, joiners vary with style and explode
    const joiner2 =
      ({ form: ",", spaceDelimited: "%20", pipeDelimited: "|" } as Record<string, string>)[options.style] || ",";
    const final = (options.allowReserved === true ? value : value.map((v) => encodeURIComponent(v))).join(joiner2);
    switch (options.style) {
      case "simple": {
        return final;
      }
      case "label": {
        return `.${final}`;
      }
      case "matrix": {
        return `;${name}=${final}`;
      }
      // case "spaceDelimited":
      // case "pipeDelimited":
      default: {
        return `${name}=${final}`;
      }
    }
  }
  const joiner = ({ simple: ",", label: ".", matrix: ";" } as Record<string, string>)[options.style] || "&";
  const values: string[] = [];
  for (const v of value) {
    if (options.style === "simple" || options.style === "label") {
      values.push(options.allowReserved === true ? v : encodeURIComponent(v));
    } else {
      values.push(serializePrimitiveParam(name, v, options));
    }
  }
  return options.style === "label" || options.style === "matrix"
    ? `${joiner}${values.join(joiner)}`
    : values.join(joiner);
}

/** Serialize query params to string */
export function createQuerySerializer<T = unknown>(options?: QuerySerializerOptions): (queryParams: T) => string {
  return function querySerializer(queryParams: any) {
    const search: string[] = [];
    if (queryParams && typeof queryParams === "object") {
      for (const name in queryParams) {
        const value = queryParams[name];
        if (value === undefined || value === null) {
          continue;
        }
        if (Array.isArray(value)) {
          if (value.length === 0) {
            continue;
          }
          search.push(
            serializeArrayParam(name, value, {
              style: "form",
              explode: true,
              ...options?.array,
              allowReserved: options?.allowReserved || false,
            }),
          );
          continue;
        }
        if (typeof value === "object") {
          search.push(
            serializeObjectParam(name, value, {
              style: "deepObject",
              explode: true,
              ...options?.object,
              allowReserved: options?.allowReserved || false,
            }),
          );
          continue;
        }
        search.push(serializePrimitiveParam(name, value, options));
      }
    }
    return search.join("&");
  };
}

/**
 * Handle different OpenAPI 3.x serialization styles
 * @see https://swagger.io/docs/specification/serialization/#path
 */
export function defaultPathSerializer(pathname: string, pathParams: Record<string, unknown>): string {
  let nextURL = pathname;
  for (const match of pathname.match(PATH_PARAM_RE) ?? []) {
    let name = match.substring(1, match.length - 1);
    let explode = false;
    let style: "simple" | "label" | "matrix" = "simple";
    if (name.endsWith("*")) {
      explode = true;
      name = name.substring(0, name.length - 1);
    }
    if (name.startsWith(".")) {
      style = "label";
      name = name.substring(1);
    } else if (name.startsWith(";")) {
      style = "matrix";
      name = name.substring(1);
    }
    if (!pathParams || pathParams[name] === undefined || pathParams[name] === null) {
      continue;
    }
    const value = pathParams[name];
    if (Array.isArray(value)) {
      nextURL = nextURL.replace(match, serializeArrayParam(name, value, { style, explode }));
      continue;
    }
    if (typeof value === "object") {
      nextURL = nextURL.replace(match, serializeObjectParam(name, value, { style, explode }));
      continue;
    }
    if (style === "matrix") {
      nextURL = nextURL.replace(match, `;${serializePrimitiveParam(name, value)}`);
      continue;
    }
    nextURL = nextURL.replace(
      match,
      style === "label" ? `.${encodeURIComponent(value as string)}` : encodeURIComponent(value as string),
    );
  }
  return nextURL;
}

/** Serialize body object to string */
export function defaultBodySerializer<T>(body: T, headers?: Headers | Record<string, string>): any {
  if (body instanceof FormData) {
    return body;
  }
  if (headers) {
    const contentType =
      (headers as any).get instanceof Function
        ? ((headers as Headers).get("Content-Type") ?? (headers as Headers).get("content-type"))
        : ((headers as Record<string, string>)["Content-Type"] ?? (headers as Record<string, string>)["content-type"]);
    if (contentType === "application/x-www-form-urlencoded") {
      return new URLSearchParams(body as any).toString();
    }
  }
  return JSON.stringify(body);
}

/** Construct URL string from baseUrl and handle path and query params */
export function createFinalURL(
  pathname: string,
  options: {
    baseUrl: string;
    params: { query?: Record<string, unknown>; path?: Record<string, unknown> };
    querySerializer: (query: any) => string;
    pathSerializer: PathSerializer;
  },
): string {
  let finalURL = `${options.baseUrl}${pathname}`;
  if (options.params?.path) {
    finalURL = options.pathSerializer(finalURL, options.params.path);
  }
  let search = options.querySerializer(options.params.query ?? {});
  if (search.startsWith("?")) {
    search = search.substring(1);
  }
  if (search) {
    finalURL += `?${search}`;
  }
  return finalURL;
}

/** Merge headers a and b, with b taking priority */
export function mergeHeaders(...allHeaders: (HeadersOptions | undefined)[]): Headers {
  const finalHeaders = new Headers();
  for (const h of allHeaders) {
    if (!h || typeof h !== "object") {
      continue;
    }
    const iterator = h instanceof Headers ? h.entries() : Object.entries(h);
    for (const [k, v] of iterator) {
      if (v === null) {
        finalHeaders.delete(k);
      } else if (Array.isArray(v)) {
        for (const v2 of v) {
          finalHeaders.append(k, v2 as string);
        }
      } else if (v !== undefined) {
        finalHeaders.set(k, v as string);
      }
    }
  }
  return finalHeaders;
}

/** Remove trailing slash from url */
export function removeTrailingSlash(url: string): string {
  if (url.endsWith("/")) {
    return url.substring(0, url.length - 1);
  }
  return url;
}
