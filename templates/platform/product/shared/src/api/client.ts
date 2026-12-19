import { ServiceRegistry, type Credentials } from "@scope/qa-api-client";
import { load__Product__Config } from "../config";
import { HealthClient } from "./clients/health";
import { __Product__Session } from "./session";

// __product__'s API in one object: tests use api.health, api.orders... Add a line for each new client.
export class __Product__Api {
  readonly health: HealthClient;

  constructor(private readonly services: ServiceRegistry) {
    this.health = new HealthClient(services.http(HealthClient.service));
  }

  /** A logged-in user. Pass its token to requests that need one: { token: await session.getToken() }. */
  session(credentials: Credentials): __Product__Session {
    return new __Product__Session(this.services.http(), credentials);
  }
}

export function create__Product__Api(): __Product__Api {
  const config = load__Product__Config();
  return new __Product__Api(new ServiceRegistry(config.services, config.httpTimeoutMs));
}
