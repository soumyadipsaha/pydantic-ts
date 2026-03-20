import { describe, it, expect } from "vitest";
import p, { ValidationError } from "../src/index.js";
import { root_model, validate_call } from "../src/index.js";

// ---------------------------------------------------------------------------
// New types
// ---------------------------------------------------------------------------

describe("uuid", () => {
  it("accepts valid UUID", () => {
    const v = p.adapter(p.uuid()).parse("550e8400-e29b-41d4-a716-446655440000");
    expect(v).toBe("550e8400-e29b-41d4-a716-446655440000");
  });
  it("normalises to lowercase", () => {
    const v = p.adapter(p.uuid()).parse("550E8400-E29B-41D4-A716-446655440000");
    expect(v).toBe("550e8400-e29b-41d4-a716-446655440000");
  });
  it("rejects invalid UUID", () => {
    expect(() => p.adapter(p.uuid()).parse("not-a-uuid")).toThrow(ValidationError);
  });
});

describe("date", () => {
  it("parses YYYY-MM-DD string", () => {
    const d = p.adapter(p.date()).parse("2024-06-15");
    expect(d).toBeInstanceOf(Date);
  });
  it("accepts Date object", () => {
    const d = p.adapter(p.date()).parse(new Date("2024-01-01"));
    expect(d).toBeInstanceOf(Date);
  });
  it("rejects invalid string", () => {
    expect(() => p.adapter(p.date()).parse("not-a-date")).toThrow();
  });
});

describe("enum", () => {
  const Status = p.enum(["active", "inactive", "pending"] as const);
  it("accepts valid value", () => {
    expect(p.adapter(Status).parse("active")).toBe("active");
  });
  it("rejects value not in enum", () => {
    expect(() => p.adapter(Status).parse("banned")).toThrow(ValidationError);
  });
});

describe("set", () => {
  it("accepts array and returns Set", () => {
    const s = p.adapter(p.set(p.string())).parse(["a", "b", "a"]);
    expect(s).toBeInstanceOf(Set);
    expect(s.size).toBe(2); // deduped
  });
  it("accepts Set input", () => {
    const s = p.adapter(p.set(p.int())).parse(new Set([1, 2, 3]));
    expect(s.size).toBe(3);
  });
});

describe("secret_str", () => {
  it("validates as string", () => {
    const m = p.model({ pw: p.secret_str() });
    const obj = m.parse({ pw: "s3cr3t" });
    expect(obj.pw).toBe("s3cr3t");
  });
  it("hides value in dump()", () => {
    const m = p.model({ pw: p.secret_str() });
    const obj = m.parse({ pw: "s3cr3t" });
    expect(obj.dump().pw).toBe("**********");
  });
});

// ---------------------------------------------------------------------------
// New model methods
// ---------------------------------------------------------------------------

describe("model_validate / model_validate_json", () => {
  const User = p.model({ email: p.string().email(), age: p.int() });

  it("model_validate is alias for parse", () => {
    const u = User.model_validate({ email: "a@b.com", age: 25 });
    expect(u.age).toBe(25);
  });

  it("model_validate_json parses from JSON string", () => {
    const json = JSON.stringify({ email: "a@b.com", age: 25 });
    const u = User.model_validate_json(json);
    expect(u.email).toBe("a@b.com");
  });
});

describe("model_construct", () => {
  const User = p.model({ email: p.string().email(), age: p.int() });

  it("bypasses validation", () => {
    const u = User.model_construct({ email: "not-an-email", age: -1 });
    expect(u.email).toBe("not-an-email");
    expect(u.age).toBe(-1);
  });
});

