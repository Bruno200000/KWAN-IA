"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import { clearAuthSession, kwanApi, setAuthSession } from "@/lib/api";
import { useStoredUser } from "@/lib/useStoredUser";
import { LogOut, ShieldCheck } from "lucide-react";

export default function AdminConnexionPage() {
  const router = useRouter();
  const currentUser = useStoredUser();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submitLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const result = await kwanApi.login(email, password);
      if (result.user.role !== "admin") {
        setError("Ce compte n'a pas les droits administrateur. Utilisez la connexion apprenant ou contributeur.");
        return;
      }
      setAuthSession(result.access_token, result.user);
      router.push("/admin");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de la connexion administrateur.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080A08] text-white">
      <Navbar />
      <main className="mx-auto max-w-xl px-4 pt-32 pb-24 sm:px-6">
        <div className="kwan-card rounded-3xl p-6 sm:p-8">
          <div className="mb-6 border-b border-white/10 pb-4">
            <div className="mb-3 inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#C6F000]">
              <ShieldCheck className="h-4 w-4" />
              Espace sécurisé
            </div>
            <h1 className="font-display text-2xl font-bold">Connexion administrateur</h1>
            <p className="mt-2 text-sm leading-relaxed text-[#A1A1A1]">
              Cette page est réservée aux comptes administrateur. Les apprenants et contributeurs
              utilisent leur page de connexion dédiée.
            </p>
          </div>

          {currentUser ? (
            <div className="space-y-5 text-center">
              <p className="text-sm text-[#A1A1A1]">
                Session active : <span className="font-semibold text-white">{currentUser.email}</span>
                <br />
                Rôle : <span className="font-mono text-[#C6F000]">{currentUser.role}</span>
              </p>
              {currentUser.role === "admin" && (
                <button
                  type="button"
                  onClick={() => router.push("/admin")}
                  className="w-full rounded-full bg-[#C6F000] py-3 text-xs font-bold text-[#080A08]"
                >
                  Ouvrir l&apos;espace administrateur
                </button>
              )}
              {currentUser.role !== "admin" && (
                <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
                  Ce compte ne peut pas accéder à l&apos;espace administrateur. Déconnectez-vous
                  pour utiliser un autre compte.
                </p>
              )}
              <button
                type="button"
                onClick={clearAuthSession}
                className="mx-auto inline-flex items-center gap-2 rounded-full border border-white/15 px-5 py-2.5 text-xs text-[#A1A1A1] transition hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                Se déconnecter
              </button>
            </div>
          ) : (
            <form onSubmit={submitLogin} className="space-y-4">
              <div>
                <label htmlFor="admin-email" className="mb-1.5 block text-xs text-[#A1A1A1]">
                  Adresse e-mail administrateur
                </label>
                <input
                  id="admin-email"
                  type="email"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  className="w-full rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 text-sm text-white outline-none focus:border-[#C6F000]"
                />
              </div>
              <div>
                <label htmlFor="admin-password" className="mb-1.5 block text-xs text-[#A1A1A1]">
                  Mot de passe
                </label>
                <input
                  id="admin-password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="w-full rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 text-sm text-white outline-none focus:border-[#C6F000]"
                />
              </div>
              {error && (
                <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                  {error}
                </p>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-full bg-[#C6F000] py-3.5 text-xs font-bold tracking-[0.08em] text-[#080A08] transition hover:bg-[#d7ff26] disabled:opacity-50"
              >
                {loading ? "VÉRIFICATION..." : "SE CONNECTER"}
              </button>
            </form>
          )}

          <div className="mt-6 border-t border-white/10 pt-5 text-center">
            <Link href="/connexion" className="text-xs font-semibold text-[#A1A1A1] hover:text-[#C6F000]">
              Connexion ou inscription apprenant / contributeur
            </Link>
          </div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
