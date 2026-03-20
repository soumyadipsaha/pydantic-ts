# Hono Integration

[Hono](https://hono.dev/) is a lightweight web framework for the edge and Node.js. `pydantic-ts` integrates naturally via middleware and route handlers — validate request bodies with `.safe_parse()`, serialize responses with `.dump()`.

---

## Installation

```bash
npm install hono pydantic-ts
```

---

## Schemas

```typescript
// schemas/user.ts
import p from 'pydantic-ts';

export const CreateUserSchema = p.model({
  name:    p.string().min_length(1).max_length(100),
  email:   p.string().email(),
  age:     p.int().ge(0).le(150),
  role:    p.union([p.literal('admin'), p.literal('viewer')]).default('viewer'),
});

export const UpdateUserSchema = CreateUserSchema
  .omit('email')   // email not updatable
  .partial();      // all remaining fields optional

export const UserResponse = p.model({
  id:        p.int().positive(),
  name:      p.string(),
  email:     p.string().email(),
  age:       p.int().ge(0),
  role:      p.string(),
  createdAt: p.datetime().serialize((v) => (v as Date).toISOString()),
});

export type CreateUserInput = p.infer<typeof CreateUserSchema>;
export type UpdateUserInput = p.infer<typeof UpdateUserSchema>;
export type UserResponse    = p.infer<typeof UserResponse>;
```

---

## Validation Middleware

Create a reusable middleware factory that validates the request body against a pydantic-ts schema and returns `422 Unprocessable Entity` on failure:

```typescript
// middleware/validate.ts
import type { Context, MiddlewareHandler } from 'hono';
import type { PModelSchema } from 'pydantic-ts';
import { ValidationError } from 'pydantic-ts';

/**
 * Middleware factory: parse JSON body against `schema`.
 * On success, attaches the parsed model to `c.set('body', parsedModel)`.
 * On failure, returns 422 with structured error details.
 */
export function validateBody<T extends Record<string, unknown>>(
  schema: PModelSchema<T>,
): MiddlewareHandler {
  return async (c, next) => {
    let raw: unknown;
    try {
      raw = await c.req.json();
    } catch {
      return c.json({ error: 'Invalid JSON' }, 400);
    }

    const result = schema.safe_parse(raw);
    if (!result.success) {
      return c.json(
        {
          error:   'Validation failed',
          details: result.error.errors().map((e) => ({
            field:   e.loc.join('.'),
            message: e.msg,
            type:    e.type,
          })),
        },
        422,
      );
    }

    c.set('body', result.data);
    await next();
  };
}
```

---

## Full CRUD Route Example

```typescript
// routes/users.ts
import { Hono } from 'hono';
import { ValidationError } from 'pydantic-ts';
import { validateBody } from '../middleware/validate.js';
import {
  CreateUserSchema,
  UpdateUserSchema,
  UserResponse,
} from '../schemas/user.js';
import { db } from '../db.js';  // your database client

const users = new Hono();

// POST /users — create a user
users.post('/', validateBody(CreateUserSchema), async (c) => {
  const input = c.get('body');
  // input is a ParsedModel<CreateUserInput> — typed and validated

  const existing = await db.users.findByEmail(input.email);
  if (existing) {
    return c.json({ error: 'Email already in use' }, 409);
  }

  const row = await db.users.create({
    name:      input.name,
    email:     input.email,
    age:       input.age,
    role:      input.role,
    createdAt: new Date(),
  });

  // Parse DB row, dump as clean response
  const user = UserResponse.parse(row);
  return c.json(user.dump(), 201);
});

// GET /users/:id — get a single user
users.get('/:id', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (isNaN(id) || id <= 0) {
    return c.json({ error: 'Invalid user ID' }, 400);
  }

  const row = await db.users.findById(id);
  if (!row) {
    return c.json({ error: 'User not found' }, 404);
  }

  const user = UserResponse.parse(row);
  return c.json(user.dump());
});

// GET /users — list all users
users.get('/', async (c) => {
  const rows = await db.users.findAll();
  const users = rows.map((row) => UserResponse.parse(row).dump());
  return c.json(users);
});

// PATCH /users/:id — partial update
users.patch('/:id', validateBody(UpdateUserSchema), async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (isNaN(id) || id <= 0) {
    return c.json({ error: 'Invalid user ID' }, 400);
  }

  const input = c.get('body');
  // Only send fields that were explicitly provided (not defaulted)
  const patch = input.dump({ exclude_unset: true });

  if (Object.keys(patch).length === 0) {
    return c.json({ error: 'No fields to update' }, 400);
  }

  const row = await db.users.update(id, patch);
  if (!row) {
    return c.json({ error: 'User not found' }, 404);
  }

  const user = UserResponse.parse(row);
  return c.json(user.dump());
});

// DELETE /users/:id — delete a user
users.delete('/:id', async (c) => {
  const id = parseInt(c.req.param('id'), 10);
  if (isNaN(id) || id <= 0) {
    return c.json({ error: 'Invalid user ID' }, 400);
  }

  const deleted = await db.users.delete(id);
  if (!deleted) {
    return c.json({ error: 'User not found' }, 404);
  }

  return c.body(null, 204);
});

export default users;
```

---

## App Entry Point

```typescript
// app.ts
import { Hono } from 'hono';
import users from './routes/users.js';

const app = new Hono();

app.route('/users', users);

// Global error handler — catch any unexpected ValidationError
app.onError((err, c) => {
  if (err instanceof (require('pydantic-ts').ValidationError)) {
    return c.json({ error: 'Validation error', details: err.errors() }, 422);
  }
  console.error(err);
  return c.json({ error: 'Internal server error' }, 500);
});

export default app;
```

---

## Request/Response Example

**Request:**
```http
POST /users
Content-Type: application/json

{ "name": "Alice", "email": "alice@example.com", "age": 28 }
```

**Response (201):**
```json
{
  "id": 1,
  "name": "Alice",
  "email": "alice@example.com",
  "age": 28,
  "role": "viewer",
  "createdAt": "2024-06-01T12:00:00.000Z"
}
```

**Invalid request:**
```http
POST /users
Content-Type: application/json

{ "name": "", "email": "not-an-email", "age": -1 }
```

**Response (422):**
```json
{
  "error": "Validation failed",
  "details": [
    { "field": "name",  "message": "String too short (min 1, got 0)", "type": "string_too_short" },
    { "field": "email", "message": "String does not match pattern ...", "type": "string_pattern_mismatch" },
    { "field": "age",   "message": "Value must be >= 0", "type": "greater_than_equal" }
  ]
}
```

---

## Hono with `exclude_unset` for PATCH

When handling PATCH requests, use `exclude_unset: true` to only include fields that were actually sent — this avoids accidentally overwriting DB columns with `null`:

```typescript
users.patch('/:id', validateBody(UpdateUserSchema), async (c) => {
  const input = c.get('body');

  // Only keys that were in the request body (not optional defaults)
  const patch = input.dump({ exclude_unset: true });
  // e.g. if only 'name' was sent: { name: 'Bob' }

  await db.users.update(parseInt(c.req.param('id'), 10), patch);
  ...
});
```
