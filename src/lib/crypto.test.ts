import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { decryptSecret, encryptSecret, signPayload, verifyPayload } from "./crypto";

const key = randomBytes(32).toString("base64");

describe("chiffrement des tokens", () => {
  it("chiffre puis déchiffre", () => {
    const enc = encryptSecret("EAAB-token", key);
    expect(enc).not.toContain("EAAB");
    expect(decryptSecret(enc, key)).toBe("EAAB-token");
  });
  it("refuse une autre clé ou un texte modifié", () => {
    const enc = encryptSecret("secret", key);
    expect(() => decryptSecret(enc, randomBytes(32).toString("base64"))).toThrow();
    const parts = enc.split(".");
    parts[3] = Buffer.from("autre").toString("base64url");
    expect(() => decryptSecret(parts.join("."), key)).toThrow();
  });
});

describe("state OAuth signé", () => {
  it("vérifie la signature et l'expiration", () => {
    const t = signPayload({ storeId: "s1" }, "secret", 1000, 0);
    expect(verifyPayload<{ storeId: string }>(t, "secret", 500)?.storeId).toBe("s1");
    expect(verifyPayload(t, "secret", 2000)).toBeNull();
    expect(verifyPayload(t, "autre", 500)).toBeNull();
    expect(verifyPayload(t.replace(/^./, "x"), "secret", 500)).toBeNull();
  });
});
