import { BaseSession } from "@scope/qa-api-client";

// A logged-in __product__ user. BaseSession logs in once and reuses the token; this class only says how.
export class __Product__Session extends BaseSession {
  protected async login(): Promise<string> {
    // Write __product__'s login call here and return the access token, for example:
    //
    //   const res = await this.http.expect("post", "/auth/login", {
    //     body: this.credentials,
    //     expectedStatus: [200],
    //     schema: z.object({ accessToken: z.string() }),
    //     schemaName: "LoginResponse",
    //   });
    //   return res.data.accessToken;
    throw new Error(
      "__Product__Session.login() is not written yet: see products/__product__/shared/src/api/session.ts",
    );
  }
}
