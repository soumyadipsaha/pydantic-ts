# Field Types

All field builders are accessed through the `p` namespace and share a common set of base methods. Each builder is chainable and compiles to an internal schema node when used inside `p.model()`.

---

## `p.string()`

Validates that the input is a JavaScript `string`.

```typescript
const schema = p.model({
  username: p.string(),
});
```

### `.min_length(n)`

Minimum string length (inclusive).

```typescript
p.string().min_length(3)   // must have at least 3 characters
```

### `.max_length(n)`

Maximum string length (inclusive).

```typescript
p.string().max_length(50)  // must have at most 50 characters
```

### `.pattern(r)`

Must match the provided `RegExp`.

```typescript
p.string().pattern(/^[a-z0-9_]+$/)  // lowercase alphanumeric + underscore
```

### `.email()`

Shorthand for `.pattern(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)`.

```typescript
p.string().email()
```

### `.url()`

Shorthand for `.pattern(/^https?:\/\/.+/)`. Requires `http://` or `https://` prefix.

```typescript
p.string().url()
```

### `.nonempty()`

Shorthand for `.min_length(1)`.

```typescript
p.string().nonempty()
```

### Combined example

```typescript
const ProfileSchema = p.model({
  username:  p.string().min_length(3).max_length(20).pattern(/^[a-z0-9_]+$/),
  email:     p.string().email(),
  website:   p.string().url().nullable().default(null),
  bio:       p.string().max_length(500).default(''),
});
```

---

## `p.int()`

Validates that the input is a JavaScript `number` AND is an integer (`Number.isInteger`). Floats like `1.5` are rejected.

```typescript
p.int()
```

### `.gt(n)` / `.ge(n)` / `.lt(n)` / `.le(n)`

Numeric bounds. `gt` = strictly greater than, `ge` = greater than or equal, etc.

```typescript
p.int().gt(0)    // > 0
p.int().ge(0)    // >= 0
p.int().lt(100)  // < 100
p.int().le(100)  // <= 100
```

### `.positive()`

Shorthand for `.gt(0)`.

```typescript
p.int().positive()  // must be > 0
```

### `.nonnegative()`

Shorthand for `.ge(0)`.

```typescript
p.int().nonnegative()  // must be >= 0
```

### `.multiple_of(n)`

Must be evenly divisible by `n`.

```typescript
p.int().multiple_of(5)  // 0, 5, 10, 15, ...
```

### Combined example

```typescript
const PaginationSchema = p.model({
  page:     p.int().ge(1),
  pageSize: p.int().ge(1).le(100).default(20),
  userId:   p.int().positive(),
});
```

---

## `p.float()`

Validates that the input is a JavaScript `number` (integers are accepted too — `typeof 1 === 'number'`).

Supports all the same numeric constraints as `p.int()`: `.gt()`, `.ge()`, `.lt()`, `.le()`, `.multiple_of()`, `.positive()`.

```typescript
const PriceSchema = p.model({
  amount:    p.float().ge(0),
  taxRate:   p.float().ge(0).le(1),
  discount:  p.float().ge(0).default(0),
});

PriceSchema.parse({ amount: 9.99, taxRate: 0.08 });
```

---

## `p.bool()`

Validates that the input is a JavaScript `boolean` (`true` or `false`). Strings like `"true"` are rejected unless `.coerce()` is used (see [Settings](./06-settings.md)).

```typescript
const FlagsSchema = p.model({
  active:       p.bool().default(true),
  emailVerified: p.bool().default(false),
});
```

---

## `p.datetime()`

Validates and normalizes date/time input. Accepts:

- A `Date` object (validated that it is not `Invalid Date`)
- An ISO 8601 string (e.g., `"2024-01-15T10:00:00Z"`)
- A Unix timestamp number (milliseconds, e.g., `1705312800000`)

All accepted inputs are normalized to a `Date` object.

```typescript
const EventSchema = p.model({
  startAt: p.datetime(),
  endAt:   p.datetime(),
});

// All three forms are valid:
EventSchema.parse({ startAt: new Date(),            endAt: new Date() });
EventSchema.parse({ startAt: '2024-06-01T09:00:00Z', endAt: '2024-06-01T17:00:00Z' });
EventSchema.parse({ startAt: 1717232400000,          endAt: 1717261200000 });
```

Use a serializer to control how dates appear in `.dump()`:

```typescript
const EventSchema = p.model({
  startAt: p.datetime().serialize((d) => (d as Date).toISOString()),
});
```

---

## `p.literal(value)`

Validates that the input is exactly equal (`===`) to a fixed value. Supported literal types: `string`, `number`, `boolean`, `null`.

```typescript
const AdminSchema = p.model({
  role: p.literal('admin'),
});

AdminSchema.parse({ role: 'admin' });   // ok
AdminSchema.parse({ role: 'viewer' }); // throws
```

Literals are most useful in discriminated unions:

```typescript
const Cat = p.model({ type: p.literal('cat'), indoor: p.bool() });
const Dog = p.model({ type: p.literal('dog'), breed: p.string() });

const Pet = p.discriminated_union('type', [Cat, Dog]);
```

---

## `p.array(itemSchema)`

