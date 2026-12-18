import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import {
  adsDateTime,
  buildEnhancement,
  listAdsCustomers,
  listWebConversionActions,
  sendToFromSnippet,
  uploadEnhancements,
} from "./ads";
import { ensureMeasurementProtocolSecret, listGa4Properties, listWebStreams, sendMeasurementProtocol, USER_DATA_ACK } from "./analytics";
import { clientIdFromGaCookie, gclidFromCookie, sessionCookieName, sessionIdFromCookie } from "./cookies";
import { ga4ParamsFrom, isAdsSendTo, isMeasurementId } from "./events";
import { hashedEmail, hashedPhone, normalizeEmail, normalizePhoneE164 } from "./hashing";
import { errorFrom, GoogleApiError } from "./http";
import { buildAuthorizeUrl, exchangeCode, SCOPE_ADS } from "./oauth";

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const cfg = {
  clientId: "cid.apps.googleusercontent.com",
  clientSecret: "shh",
  redirectUri: "https://paana.test/api/google/callback",
  adsEnabled: true,
  adsDeveloperToken: undefined as string | undefined,
  adsApiVersion: "v26",
};
const body = (f: ReturnType<typeof vi.fn>, i = 0) => JSON.parse(f.mock.calls[i][1].body);
const hdr = (f: ReturnType<typeof vi.fn>, i = 0) => f.mock.calls[i][1].headers as Record<string, string>;

describe("OAuth Google", () => {
  it("demande un refresh token, PKCE et les scopes Analytics + Ads", () => {
    const u = new URL(buildAuthorizeUrl(cfg, "st", "chal"));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toContain("consent");
    expect(u.searchParams.get("code_challenge_method")).toBe("S256");
    expect(u.searchParams.get("scope")).toContain(SCOPE_ADS);
    expect(u.searchParams.get("scope")).toContain("analytics.edit");
  });
  it("Google Ads désactivé : ne demande pas l'accès Google Ads", () => {
    const u = new URL(buildAuthorizeUrl({ ...cfg, adsEnabled: false }, "st", "chal"));
    expect(u.searchParams.get("scope")).not.toContain(SCOPE_ADS);
  });
  it("échange le code avec le vérificateur PKCE", async () => {
    const f = vi.fn().mockResolvedValue(json({ access_token: "a", refresh_token: "r", expires_in: 3599, scope: "openid email" }));
    const t = await exchangeCode("CODE", "VER", cfg, f);
    expect(t.refreshToken).toBe("r");
    expect(t.scopes).toEqual(["openid", "email"]);
    const sent = new URLSearchParams(f.mock.calls[0][1].body);
    expect(sent.get("code_verifier")).toBe("VER");
    expect(sent.get("grant_type")).toBe("authorization_code");
  });
  it("refuse une réponse sans refresh token", async () => {
    const f = vi.fn().mockResolvedValue(json({ access_token: "a", expires_in: 3599 }));
    await expect(exchangeCode("CODE", "VER", cfg, f)).rejects.toBeInstanceOf(GoogleApiError);
  });
  it("invalid_grant = reconnexion nécessaire", () => {
    expect(errorFrom({ error: "invalid_grant", error_description: "Token has been expired or revoked." }, 400).isAuthError).toBe(true);
  });
});

