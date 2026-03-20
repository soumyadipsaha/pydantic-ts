import { describe, it, expect } from "vitest";
import p, { ValidationError } from "../src/index.js";

const User = p.model({
  email: p.string().email(),
  age: p.int().ge(0).le(150),
  nickname: p.string().nullable().default(null),
});

describe("model — parse", () => {
  it("parses valid input", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    expect(user.email).toBe("a@b.com");
    expect(user.age).toBe(25);
    expect(user.nickname).toBe(null);
  });

  it("applies default for optional fields", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    expect(user.nickname).toBeNull();
  });

  it("throws ValidationError on missing required field", () => {
    expect(() => User.parse({ age: 25 })).toThrow(ValidationError);
  });

  it("throws on constraint violation", () => {
    expect(() => User.parse({ email: "a@b.com", age: -1 })).toThrow(ValidationError);
  });

  it("accumulates multiple errors", () => {
    const result = User.safe_parse({ email: "bad", age: -1 });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.error_count()).toBeGreaterThan(1);
  });
});

describe("model — safe_parse", () => {
  it("returns success:true on valid input", () => {
    const r = User.safe_parse({ email: "a@b.com", age: 30 });
    expect(r.success).toBe(true);
  });

  it("returns success:false with error on invalid input", () => {
    const r = User.safe_parse({ email: "bad" });
    expect(r.success).toBe(false);
  });
});

describe("model — dump / dump_json", () => {
  it("dump returns plain object", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    const obj = user.dump();
    expect(obj).toEqual({ email: "a@b.com", age: 25, nickname: null });
  });

  it("dump_json returns JSON string", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    const json = JSON.parse(user.dump_json());
    expect(json.email).toBe("a@b.com");
  });

  it("dump with exclude_unset omits defaulted fields", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    const obj = user.dump({ exclude_unset: true });
    expect(obj).not.toHaveProperty("nickname");
  });
});

describe("model — copy", () => {
  it("returns a new instance with updated fields", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    const updated = user.copy({ age: 30 });
    expect(updated.age).toBe(30);
    expect(updated.email).toBe("a@b.com");
  });

  it("validates the update", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    expect(() => user.copy({ age: -5 })).toThrow(ValidationError);
  });
});

describe("model — fields_set", () => {
  it("only contains explicitly provided fields", () => {
    const user = User.parse({ email: "a@b.com", age: 25 });
    expect(user.fields_set.has("email")).toBe(true);
    expect(user.fields_set.has("age")).toBe(true);
    expect(user.fields_set.has("nickname")).toBe(false);
  });
});

describe("model — field validator", () => {
  const NormalizedUser = p.model({
    email: p.string().email().validate((v) => v.toLowerCase()),
    age: p.int().ge(0),
  });

  it("runs field validator and transforms value", () => {
    const u = NormalizedUser.parse({ email: "USER@EXAMPLE.COM", age: 30 });
    expect(u.email).toBe("user@example.com");
  });
});

describe("model — model validator", () => {
  const RangeModel = p.model({
    start: p.int(),
    end: p.int(),
  }).validate((self) => {
    if (self.end <= self.start) throw new Error("end must be after start");
    return self;
  });

  it("passes when valid", () => {
    expect(() => RangeModel.parse({ start: 1, end: 5 })).not.toThrow();
  });

  it("throws when model validator fails", () => {
    expect(() => RangeModel.parse({ start: 5, end: 1 })).toThrow("end must be after start");
  });
});

describe("model — serializer", () => {
  const SecretUser = p.model({
    email: p.string().email(),
    password: p.string(),
  }).serialize("password", () => "***");

  it("applies field serializer in dump()", () => {
    const user = SecretUser.parse({ email: "a@b.com", password: "supersecret" });
    expect(user.dump().password).toBe("***");
  });
});

describe("model — partial()", () => {
  it("allows missing required fields", () => {
    const PartialUser = User.partial();
    expect(() => PartialUser.parse({})).not.toThrow();
  });
});

describe("model — extend()", () => {
  it("adds new fields to the schema", () => {
    const AdminUser = User.extend({ role: p.string() });
    const u = AdminUser.parse({ email: "a@b.com", age: 30, role: "admin" });
    expect(u.role).toBe("admin");
  });
});

describe("model — pick() / omit()", () => {
  it("pick returns schema with only selected fields", () => {
    const EmailOnly = User.pick("email");
    const u = EmailOnly.parse({ email: "a@b.com" });
    expect(u.email).toBe("a@b.com");
  });

  it("omit removes specified fields", () => {
    const NoNickname = User.omit("nickname");
    const u = NoNickname.parse({ email: "a@b.com", age: 25 });
    expect(u).not.toHaveProperty("nickname");
  });
});

describe("model — nested model", () => {
  const Address = p.model({ street: p.string(), city: p.string() });
  const Person = p.model({ name: p.string(), address: Address });

  it("validates and parses nested model", () => {
    const p_ = Person.parse({ name: "Alice", address: { street: "1 Main St", city: "NY" } });
    expect(p_.address.city).toBe("NY");
  });
});

describe("discriminated union", () => {
  const Cat = p.model({ pet_type: p.literal("cat"), meows: p.bool() });
  const Dog = p.model({ pet_type: p.literal("dog"), barks: p.bool() });
  const Pet = p.discriminated_union("pet_type", [Cat, Dog]);

  it("routes to correct variant", () => {
    const pet = p.adapter(Pet).parse({ pet_type: "cat", meows: true });
    expect((pet as { meows: boolean }).meows).toBe(true);
  });

  it("fails when discriminator does not match any variant", () => {
    expect(() => p.adapter(Pet).parse({ pet_type: "fish" })).toThrow();
  });
});
