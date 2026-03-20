// ---------------------------------------------------------------------------
// p.settings() — environment-aware model schema.
// Fields can call .env("VAR_NAME") to bind to an env var, and .coerce() to
// automatically convert string env values to the field's type.
// ---------------------------------------------------------------------------

import * as fs from "node:fs";
import * as path from "node:path";
import { type BaseSchema } from "./core/types.js";
import { model, PModelSchema, ParsedModel } from "./model.js";

// ---------------------------------------------------------------------------
// SettingsConfig
// ---------------------------------------------------------------------------

export type SettingsConfig = {
  /** Whether env var lookups are case-sensitive (default: false → uppercase) */
  case_sensitive?: boolean;
  /** Prefix to prepend to all env var names (e.g., "APP_") */
  env_prefix?: string;
  /** Delimiter for nested fields (e.g., "__" → APP__DB__HOST → { db: { host } }) */
  env_nested_delimiter?: string;
};

// ---------------------------------------------------------------------------
// PSettingsSchema wraps PModelSchema and adds from_env / from_dotenv
// ---------------------------------------------------------------------------

export class PSettingsSchema<T extends Record<string, unknown>> {
  readonly _inner: PModelSchema<T>;
  readonly _config: SettingsConfig;

  constructor(inner: PModelSchema<T>, config: SettingsConfig = {}) {
    this._inner = inner;
    this._config = config;
  }

  /** Validate from process.env */
  from_env(extra: Record<string, string> = {}): ParsedModel<T> {
    const env = { ...process.env, ...extra } as Record<string, string>;
    return this._resolveAndParse(env);
  }

  /** Validate from a .env file (defaults to ".env" in cwd) */
  from_dotenv(filePath: string = ".env"): ParsedModel<T> {
    const resolved = path.resolve(filePath);
    let envVars: Record<string, string> = {};
    if (fs.existsSync(resolved)) {
      envVars = parseDotenv(fs.readFileSync(resolved, "utf-8"));
    }
    return this.from_env(envVars);
  }

  /** Parse an arbitrary object (useful in tests) */
  parse(input: unknown): ParsedModel<T> {
    return this._inner.parse(input);
  }

  // Resolve field aliases (env var names) against the source, then parse
  _resolveAndParse(source: Record<string, string>): ParsedModel<T> {
    const { case_sensitive = false, env_prefix = "", env_nested_delimiter } = this._config;

    // Normalize source keys if case-insensitive
    const normalizedSource: Record<string, string> = {};
    for (const [k, v] of Object.entries(source)) {
      const key = case_sensitive ? k : k.toUpperCase();
      normalizedSource[key] = v;
    }

    // Handle nested delimiter: flatten env vars like APP__DB__HOST into nested structure
    let nestedData: Record<string, unknown> = {};
    if (env_nested_delimiter) {
      for (const [k, v] of Object.entries(normalizedSource)) {
        const prefixUpper = env_prefix.toUpperCase();
        if (env_prefix && !k.startsWith(prefixUpper)) continue;
        const withoutPrefix = env_prefix ? k.slice(prefixUpper.length) : k;
        const parts = withoutPrefix.split(env_nested_delimiter.toUpperCase());
        let current = nestedData;
        for (let i = 0; i < parts.length - 1; i++) {
          const part = (parts[i] ?? "").toLowerCase();
          if (!(part in current) || typeof current[part] !== "object") {
            current[part] = {};
          }
          current = current[part] as Record<string, unknown>;
        }
        const lastPart = (parts[parts.length - 1] ?? "").toLowerCase();
        current[lastPart] = v;
      }
    }

    const data: Record<string, unknown> = {};
    for (const [fieldName, fieldNode] of Object.entries(this._inner.fields)) {
      const baseEnvKey = fieldNode.env ?? fieldName.toUpperCase();
      const envKey = case_sensitive
        ? `${env_prefix}${baseEnvKey}`
        : `${env_prefix.toUpperCase()}${baseEnvKey.toUpperCase()}`;

      if (envKey in normalizedSource) {
        data[fieldName] = normalizedSource[envKey];
      } else if (fieldNode.alias) {
        const aliasKey = case_sensitive ? fieldNode.alias : fieldNode.alias.toUpperCase();
        const aliasKeyWithPrefix = case_sensitive
          ? `${env_prefix}${aliasKey}`
          : `${env_prefix.toUpperCase()}${aliasKey.toUpperCase()}`;
        if (aliasKeyWithPrefix in normalizedSource) {
          data[fieldName] = normalizedSource[aliasKeyWithPrefix];
        }
      }

      // Check nested data
      if (!(fieldName in data) && env_nested_delimiter && fieldName.toLowerCase() in nestedData) {
        data[fieldName] = nestedData[fieldName.toLowerCase()];
      }
    }
    return this._inner.parse(data);
  }

  /** Expose the underlying model schema */
  get schema(): PModelSchema<T> {
    return this._inner;
  }
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

export function settings<S extends Record<string, BaseSchema<unknown>>>(
  shape: S,
  config: SettingsConfig = {},
): PSettingsSchema<{ [K in keyof S]: S[K]["_output"] }> {
  const inner = model(shape) as PModelSchema<{ [K in keyof S]: S[K]["_output"] }>;
  return new PSettingsSchema(inner, config);
}

// ---------------------------------------------------------------------------
// Minimal .env file parser (no external dep)
// ---------------------------------------------------------------------------

function parseDotenv(content: string): Record<string, string> {
  const result: Record<string, string> = {};
  for (const line of content.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    // Strip surrounding quotes
    if ((value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    result[key] = value;
  }
  return result;
}
