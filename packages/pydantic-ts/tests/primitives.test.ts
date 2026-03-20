import { describe, it, expect } from "vitest";
import p, { ValidationError } from "../src/index.js";

describe("string", () => {
  it("accepts a valid string", () => {
    const s = p.adapter(p.string());
    expect(s.parse("hello")).toBe("hello");
  });

  it("rejects non-string", () => {
    const s = p.adapter(p.string());
    expect(() => s.parse(42)).toThrow(ValidationError);
  });

  it("validates min_length", () => {
    const s = p.adapter(p.string().min_length(3));
    expect(() => s.parse("ab")).toThrow("too short");
    expect(s.parse("abc")).toBe("abc");
  });

  it("validates max_length", () => {
    const s = p.adapter(p.string().max_length(5));
    expect(() => s.parse("toolong")).toThrow("too long");
    expect(s.parse("ok")).toBe("ok");
  });

  it("validates pattern", () => {
    const s = p.adapter(p.string().pattern(/^\d+$/));
    expect(() => s.parse("abc")).toThrow("pattern");
    expect(s.parse("123")).toBe("123");
  });

  it("validates email shorthand", () => {
    const s = p.adapter(p.string().email());
    expect(() => s.parse("notanemail")).toThrow();
    expect(s.parse("user@example.com")).toBe("user@example.com");
  });
});

describe("int", () => {
  it("accepts integer", () => {
    expect(p.adapter(p.int()).parse(5)).toBe(5);
  });

  it("rejects float", () => {
    expect(() => p.adapter(p.int()).parse(5.5)).toThrow(ValidationError);
  });

  it("validates ge/le", () => {
    const s = p.adapter(p.int().ge(0).le(100));
    expect(() => s.parse(-1)).toThrow();
    expect(() => s.parse(101)).toThrow();
    expect(s.parse(50)).toBe(50);
  });
});

describe("float", () => {
  it("accepts number", () => {
    expect(p.adapter(p.float()).parse(3.14)).toBe(3.14);
  });

  it("rejects string", () => {
    expect(() => p.adapter(p.float()).parse("3.14")).toThrow();
  });
});

describe("bool", () => {
  it("accepts booleans", () => {
    expect(p.adapter(p.bool()).parse(true)).toBe(true);
    expect(p.adapter(p.bool()).parse(false)).toBe(false);
  });

  it("rejects non-bool", () => {
    expect(() => p.adapter(p.bool()).parse(1)).toThrow();
  });
});

describe("datetime", () => {
  it("accepts Date object", () => {
    const d = new Date("2024-01-01");
    expect(p.adapter(p.datetime()).parse(d)).toStrictEqual(d);
  });

  it("parses ISO string", () => {
    const result = p.adapter(p.datetime()).parse("2024-01-01T00:00:00.000Z");
    expect(result).toBeInstanceOf(Date);
  });

  it("rejects invalid date string", () => {
    expect(() => p.adapter(p.datetime()).parse("not-a-date")).toThrow();
  });
});

describe("literal", () => {
  it("accepts matching literal", () => {
    expect(p.adapter(p.literal("cat")).parse("cat")).toBe("cat");
  });

  it("rejects non-matching", () => {
    expect(() => p.adapter(p.literal("cat")).parse("dog")).toThrow();
  });
});

describe("nullable", () => {
  it("accepts null", () => {
    expect(p.adapter(p.string().nullable()).parse(null)).toBe(null);
  });

  it("accepts underlying type", () => {
    expect(p.adapter(p.string().nullable()).parse("hello")).toBe("hello");
  });

  it("rejects invalid type", () => {
    expect(() => p.adapter(p.string().nullable()).parse(42)).toThrow();
  });
});

describe("array", () => {
  it("validates array of strings", () => {
    const s = p.adapter(p.array(p.string()));
    expect(s.parse(["a", "b"])).toEqual(["a", "b"]);
  });

  it("rejects non-array", () => {
    expect(() => p.adapter(p.array(p.string())).parse("not-array")).toThrow();
  });

  it("propagates item errors with index loc", () => {
    const result = p.adapter(p.array(p.int())).safe_parse([1, "bad", 3]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.errors()[0]!.loc).toContain(1);
    }
  });
});

describe("dict", () => {
  it("validates record", () => {
    const s = p.adapter(p.dict(p.string(), p.int()));
    expect(s.parse({ a: 1, b: 2 })).toEqual({ a: 1, b: 2 });
  });
});

describe("union", () => {
  it("matches first valid variant", () => {
    const s = p.adapter(p.union([p.string(), p.int()]));
    expect(s.parse("hello")).toBe("hello");
    expect(s.parse(42)).toBe(42);
  });

  it("fails if no variant matches", () => {
    const s = p.adapter(p.union([p.string(), p.int()]));
    expect(() => s.parse(true)).toThrow();
  });
});
