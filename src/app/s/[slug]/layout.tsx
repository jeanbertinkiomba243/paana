import { ThemedStore } from "@/components/store-theme";
import { MetaPixelSnippet } from "@/components/meta-pixel-snippet";
import { StoreTracking } from "@/components/tracking";
import { getStorefront } from "@/lib/storefront";

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const store = await getStorefront((await params).slug);
  return { title: store.name };
}

export default async function StorefrontLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const store = await getStorefront((await params).slug);
  return (
    <>
      {store.pixelId && <MetaPixelSnippet pixelId={store.pixelId} />}
      <StoreTracking storeSlug={store.slug} pixelId={store.pixelId}>
        <ThemedStore store={store} theme={store.theme} className="min-h-screen">
          {children}
        </ThemedStore>
      </StoreTracking>
    </>
  );
}
