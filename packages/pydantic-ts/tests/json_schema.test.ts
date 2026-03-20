import { describe, it, expect } from "vitest";
import p from "../src/index.js";

describe("json_schema", () => {
  const User = p.model({
    email: p.string().email().describe("User email"),
    age: p.int().ge(0).le(150),
    nickname: p.string().nullable().default(null),
  });

  it("generates $schema header", () => {
    const s = User.json_schema();
    expect(s["$schema"]).toBe("https://json-schema.org/draft/2020-12/schema");
  });

  it("emits required array for required fields", () => {
    const s = User.json_schema();
    const required = s["required"] as string[];
    expect(required).toContain("email");
    expect(required).toContain("age");
    expect(required).not.toContain("nickname");
  });

  it("emits string type with pattern for email", () => {
    const s = User.json_schema();
    const props = s["properties"] as Record<string, unknown>;
    const emailProp = props["email"] as Record<string, unknown>;
    expect(emailProp["type"]).toBe("string");
    expect(emailProp["pattern"]).toBeDefined();
  });

  it("emits description", () => {
    const s = User.json_schema();
    const props = s["properties"] as Record<string, unknown>;
    const emailProp = props["email"] as Record<string, unknown>;
    expect(emailProp["description"]).toBe("User email");
  });

  it("emits integer type with minimum/maximum", () => {
    const s = User.json_schema();
    const props = s["properties"] as Record<string, unknown>;
    const ageProp = props["age"] as Record<string, unknown>;
    expect(ageProp["type"]).toBe("integer");
    expect(ageProp["minimum"]).toBe(0);
    expect(ageProp["maximum"]).toBe(150);
  });

  it("emits anyOf for nullable field", () => {
    const s = User.json_schema();
    const props = s["properties"] as Record<string, unknown>;
    const nickProp = props["nickname"] as Record<string, unknown>;
    expect(nickProp["anyOf"]).toBeDefined();
  });

  it("emits oneOf with discriminator for discriminated union", () => {
    const Cat = p.model({ pet_type: p.literal("cat"), meows: p.bool() });
    const Dog = p.model({ pet_type: p.literal("dog"), barks: p.bool() });
    const Pet = p.discriminated_union("pet_type", [Cat, Dog]);
    const s = p.adapter(Pet).json_schema();
    expect(s["discriminator"]).toBeDefined();
    expect(s["oneOf"]).toHaveLength(2);
  });
});
