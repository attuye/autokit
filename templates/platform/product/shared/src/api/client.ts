import {
  type Credentials,
  type HttpMethod,
  type RawResponse,
  type RequestOptions,
  ServiceRegistry,
} from "@scope/qa-api-client";
import { load__Product__Config } from "../config";
import { HealthClient } from "./clients/health";
import { __Product__Session } from "./session";

// __product__'s API in one object: tests use api.health, api.orders... Add a line for each new client.
export class __Product__Api {
  readonly health: HealthClient;
  private readonly sessions = new Map<string, __Product__Session>();

  constructor(private readonly services: ServiceRegistry) {
    this.health = new HealthClient(services.http(HealthClient.service));
  }

  /**
   * A logged-in user. The same credentials give the same session, so a worker logs each user in once.
   * Pass its token to requests that need one: { token: await session.getToken() }.
   */
  session(credentials: Credentials): __Product__Session {
    const key = credentials.email.trim().toLowerCase();
    const existing = this.sessions.get(key);
    if (existing?.credentials.password === credentials.password) return existing;
    const session = new __Product__Session(this.services.http(), credentials);
    this.sessions.set(key, session);
    return session;
  }

  /** Any request, with no status or contract check: for negative tests, with expect(res).toHaveStatus(400). */
  raw(method: HttpMethod, path: string, options?: RequestOptions): Promise<RawResponse> {
    return this.services.http().raw(method, path, options);
  }
}

export function create__Product__Api(): __Product__Api {
  const config = load__Product__Config();
  return new __Product__Api(new ServiceRegistry(config.services, config.httpTimeoutMs));
}
