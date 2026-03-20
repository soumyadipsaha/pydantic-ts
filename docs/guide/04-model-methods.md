# Model Methods

---

## ParsedModel Methods

`.parse()` returns a `ParsedModel<T>` instance. It proxies direct field access and provides several methods for serialization and immutable updates.

### `.dump(opts?)`

Returns the validated data as a plain `Record<string, unknown>`, running all field and model serializers.

```typescript
const UserSchema = p.model({
  name:  p.string(),
  email: p.string().email(),
  score: p.int().default(0),
});

const user = UserSchema.parse({ name: 'Alice', email: 'alice@example.com' });
user.dump();
// { name: 'Alice', email: 'alice@example.com', score: 0 }
```

**`exclude_unset: true`** — only include fields that were explicitly provided in the input (not defaults):

```typescript
// Only 'name' and 'email' were provided; 'score' came from a default
user.dump({ exclude_unset: true });
// { name: 'Alice', email: 'alice@example.com' }
```

This is useful for PATCH-style update endpoints where you only want to persist what the caller actually sent.

### `.dump_json(opts?)`

Identical to `.dump()` but returns a `JSON.stringify`-serialized string. Accepts the same `{ exclude_unset }` option.

```typescript
user.dump_json();
// '{"name":"Alice","email":"alice@example.com","score":0}'

user.dump_json({ exclude_unset: true });
// '{"name":"Alice","email":"alice@example.com"}'
```

### `.copy(updates?)`

Returns a new `ParsedModel` with the provided fields merged in and fully re-validated. The original model is not mutated.

```typescript
const original = UserSchema.parse({ name: 'Alice', email: 'alice@example.com' });

const updated = original.copy({ name: 'Bob' });
console.log(updated.name);  // 'Bob'
console.log(updated.email); // 'alice@example.com'  (unchanged)

// Validation still applies on copy
original.copy({ email: 'not-valid' }); // throws ValidationError
```

### `.fields_set`

A `Set<string>` of field names that were explicitly provided in the input (not filled from defaults). Used internally by `exclude_unset`, but also useful for your own logic.

```typescript
const user = UserSchema.parse({ name: 'Alice', email: 'alice@example.com' });
// 'score' was not provided — it defaulted to 0

console.log(user.fields_set);
// Set { 'name', 'email' }

console.log(user.fields_set.has('score'));  // false
console.log(user.fields_set.has('name'));   // true
```

---

## PModelSchema Methods

These methods are available on the schema builder itself (the value returned by `p.model()`), not on a parsed instance.

### `.parse(input, opts?)`

Validate raw input and return a `ParsedModel<T>`. Throws `ValidationError` on failure.

```typescript
const user = UserSchema.parse({ name: 'Alice', email: 'alice@example.com' });
```

**Options:**

| Option | Type | Description |
|---|---|---|
| `partial` | `boolean` | Skip "required" errors — useful for PATCH-style updates |
| `strict` | `boolean` | Reserved for future use |

```typescript
// partial: true — required fields can be absent
const patch = UserSchema.parse({ name: 'Bob' }, { partial: true });
```

### `.safe_parse(input, opts?)`

Non-throwing variant. Returns `{ success: true, data }` or `{ success: false, error }`.

```typescript
const result = UserSchema.safe_parse(rawBody);

if (result.success) {
  await db.users.create(result.data.dump());
} else {
  return { status: 422, errors: result.error.errors() };
}
```

### `.json_schema(mode?)`

Generates a Draft 2020-12 JSON Schema object. `mode` is `"validation"` (default) or `"serialization"`.

```typescript
UserSchema.json_schema();
// { "$schema": "...", "type": "object", "properties": {...}, "required": [...] }
```

See [JSON Schema](./05-json-schema.md) for details.

---

## Model Composition

### `.extend(extra)`

Creates a new model that adds or overrides fields. The original model is not mutated.

```typescript
const BaseUserSchema = p.model({
  name:  p.string(),
  email: p.string().email(),
});

const AdminSchema = BaseUserSchema.extend({
  role:        p.literal('admin'),
  permissions: p.array(p.string()).default_factory(() => []),
});

type Admin = p.infer<typeof AdminSchema>;
// { name: string; email: string; role: 'admin'; permissions: string[] }
```

