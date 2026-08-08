import { describe, it, expect } from "vitest";
import { isSafeHttpUrl, validateInteractionConfig } from "./safe-url";

describe("isSafeHttpUrl", () => {
  it("accepts https URLs", () => {
    expect(isSafeHttpUrl("https://example.com/planos")).toBe(true);
    expect(isSafeHttpUrl("https://example.com/path?q=1#frag")).toBe(true);
  });

  it("accepts http URLs", () => {
    expect(isSafeHttpUrl("http://example.com")).toBe(true);
  });

  it("rejects javascript: URLs", () => {
    expect(isSafeHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeHttpUrl("JaVaScRiPt:alert(1)")).toBe(false);
    expect(isSafeHttpUrl(" javascript:alert(1)")).toBe(false);
  });

  it("rejects data: and other schemes", () => {
    expect(isSafeHttpUrl("data:text/html,<script>alert(1)</script>")).toBe(false);
    expect(isSafeHttpUrl("vbscript:msgbox(1)")).toBe(false);
    expect(isSafeHttpUrl("file:///etc/passwd")).toBe(false);
  });

  it("rejects malformed or relative URLs", () => {
    expect(isSafeHttpUrl("not a url")).toBe(false);
    expect(isSafeHttpUrl("/relative/path")).toBe(false);
    expect(isSafeHttpUrl("example.com")).toBe(false);
    expect(isSafeHttpUrl("")).toBe(false);
    expect(isSafeHttpUrl("https://")).toBe(false);
  });
});

describe("validateInteractionConfig (interaction create/update path)", () => {
  it("accepts the editor's default button config (empty url)", () => {
    // Mirrors AddInteractionMenu's initial button config
    expect(
      validateInteractionConfig({ url: "", headline: "Chamada para ação" } as { url?: string }),
    ).toBeNull();
  });

  it("accepts configs without url (lead_form, quiz)", () => {
    expect(validateInteractionConfig({})).toBeNull();
    expect(validateInteractionConfig(undefined)).toBeNull();
  });

  it("accepts a configured https url", () => {
    expect(validateInteractionConfig({ url: "https://example.com/planos" })).toBeNull();
  });

  it("rejects unsafe or malformed urls", () => {
    expect(validateInteractionConfig({ url: "javascript:alert(1)" })).toMatch(/http\(s\)/);
    expect(validateInteractionConfig({ url: "https://" })).toMatch(/http\(s\)/);
    expect(validateInteractionConfig({ url: "not a url" })).toMatch(/http\(s\)/);
  });
});
