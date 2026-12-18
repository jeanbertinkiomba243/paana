import { createHash } from "node:crypto";
import { graphPost, type GraphOptions } from "./graph";
import type { MetaCustomData, MetaEventName } from "./events";

// Conversions API : https://developers.facebook.com/docs/marketing-api/conversions-api

const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

export const normalize = {
  email: (v: string) => v.trim().toLowerCase(),
  /** Chiffres uniquement, avec indicatif pays (ex. 242061234567). */
  phone: (v: string) => v.replace(/\D/g, "").replace(/^00/, ""),
  name: (v: string) => v.trim().toLowerCase(),
  city: (v: string) => v.trim().toLowerCase().replace(/[\s\-']/g, ""),
};

export interface CapiUserInput {
  email?: string;
  phone?: string;
  firstName?: string;
  lastName?: string;
  city?: string;
  externalId?: string;
  clientIp?: string;
  userAgent?: string;
  fbp?: string;
  fbc?: string;
}

export interface CapiEventInput {
  eventName: MetaEventName;
  eventId: string;
  eventTime?: number; // secondes Unix
  eventSourceUrl: string;
  user: CapiUserInput;
  customData?: MetaCustomData;
}

function hashed(value: string | undefined, norm: (v: string) => string) {
  if (!value) return undefined;
  const n = norm(value);
  return n ? [sha256(n)] : undefined;
}

export function buildUserData(u: CapiUserInput) {
  const data: Record<string, unknown> = {
    em: hashed(u.email, normalize.email),
    ph: hashed(u.phone, normalize.phone),
    fn: hashed(u.firstName, normalize.name),
    ln: hashed(u.lastName, normalize.name),
    ct: hashed(u.city, normalize.city),
    external_id: hashed(u.externalId, (v) => v.trim()),
    client_ip_address: u.clientIp || undefined,
    client_user_agent: u.userAgent || undefined,
    fbp: u.fbp || undefined,
    fbc: u.fbc || undefined,
  };
  return Object.fromEntries(Object.entries(data).filter(([, v]) => v !== undefined));
}

export function buildServerEvent(e: CapiEventInput) {
  return {
    event_name: e.eventName,
    event_time: e.eventTime ?? Math.floor(Date.now() / 1000),
    event_id: e.eventId,
    action_source: "website" as const,
    event_source_url: e.eventSourceUrl,
    user_data: buildUserData(e.user),
    ...(e.customData ? { custom_data: e.customData } : {}),
  };
}

export async function sendCapiEvents(
  pixelId: string,
  accessToken: string,
  events: CapiEventInput[],
  opts: GraphOptions & { testEventCode?: string | null },
) {
  return graphPost<{ events_received: number; fbtrace_id: string }>(
    `${pixelId}/events`,
    accessToken,
    {
      data: events.map(buildServerEvent),
      ...(opts.testEventCode ? { test_event_code: opts.testEventCode } : {}),
    },
    opts,
  );
}

/** Construit _fbc à partir d'un fbclid quand le cookie n'existe pas encore. */
export function fbcFromClickId(fbclid: string | null | undefined, now = Date.now()) {
  return fbclid ? `fb.1.${now}.${fbclid}` : undefined;
}