Override a field by providing the same key:

```typescript
const StrictEmailSchema = BaseUserSchema.extend({
  email: p.string().email().max_length(100),
});
```

### `.pick(...keys)`

Creates a new model with only the specified fields. Validators and serializers from the original are **not** inherited on the new model.

```typescript
const UserSchema = p.model({
  id:       p.int(),
  name:     p.string(),
  email:    p.string().email(),
  password: p.string(),
});

// Only expose public fields
const PublicUser = UserSchema.pick('id', 'name', 'email');
type PublicUser = p.infer<typeof PublicUser>;
// { id: number; name: string; email: string }
```

### `.omit(...keys)`

Creates a new model excluding the specified fields. The inverse of `.pick()`.

```typescript
// Remove password from response schema
const SafeUser = UserSchema.omit('password');
type SafeUser = p.infer<typeof SafeUser>;
// { id: number; name: string; email: string }
```

### `.partial()`

Creates a new model where all fields are optional (default `null` if not present). Equivalent to TypeScript's `Partial<T>`.

```typescript
const PatchUserSchema = UserSchema.partial();
type PatchUser = p.infer<typeof PatchUserSchema>;
// { id?: number | null; name?: string | null; email?: string | null; password?: string | null }

// No fields required — useful for PATCH endpoints
const patch = PatchUserSchema.parse({ name: 'Bob' });
```

Combine `.omit()` and `.partial()` for clean update schemas:

```typescript
// Updatable fields — id is not patchable, partial so only changed fields needed
const UpdateUserSchema = UserSchema.omit('id').partial();
```

---

## Model Nesting

Models can be used as field values inside other models. Simply pass the `PModelSchema` directly as the field value in the shape:

```typescript
const AddressSchema = p.model({
  street: p.string(),
  city:   p.string(),
  zip:    p.string().pattern(/^\d{5}$/),
});

const OrderSchema = p.model({
  id:              p.int().positive(),
  shippingAddress: AddressSchema,
  billingAddress:  AddressSchema.nullable().default(null),
  items:           p.array(p.model({
    productId: p.int().positive(),
    quantity:  p.int().positive(),
  })),
});

type Order = p.infer<typeof OrderSchema>;
// {
//   id: number;
//   shippingAddress: ParsedModel<{ street: string; city: string; zip: string }>;
//   billingAddress:  ParsedModel<...> | null;
//   items:           ParsedModel<{ productId: number; quantity: number }>[];
// }

const order = OrderSchema.parse({
  id: 1,
  shippingAddress: { street: '123 Main St', city: 'Springfield', zip: '12345' },
  items: [{ productId: 42, quantity: 2 }],
});

console.log(order.shippingAddress.city); // 'Springfield'
```

Nested models are also recursively serialized by `.dump()`:

```typescript
order.dump();
// {
//   id: 1,
//   shippingAddress: { street: '123 Main St', city: 'Springfield', zip: '12345' },
//   billingAddress:  null,
//   items: [{ productId: 42, quantity: 2 }]
// }
```

---

## TypeAdapter / `p.adapter()`

`p.adapter()` wraps any schema builder (not just models) into a `TypeAdapter<T>` that exposes `.parse()`, `.safe_parse()`, and `.json_schema()`. Use it when you need to validate a primitive or composite type at the top level.

```typescript
import p, { ValidationError } from 'pydantic-ts';

// Validate a raw list of email strings
const EmailListAdapter = p.adapter(p.array(p.string().email()).nonempty());

const emails = EmailListAdapter.parse(['alice@example.com', 'bob@example.com']);
// string[]

// Safe parse
const result = EmailListAdapter.safe_parse(['not-valid']);
if (!result.success) {
  console.log(result.error.errors());
}

// JSON Schema
EmailListAdapter.json_schema();
// { "$schema": "...", "type": "array", "items": { "type": "string", ... } }
```

`TypeAdapter` is also useful for reusable field-level schemas shared across multiple models:

```typescript
const PositiveInt = p.adapter(p.int().positive());

PositiveInt.parse(5);   // 5
PositiveInt.parse(-1);  // throws
PositiveInt.parse(1.5); // throws — not an integer
```
