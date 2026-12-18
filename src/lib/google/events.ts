import type { BrowserEvent, MetaCustomData } from "../meta/events";
import type { Ga4EventParams } from "./analytics";

// Correspondance entre les événements PAANA (noms Meta) et les événements e-commerce GA4.
export const GA4_EVENT_NAMES: Record<BrowserEvent | "Purchase", string> = {
  PageView: "page_view",
  ViewContent: "view_item",
  AddToCart: "add_to_cart",
  InitiateCheckout: "begin_checkout",
  Purchase: "purchase",
};

/** Paramètres GA4 (items, value, currency…) à partir des données envoyées à Meta. */
export function ga4ParamsFrom(data: MetaCustomData | undefined): Ga4EventParams {
  if (!data) return {};
  const items =
    data.contents?.map((c) => ({
      item_id: c.id,
      ...(data.contents!.length === 1 && data.content_name ? { item_name: data.content_name } : {}),
      price: c.item_price,
      quantity: c.quantity,
    })) ??
    data.content_ids?.map((id) => ({
      item_id: id,
      ...(data.content_ids!.length === 1 && data.content_name ? { item_name: data.content_name } : {}),
      ...(data.content_ids!.length === 1 && data.value !== undefined ? { price: data.value } : {}),
      quantity: 1,
    }));
  return {
    ...(data.currency ? { currency: data.currency } : {}),
    ...(data.value !== undefined ? { value: data.value } : {}),
    ...(data.order_id ? { transaction_id: data.order_id } : {}),
    ...(items?.length ? { items } : {}),
  };
}

/** Configuration Google publique d'une boutique, transmise au navigateur (aucun secret). */
export interface StoreGoogleTags {
  measurementId: string | null; // G-XXXX
  adsSendTo: string | null; // AW-123/label
  /** true : le purchase GA4 part du serveur (Measurement Protocol), pas du navigateur. */
  ga4ServerPurchase: boolean;
}

export const adsTagId = (sendTo: string | null | undefined) => sendTo?.split("/")[0] ?? null;

export const isMeasurementId = (v: string) => /^G-[A-Z0-9]{4,20}$/.test(v);
export const isAdsSendTo = (v: string) => /^AW-\d{6,15}\/[\w-]{1,64}$/.test(v);
