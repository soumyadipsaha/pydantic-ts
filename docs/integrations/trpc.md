# tRPC Integration

`pydantic-ts` works as a drop-in input/output validator for [tRPC](https://trpc.io/) v11. Because tRPC accepts any object with a `.parse()` method as an input parser, `PModelSchema` plugs in directly with no adapters needed.

---

## Installation

```bash
npm install @trpc/server pydantic-ts
```

---

## Basic Setup

```typescript
import { initTRPC } from '@trpc/server';
import p, { ValidationError } from 'pydantic-ts';

const t = initTRPC.create();

export const router    = t.router;
export const procedure = t.procedure;
```

---

## Defining Input/Output Schemas

```typescript
// schemas/user.ts
import p from 'pydantic-ts';

export const CreateUserInput = p.model({
  name:  p.string().min_length(1).max_length(100),
  email: p.string().email(),
  age:   p.int().ge(0).le(150),
});

export const UpdateUserInput = p.model({
  name:  p.string().min_length(1).max_length(100).nullable().default(null),
  age:   p.int().ge(0).le(150).nullable().default(null),
});

export const UserIdInput = p.model({
  id: p.int().positive(),
});

// Internal shape — includes fields we never want in API responses
export const UserRecord = p.model({
  id:           p.int().positive(),
  name:         p.string(),
  email:        p.string().email(),
  passwordHash: p.string(),
  age:          p.int().ge(0),
  createdAt:    p.datetime(),
});

// Public response — strip sensitive fields, serialize dates
export const UserResponse = UserRecord
  .omit('passwordHash')
  .serialize('createdAt', (v) => (v as Date).toISOString());

// TypeScript types derived from schemas
export type CreateUserInput = p.infer<typeof CreateUserInput>;
export type UpdateUserInput = p.infer<typeof UpdateUserInput>;
export type UserResponse    = p.infer<typeof UserResponse>;
```

---

## Router with CRUD Procedures

```typescript
// router/users.ts
import { TRPCError } from '@trpc/server';
import { procedure, router } from '../trpc.js';
import {
  CreateUserInput,
  UpdateUserInput,
  UserIdInput,
  UserRecord,
  UserResponse,
} from '../schemas/user.js';
import { ValidationError } from 'pydantic-ts';
import { db } from '../db.js';   // your database client

export const usersRouter = router({
  // Query: get a single user by ID
  getUser: procedure
    .input(UserIdInput)           // pydantic-ts schema used directly
    .query(async ({ input }) => {
      // input is typed: { id: number }
      const row = await db.users.findById(input.id);
      if (!row) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `User ${input.id} not found` });
      }
      // Parse the DB row, then dump a clean response
      const user = UserRecord.parse(row);
      return user.dump() as UserResponse;
    }),

  // Query: list all users
  listUsers: procedure
    .query(async () => {
      const rows = await db.users.findAll();
      return rows.map((row) => {
        const user = UserRecord.parse(row);
        return user.dump() as UserResponse;
      });
    }),

  // Mutation: create a user
  createUser: procedure
    .input(CreateUserInput)
    .mutation(async ({ input }) => {
      // input is typed: { name: string; email: string; age: number }
      const existing = await db.users.findByEmail(input.email);
      if (existing) {
        throw new TRPCError({
          code: 'CONFLICT',
          message: 'A user with this email already exists',
        });
      }

      const passwordHash = await hashPassword('temporary-password');
      const row = await db.users.create({
        name:         input.name,
        email:        input.email,
        age:          input.age,
        passwordHash,
        createdAt:    new Date(),
      });

      const user = UserRecord.parse(row);
      return user.dump() as UserResponse;
    }),

  // Mutation: update a user
  updateUser: procedure
    .input(UserIdInput.extend({ updates: UpdateUserInput }))
    .mutation(async ({ input }) => {
      const existing = await db.users.findById(input.id);
      if (!existing) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `User ${input.id} not found` });
      }

      // Only apply fields that were actually provided (not defaulted to null)
      const updates = input.updates;
      const patch: Record<string, unknown> = {};
      if (updates.name !== null)  patch.name = updates.name;
      if (updates.age  !== null)  patch.age  = updates.age;

      const row = await db.users.update(input.id, patch);
      const user = UserRecord.parse(row);
      return user.dump() as UserResponse;
    }),

  // Mutation: delete a user
  deleteUser: procedure
    .input(UserIdInput)
    .mutation(async ({ input }) => {
      const existing = await db.users.findById(input.id);
      if (!existing) {
        throw new TRPCError({ code: 'NOT_FOUND', message: `User ${input.id} not found` });
      }
      await db.users.delete(input.id);
      return { success: true };
    }),
});
```

---

## Root Router

```typescript
// router/index.ts
import { router } from '../trpc.js';
import { usersRouter } from './users.js';

export const appRouter = router({
  users: usersRouter,
});

export type AppRouter = typeof appRouter;
```

---

## Error Handling

tRPC catches any thrown error and converts it to a structured tRPC error response. `ValidationError` from `pydantic-ts` is a regular `Error` subclass, so tRPC treats it as an `INTERNAL_SERVER_ERROR` unless you convert it. Use tRPC middleware to translate validation failures to `BAD_REQUEST`:

```typescript
import { TRPCError } from '@trpc/server';
import { ValidationError } from 'pydantic-ts';

const t = initTRPC.create();

// Middleware: convert ValidationError → TRPC BAD_REQUEST
const withValidation = t.middleware(async ({ next }) => {
  try {
    return await next();
  } catch (err) {
    if (err instanceof ValidationError) {
      throw new TRPCError({
        code:    'BAD_REQUEST',
        message: 'Validation failed',
        cause:   err,
      });
    }
    throw err;
  }
});

export const procedure = t.procedure.use(withValidation);
```

tRPC's built-in `.input()` validation already calls `.parse()` for you — if the input schema rejects, tRPC maps that to a `BAD_REQUEST` automatically. The middleware above is only needed if you call `.parse()` yourself inside a resolver.

---

## Type Safety on the Client

Because `PModelSchema` correctly implements the tRPC input contract, all input and output types flow through to the client with full type safety:

```typescript
// client.ts
import { createTRPCClient, httpBatchLink } from '@trpc/client';
import type { AppRouter } from './router/index.js';

const trpc = createTRPCClient<AppRouter>({
  links: [httpBatchLink({ url: 'http://localhost:3000/trpc' })],
});

// Fully typed — TypeScript knows the shape of both input and output
const user = await trpc.users.createUser.mutate({
  name:  'Alice',
  email: 'alice@example.com',
  age:   28,
});

console.log(user.email);     // string
console.log(user.createdAt); // string (serialized by our serializer)
```

---

## Helper: `p.infer<>` for Shared Types

Export your inferred types from your schema file and reuse them throughout your codebase — no duplicate type definitions:

```typescript
import type p from 'pydantic-ts';
import { CreateUserInput, UserResponse } from './schemas/user.js';

// Use as function parameter types, React prop types, etc.
function renderUser(user: p.infer<typeof UserResponse>) {
  return `${user.name} <${user.email}>`;
}
```
