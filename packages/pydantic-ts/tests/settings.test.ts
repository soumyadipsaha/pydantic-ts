import { describe, it, expect, beforeEach, afterEach } from "vitest";
import p from "../src/index.js";

const AppSettings = p.settings({
  database_url: p.string().env("DATABASE_URL"),
  port: p.int().default(8080).env("PORT").coerce(),
  debug: p.bool().default(false).env("DEBUG").coerce(),
});

describe("settings — from_env", () => {
  it("reads env vars and coerces types", () => {
    const config = AppSettings.from_env({
      DATABASE_URL: "postgres://localhost/test",
      PORT: "3000",
      DEBUG: "true",
    });
    expect(config.database_url).toBe("postgres://localhost/test");
    expect(config.port).toBe(3000);
    expect(config.debug).toBe(true);
  });

  it("applies defaults when env vars are absent", () => {
    const config = AppSettings.from_env({ DATABASE_URL: "postgres://localhost/test" });
    expect(config.port).toBe(8080);
    expect(config.debug).toBe(false);
  });

  it("throws when required env var is missing", () => {
    expect(() => AppSettings.from_env({})).toThrow();
  });
});
