export const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options"] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

// Raw JSON Schema object from the spec; kept loose on purpose
export type Schema = Record<string, any>;

export interface ApiParam {
  name: string;
  in: "path" | "query" | "header" | "cookie";
  required: boolean;
  schema?: Schema;
}

export interface ApiResponse {
  status: string; // "200", "404", "default"
  description?: string;
  schema?: Schema;
}

export interface ApiOperation {
  id: string;     // valid TS identifier, unique
  method: HttpMethod;
  path: string;   // e.g. /pet/{petId}
  tag: string;    // first tag, or "default"
  summary?: string;
  params: ApiParam[];
  requestBody?: { required: boolean; contentType: string; schema?: Schema };
  responses: ApiResponse[];
  secured: boolean;
}

export interface ApiSpec {
  title: string;
  version: string;
  baseUrl: string;
  operations: ApiOperation[];
}