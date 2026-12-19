import { notFound } from "next/navigation";
import { ClearCart } from "@/components/storefront";
import { TrackOnMount } from "@/components/tracking";
import { db } from "@/lib/db";
import { formatMoney, toMajor } from "@/lib/money";
import { getStorefront } from "@/lib/storefront";

export default async function ThankYouPage({ params }: { params: Promise<{ slug: string; orderId: string }> }) {
  const { slug, orderId } = await params;
  const store = await getStorefront(slug);
  const order = await db.order.findFirst({ where: { id: orderId, storeId: store.id }, include: { items: true } });
  if (!order) notFound();

  return (
    <div className="card max-w-xl space-y-3">
      {/* Même event_id que l'événement Purchase déjà envoyé par le serveur : Meta n'en compte qu'un.
          order_id sert aussi de transaction_id pour GA4 et Google Ads. */}
      <TrackOnMount
        name="Purchase"
        eventId={order.metaPurchaseEventId}
        data={{
          currency: order.currency,
          value: toMajor(order.totalMinor, order.currency),
          content_type: "product",
          content_ids: order.items.flatMap((i) => (i.productId ? [i.productId] : [])),
          contents: order.items.flatMap((i) =>
            i.productId
              ? [{ id: i.productId, quantity: i.quantity, item_price: toMajor(i.unitPriceMinor, order.currency) }]
              : [],
          ),
          num_items: order.items.reduce((s, i) => s + i.quantity, 0),
          order_id: order.id,
        }}
      />
      <ClearCart storeSlug={store.slug} />
      <h1 className="text-2xl font-semibold">Merci {order.firstName} !</h1>
      <p>
        Votre commande n° {order.number} de {formatMoney(order.totalMinor, order.currency)} est bien enregistrée.
      </p>
      <ul className="text-sm text-zinc-600">
        {order.items.map((i) => (
          <li key={i.id}>
            {i.quantity}× {i.title}
          </li>
        ))}
      </ul>
    </div>
  );
}
