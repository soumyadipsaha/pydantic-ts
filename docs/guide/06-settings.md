# Settings

`p.settings()` creates an environment-aware configuration schema. It works identically to `p.model()` but adds two extra methods — `from_env()` and `from_dotenv()` — that read field values from `process.env` or a `.env` file, applying type coercion automatically.

---

## Basic Definition

```typescript
import p from 'pydantic-ts';

const AppConfig = p.settings({
  DATABASE_URL: p.string().nonempty(),
  PORT:         p.int().ge(1).le(65535).coerce(),
  DEBUG:        p.bool().coerce().default(false),
  API_KEY:      p.string().nonempty(),
  LOG_LEVEL:    p.string().default('info'),
});

type AppConfig = p.infer<typeof AppConfig>;
// {
//   DATABASE_URL: string;
//   PORT:         number;
//   DEBUG:        boolean;
//   API_KEY:      string;
//   LOG_LEVEL:    string;
// }
```

---

## `.env(varName)` — Custom Environment Variable Name

By default, `from_env()` maps each field to an environment variable with the same name. Use `.env('VAR_NAME')` to bind a field to a differently-named variable:

```typescript
const Config = p.settings({
  // Reads from process.env.DATABASE_URL
  databaseUrl: p.string().env('DATABASE_URL'),

  // Reads from process.env.APP_PORT
  port: p.int().coerce().env('APP_PORT').default(3000),

  // Reads from process.env.ENABLE_DEBUG
  debug: p.bool().coerce().env('ENABLE_DEBUG').default(false),
});
```

Without `.env()`, the lookup key defaults to the field name uppercased: field `port` → env var `PORT`.

---

## `.coerce()` — Type Coercion from Strings

All environment variables are strings. `.coerce()` tells the parser to convert the string value to the field's declared type before validation:

| Field type | `.coerce()` conversion |
|---|---|
| `p.int()` | `parseInt(value, 10)` |
| `p.float()` | `parseFloat(value)` |
| `p.bool()` | `"true"` or `"1"` → `true`; anything else → `false` |
| `p.string()` | no-op (already a string) |

Without `.coerce()`, a string `"3000"` would fail `p.int()` validation because `typeof "3000" !== 'number'`.

```typescript
const Config = p.settings({
  PORT:     p.int().ge(1).le(65535).coerce(),   // '3000' → 3000
  WORKERS:  p.int().positive().coerce(),         // '4'    → 4
  VERBOSE:  p.bool().coerce().default(false),    // 'true' → true
  TIMEOUT:  p.float().positive().coerce(),       // '30.5' → 30.5
});
```

---

## `from_env()` — Load from `process.env`

Reads from `process.env` and applies the field-to-env-var mapping:

```typescript
// Assuming environment has: DATABASE_URL=postgres://... PORT=3000 API_KEY=abc123
const config = AppConfig.from_env();

console.log(config.PORT);  // 3000 (number, not string)
```

You can also pass an extra object to supplement or override:

```typescript
const config = AppConfig.from_env({
  // Override one value (useful in tests)
  PORT: '9999',
});
```

---

## `from_dotenv()` — Load from a `.env` File

Reads a `.env` file (defaults to `.env` in the current working directory), parses it, then merges it with `process.env` before applying the field mapping:

```typescript
// Reads ./.env by default
const config = AppConfig.from_dotenv();

// Or specify a path
const config = AppConfig.from_dotenv('/etc/myapp/.env.production');
```

`.env` file format:

```env
# Comments are ignored
DATABASE_URL=postgres://user:pass@localhost:5432/mydb
PORT=3000
DEBUG=false
API_KEY=my-secret-key
LOG_LEVEL=warn

# Quoted values have their quotes stripped
DESCRIPTION="A multi-word value"
ANOTHER='also fine'
```

If the file does not exist, `from_dotenv()` falls back gracefully to `process.env` (no error is thrown).

---

## Full Example

### `.env` file

```env
DATABASE_URL=postgres://user:pass@localhost:5432/appdb
PORT=4000
DEBUG=true
API_KEY=super-secret
REDIS_URL=redis://localhost:6379
MAX_CONNECTIONS=10
```

### Config definition (`config.ts`)

```typescript
import p from 'pydantic-ts';

export const Config = p.settings({
  // Database
  databaseUrl:    p.string().env('DATABASE_URL').nonempty(),
  redisUrl:       p.string().env('REDIS_URL').nullable().default(null),
  maxConnections: p.int().env('MAX_CONNECTIONS').positive().coerce().default(5),

  // Server
  port:    p.int().env('PORT').ge(1).le(65535).coerce().default(3000),
  debug:   p.bool().env('DEBUG').coerce().default(false),

  // Auth
  apiKey:  p.string().env('API_KEY').nonempty(),
  jwtSecret: p.string().env('JWT_SECRET').min_length(32).default('change-me-in-production'),

  // Logging
  logLevel: p.string().env('LOG_LEVEL').default('info'),
});

export type Config = p.infer<typeof Config>;
```

### Entry point (`main.ts`)

```typescript
import { Config } from './config.js';
import { ValidationError } from 'pydantic-ts';

let config: ReturnType<typeof Config.from_dotenv>;

try {
  config = Config.from_dotenv();
} catch (err) {
  if (err instanceof ValidationError) {
    console.error('Invalid configuration:');
    for (const e of err.errors()) {
      console.error(`  ${e.loc.join('.')}: ${e.msg}`);
    }
    process.exit(1);
  }
  throw err;
}

console.log(`Starting server on port ${config.port}`);
console.log(`Debug mode: ${config.debug}`);
```

---

## Testing with `parse()`

`PSettingsSchema` also exposes a plain `.parse(object)` method that bypasses env-var resolution. Use it in tests to supply config values directly:

```typescript
// In tests — no process.env or .env file needed
const config = Config.parse({
  databaseUrl:    'postgres://localhost:5432/testdb',
  port:           3000,
  debug:          true,
  apiKey:         'test-key',
  jwtSecret:      'test-secret-that-is-at-least-32-chars-long',
  maxConnections: 5,
});
```

---

## Accessing the Underlying Model Schema

`PSettingsSchema` wraps a `PModelSchema`. Access it via `.schema` for things like JSON Schema generation:

```typescript
Config.schema.json_schema();
// Full JSON Schema for the configuration shape
```
