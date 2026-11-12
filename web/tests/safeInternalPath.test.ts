import { describe, expect, it } from "vitest";
import { sanitizeInternalPath } from "../src/lib/server/safeInternalPath";

describe("sanitizeInternalPath", () => {
  it("accepts a plain internal path unchanged", () => {
    expect(sanitizeInternalPath("/sujets/sujet-1", "/notifications")).toBe("/sujets/sujet-1");
  });

  it("accepts an internal path with a hash fragment", () => {
    expect(sanitizeInternalPath("/sujets/sujet-1#argument-X", "/notifications")).toBe("/sujets/sujet-1#argument-X");
  });

  it("falls back for a protocol-relative path (open redirect to another host)", () => {
    expect(sanitizeInternalPath("//attaquant.example/phishing", "/notifications")).toBe("/notifications");
  });

  it("falls back for an absolute URL", () => {
    expect(sanitizeInternalPath("https://attaquant.example/phishing", "/notifications")).toBe("/notifications");
  });

  it("falls back for a path that does not start with a slash", () => {
    expect(sanitizeInternalPath("sujets/sujet-1", "/notifications")).toBe("/notifications");
  });
});
