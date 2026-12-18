import Link from "next/link";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { getStorefront } from "@/lib/storefront";

export default async function StoreHome({ params }: { params: Promise<{ slug: string }> }) {
  const store = await getStorefront((await params).slug);
  const products = await db.product.findMany({
    where: { storeId: store.id, active: true },
    orderBy: { createdAt: "desc" },
  });
  if (products.length === 0) return <p className="text-zinc-500">Cette boutique n&apos;a pas encore de produits.</p>;
  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {products.map((p) => (
        <li key={p.id}>
          <Link href={`/s/${store.slug}/p/${p.slug}`} className="card block p-0 hover:border-brand">
            {p.imageUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.imageUrl} alt={p.title} className="aspect-square w-full rounded-t-xl object-cover" />
            ) : (
              <div className="aspect-square w-full rounded-t-xl bg-zinc-100" />
            )}
            <div className="p-4">
              <p className="font-medium">{p.title}</p>
              <p className="text-sm text-zinc-600">{formatMoney(p.priceMinor, store.currency)}</p>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