Validates that the input is a JavaScript array where every element matches `itemSchema`.

```typescript
const TagsSchema = p.model({
  tags:  p.array(p.string()),
  ids:   p.array(p.int().positive()),
  pairs: p.array(p.array(p.int())),   // nested arrays
});
```

### `.nonempty()`

Validation fails if the array is empty.

```typescript
p.array(p.string()).nonempty()  // at least one element required
```

---

## `p.dict(keySchema, valueSchema)`

Validates that the input is a plain object (not an array) where every key matches `keySchema` and every value matches `valueSchema`. Equivalent to `Record<K, V>`.

```typescript
const ScoresSchema = p.model({
  scores: p.dict(p.string(), p.int().nonnegative()),
});

ScoresSchema.parse({ scores: { alice: 95, bob: 87 } });
```

---

## `p.union(options)`

Tries each schema in order and returns the first one that passes. If none pass, validation fails.

```typescript
import p from 'pydantic-ts';

const IdSchema = p.union([p.int().positive(), p.string().nonempty()]);
// accepts either a positive integer or a non-empty string

const ContactSchema = p.model({
  contact: p.union([p.string().email(), p.string().pattern(/^\+\d{7,15}$/)]),
});
```

Unions can also mix models:

```typescript
const ShapeSchema = p.union([
  p.model({ kind: p.literal('circle'), radius: p.float().positive() }),
  p.model({ kind: p.literal('rect'),   width: p.float().positive(), height: p.float().positive() }),
]);
```

---

## `p.discriminated_union(discriminator, options)`

An optimized union where a literal field named `discriminator` identifies which variant to validate. Faster and produces clearer errors than a plain `p.union()` when the discriminator field is present.

```typescript
const Circle = p.model({
  kind:   p.literal('circle'),
  radius: p.float().positive(),
});

const Rectangle = p.model({
  kind:   p.literal('rect'),
  width:  p.float().positive(),
  height: p.float().positive(),
});

const Triangle = p.model({
  kind: p.literal('triangle'),
  base: p.float().positive(),
  h:    p.float().positive(),
});

const Shape = p.discriminated_union('kind', [Circle, Rectangle, Triangle]);
type Shape = p.infer<typeof Shape>;

Shape.parse({ kind: 'circle', radius: 5 });    // ok
Shape.parse({ kind: 'rect', width: 3, height: 4 }); // ok
Shape.parse({ kind: 'unknown', x: 1 });        // error: no variant matched
```

---

## `.nullable()` / `.optional()`

Both methods wrap a schema to additionally accept `null` (and `undefined`, which is coerced to `null`). They are aliases for each other.

```typescript
p.string().nullable()   // string | null
p.string().optional()   // string | null  (same thing)

p.int().nullable().default(null)  // null by default
```

Note: `.nullable()` on its own makes a field accept null but does **not** make the field optional in the model. To make it optional, also add a `.default()`:

```typescript
const Schema = p.model({
  // Required field, value can be null
  code: p.string().nullable(),

  // Optional field, defaults to null when absent
  note: p.string().nullable().default(null),
});
```

---

## `.default(value)` and `.default_factory(fn)`

When a field has a default, the key may be omitted from the input without error.

```typescript
// Static default — same value every time
p.bool().default(false)
p.string().default('guest')
p.literal('viewer').default('viewer')

// Dynamic default — fresh value per parse call (use for arrays, objects, Date)
p.array(p.string()).default_factory(() => [])
p.datetime().default_factory(() => new Date())
p.dict(p.string(), p.int()).default_factory(() => ({}))
```

Using `.default(someArray)` is unsafe because the same array reference is shared across all parsed instances. Always use `.default_factory()` for mutable values.

---

## `.describe(text)` and `.examples(...values)`

Attach metadata that appears in the generated JSON Schema.

```typescript
const OrderSchema = p.model({
  quantity: p.int()
    .positive()
    .describe('Number of items to order')
    .examples(1, 5, 10),

  currency: p.string()
    .pattern(/^[A-Z]{3}$/)
    .describe('ISO 4217 currency code')
    .examples('USD', 'EUR', 'GBP'),
});

OrderSchema.json_schema();
// {
//   "$schema": "...",
//   "type": "object",
//   "properties": {
//     "quantity": {
//       "type": "integer",
//       "exclusiveMinimum": 0,
//       "description": "Number of items to order",
//       "examples": [1, 5, 10]
//     },
//     "currency": { ... }
//   }
// }
```

---

## `.alias(name)`

Read the field from a different key in the raw input. The output object always uses the field name (not the alias).

```typescript
const Schema = p.model({
  createdAt: p.datetime().alias('created_at'),
});

// Input key is 'created_at'; output key is 'createdAt'
const obj = Schema.parse({ created_at: '2024-01-01T00:00:00Z' });
console.log(obj.createdAt); // Date object
```

This is useful when consuming snake_case APIs and wanting camelCase output.

---

## `p.any()`

Accepts any value without validation. The TypeScript type is `unknown`.

```typescript
const MetadataSchema = p.model({
  payload: p.any(),
});
```

Use sparingly — prefer explicit schemas whenever possible.
