import { createHash, createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { buildServerEvent, buildUserData, fbcFromClickId, sendCapiEvents } from "./capi";
import { appSecretProof, GraphError, listAdAccounts } from "./graph";
import { buildAuthorizeUrl, exchangeCode } from "./oauth";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const cfg = {
  appId: "123",
  appSecret: "shh",
  graphVersion: "v26.0",
  redirectUri: "https://paana.test/api/meta/callback",
  loginConfigId: undefined as string | undefined,
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

describe("OAuth", () => {
  it("URL avec scopes quand pas de config Login for Business", () => {
    const u = new URL(buildAuthorizeUrl(cfg, "st"));
    expect(u.origin + u.pathname).toBe("https://www.facebook.com/v26.0/dialog/oauth");
    expect(u.searchParams.get("scope")).toBe("ads_management,ads_read,business_management");
    expect(u.searchParams.get("state")).toBe("st");
  });
  it("URL avec config_id quand configuré", () => {
    const u = new URL(buildAuthorizeUrl({ ...cfg, loginConfigId: "999" }, "st"));
    expect(u.searchParams.get("config_id")).toBe("999");
    expect(u.searchParams.get("scope")).toBeNull();
  });
  it("échange le code puis demande un token longue durée", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ access_token: "short", expires_in: 3600 }))
      .mockResolvedValueOnce(json({ access_token: "long", expires_in: 5184000 }));
    const t = await exchangeCode("CODE", cfg, f);
    expect(t.accessToken).toBe("long");
    expect(String(f.mock.calls[1][0])).toContain("grant_type=fb_exchange_token");
  });
  it("garde un token utilisateur système (sans expiration) tel quel", async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ access_token: "sys" }));
    expect(await exchangeCode("CODE", cfg, f)).toEqual({ accessToken: "sys", expiresAt: null });
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("Graph API", () => {
  it("ajoute appsecret_proof et suit la pagination", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ data: [{ id: "act_1" }], paging: { cursors: { after: "A" }, next: "x" } }))
      .mockResolvedValueOnce(json({ data: [{ id: "act_2" }] }));
    const res = await listAdAccounts("tok", { version: "v26.0", appSecret: "shh", fetchImpl: f });
    expect(res.map((a) => a.id)).toEqual(["act_1", "act_2"]);
    const url = new URL(String(f.mock.calls[0][0]));
    expect(url.searchParams.get("appsecret_proof")).toBe(createHmac("sha256", "shh").update("tok").digest("hex"));
    expect(new URL(String(f.mock.calls[1][0])).searchParams.get("after")).toBe("A");
  });
  it("détecte un token expiré", async () => {
    const f = vi.fn().mockResolvedValue(json({ error: { message: "expired", code: 190 } }, 400));
    const err = await listAdAccounts("tok", { version: "v26.0", appSecret: "shh", fetchImpl: f }).catch((e) => e);
    expect(err).toBeInstanceOf(GraphError);
    expect(err.isAuthError).toBe(true);
  });
  it("appSecretProof", () => {
    expect(appSecretProof("a", "b")).toHaveLength(64);
  });
});

describe("Conversions API", () => {
  it("normalise et hache les données client", () => {
    const u = buildUserData({
      email: "  Jean@Example.COM ",
      phone: "+242 06 123 45 67",
      firstName: "Jean",
      city: "Pointe-Noire",
      clientIp: "1.2.3.4",
      fbp: "fb.1.1.2",
    });
    expect(u.em).toEqual([sha("jean@example.com")]);
    expect(u.ph).toEqual([sha("242061234567")]);
    expect(u.fn).toEqual([sha("jean")]);
    expect(u.ct).toEqual([sha("pointenoire")]);
    expect(u.client_ip_address).toBe("1.2.3.4");
    expect(u.fbp).toBe("fb.1.1.2");
    expect(u).not.toHaveProperty("ln");
  });
  it("construit l'événement avec event_id pour la déduplication", () => {
    const e = buildServerEvent({
      eventName: "Purchase",
      eventId: "purchase.o1",
      eventTime: 1700000000,
      eventSourceUrl: "https://x/s/a",
      user: {},
      customData: { currency: "XAF", value: 5000 },
    });
    expect(e).toMatchObject({
      event_name: "Purchase",
      event_id: "purchase.o1",
      action_source: "website",
      event_time: 1700000000,
      custom_data: { value: 5000 },
    });
  });
  it("envoie au pixel de la boutique avec le code de test", async () => {
    const f = vi.fn().mockResolvedValue(json({ events_received: 1, fbtrace_id: "t" }));
    await sendCapiEvents(
      "1728902694528494",
      "tok",
      [{ eventName: "PageView", eventId: "e1", eventSourceUrl: "https://x", user: {} }],
      { version: "v26.0", appSecret: "shh", fetchImpl: f, testEventCode: "TEST1" },
    );
    expect(String(f.mock.calls[0][0])).toBe("https://graph.facebook.com/v26.0/1728902694528494/events");
    const body = JSON.parse(f.mock.calls[0][1].body);
    expect(body.test_event_code).toBe("TEST1");
    expect(body.data[0].event_id).toBe("e1");
    expect(body.appsecret_proof).toBeDefined();
  });
  it("fbc depuis fbclid", () => {
    expect(fbcFromClickId("abc", 42)).toBe("fb.1.42.abc");
    expect(fbcFromClickId(null)).toBeUndefined();
  });
});
