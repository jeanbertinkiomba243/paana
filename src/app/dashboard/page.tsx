import Link from "next/link";
import { createStore } from "@/app/actions/stores";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { CURRENCIES } from "@/lib/money";

export default async function Dashboard() {
  const user = await requireUser();
  const stores = await db.store.findMany({
    where: { ownerId: user.id },
    include: { metaConnection: { select: { pixelId: true } }, _count: { select: { products: true, orders: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-semibold">Mes boutiques</h1>
      {stores.length > 0 && (
        <ul className="grid gap-4 sm:grid-cols-2">
          {stores.map((s) => (
            <li key={s.id}>
              <Link href={`/dashboard/stores/${s.id}`} className="card block hover:border-brand">
                <p className="font-semibold">{s.name}</p>
                <p className="text-sm text-zinc-500">/s/{s.slug}</p>
                <p className="mt-2 text-sm text-zinc-600">
                  {s._count.products} produit(s) · {s._count.orders} commande(s) ·{" "}
                  {s.metaConnection?.pixelId ? "Pixel Meta actif" : "Pixel Meta non connecté"}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <form action={createStore} className="card max-w-md space-y-4">
        <h2 className="font-semibold">Nouvelle boutique</h2>
        <div>
          <label className="label" htmlFor="name">Nom de la boutique</label>
          <input className="input" id="name" name="name" required minLength={2} />
        </div>
        <div>
          <label className="label" htmlFor="currency">Devise</label>
          <select className="input" id="currency" name="currency" defaultValue="XAF">
            {CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        <button className="btn">Créer la boutique</button>
      </form>
    </div>
  );
}
