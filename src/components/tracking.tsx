"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useEffect, useRef } from "react";
import { GA4_EVENT_NAMES, ga4ParamsFrom, type StoreGoogleTags } from "@/lib/google/events";
import { newEventId, type BrowserEvent, type MetaCustomData } from "@/lib/meta/events";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
    gtag?: (...args: unknown[]) => void;
  }
}

type TrackFn = (name: BrowserEvent | "Purchase", data?: MetaCustomData, eventId?: string) => void;

const TrackingContext = createContext<TrackFn>(() => {});
export const useTrack = () => useContext(TrackingContext);

/**
 * Suivi de LA boutique affichée : pixel Meta + relais Conversions API, et balise Google
 * (GA4 + conversion Google Ads) du marchand. Les événements ne partent que vers les
 * identifiants de cette boutique (send_to explicite).
 */
export function StoreTracking({
  storeSlug,
  pixelId,
  google,
  children,
}: {
  storeSlug: string;
  pixelId: string | null;
  google: StoreGoogleTags;
  children: React.ReactNode;
}) {
  const { measurementId, adsSendTo, ga4ServerPurchase } = google;
  const track = useCallback<TrackFn>(
    (name, data, eventId) => {
      if (window.gtag) {
        const params = ga4ParamsFrom(data);
        // Le purchase GA4 part du serveur (Measurement Protocol) quand c'est possible : pas de doublon.
        if (measurementId && !(name === "Purchase" && ga4ServerPurchase)) {
          window.gtag("event", GA4_EVENT_NAMES[name], { ...params, send_to: measurementId });
        }
        if (name === "Purchase" && adsSendTo) {
          // transaction_id = id de commande : Google Ads déduplique et y rattache la conversion améliorée.
          window.gtag("event", "conversion", {
            send_to: adsSendTo,
            value: params.value,
            currency: params.currency,
            transaction_id: params.transaction_id,
          });
        }
      }
      if (!pixelId) return;
      const id = eventId ?? newEventId(name.toLowerCase());
      window.fbq?.("trackSingle", pixelId, name, data ?? {}, { eventID: id });
      // Purchase est envoyé côté serveur à la création de la commande (même event_id).
      if (name === "Purchase") return;
      void fetch("/api/track", {
        method: "POST",
        headers: { "content-type": "application/json" },
        keepalive: true,
        body: JSON.stringify({
          storeSlug,
          eventName: name,
          eventId: id,
          eventSourceUrl: window.location.href,
          customData: data,
        }),
      }).catch(() => {});
    },
    [pixelId, storeSlug, measurementId, adsSendTo, ga4ServerPurchase],
  );

  return (
    <TrackingContext.Provider value={track}>
      {(pixelId || measurementId) && (
        <Suspense fallback={null}>
          <PageViews track={track} />
        </Suspense>
      )}
      {children}
    </TrackingContext.Provider>
  );
}

function PageViews({ track }: { track: TrackFn }) {
  const pathname = usePathname();
  const search = useSearchParams();
  const last = useRef<string | null>(null);
  useEffect(() => {
    const key = `${pathname}?${search.toString()}`;
    if (last.current === key) return;
    last.current = key;
    // Les snippets (rendus dans le HTML) mettent les appels en file tant que fbevents.js / gtag.js chargent.
    track("PageView");
  }, [pathname, search, track]);
  return null;
}

/** Déclenche un événement une seule fois au montage (ViewContent, InitiateCheckout, Purchase…). */
export function TrackOnMount({
  name,
  data,
  eventId,
}: {
  name: BrowserEvent | "Purchase";
  data?: MetaCustomData;
  eventId?: string;
}) {
  const track = useTrack();
  const done = useRef(false);
  useEffect(() => {
    if (done.current) return;
    done.current = true;
    track(name, data, eventId);
  }, [track, name, data, eventId]);
  return null;
}
