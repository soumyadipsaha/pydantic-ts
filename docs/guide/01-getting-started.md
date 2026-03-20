# Getting Started

## Installation

```bash
npm install pydantic-ts
# or
pnpm add pydantic-ts
# or
yarn add pydantic-ts
```

**Requirements:** TypeScript 5.0+, Node.js 18+ (or any ESM-capable runtime).

---

## Basic Model Definition

Create a model by passing a shape object to `p.model()`. Each key maps to a field schema builder:

```typescript
import p from 'pydantic-ts';

const UserSchema = p.model({
  id:        p.int().positive(),
  name:      p.string().min_length(1).max_length(100),
  email:     p.string().email(),
  createdAt: p.datetime(),
});
```

Fields with no `.default()` or `.default_factory()` are **required** — parsing will fail if they are absent.

---

## Parsing and Validation

Call `.parse()` with raw (unknown) input. It returns a `ParsedModel` instance on success, or throws a `ValidationError` on failure.

```typescript
const user = UserSchema.parse({
  id:        1,
  name:      'Alice',
  email:     'alice@example.com',
  createdAt: '2024-01-15T10:00:00Z',
});

// Field access works directly on the returned object
console.log(user.name);       // 'Alice'
console.log(user.createdAt);  // Date object
```

The `createdAt` field accepts a `Date` object, an ISO 8601 string, or a Unix timestamp number — all are normalized to `Date`.

---

## Type Inference with `p.infer<>`

Use `p.infer<typeof MySchema>` to extract the TypeScript type of the validated output:

```typescript
import p from 'pydantic-ts';

const ProductSchema = p.model({
  id:       p.int().positive(),
  name:     p.string().nonempty(),
  price:    p.float().positive(),
  inStock:  p.bool().default(true),
  tags:     p.array(p.string()).default_factory(() => []),
});

// Infer the output type — plain TypeScript, no wrappers
type Product = p.infer<typeof ProductSchema>;
// {
//   id:      number;
//   name:    string;
//   price:   number;
//   inStock: boolean;
//   tags:    string[];
// }

// Use as a normal TypeScript type
function renderProduct(p: Product) {
  return `${p.name} — $${p.price}`;
}
```

`p.infer<>` resolves to the plain output type (the shape), not `ParsedModel<...>`. This makes it safe to use in function signatures, React props, API contracts, etc.

---

## Error Handling

### Throwing parse: `ValidationError`

`ValidationError` is thrown when `.parse()` fails. It contains a list of structured errors:

```typescript
import p, { ValidationError } from 'pydantic-ts';

const Schema = p.model({
  age:   p.int().ge(0).le(120),
  email: p.string().email(),
});

try {
  Schema.parse({ age: -5, email: 'not-an-email' });
} catch (err) {
  if (err instanceof ValidationError) {
    console.log(err.message);
    // Validation failed:
    //   age: Value must be >= 0
    //   email: String does not match pattern /^[^\s@]+@[^\s@]+\.[^\s@]+$/

    console.log(err.errors());
    // [
    //   {
    //     type: 'greater_than_equal',
    //     loc:  ['age'],
    //     msg:  'Value must be >= 0',
    //     input: -5,
    //     ctx:  { ge: 0 }
    //   },
    //   {
    //     type:  'string_pattern_mismatch',
    //     loc:   ['email'],
    //     msg:   'String does not match pattern ...',
    //     input: 'not-an-email',
    //     ctx:   { pattern: '...' }
    //   }
    // ]

    console.log(err.error_count()); // 2
  }
}
```

Each error in the array has this shape:

```typescript
type PydanticError = {
  type:   string;                    // machine-readable error code
  loc:    (string | number)[];       // path to the failing field
  msg:    string;                    // human-readable message
  input:  unknown;                   // the value that failed
  ctx?:   Record<string, unknown>;   // extra context (bounds, pattern, etc.)
};
```

### Non-throwing parse: `safe_parse()`

Use `.safe_parse()` when you do not want exceptions — it returns a discriminated union:

```typescript
const result = Schema.safe_parse({ age: -5, email: 'bad' });

if (result.success) {
  // result.data is a ParsedModel
  console.log(result.data.age);
} else {
  // result.error is a ValidationError
  console.log(result.error.errors());
}
```

This pattern is well-suited for request handlers, form validation, and anywhere an exception would be awkward.

---

## Default Values and Optional Fields

### Static defaults with `.default()`

```typescript
const Schema = p.model({
  role:   p.string().default('viewer'),
  active: p.bool().default(true),
});

const obj = Schema.parse({});
console.log(obj.role);    // 'viewer'
console.log(obj.active);  // true
```

### Dynamic defaults with `.default_factory()`

Use `.default_factory()` for values that must be created fresh per-instance (arrays, objects, dates):

```typescript
const Schema = p.model({
  tags:      p.array(p.string()).default_factory(() => []),
  createdAt: p.datetime().default_factory(() => new Date()),
});

// Each parse call gets its own fresh array and date — no shared references
const a = Schema.parse({});
const b = Schema.parse({});
console.log(a.tags === b.tags);  // false
```

### Optional (nullable) fields

`.optional()` and `.nullable()` both make a field accept `null | undefined` and produce `T | null`. A field with `.optional()` still requires the key to be present unless you also provide a default:

```typescript
const Schema = p.model({
  // Required, but value can be null
  bio: p.string().nullable(),

  // Not required — defaults to null if omitted
  website: p.string().url().nullable().default(null),
});

// bio must be present (but may be null):
Schema.parse({ bio: null });           // ok
Schema.parse({ bio: 'Hello world' });  // ok
Schema.parse({});                      // throws: bio is required

// website defaults to null if omitted:
Schema.parse({ bio: null });           // ok — website is null
```

---

## Next Steps

- [Field Types](./02-field-types.md) — every type and its constraints
- [Validators & Serializers](./03-validators-serializers.md) — custom logic per field or model
- [Model Methods](./04-model-methods.md) — `dump`, `copy`, `extend`, `pick`, `omit`, `partial`