describe("Google Analytics", () => {
  it("liste les propriétés et les flux Web", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(
        json({
          accountSummaries: [
            { account: "accounts/1", displayName: "Jean", propertySummaries: [{ property: "properties/9", displayName: "Boutique" }] },
          ],
        }),
      )
      .mockResolvedValueOnce(
        json({
          dataStreams: [
            { name: "properties/9/dataStreams/5", type: "WEB_DATA_STREAM", displayName: "Web", webStreamData: { measurementId: "G-ABC123" } },
            { name: "properties/9/dataStreams/6", type: "ANDROID_APP_DATA_STREAM", displayName: "App" },
          ],
        }),
      );
    const props = await listGa4Properties("tok", f);
    expect(props).toEqual([{ property: "properties/9", displayName: "Boutique", account: "accounts/1", accountName: "Jean" }]);
    expect(hdr(f).authorization).toBe("Bearer tok");
    const streams = await listWebStreams("properties/9", "tok", f);
    expect(streams.map((s) => s.measurementId)).toEqual(["G-ABC123"]);
    expect(await listWebStreams("../evil", "tok", f)).toEqual([]);
  });
  it("réutilise le secret PAANA, sinon accepte les conditions puis le crée", async () => {
    const reuse = vi.fn().mockResolvedValue(json({ measurementProtocolSecrets: [{ name: "x", displayName: "PAANA", secretValue: "S1" }] }));
    expect(await ensureMeasurementProtocolSecret("properties/9", "properties/9/dataStreams/5", "tok", reuse)).toBe("S1");
    expect(reuse).toHaveBeenCalledTimes(1);

    const create = vi
      .fn()
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({ name: "y", displayName: "PAANA", secretValue: "S2" }));
    expect(await ensureMeasurementProtocolSecret("properties/9", "properties/9/dataStreams/5", "tok", create)).toBe("S2");
    expect(String(create.mock.calls[1][0])).toBe(
      "https://analyticsadmin.googleapis.com/v1beta/properties/9:acknowledgeUserDataCollection",
    );
    expect(body(create, 1).acknowledgement).toBe(USER_DATA_ACK);
    expect(body(create, 2)).toEqual({ displayName: "PAANA" });
  });
  it("Measurement Protocol : envoie au flux de la boutique, mode validation", async () => {
    const f = vi.fn().mockResolvedValue(json({ validationMessages: [] }));
    await sendMeasurementProtocol(
      "G-ABC123",
      "SECRET",
      { client_id: "1.2", events: [{ name: "purchase", params: { transaction_id: "o1", value: 5000, currency: "XAF" } }] },
      { debug: true, fetchImpl: f },
    );
    const url = new URL(String(f.mock.calls[0][0]));
    expect(url.pathname).toBe("/debug/mp/collect");
    expect(url.searchParams.get("measurement_id")).toBe("G-ABC123");
    expect(url.searchParams.get("api_secret")).toBe("SECRET");
    expect(body(f).events[0].params.transaction_id).toBe("o1");
  });
});

describe("Google Ads", () => {
  const ctx = { accessToken: "tok", developerToken: "DEV", version: "v26" };

  it("liste les comptes directs et ceux d'un compte administrateur", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ resourceNames: ["customers/1111111111", "customers/2222222222"] }))
      .mockResolvedValueOnce(
        json({
          results: [
            { customerClient: { id: "1111111111", descriptiveName: "MCC", manager: true, level: "0" } },
            { customerClient: { id: "3333333333", descriptiveName: "Client B", manager: false, level: "1", currencyCode: "XAF" } },
          ],
        }),
      )
      .mockResolvedValueOnce(json({ error: { code: 403, message: "not enabled", status: "PERMISSION_DENIED" } }, 403));
    const list = await listAdsCustomers({ ...ctx, fetchImpl: f });
    expect(list).toEqual([{ id: "3333333333", name: "Client B", currency: "XAF", loginCustomerId: "1111111111" }]);
    expect(hdr(f, 1)["developer-token"]).toBe("DEV");
    expect(hdr(f, 1)["login-customer-id"]).toBe("1111111111");
    expect(String(f.mock.calls[1][0])).toBe("https://googleads.googleapis.com/v26/customers/1111111111/googleAds:search");
  });

  it("extrait send_to du snippet de conversion", async () => {
    const snippet = `<script>gtag('event', 'conversion', {'send_to': 'AW-123456789/AbC-D_efG', 'value': 1.0});</script>`;
    expect(sendToFromSnippet(snippet)).toBe("AW-123456789/AbC-D_efG");
    const f = vi.fn().mockResolvedValue(
      json({
        results: [
          {
            conversionAction: {
              resourceName: "customers/3/conversionActions/7",
              id: "7",
              name: "Achat",
              category: "PURCHASE",
              tagSnippets: [{ eventSnippet: snippet }],
            },
          },
        ],
      }),
    );
    const actions = await listWebConversionActions("3", { ...ctx, fetchImpl: f });
    expect(actions[0]).toMatchObject({ resourceName: "customers/3/conversionActions/7", sendTo: "AW-123456789/AbC-D_efG" });
  });

  it("conversion améliorée : order_id + identifiants hachés", async () => {
    const e = buildEnhancement({
      conversionAction: "customers/3/conversionActions/7",
      orderId: "o1",
      hashedEmail: hashedEmail("Jean.Bertin+promo@Gmail.com"),
      hashedPhone: hashedPhone("+242 06 123 45 67"),
      gclid: "G1",
      conversionTime: new Date("2026-12-18T23:09:40.123Z"),
    });
    expect(e).toEqual({
      adjustmentType: "ENHANCEMENT",
      conversionAction: "customers/3/conversionActions/7",
      orderId: "o1",
      userIdentifiers: [{ hashedEmail: sha("jeanbertin@gmail.com") }, { hashedPhoneNumber: sha("+242061234567") }],
      gclidDateTimePair: { gclid: "G1", conversionDateTime: "2026-12-18 23:09:40+00:00" },
    });
    expect(adsDateTime(new Date("2026-01-02T03:04:05Z"))).toBe("2026-01-02 03:04:05+00:00");
  });

  it("échec partiel = erreur (la commande sera retentée)", async () => {
    const f = vi.fn().mockResolvedValue(json({ partialFailureError: { message: "conversion not found" } }));
    await expect(
      uploadEnhancements("3", [{ conversionAction: "c", orderId: "o", conversionTime: new Date() }], {
        ...ctx,
        developerToken: undefined,
        loginCustomerId: "1111111111",
        fetchImpl: f,
      }),
    ).rejects.toThrow("conversion not found");
    expect(hdr(f)).not.toHaveProperty("developer-token");
    expect(String(f.mock.calls[0][0])).toBe("https://googleads.googleapis.com/v26/customers/3:uploadConversionAdjustments");
    expect(body(f).partialFailure).toBe(true);
  });

  it("lit les erreurs Google Ads détaillées", () => {
    const err = errorFrom(
      {
        error: {
          code: 401,
          message: "Request had invalid authentication credentials.",
          status: "UNAUTHENTICATED",
          details: [{ errors: [{ errorCode: { authenticationError: "OAUTH_TOKEN_REVOKED" }, message: "revoked" }] }],
        },
      },
      401,
    );
    expect(err.message).toBe("revoked");
    expect(err.isAuthError).toBe(true);
  });
});

