import { ProductGrid, StoreHero } from "@/components/store-theme";
import { db } from "@/lib/db";
import { getStorefront } from "@/lib/storefront";

export default async function StoreHome({ params }: { params: Promise<{ slug: string }> }) {
  const store = await getStorefront((await params).slug);
  const products = await db.product.findMany({
    where: { storeId: store.id, active: true },
    orderBy: { createdAt: "desc" },
    select: { id: true, slug: true, title: true, priceMinor: true, imageUrl: true },
  });
  return (
    <>
      <StoreHero store={store} theme={store.theme} />
      {products.length === 0 ? (
        <p className="text-zinc-500">Cette boutique n&apos;a pas encore de produits.</p>
      ) : (
        <ProductGrid store={store} theme={store.theme} currency={store.currency} products={products} />
      )}
    </>
  );
}
