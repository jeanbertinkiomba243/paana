import Link from "next/link";
import { requireOwnedStore } from "@/lib/auth";

export default async function StoreLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ storeId: string }>;
}) {
  const { store } = await requireOwnedStore((await params).storeId);
  const base = `/dashboard/stores/${store.id}`;
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">{store.name}</h1>
          <a href={`/s/${store.slug}`} target="_blank" className="text-sm text-brand underline">
            Voir la boutique : /s/{store.slug}
          </a>
        </div>
        <nav className="flex flex-wrap gap-2 text-sm">
          <Link className="btn-secondary" href={base}>Produits</Link>
          <Link className="btn-secondary" href={`${base}/orders`}>Commandes</Link>
          <Link className="btn-secondary" href={`${base}/design`}>Design</Link>
          <Link className="btn-secondary" href={`${base}/meta`}>Meta (Facebook / Instagram)</Link>
          <Link className="btn-secondary" href={`${base}/google`}>Google (Ads / Analytics)</Link>
        </nav>
      </div>
      {children}
    </div>
  );
}
