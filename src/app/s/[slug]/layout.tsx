import Link from "next/link";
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
        <header className="border-b border-zinc-200 bg-white">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-4">
            <Link href={`/s/${store.slug}`} className="text-xl font-bold">
              {store.name}
            </Link>
            <Link href={`/s/${store.slug}/cart`} className="btn-secondary">
              Panier
            </Link>
          </div>
        </header>
        <main className="mx-auto max-w-5xl px-6 py-8">{children}</main>
      </StoreTracking>
    </>
  );
}
