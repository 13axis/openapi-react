/**
 * Differential tests: each case runs through openapi-fetch 0.17.0 and through openapi-react,
 * and both must send the same requests and return the same results.
 */
import { describe, expect, test } from "vitest";

import { both, type Replier } from "./harness.js";

const json = (body: unknown, status = 200): Replier => () => ({
  status,
  body: JSON.stringify(body),
  headers: { "Content-Type": "application/json" },
});

async function same(...args: Parameters<typeof both>) {
  const [theirs, ours] = await both(...args);
  expect(ours).toEqual(theirs);
  return theirs;
}

describe("requests", () => {
  test("query serialization", async () => {
    const run = await same({}, (c) =>
      c.GET("/pets", {
        params: {
          query: {
            limit: 10,
            tags: ["a", "b c"],
            filter: { name: "x&y", age: 2 },
            empty: [],
            nothing: null,
            missing: undefined,
            flag: false,
            "filter[id][in]": ["1", "2"],
          },
        },
      }),
    );
    expect((run.requests[0] as any).url).toContain("tags=a&tags=b%20c");
  });

  test("query serializer options, global and per request", async () => {
    const querySerializer = {
      array: { style: "pipeDelimited", explode: false },
      object: { style: "form", explode: false },
      allowReserved: true,
    };
    const query = { a: ["x", "y/z"], o: { k: "v:w" }, s: "r?s" };
    await same({ querySerializer }, (c) => c.GET("/q", { params: { query } }));
    await same({}, (c) => c.GET("/q", { params: { query }, querySerializer }));
    await same({ querySerializer: { array: { style: "spaceDelimited", explode: false } } }, (c) =>
      c.GET("/q", { params: { query }, querySerializer: { allowReserved: true } }),
    );
    await same({ querySerializer: (q: object) => `?custom=${Object.keys(q).join(",")}` }, (c) =>
      c.GET("/q", { params: { query } }),
    );
    await same({}, (c) => c.GET("/q", { params: { query }, querySerializer: () => "x=1" }));
  });

  test("path serialization", async () => {
    await same({}, (c) => c.GET("/pets/{id}", { params: { path: { id: "a/b c" } } }));
    await same({}, (c) =>
      c.GET("/m/{.label}/{;matrix}/{arr*}/{obj}/{.lobj*}/{;mobj}/{missing}", {
        params: {
          path: {
            label: "l",
            matrix: "m",
            arr: ["1", "2"],
            obj: { a: "1", b: "2" },
            lobj: { c: "3" },
            mobj: { d: "4" },
          },
        },
      }),
    );
    await same({}, (c) => c.GET("/a/{list}/{.ll}/{;ml}", { params: { path: { list: ["x", "y"], ll: ["p"], ml: ["q", "r"] } } }));
    await same({ pathSerializer: (p: string) => p.replace("{id}", "global") }, (c) =>
      c.GET("/pets/{id}", { params: { path: { id: "1" } } }),
    );
    await same({}, (c) =>
      c.GET("/pets/{id}", { params: { path: { id: "1" } }, pathSerializer: (p: string) => `${p}/per-request` }),
    );
  });

  test("headers", async () => {
    await same({ headers: { "X-Base": "1", "X-Drop": "base", "X-Num": 2 } }, (c) =>
      c.GET("/h", {
        headers: { "X-Drop": null, "X-List": ["a", "b"], "X-Undef": undefined, "X-Bool": true },
        params: { header: { "X-Param": "p", "X-Base": "overridden" } },
      }),
    );
    await same({ headers: new Headers({ A: "1" }) }, (c) => c.GET("/h", { headers: [["B", "2"]] }));
  });

  test("bodies", async () => {
    await same({}, (c) => c.POST("/pets", { body: { name: "Rex", tags: ["a"] } }));
    await same({}, (c) => c.POST("/pets", { body: "plain" }));
    await same({}, (c) => c.POST("/pets", { body: null }));
    await same({}, (c) => c.POST("/pets"));
    await same({}, (c) =>
      c.POST("/form", {
        body: { a: "1", b: "x y" },
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
      }),
    );
    await same({}, (c) => {
      const form = new FormData();
      form.set("file", "content");
      return c.POST("/upload", { body: form });
    });
    await same({ bodySerializer: (b: unknown) => `global:${JSON.stringify(b)}` }, (c) =>
      c.PUT("/pets/1", { body: { n: 1 } }),
    );
    await same({}, (c) => c.PATCH("/pets/1", { body: { n: 1 }, bodySerializer: () => "per-request" }));
  });

  test("base URLs, methods and extra init", async () => {
    await same({}, (c) => c.GET("/pets", { baseUrl: "https://other.test/api/" }));
    await same({ baseUrl: "https://api.test" }, (c) => c.GET("/pets"));
    for (const method of ["GET", "PUT", "POST", "DELETE", "OPTIONS", "PATCH"]) {
      await same({}, (c) => c[method]("/m"));
    }
    await same({}, (c) => c.request("patch", "/m", { body: { a: 1 } }));
    await same({ cache: "no-store", redirect: "manual" }, (c) => c.GET("/i", { custom: "kept", cache: "reload" }));
    await same({ requestInitExt: { dispatcher: "d" } }, (c) => c.GET("/ext"));
  });

  test("custom Request classes", async () => {
    class Tagged extends Request {
      tagged = true;
    }
    await same({ Request: Tagged }, async (c, log) => {
      log.push("tagged");
      return c.GET("/r", {
        middleware: [{ onRequest: ({ request }: any) => void log.push(request.tagged) }],
      });
    });
    await same({}, (c, log) =>
      c.GET("/r", {
        Request: Tagged,
        middleware: [{ onRequest: ({ request }: any) => void log.push(request instanceof Tagged) }],
      }),
    );
  });
});

