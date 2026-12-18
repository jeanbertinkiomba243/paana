"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { createContext, Suspense, useCallback, useContext, useEffect, useRef } from "react";
import { newEventId, type BrowserEvent, type MetaCustomData } from "@/lib/meta/events";

declare global {
  interface Window {
    fbq?: (...args: unknown[]) => void;
  }
}

type TrackFn = (name: BrowserEvent | "Purchase", data?: MetaCustomData, eventId?: string) => void;

const TrackingContext = createContext<TrackFn>(() => {});
export const useTrack = () => useContext(TrackingContext);

/**
 * Pixel Meta de LA boutique affichée + relais Conversions API.
 * Chaque appel à track() génère un event_id envoyé au pixel (eventID) et au serveur.
 */
export function StoreTracking({
  storeSlug,
  pixelId,
  children,
}: {
  storeSlug: string;
  pixelId: string | null;
  children: React.ReactNode;
}) {
  const track = useCallback<TrackFn>(
    (name, data, eventId) => {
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
    [pixelId, storeSlug],
  );

  return (
    <TrackingContext.Provider value={track}>
      {pixelId && (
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
    // Le snippet (rendu dans le HTML) met les appels en file tant que fbevents.js charge.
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
