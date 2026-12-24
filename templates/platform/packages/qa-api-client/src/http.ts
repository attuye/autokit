import { z } from "zod";
import { ApiError, ContractError, type ResponseDetails } from "./errors";

export type HttpMethod = "get" | "post" | "put" | "patch" | "delete";
export type QueryValue = string | number | boolean | undefined;

export interface RequestOptions {
  token?: string;
  body?: unknown;
  query?: Record<string, QueryValue>;
  headers?: Record<string, string>;
}

export interface RawResponse {
  status: number;
  body: unknown;
  headers: Record<string, string>;
  details: ResponseDetails;
}

export interface ExpectOptions<S extends z.ZodType> extends RequestOptions {
  expectedStatus: readonly number[];
  schema: S;
  schemaName: string;
}

export interface TypedResponse<T> {
  status: number;
  headers: Record<string, string>;
  data: T;
}

// Builds a path with every inserted value URL-encoded: urlPath`/orders/${id}` → "/orders/a%2Fb" for id "a/b"
export function urlPath(strings: TemplateStringsArray, ...values: (string | number)[]): string {
  return strings.reduce((out, s, i) => out + s + (i < values.length ? encodeURIComponent(String(values[i])) : ""), "");
}

// "fetch failed" says nothing; the cause says ECONNREFUSED, ENOTFOUND, a timeout...
function describeNetworkError(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if (error.name === "TimeoutError") return "timed out";
  const cause = (error as { cause?: unknown }).cause;
  if (cause instanceof AggregateError && cause.errors.length) return cause.errors.map(describeNetworkError).join("; ");
  if (cause instanceof Error) return describeNetworkError(cause);
  const code = (error as NodeJS.ErrnoException).code;
  return code && !error.message.includes(code) ? `${code}: ${error.message}` : error.message;
}

async function readBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return undefined;
  if (!(res.headers.get("content-type") ?? "").includes("json")) return text;
  try {
    return JSON.parse(text);
  } catch {
    return text; // claims JSON but isn't: keep the text so the error shows it
  }
}

export class HttpClient {
  constructor(
    readonly baseUrl: string,
    private readonly timeoutMs: number,
  ) {}

  // Sends a request and returns whatever came back. Throws only when there is no response at all.
  async raw(method: HttpMethod, path: string, options: RequestOptions = {}): Promise<RawResponse> {
    const url = new URL(this.baseUrl + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.append(key, String(value));
    }

    const headers: Record<string, string> = { accept: "application/json", ...options.headers };
    if (options.token) headers.authorization = `Bearer ${options.token}`;
    if (options.body !== undefined) headers["content-type"] ??= "application/json";

    let res: Response;
    try {
      res = await fetch(url, {
        method: method.toUpperCase(),
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      const reason = describeNetworkError(error);
      throw new Error(
        `${method.toUpperCase()} ${url} failed before a response: ${reason}${reason === "timed out" ? ` after ${this.timeoutMs} ms` : ""}. Is the API running?`,
        { cause: error },
      );
    }

    const body = await readBody(res);
    return {
      status: res.status,
      body,
      headers: Object.fromEntries(res.headers),
      details: { method: method.toUpperCase(), url: url.toString(), status: res.status, body },
    };
  }

  // Sends a request and checks the status and the body's shape; returns the typed body.
  async expect<S extends z.ZodType>(
    method: HttpMethod,
    path: string,
    options: ExpectOptions<S>,
  ): Promise<TypedResponse<z.output<S>>> {
    const res = await this.raw(method, path, options);
    if (!options.expectedStatus.includes(res.status)) throw new ApiError(res.details, options.expectedStatus);

    const parsed = options.schema.safeParse(res.body);
    if (!parsed.success) throw new ContractError(res.details, options.schemaName, parsed.error);
    return { status: res.status, headers: res.headers, data: parsed.data };
  }
}