describe("Normalisation et cookies", () => {
  it("e-mail et téléphone", () => {
    expect(normalizeEmail(" A.B+x@GoogleMail.com ")).toBe("ab@googlemail.com");
    expect(normalizeEmail("a.b+x@example.com")).toBe("a.b+x@example.com");
    expect(normalizePhoneE164("00242 06 123 45 67")).toBe("+242061234567");
    expect(normalizePhoneE164("12")).toBeUndefined();
    expect(hashedEmail("")).toBeUndefined();
  });
  it("cookies gtag", () => {
    expect(clientIdFromGaCookie("GA1.1.1234567890.1700000000")).toBe("1234567890.1700000000");
    expect(clientIdFromGaCookie("junk")).toBeUndefined();
    expect(sessionCookieName("G-ABC123")).toBe("_ga_ABC123");
    expect(sessionIdFromCookie("GS1.1.1700000000.3.1.1700000100.0.0.0")).toBe("1700000000");
    expect(sessionIdFromCookie("GS2.1.s1700000000$o3$g1$t1700000100$j0$l0$h0")).toBe("1700000000");
    expect(gclidFromCookie("GCL.1700000000.Cj0KCQ-abc")).toBe("Cj0KCQ-abc");
  });
  it("paramètres GA4 depuis les données e-commerce", () => {
    expect(
      ga4ParamsFrom({
        currency: "XAF",
        value: 10000,
        order_id: "o1",
        content_name: "Pagne",
        contents: [{ id: "p1", quantity: 2, item_price: 5000 }],
      }),
    ).toEqual({
      currency: "XAF",
      value: 10000,
      transaction_id: "o1",
      items: [{ item_id: "p1", item_name: "Pagne", price: 5000, quantity: 2 }],
    });
    expect(isMeasurementId("G-ABC123")).toBe(true);
    expect(isMeasurementId("G-1');alert(1)//")).toBe(false);
    expect(isAdsSendTo("AW-123456789/AbC-D_efG")).toBe(true);
  });
});

describe("Erreurs OAuth", () => {
  it("un client OAuth PAANA invalide n'est pas imputé au marchand", () => {
    expect(errorFrom({ error: "invalid_client", error_description: "The OAuth client was not found." }, 401).isAuthError).toBe(false);
  });
});
