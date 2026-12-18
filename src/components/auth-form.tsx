"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "@/app/actions/auth";

export function AuthForm({
  mode,
  action,
}: {
  mode: "signup" | "login";
  action: (s: FormState, f: FormData) => Promise<FormState>;
}) {
  const [state, formAction, pending] = useActionState(action, undefined);
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <form action={formAction} className="card space-y-4">
        <h1 className="text-xl font-semibold">{mode === "signup" ? "Créer un compte marchand" : "Connexion"}</h1>
        {mode === "signup" && (
          <div>
            <label className="label" htmlFor="name">Nom</label>
            <input className="input" id="name" name="name" required />
          </div>
        )}
        <div>
          <label className="label" htmlFor="email">E-mail</label>
          <input className="input" id="email" name="email" type="email" required autoComplete="email" />
        </div>
        <div>
          <label className="label" htmlFor="password">Mot de passe</label>
          <input
            className="input"
            id="password"
            name="password"
            type="password"
            required
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
          />
        </div>
        {state?.error && <p className="text-sm text-red-600">{state.error}</p>}
        <button className="btn w-full" disabled={pending}>
          {mode === "signup" ? "Créer mon compte" : "Se connecter"}
        </button>
        <p className="text-center text-sm text-zinc-600">
          {mode === "signup" ? (
            <>Déjà inscrit ? <Link className="text-brand underline" href="/login">Se connecter</Link></>
          ) : (
            <>Pas encore de compte ? <Link className="text-brand underline" href="/signup">Créer un compte</Link></>
          )}
        </p>
      </form>
    </main>
  );
}
