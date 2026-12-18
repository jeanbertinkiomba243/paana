import { CartView } from "@/components/storefront";
import { getStorefront } from "@/lib/storefront";

export default async function CartPage({ params }: { params: Promise<{ slug: string }> }) {
  const store = await getStorefront((await params).slug);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Panier</h1>
      <CartView storeSlug={store.slug} currency={store.currency} />
    </div>
  );
}
