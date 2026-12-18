"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { placeOrder, type CheckoutState } from "@/app/actions/checkout";
import { formatMoney, toMajor } from "@/lib/money";
import { addToCart, useCart, writeCart, type CartLine } from "./cart";
import { useTrack } from "./tracking";

function cartData(lines: CartLine[], currency: string) {
  return {
    currency,
    value: toMajor(lines.reduce((s, l) => s + l.unitPriceMinor * l.quantity, 0), currency),
    content_ids: lines.map((l) => l.productId),
    content_type: "product" as const,
    contents: lines.map((l) => ({
      id: l.productId,
      quantity: l.quantity,
      item_price: toMajor(l.unitPriceMinor, currency),
    })),
    num_items: lines.reduce((s, l) => s + l.quantity, 0),
  };
}

export function AddToCartButton({
  storeSlug,
  currency,
  product,
}: {
  storeSlug: string;
  currency: string;
  product: { id: string; title: string; priceMinor: number };
}) {
  const track = useTrack();
  const [added, setAdded] = useState(false);
  return (
    <div className="flex items-center gap-3">
      <button
        className="btn"
        onClick={() => {
          const line = { productId: product.id, title: product.title, unitPriceMinor: product.priceMinor, quantity: 1 };
          addToCart(storeSlug, line);
          track("AddToCart", { ...cartData([line], currency), content_name: product.title });
          setAdded(true);
        }}
      >
        Ajouter au panier
      </button>
      {added && (
        <Link href={`/s/${storeSlug}/cart`} className="text-sm text-brand underline">
          Voir le panier
        </Link>
      )}
    </div>
  );
}

export function CartView({ storeSlug, currency }: { storeSlug: string; currency: string }) {
  const lines = useCart(storeSlug);
  if (lines.length === 0) return <p className="text-zinc-500">Votre panier est vide.</p>;
  const total = lines.reduce((s, l) => s + l.unitPriceMinor * l.quantity, 0);
  return (
    <div className="card max-w-xl space-y-4">
      <ul className="divide-y divide-zinc-100">
        {lines.map((l) => (
          <li key={l.productId} className="flex items-center justify-between py-2">
            <span>
              {l.quantity}× {l.title}
            </span>
            <span className="flex items-center gap-3">
              {formatMoney(l.unitPriceMinor * l.quantity, currency)}
              <button
                className="text-sm text-red-600 underline"
                onClick={() => writeCart(storeSlug, lines.filter((x) => x.productId !== l.productId))}
              >
                Retirer
              </button>
            </span>
          </li>
        ))}
      </ul>
      <p className="text-right font-semibold">Total : {formatMoney(total, currency)}</p>
      <Link href={`/s/${storeSlug}/checkout`} className="btn w-full">
        Passer la commande
      </Link>
    </div>
  );
}

export function CheckoutForm({ storeSlug, currency }: { storeSlug: string; currency: string }) {
  const lines = useCart(storeSlug);
  const track = useTrack();
  const [state, action, pending] = useActionState<CheckoutState, FormData>(placeOrder.bind(null, storeSlug), undefined);
  const [tracked, setTracked] = useState(false);
  const [pageUrl, setPageUrl] = useState("");
  useEffect(() => setPageUrl(window.location.href), []);

  useEffect(() => {
    if (tracked || lines.length === 0) return;
    setTracked(true);
    track("InitiateCheckout", cartData(lines, currency));
  }, [lines, tracked, track, currency]);

  if (lines.length === 0) return <p className="text-zinc-500">Votre panier est vide.</p>;
  const total = lines.reduce((s, l) => s + l.unitPriceMinor * l.quantity, 0);

  return (
    <form action={action} className="card max-w-xl space-y-3">
      <input
        type="hidden"
        name="items"
        value={JSON.stringify(lines.map((l) => ({ productId: l.productId, quantity: l.quantity })))}
      />
      <input type="hidden" name="pageUrl" value={pageUrl} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="firstName">Prénom</label>
          <input className="input" id="firstName" name="firstName" required autoComplete="given-name" />
        </div>
        <div>
          <label className="label" htmlFor="lastName">Nom</label>
          <input className="input" id="lastName" name="lastName" required autoComplete="family-name" />
        </div>
      </div>
      <div>
        <label className="label" htmlFor="email">E-mail</label>
        <input className="input" id="email" name="email" type="email" required autoComplete="email" />
      </div>
      <div>
        <label className="label" htmlFor="phone">Téléphone (avec indicatif, ex. +242…)</label>
        <input className="input" id="phone" name="phone" type="tel" autoComplete="tel" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor="city">Ville</label>
          <input className="input" id="city" name="city" autoComplete="address-level2" />
        </div>
        <div>
          <label className="label" htmlFor="address">Adresse</label>
          <input className="input" id="address" name="address" autoComplete="street-address" />
        </div>
      </div>
      {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
      <button className="btn w-full" disabled={pending}>
        Commander · {formatMoney(total, currency)}
      </button>
      <p className="text-xs text-zinc-500">Paiement à la livraison (le paiement en ligne viendra plus tard).</p>
    </form>
  );
}

export function ClearCart({ storeSlug }: { storeSlug: string }) {
  useEffect(() => writeCart(storeSlug, []), [storeSlug]);
  return null;
}
