import { createProduct, deleteProduct } from "@/app/actions/stores";
import { requireOwnedStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";

export default async function ProductsPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { store } = await requireOwnedStore((await params).storeId);
  const products = await db.product.findMany({ where: { storeId: store.id }, orderBy: { createdAt: "desc" } });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="card">
        <h2 className="mb-4 font-semibold">Produits</h2>
        {products.length === 0 ? (
          <p className="text-sm text-zinc-500">Aucun produit pour l&apos;instant.</p>
        ) : (
          <ul className="divide-y divide-zinc-100">
            {products.map((p) => (
              <li key={p.id} className="flex items-center justify-between py-3">
                <div>
                  <p className="font-medium">{p.title}</p>
                  <p className="text-sm text-zinc-500">{formatMoney(p.priceMinor, store.currency)}</p>
                </div>
                <form action={deleteProduct.bind(null, store.id, p.id)}>
                  <button className="text-sm text-red-600 underline">Supprimer</button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
      <form action={createProduct.bind(null, store.id)} className="card space-y-3">
        <h2 className="font-semibold">Ajouter un produit</h2>
        <div>
          <label className="label" htmlFor="title">Titre</label>
          <input className="input" id="title" name="title" required />
        </div>
        <div>
          <label className="label" htmlFor="price">Prix ({store.currency})</label>
          <input className="input" id="price" name="price" type="number" min="0" step="any" required />
        </div>
        <div>
          <label className="label" htmlFor="imageUrl">URL de l&apos;image</label>
          <input className="input" id="imageUrl" name="imageUrl" type="url" />
        </div>
        <div>
          <label className="label" htmlFor="description">Description</label>
          <textarea className="input" id="description" name="description" rows={3} />
        </div>
        <button className="btn w-full">Ajouter</button>
      </form>
    </div>
  );
}
