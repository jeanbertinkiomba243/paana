import { requireOwnedStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";

export default async function OrdersPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { store } = await requireOwnedStore((await params).storeId);
  const orders = await db.order.findMany({
    where: { storeId: store.id },
    include: { items: true },
    orderBy: { createdAt: "desc" },
    take: 100,
  });
  return (
    <div className="card">
      <h2 className="mb-4 font-semibold">Commandes</h2>
      {orders.length === 0 ? (
        <p className="text-sm text-zinc-500">Aucune commande pour l&apos;instant.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-zinc-500">
            <tr>
              <th className="py-2">N°</th>
              <th>Client</th>
              <th>Articles</th>
              <th>Total</th>
              <th>Statut</th>
              <th>Date</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {orders.map((o) => (
              <tr key={o.id}>
                <td className="py-2">#{o.number}</td>
                <td>
                  {o.firstName} {o.lastName}
                  <br />
                  <span className="text-zinc-500">{o.email}</span>
                </td>
                <td>{o.items.map((i) => `${i.quantity}× ${i.title}`).join(", ")}</td>
                <td>{formatMoney(o.totalMinor, o.currency)}</td>
                <td>{o.status}</td>
                <td>{o.createdAt.toLocaleString("fr-FR")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
