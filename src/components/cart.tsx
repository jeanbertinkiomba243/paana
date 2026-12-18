"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

export interface CartLine {
  productId: string;
  title: string;
  unitPriceMinor: number;
  quantity: number;
}

const key = (slug: string) => `paana_cart_${slug}`;
const listeners = new Set<() => void>();

export function readCart(slug: string): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(key(slug)) ?? "[]") as CartLine[];
  } catch {
    return [];
  }
}

export function writeCart(slug: string, lines: CartLine[]) {
  localStorage.setItem(key(slug), JSON.stringify(lines));
  listeners.forEach((l) => l());
}

export function addToCart(slug: string, line: CartLine) {
  const lines = readCart(slug);
  const existing = lines.find((l) => l.productId === line.productId);
  if (existing) existing.quantity += line.quantity;
  else lines.push(line);
  writeCart(slug, lines);
}

export function useCart(slug: string): CartLine[] {
  const raw = useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      window.addEventListener("storage", cb);
      return () => {
        listeners.delete(cb);
        window.removeEventListener("storage", cb);
      };
    },
    () => localStorage.getItem(key(slug)) ?? "[]",
    () => "[]",
  );
  const [lines, setLines] = useState<CartLine[]>([]);
  useEffect(() => {
    try {
      setLines(JSON.parse(raw));
    } catch {
      setLines([]);
    }
  }, [raw]);
  return lines;
}
