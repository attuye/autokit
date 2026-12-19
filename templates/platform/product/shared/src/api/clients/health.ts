import type { HttpClient } from "@scope/qa-api-client";

// An example client: one class per group of endpoints (orders, users...), each method one request.
// Change the path to __product__'s health or status endpoint, or delete this client.
export class HealthClient {
  static readonly service = "default"; // which backend in the services map; "default" for one backend

  constructor(private readonly http: HttpClient) {}

  /** The status code of GET /health, so a test can check the API is up. */
  async status(): Promise<number> {
    return (await this.http.raw("get", "/health")).status;
  }
}
