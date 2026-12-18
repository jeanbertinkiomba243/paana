import Link from "next/link";
import { currentUser } from "@/lib/auth";

export default async function Home() {
  const user = await currentUser();
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 px-6">
      <h1 className="text-4xl font-bold tracking-tight">PAANA</h1>
      <p className="text-lg text-zinc-600">
        Créez votre boutique en ligne en quelques minutes, connectez votre pixel Meta et suivez chaque vente,
        du clic sur la pub jusqu&apos;à l&apos;achat.
      </p>
      <div className="flex gap-3">
        {user ? (
          <Link href="/dashboard" className="btn">
            Mon tableau de bord
          </Link>
        ) : (
          <>
            <Link href="/signup" className="btn">
              Créer ma boutique
            </Link>
            <Link href="/login" className="btn-secondary">
              Se connecter
            </Link>
          </>
        )}
      </div>
    </main>
  );
}
