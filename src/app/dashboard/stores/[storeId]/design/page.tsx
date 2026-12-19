import { DesignEditor } from "@/components/design-editor";
import { requireOwnedStore } from "@/lib/auth";
import { db } from "@/lib/db";
import { DEFAULT_THEME, isThemeId, resolveTheme } from "@/lib/theme";

export default async function DesignPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { store } = await requireOwnedStore((await params).storeId);
  const products = await db.product.findMany({
    where: { storeId: store.id, active: true },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: { id: true, slug: true, title: true, priceMinor: true, imageUrl: true },
  });
  return (
    <DesignEditor
      store={{ id: store.id, name: store.name, slug: store.slug, currency: store.currency }}
      initialThemeId={isThemeId(store.themeId) ? store.themeId : DEFAULT_THEME}
      initialSettings={resolveTheme(store.themeId, store.themeSettings)}
      products={products}
    />
  );
}
