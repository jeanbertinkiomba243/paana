import { describe, expect, it } from "vitest";
import { slugify, toMajor, toMinor } from "./money";

describe("montants", () => {
  it("respecte les décimales de chaque devise", () => {
    expect(toMinor(5000, "XAF")).toBe(5000);
    expect(toMinor(12.5, "EUR")).toBe(1250);
    expect(toMajor(1250, "EUR")).toBe(12.5);
  });
  it("slugify", () => {
    expect(slugify("Ma Boutique Élégante !")).toBe("ma-boutique-elegante");
  });
});
