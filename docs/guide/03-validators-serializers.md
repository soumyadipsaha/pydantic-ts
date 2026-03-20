# Validators and Serializers

Validators run during parsing — they can transform input or reject it with an error. Serializers run during `.dump()` — they control what goes into the output object. Both can be attached at the field level or the model level.

---

## Field Validators

Call `.validate(fn)` on any schema builder. The function receives the already type-checked value and a `ValidationContext`. It must return the (possibly transformed) value, or call `ctx.add_error()` to record a failure.

```typescript
import p, { ValidationError } from 'pydantic-ts';
import type { ValidationContext } from 'pydantic-ts';

const UserSchema = p.model({
  email: p.string().email().validate((value, ctx) => {
    // Normalize: always lowercase
    return value.toLowerCase();
  }),

  username: p.string().min_length(3).validate((value, ctx) => {
    if (/\s/.test(value)) {
      ctx.add_error('Username must not contain spaces', { type: 'value_error', input: value });
    }
    return value;
  }),
});

const user = UserSchema.parse({ email: 'ALICE@EXAMPLE.COM', username: 'alice_dev' });
console.log(user.email);    // 'alice@example.com'
console.log(user.username); // 'alice_dev'
```

If the validator throws an `Error`, its message is recorded as a validation error and parsing fails:

```typescript
p.string().validate((value) => {
  if (value.startsWith('_')) throw new Error('Must not start with underscore');
  return value;
})
```

### Chaining multiple validators

Multiple `.validate()` calls are applied in order. Each receives the output of the previous one:

```typescript
p.string()
  .validate((v) => v.trim())           // 1. trim whitespace
  .validate((v) => v.toLowerCase())    // 2. lowercase
  .validate((v, ctx) => {
    if (v.length === 0) ctx.add_error('Cannot be empty after trimming', { type: 'value_error', input: v });
    return v;
  });
```

---

## Model Validators

Model-level validators run after **all fields** have been successfully validated. They receive the entire parsed object, making them ideal for cross-field constraints.

Call `.validate(fn)` directly on a `PModelSchema`:

```typescript
const DateRangeSchema = p.model({
  startDate: p.datetime(),
  endDate:   p.datetime(),
}).validate((data, ctx) => {
  if (data.endDate <= data.startDate) {
    ctx.add_error('endDate must be after startDate', {
      type: 'value_error',
      input: data,
    });
  }
  return data;
});

// ok
DateRangeSchema.parse({
  startDate: '2024-01-01',
  endDate:   '2024-12-31',
});

// throws ValidationError: endDate must be after startDate
DateRangeSchema.parse({
  startDate: '2024-12-31',
  endDate:   '2024-01-01',
});
```

The model validator receives `data` typed as the full shape and must return the (possibly mutated) object. You can also use it for cross-field normalization:

```typescript
const PasswordSchema = p.model({
  password:        p.string().min_length(8),
  confirmPassword: p.string(),
}).validate((data, ctx) => {
  if (data.password !== data.confirmPassword) {
    ctx.add_error('Passwords do not match', { type: 'value_error', input: data });
  }
  // Strip the confirmation field from the result
  const { confirmPassword: _, ...rest } = data;
  return rest as typeof data;
});
```

Multiple model validators can be chained — they run in order:

```typescript
const Schema = p.model({ ... })
  .validate((data, ctx) => { /* first */ return data; })
  .validate((data, ctx) => { /* second */ return data; });
```

---

## Field Serializers

A field serializer controls what value appears in `.dump()` for that field. Call `.serialize(fn)` on any schema builder. The function receives the validated value and returns the serialized form.

```typescript
const UserSchema = p.model({
  // Serialize Date to ISO string for JSON output
  createdAt: p.datetime().serialize((value) => (value as Date).toISOString()),

  // Hash or redact a password (never expose raw value)
  password: p.string().serialize(() => undefined),

  // Convert enum to display label
  role: p.string().serialize((value) => {
    const labels: Record<string, string> = { admin: 'Administrator', viewer: 'Viewer' };
    return labels[value as string] ?? value;
  }),
});

const user = UserSchema.parse({
  createdAt: '2024-06-01T00:00:00Z',
  password:  'hunter2',
  role:      'admin',
});

user.dump();
// {
//   createdAt: '2024-06-01T00:00:00.000Z',
//   password:  undefined,
//   role:      'Administrator',
// }
```

### Shorthand on model: `.serialize(fieldName, fn)`

Instead of putting the serializer on the field builder, you can add it to the model after the fact. This is handy when deriving schemas with `.extend()`, `.pick()`, or `.omit()`:

```typescript
const BaseUserSchema = p.model({
  name:     p.string(),
  email:    p.string().email(),
  password: p.string(),
});

// Public-facing schema — strip password
const PublicUserSchema = BaseUserSchema
  .serialize('password', () => undefined);
```

---

## Model Serializers

A model serializer replaces the entire default dump logic for a model. Call `.serialize_model(fn)` on a `PModelSchema`. The function receives the partially-serialized object (after field serializers have run) and must return a plain object.

```typescript
const UserSchema = p.model({
  firstName: p.string(),
  lastName:  p.string(),
  email:     p.string().email(),
  password:  p.string(),
}).serialize_model((data) => {
  // Completely redefine the dump output
  return {
    fullName: `${data['firstName']} ${data['lastName']}`,
    email:    data['email'],
    // password is omitted entirely
  };
});

const user = UserSchema.parse({
  firstName: 'Alice',
  lastName:  'Smith',
  email:     'alice@example.com',
  password:  'secret',
});

user.dump();
// { fullName: 'Alice Smith', email: 'alice@example.com' }
```

---

## Real-World Examples

### Normalize email on input

```typescript
const SignupSchema = p.model({
  email: p.string().email().validate((v) => v.trim().toLowerCase()),
  name:  p.string().validate((v) => v.trim()),
});
```

### Hide sensitive fields on output

```typescript
const AccountSchema = p.model({
  id:           p.int().positive(),
  email:        p.string().email(),
  passwordHash: p.string(),
  apiKey:       p.string(),
})
.serialize('passwordHash', () => undefined)
.serialize('apiKey', () => undefined);
```

### Validate a date range

```typescript
const BookingSchema = p.model({
  checkIn:  p.datetime(),
  checkOut: p.datetime(),
  nights:   p.int().positive(),
}).validate((data, ctx) => {
  const diff = data.checkOut.getTime() - data.checkIn.getTime();
  const diffNights = Math.round(diff / (1000 * 60 * 60 * 24));

  if (diff <= 0) {
    ctx.add_error('checkOut must be after checkIn', { type: 'value_error', input: data });
  } else if (diffNights !== data.nights) {
    ctx.add_error(
      `nights (${data.nights}) does not match the date range (${diffNights})`,
      { type: 'value_error', input: data },
    );
  }
  return data;
});
```

### Serialize dates and strip internal fields for API response

```typescript
const PostSchema = p.model({
  id:        p.int().positive(),
  title:     p.string(),
  body:      p.string(),
  authorId:  p.int().positive(),    // internal FK — strip from API response
  createdAt: p.datetime(),
  updatedAt: p.datetime(),
})
.serialize('authorId', () => undefined)
.serialize('createdAt', (v) => (v as Date).toISOString())
.serialize('updatedAt', (v) => (v as Date).toISOString());
```
