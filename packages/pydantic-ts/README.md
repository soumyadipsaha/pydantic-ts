# pydantic-ts

**Schema-first validation, serialization, and settings for TypeScript — inspired by Pydantic.**

Define your data shapes once. Get runtime validation, typed outputs, JSON Schema generation, and environment-variable-based settings — all with zero dependencies.

```typescript
import p from 'pydantic-ts';

const User = p.model({
  email:    p.string().email(),
  age:      p.int().ge(0).le(150),
  name:     p.string().min_length(1),
  role:     p.literal('admin').default('user'),
  website:  p.string().url().nullable().default(null),
});

type User = p.infer<typeof User>;
// { email: string; age: number; name: string; role: 'admin'; website: string | null }

const user = User.parse({
  email: 'alice@example.com',
  age:   28,
  name:  'Alice',
});

console.log(user.email);           // 'alice@example.com'
console.log(user.dump());          // plain object, ready to serialize
console.log(user.dump_json());     // JSON string
console.log(User.json_schema());   // Draft 2020-12 JSON Schema
```

---

## Installation

```bash
npm install pydantic-ts
# or
pnpm add pydantic-ts
# or
yarn add pydantic-ts
```

Requires **TypeScript 5.0+** and **Node.js 18+** (or any runtime with ESM support).

---

## Quick Start

### 1. Define a model

```typescript
import p, { ValidationError } from 'pydantic-ts';

const CreateUserInput = p.model({
  name:     p.string().min_length(1).max_length(100),
  email:    p.string().email(),
  age:      p.int().ge(0).le(150),
  bio:      p.string().optional().default(null),
  tags:     p.array(p.string()).default_factory(() => []),
});
```

### 2. Parse and validate

```typescript
const user = CreateUserInput.parse({
  name:  'Alice',
  email: 'alice@example.com',
  age:   28,
});

console.log(user.name);  // 'Alice'
console.log(user.tags);  // []   (default applied)
```

### 3. Handle validation errors

```typescript
const result = CreateUserInput.safe_parse({ email: 'bad', age: -1 });

if (!result.success) {
  console.log(result.error.errors());
  // [
  //   { type: 'missing',       loc: ['name'],  msg: 'Field required', ... },
  //   { type: 'string_pattern_mismatch', loc: ['email'], msg: '...', ... },
  //   { type: 'greater_than_equal', loc: ['age'], msg: 'Value must be >= 0', ... },
  // ]
}
```

### 4. Add validators and serializers

```typescript
const UserSchema = p.model({
  email:    p.string().email().validate((v, ctx) => {
    // normalize to lowercase
    return v.toLowerCase();
  }),
  password: p.string().min_length(8),
})
.serialize('password', () => undefined);  // never expose password in dump()
```

### 5. Dump and copy

```typescript
const user = UserSchema.parse({ email: 'ALICE@EXAMPLE.COM', password: 'secret123' });

user.dump();
// { email: 'alice@example.com', password: undefined }

user.dump({ exclude_unset: true });
// Only fields that were explicitly provided

user.copy({ email: 'bob@example.com' });
// New ParsedModel with email updated and re-validated
```

### 6. Generate JSON Schema

```typescript
const schema = CreateUserInput.json_schema();
// {
//   "$schema": "https://json-schema.org/draft/2020-12/schema",
//   "type": "object",
//   "properties": { ... },
//   "required": ["name", "email", "age"]
// }
```

### 7. Type-safe inference

```typescript
type CreateUserInput = p.infer<typeof CreateUserInput>;
// Resolved to a plain TypeScript type — no wrappers, no ParsedModel

function createUser(input: CreateUserInput) { ... }
```

---

## Features

| Feature | Description |
|---|---|
| **Primitive types** | `string`, `int`, `float`, `bool`, `datetime`, `any`, `literal` |
| **String constraints** | `.email()`, `.url()`, `.pattern()`, `.min_length()`, `.max_length()`, `.nonempty()` |
| **Numeric constraints** | `.ge()`, `.le()`, `.gt()`, `.lt()`, `.positive()`, `.nonnegative()`, `.multiple_of()` |
| **Composite types** | `array`, `dict`, `union`, `discriminated_union` |
| **Nullable / optional** | `.nullable()` / `.optional()` — both produce `T | null` |
| **Default values** | `.default(value)` and `.default_factory(() => value)` |
| **Field metadata** | `.describe()`, `.examples()`, `.alias()` |
| **Field validators** | `.validate(fn)` — transform or reject a field value |
| **Model validators** | `.validate(fn)` on model — cross-field validation after all fields pass |
| **Field serializers** | `.serialize(fn)` — control what gets emitted in `.dump()` |
| **Model serializers** | `.serialize_model(fn)` — control the entire dump output |
| **Safe parse** | `.safe_parse()` — returns `{ success, data }` or `{ success, error }` |
| **Partial updates** | `.copy(updates)` — immutable model copy with updated fields |
| **Model composition** | `.extend()`, `.pick()`, `.omit()`, `.partial()` |
| **Nested models** | Models can be used as field types directly |
| **TypeAdapter** | `p.adapter(schema)` — validate any non-model schema type |
| **JSON Schema** | `.json_schema()` — Draft 2020-12, with `$defs`, `$ref`, discriminators |
| **Settings** | `p.settings()` — read from `process.env` or `.env` files with coercion |
| **fields_set** | Track which fields were explicitly provided vs defaulted |
| **Zero dependencies** | No runtime dependencies — just TypeScript |

---

## Documentation

| Guide | Description |
|---|---|
| [Getting Started](../../docs/guide/01-getting-started.md) | Installation, first model, errors, type inference |
| [Field Types](../../docs/guide/02-field-types.md) | All types and their constraints |
| [Validators & Serializers](../../docs/guide/03-validators-serializers.md) | Field/model validators and serializers |
| [Model Methods](../../docs/guide/04-model-methods.md) | dump, copy, extend, pick, omit, partial |
| [JSON Schema](../../docs/guide/05-json-schema.md) | Generating Draft 2020-12 schemas |
| [Settings](../../docs/guide/06-settings.md) | Environment variable configuration |
| [API Reference](../../docs/api-reference.md) | Complete API with signatures |

### Integrations

| Integration | Description |
|---|---|
| [tRPC](../../docs/integrations/trpc.md) | Input/output schemas for tRPC procedures |
| [Hono](../../docs/integrations/hono.md) | Request validation and response serialization |
| [Drizzle ORM](../../docs/integrations/drizzle.md) | Validate before insert, serialize after select |
| [Prisma](../../docs/integrations/prisma.md) | Input validation, partial updates, response shaping |

---

## License

MIT
