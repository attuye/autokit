import type { Services } from "@scope/qa-config";
import { HttpClient } from "./http";

// One HttpClient per service in the product's services map. A product with one backend has only
// "default"; clients for a named service fall back to it, so the same code works for both layouts.
export class ServiceRegistry {
  private readonly clients = new Map<string, HttpClient>();

  constructor(
    private readonly services: Services,
    private readonly timeoutMs: number,
  ) {}

  http(service = "default"): HttpClient {
    const name = this.services[service] ? service : "default";
    const config = this.services[name];
    if (!config) {
      const known = Object.keys(this.services).join(", ") || "(none)";
      throw new Error(`No "${service}" service and no "default" service. Configured: ${known}`);
    }
    let client = this.clients.get(name);
    if (!client) {
      client = new HttpClient(config.baseUrl, this.timeoutMs);
      this.clients.set(name, client);
    }
    return client;
  }
}