describe("middleware", () => {
  const observe = (log: unknown[], name: string) => ({
    onRequest({ request, schemaPath, params, options, id }: any) {
      log.push([name, "request", request.url, schemaPath, params, Object.keys(options).sort(), typeof id, id.length]);
    },
    onResponse({ response, schemaPath }: any) {
      log.push([name, "response", response.status, schemaPath]);
    },
  });

  test("order and parameters", async () => {
    const run = await same({}, async (c, log) => {
      c.use(observe(log, "a"), undefined, observe(log, "b"));
      return c.GET("/pets/{id}", {
        params: { path: { id: "1" }, query: { q: 1 } },
        middleware: [observe(log, "per-request")],
      });
    });
    expect(run.log.map((entry: any) => `${entry[0]}:${entry[1]}`)).toEqual([
      "a:request",
      "b:request",
      "per-request:request",
      "per-request:response",
      "b:response",
      "a:response",
    ]);
  });

  test("rewriting the request and the response", async () => {
    await same({}, async (c) => {
      c.use({
        onRequest({ request }: any) {
          request.headers.set("Accept-Language", "fr");
          return request;
        },
      });
      c.use({
        onRequest({ request }: any) {
          return new Request(`${request.url}?rewritten`, request);
        },
      });
      c.use({
        onResponse({ response }: any) {
          return new Response(JSON.stringify({ wrapped: response.status }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        },
      });
      return c.GET("/m");
    });
  });

  test("short-circuiting with a Response", async () => {
    await same({}, async (c, log) => {
      c.use({ onRequest: () => new Response(JSON.stringify({ cached: true }), { status: 200 }) });
      c.use({ onRequest: () => void log.push("not reached") });
      return c.GET("/m");
    });
  });

  test("bad return values throw", async () => {
    await same({}, async (c) => {
      c.use({ onRequest: () => ({}) });
      return c.GET("/m");
    });
    await same({}, async (c) => {
      c.use({ onResponse: () => ({}) });
      return c.GET("/m");
    });
    await same({}, async (c) => c.use({}));
    await same({}, async (c) => c.use("nope"));
  });

  test("network errors", async () => {
    const fail: Replier = () => {
      throw new TypeError("network down");
    };
    await same({}, (c) => c.GET("/m"), fail);
    await same(
      {},
      async (c, log) => {
        c.use({ onError: ({ error }: any) => void log.push(["first", String(error)]) });
        c.use({ onError: ({ error }: any) => new Error(`wrapped: ${error.message}`) });
        return c.GET("/m");
      },
      fail,
    );
    await same(
      {},
      async (c) => {
        c.use({ onError: () => new Response(JSON.stringify({ recovered: true }), { status: 200 }) });
        return c.GET("/m");
      },
      fail,
    );
    await same(
      {},
      async (c) => {
        c.use({ onError: () => "bad" });
        return c.GET("/m");
      },
      fail,
    );
  });

  test("eject", async () => {
    await same({}, async (c, log) => {
      const m = { onRequest: () => void log.push("ran") };
      c.use(m);
      c.eject(m, { onRequest() {} });
      return c.GET("/m");
    });
  });
});

describe("responses", () => {
  test("JSON data and errors", async () => {
    // Absolute checks too, so a harness that broke both sides alike cannot pass.
    const ok = await same({}, (c) => c.GET("/m"), json({ a: 1 }));
    expect(ok.thrown).toBeUndefined();
    expect(ok.result).toMatchObject({ keys: ["data", "response"], data: { a: 1 }, status: 200 });
    expect(ok.requests).toMatchObject([{ method: "GET", url: "https://api.test/v1/m" }]);
    const failed = await same({}, (c) => c.GET("/m"), json({ message: "nope" }, 404));
    expect(failed.result).toMatchObject({ keys: ["error", "response"], error: { message: "nope" }, status: 404 });
    await same({}, (c) => c.GET("/m"), () => ({ status: 500, body: "plain failure" }));
    await same({}, (c) => c.GET("/m"), () => ({ status: 400, body: "" }));
  });

  test("empty bodies", async () => {
    await same({}, (c) => c.DELETE("/m"), () => ({ status: 204 }));
    await same({}, (c) => c.GET("/m"), () => ({ status: 200, body: "" }));
    await same({}, (c) => c.GET("/m"), () => ({ status: 200, body: "", headers: { "Content-Length": "0" } }));
    await same({}, (c) => c.GET("/m"), () => ({ status: 404, body: "", headers: { "Content-Length": "0" } }));
    await same(
      {},
      (c) => c.GET("/m"),
      () => ({ status: 200, body: "{}", headers: { "Content-Length": "0", "Transfer-Encoding": "chunked" } }),
    );
    await same({}, (c) => c.HEAD("/m"), () => ({ status: 200 }));
    await same({}, (c) => c.HEAD("/m"), () => ({ status: 404 }));
  });

  test("parseAs", async () => {
    const reply: Replier = () => ({ status: 200, body: "hello", headers: { "Content-Type": "text/plain" } });
    for (const parseAs of ["text", "blob", "arrayBuffer", "stream"]) {
      await same({}, (c) => c.GET("/m", { parseAs }), reply);
    }
    await same({}, (c) => c.GET("/m", { parseAs: "json" }), () => ({ body: "not json", headers: { "Content-Length": "8" } }));
    await same({}, (c) => c.GET("/m"), () => ({ body: "not json" }));
  });
});
