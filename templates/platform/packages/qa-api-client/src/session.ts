import type { HttpClient } from "./http";

export interface Credentials {
  email: string;
  password: string;
}

// One logged-in user. A product extends it and says how to log in; the token is fetched once,
// reused, and never fetched twice at the same time (parallel requests share one login).
export abstract class BaseSession<C extends object = Credentials> {
  private token?: string;
  private pendingLogin?: Promise<string>;

  constructor(
    protected readonly http: HttpClient,
    readonly credentials: C,
  ) {}

  /** Calls the product's login endpoint and returns the access token. */
  protected abstract login(): Promise<string>;

  async getToken(): Promise<string> {
    if (this.token) return this.token;
    this.pendingLogin ??= this.login();
    try {
      this.token = await this.pendingLogin;
      return this.token;
    } finally {
      this.pendingLogin = undefined;
    }
  }

  /** Forget the token, e.g. after a logout test; the next request logs in again. */
  clearToken(): void {
    this.token = undefined;
  }
}
