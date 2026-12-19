/** An openapi-typescript-style `paths` map, as openapi-typescript 7 prints it, for the tests. */

export interface Pet {
  id: string;
  name: string;
  tags?: string[];
}

type NoHeaders = { [name: string]: unknown };

export interface paths {
  "/pets": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: {
        query?: { limit?: number; cursor?: number; tags?: string[]; filter?: { name?: string } };
        header?: never;
        path?: never;
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: { headers: NoHeaders; content: { "application/json": { items: Pet[]; next: number | null } } };
      };
    };
    put?: never;
    post: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: {
        content: { "application/json": Omit<Pet, "id">; "multipart/form-data": { file?: string } };
      };
      responses: {
        201: { headers: NoHeaders; content: { "application/json": Pet } };
        422: { headers: NoHeaders; content: { "application/json": { message: string; fields: string[] } } };
      };
    };
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
  "/pets/{id}": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: {
        query?: { expand?: boolean };
        header?: never;
        path: { id: string };
        cookie?: never;
      };
      requestBody?: never;
      responses: {
        200: { headers: NoHeaders; content: { "application/json": Pet } };
        404: { headers: NoHeaders; content: { "application/json": { message: string } } };
      };
    };
    put: {
      parameters: { query?: never; header: { "x-version": string }; path: { id: string }; cookie?: never };
      requestBody: { content: { "application/json": Omit<Pet, "id"> } };
      responses: {
        204: { headers: NoHeaders; content?: never };
        default: { headers: NoHeaders; content: { "text/plain": string } };
      };
    };
    post?: never;
    delete: {
      parameters: { query?: never; header?: never; path: { id: string }; cookie?: never };
      requestBody?: never;
      responses: { 204: { headers: NoHeaders; content?: never } };
    };
    options?: never;
    head: {
      parameters: { query?: never; header?: never; path: { id: string }; cookie?: never };
      requestBody?: never;
      responses: { 200: { headers: NoHeaders; content?: never } };
    };
    patch?: never;
    trace?: never;
  };
  "/health": {
    parameters: { query?: never; header?: never; path?: never; cookie?: never };
    get: {
      parameters: { query?: never; header?: never; path?: never; cookie?: never };
      requestBody?: never;
      responses: { 200: { headers: NoHeaders; content: { "text/plain": string } } };
    };
    put?: never;
    post?: never;
    delete?: never;
    options?: never;
    head?: never;
    patch?: never;
    trace?: never;
  };
}

/** A hand-written map merged over `paths`, as the apps do. */
export interface ExtraPaths {
  "/pets/{id}": {
    get: {
      parameters: { path: { id: string } };
      responses: { 200: { content: { "application/json": Pet & { owner: string } } } };
    };
  };
  "/extra": {
    post: {
      requestBody: { content: { "application/json": { n: number } } };
      responses: { 200: { content: { "application/json": { ok: true } } } };
    };
  };
}
