import { CheckoutForm } from "@/components/storefront";
import { getStorefront } from "@/lib/storefront";

export default async function CheckoutPage({ params }: { params: Promise<{ slug: string }> }) {
  const store = await getStorefront((await params).slug);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Commande</h1>
      <CheckoutForm storeSlug={store.slug} currency={store.currency} />
    </div>
  );
}
