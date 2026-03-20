# Drizzle ORM Integration

[Drizzle ORM](https://orm.drizzle.team/) handles SQL queries and migrations. `pydantic-ts` sits at the boundary — validate before inserting, serialize after selecting. Because constraints are expressed in plain TypeScript, it is straightforward to keep the Drizzle column definitions and the pydantic-ts schemas in sync.

---

## Installation

```bash
npm install drizzle-orm pydantic-ts
npm install -D drizzle-kit
```

---

## Drizzle Schema

```typescript
// db/schema.ts
import { pgTable, serial, text, integer, boolean, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id:           serial('id').primaryKey(),
  name:         text('name').notNull(),
  email:        text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  age:          integer('age').notNull(),
  role:         text('role').notNull().default('viewer'),
  active:       boolean('active').notNull().default(true),
  createdAt:    timestamp('created_at').notNull().defaultNow(),
  updatedAt:    timestamp('updated_at').notNull().defaultNow(),
});

export const posts = pgTable('posts', {
  id:        serial('id').primaryKey(),
  authorId:  integer('author_id').notNull().references(() => users.id),
  title:     text('title').notNull(),
  body:      text('body').notNull(),
  published: boolean('published').notNull().default(false),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
```

---

## pydantic-ts API Schemas

Define pydantic-ts schemas alongside your Drizzle tables. Shared constraints (length limits, numeric bounds) are written once in the pydantic-ts schema and can be cross-checked against the DB definition during code review.

```typescript
// schemas/user.ts
import p from 'pydantic-ts';

// ── Input schema (what callers send) ─────────────────────────────────────────

export const CreateUserSchema = p.model({
  name:     p.string().min_length(1).max_length(100),
  email:    p.string().email().max_length(255),
  password: p.string().min_length(8).max_length(72),
  age:      p.int().ge(0).le(150),
  role:     p.union([p.literal('admin'), p.literal('viewer')]).default('viewer'),
});

export const UpdateUserSchema = p.model({
  name:   p.string().min_length(1).max_length(100).nullable().default(null),
  age:    p.int().ge(0).le(150).nullable().default(null),
  active: p.bool().nullable().default(null),
});

// ── Internal schema (DB row → typed object) ───────────────────────────────────

export const UserRecord = p.model({
  id:           p.int().positive(),
  name:         p.string(),
  email:        p.string(),
  passwordHash: p.string(),
  age:          p.int().nonnegative(),
  role:         p.string(),
  active:       p.bool(),
  createdAt:    p.datetime(),
  updatedAt:    p.datetime(),
});

// ── Response schema (what the API returns) ────────────────────────────────────

export const UserResponse = UserRecord
  .omit('passwordHash')     // never expose hash
  .serialize('createdAt', (v) => (v as Date).toISOString())
  .serialize('updatedAt',  (v) => (v as Date).toISOString());

// TypeScript types
export type CreateUserInput = p.infer<typeof CreateUserSchema>;
export type UpdateUserInput = p.infer<typeof UpdateUserSchema>;
```

---

## Validate Before Insert

```typescript
// services/user.service.ts
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { users } from '../db/schema.js';
import {
  CreateUserSchema,
  UpdateUserSchema,
  UserRecord,
  UserResponse,
} from '../schemas/user.js';
import bcrypt from 'bcryptjs';

export async function createUser(rawInput: unknown) {
  // 1. Validate input — throws ValidationError if invalid
  const input = CreateUserSchema.parse(rawInput);

  // 2. Business logic
  const existing = await db.select().from(users).where(eq(users.email, input.email)).limit(1);
  if (existing.length > 0) {
    throw new Error('Email already in use');
  }

  // 3. Hash password, then insert
  const passwordHash = await bcrypt.hash(input.password, 12);

  const [row] = await db.insert(users).values({
    name:         input.name,
    email:        input.email,
    passwordHash,
    age:          input.age,
    role:         input.role,
  }).returning();

  // 4. Parse DB row into typed model, return serialized response
  const user = UserRecord.parse(row);
  return user.dump();  // omits passwordHash, serializes dates
}
```

---

## Select and Serialize

```typescript
export async function getUserById(id: number) {
  const rows = await db
    .select()
    .from(users)
    .where(eq(users.id, id))
    .limit(1);

  if (rows.length === 0) return null;

  // Parse the raw DB row — validates types from the DB layer
  const user = UserRecord.parse(rows[0]);

  // Dump with serializers applied (dates → strings, hash removed)
  return user.dump();
}

export async function listUsers() {
  const rows = await db.select().from(users);
  return rows.map((row) => UserRecord.parse(row).dump());
}
```

---

## Partial Updates with `exclude_unset`

Use `exclude_unset: true` to build a minimal `SET` clause — only update what was actually provided:

```typescript
export async function updateUser(id: number, rawInput: unknown) {
  // Validate — all fields have null defaults so nothing is "required"
  const input = UpdateUserSchema.parse(rawInput);

  // Build patch from only the fields the caller explicitly set
  const patch = input.dump({ exclude_unset: true });
  // e.g. if caller sent { name: 'Bob' }: { name: 'Bob' }
  //      if caller sent { age: 30, active: false }: { age: 30, active: false }

  if (Object.keys(patch).length === 0) {
    throw new Error('No fields to update');
  }

  const [row] = await db
    .update(users)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(users.id, id))
    .returning();

  if (!row) return null;

  return UserRecord.parse(row).dump();
}
```

---

## Working with Relations

When loading related data (e.g., posts with author), parse each sub-object individually:

```typescript
// schemas/post.ts
import p from 'pydantic-ts';
import { UserResponse } from './user.js';

export const PostRecord = p.model({
  id:        p.int().positive(),
  authorId:  p.int().positive(),
  title:     p.string(),
  body:      p.string(),
  published: p.bool(),
  createdAt: p.datetime(),
});

export const PostWithAuthorResponse = p.model({
  id:        p.int().positive(),
  title:     p.string(),
  body:      p.string(),
  published: p.bool(),
  createdAt: p.datetime().serialize((v) => (v as Date).toISOString()),
  author:    UserResponse,
});
```

```typescript
// services/post.service.ts
import { eq } from 'drizzle-orm';
import { db } from '../db/client.js';
import { posts, users } from '../db/schema.js';
import { PostWithAuthorResponse, PostRecord } from '../schemas/post.js';
import { UserRecord } from '../schemas/user.js';

export async function getPostWithAuthor(postId: number) {
  const rows = await db
    .select()
    .from(posts)
    .innerJoin(users, eq(posts.authorId, users.id))
    .where(eq(posts.id, postId))
    .limit(1);

  if (rows.length === 0) return null;

  const { posts: postRow, users: userRow } = rows[0];

  return PostWithAuthorResponse.parse({
    ...postRow,
    author: userRow,
  }).dump();
}
```

---

## Type Safety: DB → Service → HTTP

The pattern establishes clear type safety across all layers:

```
raw DB row  →  UserRecord.parse()  →  ParsedModel  →  .dump()  →  plain object (response)
                   ^                                      ^
               validates DB types                   applies serializers
               (paranoia check)                     (strips hash, formats dates)
```

This ensures:
- If a DB column type changes, `UserRecord.parse()` will surface the mismatch at runtime
- API responses never accidentally include internal fields
- TypeScript types flow end-to-end from DB schema to HTTP response
