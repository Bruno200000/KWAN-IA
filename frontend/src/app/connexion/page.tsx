"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import {
  clearAuthSession,
  kwanApi,
  setAuthSession,
} from "@/lib/api";
import { useStoredUser } from "@/lib/useStoredUser";
import { LogOut, ShieldCheck, UserPlus } from "lucide-react";

export default function ConnexionPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [role, setRole] = useState<"learner" | "contributor">("learner");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const currentUser = useStoredUser();

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      if (mode === "register") {
        const result = await kwanApi.register({
          email,
          full_name: fullName,
          password,
          role,
        });
        if (result.pending_approval) {
          setNotice(
            "Votre demande de compte contributeur a été enregistrée. Un administrateur doit l'approuver avant votre première connexion."
          );
          return;
        }
        if (!result.access_token) {
          throw new Error("La création du compte n'a pas retourné de session valide.");
        }
        setAuthSession(result.access_token, result.user);
        router.push(result.user.role === "contributor" ? "/admin" : "/apprendre");
        return;
      }

      const res = await kwanApi.login(email, password);
      if (res.user.role === "admin") {
        setError("Les administrateurs doivent utiliser la page de connexion dédiée.");
        return;
      }
      setAuthSession(res.access_token, res.user);
      router.push(res.user.role === "contributor" ? "/admin" : "/apprendre");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de l'authentification.");
    } finally {
      setLoading(false);
    }
  };

  const quickDemoLogin = async (demoEmail: string, demoPassword: string) => {
    setError(null);
    setNotice(null);
    setLoading(true);
    try {
      const res = await kwanApi.login(demoEmail, demoPassword);
      if (res.user.role === "admin") {
        setError("Les administrateurs doivent utiliser la page de connexion dédiée.");
        return;
      }
      setAuthSession(res.access_token, res.user);
      router.push(res.user.role === "contributor" ? "/admin" : "/apprendre");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur de connexion démo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#080A08] text-white">
      <Navbar />

      <main className="mx-auto max-w-xl px-4 pt-32 pb-24 sm:px-6">
        {currentUser ? (
          <div className="kwan-card rounded-3xl p-8 text-center space-y-5">
            <ShieldCheck className="mx-auto h-10 w-10 text-[#C6F000]" />
            <h1 className="font-display text-2xl font-bold">
              Connecté en tant que {currentUser.full_name}
            </h1>
            <p className="text-sm text-[#A1A1A1]">
              Rôle : <span className="font-mono text-[#C6F000]">{currentUser.role}</span> ·{" "}
              {currentUser.email}
            </p>
            <div className="flex flex-wrap justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => router.push("/apprendre")}
                className="rounded-full bg-[#C6F000] px-6 py-2.5 text-xs font-bold text-[#080A08]"
              >
                Aller à l&apos;apprentissage
              </button>
              {(currentUser.role === "admin" || currentUser.role === "contributor") && (
                <button
                  type="button"
                  onClick={() => router.push("/admin")}
                  className="rounded-full border border-[#C6F000]/40 px-6 py-2.5 text-xs font-bold text-[#C6F000]"
                >
                  Ouvrir l&apos;Espace Admin
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  clearAuthSession();
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-5 py-2.5 text-xs text-[#A1A1A1] hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" /> Se déconnecter
              </button>
            </div>
          </div>
        ) : (
          <div className="kwan-card rounded-3xl p-6 sm:p-8">
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <h1 className="font-display text-2xl font-bold">
                {mode === "login" ? "Connexion à KWAN" : "Créer un compte KWAN"}
              </h1>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "login" ? "register" : "login");
                  setError(null);
                  setNotice(null);
                }}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C6F000] hover:underline"
              >
                <UserPlus className="h-3.5 w-3.5" />
                {mode === "login" ? "Inscription" : "Déjà inscrit ?"}
              </button>
            </div>

            <form onSubmit={submitAuth} className="mt-6 space-y-4">
              {mode === "register" && (
                <div>
                  <label className="mb-1.5 block text-xs text-[#A1A1A1]">Nom complet</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ex : Kouadio Jean"
                    className="w-full rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 text-sm text-white outline-none focus:border-[#C6F000]"
                  />
                </div>
              )}

              <div>
                <label className="mb-1.5 block text-xs text-[#A1A1A1]">Adresse e-mail</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="vous@exemple.com"
                  className="w-full rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 text-sm text-white outline-none focus:border-[#C6F000]"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs text-[#A1A1A1]">Mot de passe</label>
                <input
                  type="password"
                  required
                  minLength={mode === "register" ? 12 : undefined}
                  maxLength={mode === "register" ? 72 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 text-sm text-white outline-none focus:border-[#C6F000]"
                />
                {mode === "register" && (
                  <p className="mt-1 text-[11px] text-[#A1A1A1]">
                    12 caractères minimum.
                  </p>
                )}
              </div>

              {mode === "register" && (
                <div>
                  <label className="mb-1.5 block text-xs text-[#A1A1A1]">Profil</label>
                  <select
                    value={role}
                    onChange={(e) =>
                      setRole(e.target.value === "contributor" ? "contributor" : "learner")
                    }
                    className="w-full rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 text-sm text-white outline-none focus:border-[#C6F000]"
                  >
                    <option value="learner">Apprenant</option>
                    <option value="contributor">Contributeur locuteur natif</option>
                  </select>
                  {role === "contributor" && (
                    <p className="mt-1 text-[11px] leading-relaxed text-[#A1A1A1]">
                      L&apos;accès contributeur est activé après approbation par un administrateur.
                    </p>
                  )}
                </div>
              )}

              {notice && (
                <p
                  role="status"
                  className="rounded-xl border border-[#C6F000]/30 bg-[#C6F000]/10 px-4 py-2.5 text-xs text-[#E8FFA0]"
                >
                  {notice}
                </p>
              )}
              {error && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-xs text-red-200">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-full bg-[#C6F000] py-3.5 text-xs font-bold tracking-[0.08em] text-[#080A08] transition hover:bg-[#d7ff26]"
              >
                {loading
                  ? "Traitement..."
                  : mode === "login"
                    ? "SE CONNECTER"
                    : "CRÉER MON COMPTE"}
              </button>
            </form>

            {process.env.NODE_ENV !== "production" && (
              <div className="mt-8 border-t border-white/10 pt-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A1A1A1]">
                  Comptes de démonstration locale
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => quickDemoLogin("apprenant@kwan.ai", "kwan-learn-2026")}
                    className="rounded-2xl border border-white/10 bg-[#080A08] px-3 py-2 text-xs text-white hover:border-[#C6F000]"
                  >
                    Apprenant
                  </button>
                  <button
                    type="button"
                    onClick={() => quickDemoLogin("contributeur@kwan.ai", "kwan-contrib-2026")}
                    className="rounded-2xl border border-white/10 bg-[#080A08] px-3 py-2 text-xs text-white hover:border-[#C6F000]"
                  >
                    Contributeur
                  </button>
                </div>
              </div>
            )}

            <div className="mt-5 text-center">
              <Link
                href="/admin/connexion"
                className="text-xs font-semibold text-[#A1A1A1] transition hover:text-[#C6F000]"
              >
                Vous êtes administrateur ? Accéder à la connexion dédiée
              </Link>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
