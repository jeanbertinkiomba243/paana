// Événements standard suivis par PAANA, partagés client/serveur.
export const BROWSER_EVENTS = ["PageView", "ViewContent", "AddToCart", "InitiateCheckout"] as const;
export type BrowserEvent = (typeof BROWSER_EVENTS)[number];
export type MetaEventName = BrowserEvent | "Purchase";

export interface MetaContent {
  id: string;
  quantity: number;
  item_price: number;
}

export interface MetaCustomData {
  currency?: string;
  value?: number;
  content_ids?: string[];
  content_type?: "product";
  content_name?: string;
  contents?: MetaContent[];
  num_items?: number;
  order_id?: string;
}

/** event_id utilisé par le pixel ET la Conversions API : Meta déduplique sur (event_name, event_id). */
export function newEventId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : Math.random().toString(36).slice(2) + Date.now().toString(36);
  return `${prefix}.${rand}`;
}

export const purchaseEventId = (orderId: string) => `purchase.${orderId}`;