describe("dump options", () => {
  const Profile = p.model({
    name: p.string(),
    email: p.string().email(),
    bio: p.string().nullable().default(null),
  });

  it("exclude_none omits null values", () => {
    const p_ = Profile.parse({ name: "Alice", email: "a@b.com" });
    const obj = p_.dump({ exclude_none: true });
    expect(obj).not.toHaveProperty("bio");
  });

  it("exclude_defaults omits fields at their default value", () => {
    const p_ = Profile.parse({ name: "Alice", email: "a@b.com" });
    const obj = p_.dump({ exclude_defaults: true });
    expect(obj).not.toHaveProperty("bio");
  });

  it("include selects only specified fields", () => {
    const p_ = Profile.parse({ name: "Alice", email: "a@b.com" });
    const obj = p_.dump({ include: new Set(["name"]) });
    expect(obj).toHaveProperty("name");
    expect(obj).not.toHaveProperty("email");
  });

  it("exclude removes specified fields", () => {
    const p_ = Profile.parse({ name: "Alice", email: "a@b.com" });
    const obj = p_.dump({ exclude: new Set(["email"]) });
    expect(obj).not.toHaveProperty("email");
    expect(obj).toHaveProperty("name");
  });

  it("by_alias outputs alias keys", () => {
    const Schema = p.model({ first_name: p.string().alias("firstName") });
    const s = Schema.parse({ firstName: "Alice" });
    const obj = s.dump({ by_alias: true });
    expect(obj).toHaveProperty("firstName");
    expect(obj).not.toHaveProperty("first_name");
  });

  it("dump_json converts Date to ISO string", () => {
    const Event = p.model({ name: p.string(), at: p.datetime() });
    const e = Event.parse({ name: "Launch", at: "2024-01-01T00:00:00.000Z" });
    const json = JSON.parse(e.dump_json());
    expect(typeof json.at).toBe("string");
    expect(json.at).toContain("2024");
  });
});

describe("validate_before on field", () => {
  const TrimmedUser = p.model({
    name: p.string().validate_before((v) => typeof v === "string" ? v.trim() : v),
  });

  it("trims whitespace before type validation", () => {
    const u = TrimmedUser.parse({ name: "  Alice  " });
    expect(u.name).toBe("Alice");
  });
});

describe("validate_before on model", () => {
  const Schema = p.model({ value: p.int() })
    .validate_before((raw) => {
      // Rename 'val' → 'value' before field validation
      if ("val" in raw && !("value" in raw)) return { ...raw, value: raw["val"] };
      return raw;
    });

  it("preprocesses raw input before field validation", () => {
    const s = Schema.parse({ val: 42 });
    expect(s.value).toBe(42);
  });
});

describe("model config — extra fields", () => {
  it("forbid rejects extra fields", () => {
    const S = p.model({ a: p.string() }).with_config({ extra: "forbid" });
    expect(() => S.parse({ a: "ok", b: "extra" })).toThrow(ValidationError);
  });

  it("ignore silently drops extra fields", () => {
    const S = p.model({ a: p.string() }).with_config({ extra: "ignore" });
    const obj = S.parse({ a: "ok", b: "extra" });
    expect(obj.dump()).not.toHaveProperty("b");
  });

  it("allow includes extra fields in output", () => {
    const S = p.model({ a: p.string() }).with_config({ extra: "allow" });
    const obj = S.parse({ a: "ok", b: "extra" });
    expect(obj.dump()).toHaveProperty("b", "extra");
  });
});

describe("computed_field", () => {
  const User = p.model({
    first_name: p.string(),
    last_name: p.string(),
  }).computed_field("full_name", (d) => `${d["first_name"]} ${d["last_name"]}`);

  it("computes value from other fields", () => {
    const u = User.parse({ first_name: "Alice", last_name: "Smith" });
    expect(u.full_name).toBe("Alice Smith");
  });

  it("includes computed field in dump()", () => {
    const u = User.parse({ first_name: "Alice", last_name: "Smith" });
    expect(u.dump().full_name).toBe("Alice Smith");
  });
});

describe("root_model", () => {
  const IntList = root_model(p.array(p.int()));

  it("parses the root value", () => {
    const r = IntList.parse([1, 2, 3]);
    expect(r.root).toEqual([1, 2, 3]);
  });

  it("dumps the root value", () => {
    const r = IntList.parse([1, 2]);
    expect(r.dump()).toEqual([1, 2]);
    expect(r.dump_json()).toBe("[1,2]");
  });

  it("throws on invalid root", () => {
    expect(() => IntList.parse("not-an-array")).toThrow(ValidationError);
  });
});

describe("validate_call", () => {
  const createUser = validate_call(
    { email: p.string().email(), age: p.int().ge(0) },
    ({ email, age }) => ({ email, age, id: "123" }),
  );

  it("passes through valid args", () => {
    const result = createUser({ email: "a@b.com", age: 25 });
    expect(result.email).toBe("a@b.com");
  });

  it("throws ValidationError on invalid args", () => {
    expect(() => createUser({ email: "bad", age: -1 })).toThrow(ValidationError);
  });
});
