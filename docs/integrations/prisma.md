# Prisma Integration

[Prisma](https://www.prisma.io/) handles the database layer — queries, migrations, and generated types. `pydantic-ts` sits at the API boundary, validating what comes in and controlling what goes out. This separation means you can use Prisma's generated types internally while presenting a clean, safe shape to API consumers.

---

## Installation

```bash
npm install @prisma/client pydantic-ts
npm install -D prisma
npx prisma init
```

---

## Prisma Schema

```prisma
// prisma/schema.prisma
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

generator client {
  provider = "prisma-client-js"
}

model User {
  id           Int      @id @default(autoincrement())
  name         String   @db.VarChar(100)
  email        String   @unique @db.VarChar(255)
  passwordHash String   @map("password_hash")
  age          Int
  role         String   @default("viewer")
  active       Boolean  @default(true)
  createdAt    DateTime @default(now()) @map("created_at")
  updatedAt    DateTime @updatedAt @map("updated_at")
  posts        Post[]

  @@map("users")
}

model Post {
  id        Int      @id @default(autoincrement())
  title     String   @db.VarChar(255)
  body      String
  published Boolean  @default(false)
  authorId  Int      @map("author_id")
  author    User     @relation(fields: [authorId], references: [id])
  createdAt DateTime @default(now()) @map("created_at")

  @@map("posts")
}
```

---

## pydantic-ts Schemas

```typescript
// schemas/user.ts
import p from 'pydantic-ts';

// ── Create (POST body) ────────────────────────────────────────────────────────

export const CreateUserSchema = p.model({
  name:     p.string().min_length(1).max_length(100),
  email:    p.string().email().max_length(255),
  password: p.string().min_length(8).max_length(72)
              .describe('Plain-text password — will be hashed server-side'),
  age:      p.int().ge(0).le(150),
});

// ── Update (PATCH body) ───────────────────────────────────────────────────────
// Derived from CreateUserSchema: email not updatable, all fields optional

export const UpdateUserSchema = CreateUserSchema
  .omit('email', 'password')   // immutable + handled separately
  .partial();                  // callers send only what they want to change

// ── Public response ───────────────────────────────────────────────────────────

export const UserResponse = p.model({
  id:        p.int().positive(),
  name:      p.string(),
  email:     p.string(),
  age:       p.int().nonnegative(),
  role:      p.string(),
  active:    p.bool(),
  createdAt: p.datetime().serialize((v) => (v as Date).toISOString()),
  updatedAt: p.datetime().serialize((v) => (v as Date).toISOString()),
});
// passwordHash is simply never included — it's not in the shape at all

// TypeScript types
export type CreateUserInput = p.infer<typeof CreateUserSchema>;
export type UpdateUserInput = p.infer<typeof UpdateUserSchema>;
```

---

## Service Layer

```typescript
// services/user.service.ts
import { PrismaClient, Prisma } from '@prisma/client';
import { ValidationError } from 'pydantic-ts';
import bcrypt from 'bcryptjs';
import {
  CreateUserSchema,
  UpdateUserSchema,
  UserResponse,
} from '../schemas/user.js';

const prisma = new PrismaClient();

// ── Create ────────────────────────────────────────────────────────────────────

export async function createUser(rawInput: unknown) {
  // 1. Validate input — throws ValidationError on failure
  const input = CreateUserSchema.parse(rawInput);

  // 2. Check for duplicate email
  const exists = await prisma.user.findUnique({ where: { email: input.email } });
  if (exists) throw new Error('Email already in use');

  // 3. Hash password before storing
  const passwordHash = await bcrypt.hash(input.password, 12);

  // 4. Insert via Prisma
  const row = await prisma.user.create({
    data: {
      name:  input.name,
      email: input.email,
      passwordHash,
      age:   input.age,
    },
  });

  // 5. Parse Prisma result into response schema and dump
  return UserResponse.parse(row).dump();
}

// ── Read ──────────────────────────────────────────────────────────────────────

export async function getUserById(id: number) {
  const row = await prisma.user.findUnique({ where: { id } });
  if (!row) return null;
  return UserResponse.parse(row).dump();
}

export async function listUsers(active?: boolean) {
  const rows = await prisma.user.findMany({
    where: active !== undefined ? { active } : undefined,
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((row) => UserResponse.parse(row).dump());
}

// ── Update (PATCH) ────────────────────────────────────────────────────────────

export async function updateUser(id: number, rawInput: unknown) {
  // Validate — UpdateUserSchema has all fields optional
  const input = UpdateUserSchema.parse(rawInput);

  // Use exclude_unset: true to build a minimal Prisma update data object
  // Only fields that were explicitly sent are included
  const data = input.dump({ exclude_unset: true }) as Prisma.UserUpdateInput;

  if (Object.keys(data).length === 0) {
    throw new Error('No fields to update');
  }

  const row = await prisma.user.update({
    where: { id },
    data,
  });

  return UserResponse.parse(row).dump();
}

// ── Delete ────────────────────────────────────────────────────────────────────

export async function deleteUser(id: number) {
  await prisma.user.delete({ where: { id } });
}
```

---

## Route Handlers (Express / Hono / Fastify)

The service layer is framework-agnostic. Here's an Express-style example:

```typescript
// routes/users.ts
import { Router } from 'express';
import { ValidationError } from 'pydantic-ts';
import * as userService from '../services/user.service.js';

const router = Router();

router.post('/', async (req, res) => {
  try {
    const user = await userService.createUser(req.body);
    res.status(201).json(user);
  } catch (err) {
    if (err instanceof ValidationError) {
      res.status(422).json({
        error:   'Validation failed',
        details: err.errors().map((e) => ({
          field:   e.loc.join('.'),
          message: e.msg,
        })),
      });
      return;
    }
    if (err instanceof Error && err.message === 'Email already in use') {
      res.status(409).json({ error: err.message });
      return;
    }
    throw err;
  }
});

router.get('/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  const user = await userService.getUserById(id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json(user);
});

router.patch('/:id', async (req, res) => {
  try {
    const id   = parseInt(req.params.id, 10);
    const user = await userService.updateUser(id, req.body);
    res.json(user);
  } catch (err) {
    if (err instanceof ValidationError) {
      res.status(422).json({ error: 'Validation failed', details: err.errors() });
      return;
    }
    throw err;
  }
});

router.delete('/:id', async (req, res) => {
  const id = parseInt(req.params.id, 10);
  await userService.deleteUser(id);
  res.status(204).send();
});

export default router;
```

---

## Handling Relations

When including related Prisma data, define nested response schemas:

```typescript
// schemas/post.ts
import p from 'pydantic-ts';
import { UserResponse } from './user.js';

export const PostResponse = p.model({
  id:        p.int().positive(),
  title:     p.string(),
  body:      p.string(),
  published: p.bool(),
  createdAt: p.datetime().serialize((v) => (v as Date).toISOString()),
});

export const PostWithAuthorResponse = PostResponse.extend({
  author: UserResponse,
});
```

```typescript
// In service:
const row = await prisma.post.findUnique({
  where: { id },
  include: { author: true },
});

if (!row) return null;

// Nested model: PostWithAuthorResponse parses the 'author' key recursively
return PostWithAuthorResponse.parse(row).dump();
// {
//   id: 1,
//   title: '...',
//   body: '...',
//   published: true,
//   createdAt: '2024-06-01T...',
//   author: {
//     id: 1, name: 'Alice', email: '...', ...
//     // passwordHash not present — UserResponse omits it
//   }
// }
```

---

## Pattern Summary

```
HTTP Request
    │
    ▼
CreateUserSchema.parse(req.body)  ← throws ValidationError on bad input
    │
    ▼
Service layer (business logic + Prisma query)
    │
    ▼
UserResponse.parse(prismaRow).dump()  ← strips passwordHash, formats dates
    │
    ▼
HTTP Response (safe, typed JSON)
```

This pattern gives you:
- Automatic input validation with structured errors
- Runtime guarantee that Prisma's returned data matches your expected shape
- Clean API responses without manual field-picking or `delete row.passwordHash`
- TypeScript types flowing end-to-end without duplication
