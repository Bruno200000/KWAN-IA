"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AudioPlayer from "@/components/AudioPlayer";
import { kwanApi } from "@/lib/api";
import { useStoredUser } from "@/lib/useStoredUser";
import {
  BarChart3,
  BookOpen,
  CheckCircle2,
  Database,
  FileAudio,
  GitBranch,
  Globe2,
  Plus,
  ShieldCheck,
  Users,
} from "lucide-react";

type AdminTab =
  | "dashboard"
  | "languages"
  | "varieties"
  | "vocabulary"
  | "audio"
  | "lessons"
  | "sources"
  | "people";

const WORKFLOW_STEPS = [
  "BROUILLON",
  "EN_ATTENTE_DE_VALIDATION",
  "VALIDE",
  "PUBLIE",
];

function WorkflowActions({
  entityType,
  entityId,
  currentStatus,
  onTransition,
}: {
  entityType: string;
  entityId: string;
  currentStatus: string;
  onTransition: (entityType: string, entityId: string, target: string) => void;
}) {
  const nextMap: Record<string, string | null> = {
    BROUILLON: "EN_ATTENTE_DE_VALIDATION",
    EN_ATTENTE_DE_VALIDATION: "VALIDE",
    VALIDE: "PUBLIE",
    PUBLIE: null,
  };
  const nextStatus = nextMap[currentStatus] || null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span
        className={`rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold ${
          currentStatus === "PUBLIE"
            ? "bg-[#C6F000] text-[#080A08]"
            : currentStatus === "VALIDE"
              ? "bg-emerald-500/20 text-emerald-300"
              : currentStatus === "EN_ATTENTE_DE_VALIDATION"
                ? "bg-amber-500/20 text-amber-200"
                : "bg-white/10 text-[#A1A1A1]"
        }`}
      >
        {currentStatus}
      </span>
      {nextStatus && (
        <button
          type="button"
          onClick={() => onTransition(entityType, entityId, nextStatus)}
          className="rounded-full border border-[#C6F000]/40 px-2.5 py-0.5 text-[10px] font-semibold text-[#C6F000] hover:bg-[#C6F000] hover:text-[#080A08]"
        >
          → {nextStatus}
        </button>
      )}
    </div>
  );
}

export default function AdminPage() {
  const user = useStoredUser();
  const [tab, setTab] = useState<AdminTab>("dashboard");
  const [stats, setStats] = useState<Record<string, number>>({});
  const [healthInfo, setHealthInfo] = useState<{
    database_dialect?: string;
    database_provider?: string;
    pgvector_enabled?: boolean;
  }>({});
  const [overview, setOverview] = useState<Record<string, Array<Record<string, unknown>>>>({});
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Forms state
  const [newLang, setNewLang] = useState({
    slug: "",
    name: "",
    endonym: "",
    iso_code: "",
    linguistic_family: "Niger-Congo",
    primary_region: "",
    description: "",
    badge_text: "NOUVELLE LANGUE",
    workflow_status: "BROUILLON",
  });
  const [newVariety, setNewVariety] = useState({
    language_id: "",
    slug: "",
    name: "",
    locality: "",
    description: "",
    workflow_status: "BROUILLON",
  });
  const [newVocab, setNewVocab] = useState({
    language_id: "",
    variety_id: "",
    category: "mot",
    term_native: "",
    phonetic_ipa: "",
    translation_fr: "",
    usage_context: "",
    workflow_status: "EN_ATTENTE_DE_VALIDATION",
  });
  const [newLesson, setNewLesson] = useState({
    language_id: "",
    level: 1,
    title: "",
    description: "",
    workflow_status: "BROUILLON",
  });
  const [newSource, setNewSource] = useState({
    language_id: "",
    title: "",
    authors: "",
    publication_year: 2026,
    source_type: "Étude linguistique",
  });
  const [newContrib, setNewContrib] = useState({
    full_name: "",
    language_id: "",
    origin_locality: "",
    role_title: "Locuteur natif validateur",
  });
  const [audioForm, setAudioForm] = useState<{
    language_id: string;
    vocabulary_id: string;
    title: string;
    file: File | null;
  }>({
    language_id: "",
    vocabulary_id: "",
    title: "",
    file: null,
  });

  const refreshAdminData = useCallback(async () => {
    try {
      const [s, o, h] = await Promise.all([
        kwanApi.adminStats(),
        kwanApi.adminOverview(),
        fetch("/api/health").then((r) => r.json()).catch(() => ({})),
      ]);
      setStats(s);
      setHealthInfo(h);
      const ov = o as Record<string, Array<Record<string, unknown>>>;
      setOverview(ov);
      const firstLangId = (ov.languages?.[0]?.id as string) || "";
      if (firstLangId) {
        setNewVariety((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
        setNewVocab((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
        setNewLesson((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
        setNewSource((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
        setNewContrib((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
        setAudioForm((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Accès administrateur requis.");
    }
  }, []);

  useEffect(() => {
    if (!user || (user.role !== "admin" && user.role !== "contributor")) return;
    let cancelled = false;
    Promise.all([
      kwanApi.adminStats(),
      kwanApi.adminOverview(),
      fetch("/api/health").then((r) => r.json()).catch(() => ({})),
    ])
      .then(([s, o, h]) => {
        if (cancelled) return;
        setStats(s);
        setHealthInfo(h);
        const ov = o as Record<string, Array<Record<string, unknown>>>;
        setOverview(ov);
        const firstLangId = (ov.languages?.[0]?.id as string) || "";
        if (firstLangId) {
          setNewVariety((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
          setNewVocab((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
          setNewLesson((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
          setNewSource((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
          setNewContrib((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
          setAudioForm((p) => (p.language_id ? p : { ...p, language_id: firstLangId }));
        }
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Accès administrateur requis.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleTransition = async (entityType: string, entityId: string, target: string) => {
    try {
      await kwanApi.adminWorkflow(entityType, entityId, target);
      setFeedback(`Statut mis à jour : ${target}`);
      refreshAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transition impossible.");
    }
  };

  const approveContributor = async (userId: string) => {
    try {
      await kwanApi.adminActivateContributor(userId);
      setFeedback("Compte contributeur activé.");
      await refreshAdminData();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Activation du compte impossible.");
    }
  };

  if (!user || (user.role !== "admin" && user.role !== "contributor")) {
    return (
      <div className="min-h-screen bg-[#080A08] text-white">
        <Navbar />
        <main className="mx-auto max-w-xl px-4 pt-36 pb-24 text-center">
          <div className="kwan-card rounded-3xl p-8 space-y-4">
            <ShieldCheck className="mx-auto h-10 w-10 text-[#C6F000]" />
            <h1 className="font-display text-2xl font-bold">Espace Administrateur KWAN</h1>
            <p className="text-sm text-[#A1A1A1]">
              Les administrateurs et les contributeurs disposent de pages de connexion distinctes
              pour gérer les langues, valider les traductions et publier le corpus.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <Link
                href="/admin/connexion"
                className="inline-flex rounded-full bg-[#C6F000] px-6 py-3 text-xs font-bold text-[#080A08]"
              >
                CONNEXION ADMINISTRATEUR
              </Link>
              <Link
                href="/connexion"
                className="inline-flex rounded-full border border-white/15 px-6 py-3 text-xs font-bold text-white"
              >
                CONNEXION CONTRIBUTEUR
              </Link>
            </div>
          </div>
        </main>
        <Footer />
      </div>
    );
  }

  const languages = overview.languages || [];
  const varieties = overview.varieties || [];
  const vocabulary = overview.vocabulary || [];
  const recordings = overview.recordings || [];
  const lessons = overview.lessons || [];
  const quizzes = overview.quizzes || [];
  const sources = overview.sources || [];
  const contributors = overview.contributors || [];
  const users = overview.users || [];

  const tabs: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "dashboard", label: "Tableau de bord", icon: BarChart3 },
    { id: "languages", label: "Langues", icon: Globe2 },
    { id: "varieties", label: "Variétés", icon: GitBranch },
    { id: "vocabulary", label: "Vocabulaire & Validation", icon: Database },
    { id: "audio", label: "Audio", icon: FileAudio },
    { id: "lessons", label: "Leçons & Quiz", icon: BookOpen },
    { id: "sources", label: "Sources & Grammaire", icon: CheckCircle2 },
    { id: "people", label: "Utilisateurs & Contributeurs", icon: Users },
  ];

  return (
    <div className="min-h-screen bg-[#080A08] text-white">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 pt-28 pb-20 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-6">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
              Gouvernance linguistique
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold">
              Espace Administrateur KWAN
            </h1>
            <p className="mt-1 text-xs text-[#A1A1A1]">
              Workflow éditorial : {WORKFLOW_STEPS.join(" → ")}
            </p>
          </div>
          <span className="rounded-full border border-[#C6F000]/30 bg-[#151815] px-4 py-1.5 font-mono text-xs text-[#C6F000]">
            {user.full_name} ({user.role})
          </span>
        </div>

        {/* Navigation modules */}
        <div className="mt-6 flex flex-nowrap gap-2 overflow-x-auto pb-2 sm:flex-wrap sm:overflow-visible sm:pb-0">
          {tabs.map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold transition ${
                  tab === t.id
                    ? "bg-[#C6F000] text-[#080A08]"
                    : "border border-white/15 bg-[#151815] text-[#A1A1A1] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        {(feedback || error) && (
          <div
            className={`mt-4 rounded-2xl border px-4 py-3 text-xs ${
              error
                ? "border-red-500/40 bg-red-500/10 text-red-200"
                : "border-[#C6F000]/40 bg-[#C6F000]/10 text-[#C6F000]"
            }`}
          >
            {error || feedback}
          </div>
        )}

        {/* TABLEAU DE BORD */}
        {tab === "dashboard" && (
          <div className="mt-8 space-y-8">
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {[
                { label: "Langues", val: stats.languages_count ?? 0 },
                { label: "Variétés dialectales", val: stats.varieties_count ?? 0 },
                { label: "Entrées vocabulaire", val: stats.vocabulary_count ?? 0 },
                { label: "Validations en attente", val: stats.pending_validations ?? 0 },
                { label: "Enregistrements audio", val: stats.audio_recordings_count ?? 0 },
                { label: "Leçons & Quiz", val: (stats.lessons_count ?? 0) + (stats.quizzes_count ?? 0) },
                { label: "Contributeurs", val: stats.contributors_count ?? 0 },
                { label: "Conversations IA", val: stats.conversations_count ?? 0 },
              ].map((card) => (
                <div key={card.label} className="kwan-card rounded-3xl p-5">
                  <p className="text-xs text-[#A1A1A1]">{card.label}</p>
                  <p className="mt-2 font-mono text-3xl font-bold text-[#C6F000]">{card.val}</p>
                </div>
              ))}
            </div>

            <div className="kwan-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C6F000]">
                  Base de données &amp; Vectorisation (NEON / PostgreSQL)
                </p>
                <p className="mt-1 text-sm text-white">
                  Moteur actif :{" "}
                  <span className="font-mono text-[#C6F000]">
                    {healthInfo.database_provider === "neon_postgres"
                      ? "Neon Serverless PostgreSQL"
                      : healthInfo.database_provider || "sqlite_local"}
                  </span>{" "}
                  · pgvector :{" "}
                  <span className="font-mono">
                    {healthInfo.pgvector_enabled ? "Activé" : "Mode JSON local"}
                  </span>
                </p>
                <p className="mt-1 text-xs text-[#A1A1A1]">
                  Pour basculer sur Neon, définissez <code className="text-white">NEON_DATABASE_URL</code> dans{" "}
                  <code className="text-white">backend/.env</code> (schéma prêt dans{" "}
                  <code className="text-white">backend/sql/neon_pgvector.sql</code>).
                </p>
              </div>
            </div>
          </div>
        )}

        {/* GESTION DES LANGUES (Ajout dynamique sans modifier le code) */}
        {tab === "languages" && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await kwanApi.adminCreateLanguage(newLang);
                  setFeedback(`Langue « ${newLang.name} » créée en statut ${newLang.workflow_status}.`);
                  setNewLang({ ...newLang, slug: "", name: "", primary_region: "", description: "" });
                  refreshAdminData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur de création.");
                }
              }}
              className="kwan-card lg:col-span-5 rounded-3xl p-6 space-y-3"
            >
              <h2 className="flex items-center gap-2 font-display text-lg font-bold text-[#C6F000]">
                <Plus className="h-4 w-4" /> Ajouter une langue (dynamique)
              </h2>
              <input
                required
                placeholder="Nom (ex: Baoulé)"
                value={newLang.name}
                onChange={(e) =>
                  setNewLang({
                    ...newLang,
                    name: e.target.value,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <input
                required
                placeholder="Slug URL (ex: baoule)"
                value={newLang.slug}
                onChange={(e) => setNewLang({ ...newLang, slug: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs font-mono"
              />
              <input
                required
                placeholder="Famille linguistique (ex: Niger-Congo · Kwa)"
                value={newLang.linguistic_family}
                onChange={(e) => setNewLang({ ...newLang, linguistic_family: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <input
                required
                placeholder="Région principale"
                value={newLang.primary_region}
                onChange={(e) => setNewLang({ ...newLang, primary_region: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <textarea
                required
                rows={3}
                placeholder="Présentation linguistique vérifiée"
                value={newLang.description}
                onChange={(e) => setNewLang({ ...newLang, description: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <button
                type="submit"
                className="w-full rounded-full bg-[#C6F000] py-2.5 text-xs font-bold text-[#080A08]"
              >
                Enregistrer la langue
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {languages.map((l) => (
                <div key={l.id as string} className="kwan-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-display font-bold text-white">
                      {l.name as string} <span className="font-mono text-xs text-[#A1A1A1]">({l.slug as string})</span>
                    </p>
                    <p className="text-xs text-[#A1A1A1]">{l.primary_region as string}</p>
                  </div>
                  <WorkflowActions
                    entityType="language"
                    entityId={l.id as string}
                    currentStatus={l.workflow_status as string}
                    onTransition={handleTransition}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VARIÉTÉS */}
        {tab === "varieties" && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await kwanApi.adminCreateVariety(newVariety);
                  setFeedback(`Variété « ${newVariety.name} » ajoutée.`);
                  setNewVariety({ ...newVariety, slug: "", name: "", locality: "" });
                  refreshAdminData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur.");
                }
              }}
              className="kwan-card lg:col-span-5 rounded-3xl p-6 space-y-3"
            >
              <h2 className="font-display text-lg font-bold text-[#C6F000]">Ajouter une variété</h2>
              <select
                value={newVariety.language_id}
                onChange={(e) => setNewVariety({ ...newVariety, language_id: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                {languages.map((l) => (
                  <option key={l.id as string} value={l.id as string}>
                    {l.name as string}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Nom de la variété (ex: Tafiré)"
                value={newVariety.name}
                onChange={(e) =>
                  setNewVariety({
                    ...newVariety,
                    name: e.target.value,
                    slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
                  })
                }
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <input
                required
                placeholder="Localité (ex: Tafiré · Hambol)"
                value={newVariety.locality}
                onChange={(e) => setNewVariety({ ...newVariety, locality: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <button type="submit" className="w-full rounded-full bg-[#C6F000] py-2.5 text-xs font-bold text-[#080A08]">
                Ajouter la variété
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {varieties.map((v) => (
                <div key={v.id as string} className="kwan-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">{v.name as string}</p>
                    <p className="text-xs text-[#A1A1A1]">{v.locality as string}</p>
                  </div>
                  <WorkflowActions
                    entityType="variety"
                    entityId={v.id as string}
                    currentStatus={v.workflow_status as string}
                    onTransition={handleTransition}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* VOCABULAIRE & VALIDATION */}
        {tab === "vocabulary" && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await kwanApi.adminCreateVocabulary(newVocab);
                  setFeedback(`Entrée « ${newVocab.term_native} » enregistrée.`);
                  setNewVocab({ ...newVocab, term_native: "", phonetic_ipa: "", translation_fr: "", usage_context: "" });
                  refreshAdminData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur.");
                }
              }}
              className="kwan-card lg:col-span-5 rounded-3xl p-6 space-y-3"
            >
              <h2 className="font-display text-lg font-bold text-[#C6F000]">Nouvelle entrée / traduction</h2>
              <select
                value={newVocab.language_id}
                onChange={(e) => setNewVocab({ ...newVocab, language_id: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                {languages.map((l) => (
                  <option key={l.id as string} value={l.id as string}>{l.name as string}</option>
                ))}
              </select>
              <select
                value={newVocab.category}
                onChange={(e) => setNewVocab({ ...newVocab, category: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                <option value="mot">Mot</option>
                <option value="expression">Expression</option>
                <option value="phrase">Phrase</option>
              </select>
              <input
                required
                placeholder="Terme dans la langue"
                value={newVocab.term_native}
                onChange={(e) => setNewVocab({ ...newVocab, term_native: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <input
                placeholder="Phonétique API (optionnel)"
                value={newVocab.phonetic_ipa}
                onChange={(e) => setNewVocab({ ...newVocab, phonetic_ipa: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs font-mono"
              />
              <input
                required
                placeholder="Traduction vérifiée en français"
                value={newVocab.translation_fr}
                onChange={(e) => setNewVocab({ ...newVocab, translation_fr: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <button type="submit" className="w-full rounded-full bg-[#C6F000] py-2.5 text-xs font-bold text-[#080A08]">
                Soumettre pour validation
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3 max-h-[600px] overflow-y-auto pr-1">
              {vocabulary.map((v) => (
                <div key={v.id as string} className="kwan-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">
                      {v.term_native as string} <span className="text-xs text-[#C6F000]">({v.language_name as string})</span>
                    </p>
                    <p className="text-xs text-[#A1A1A1]">{v.translation_fr as string}</p>
                  </div>
                  <WorkflowActions
                    entityType="vocabulary"
                    entityId={v.id as string}
                    currentStatus={v.workflow_status as string}
                    onTransition={handleTransition}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* AUDIO */}
        {tab === "audio" && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!audioForm.file) return;
                const fd = new FormData();
                fd.append("file", audioForm.file);
                fd.append("language_id", audioForm.language_id);
                if (audioForm.vocabulary_id) fd.append("vocabulary_id", audioForm.vocabulary_id);
                fd.append("title", audioForm.title);
                fd.append("recording_type", "native_speaker");
                fd.append("workflow_status", "EN_ATTENTE_DE_VALIDATION");
                try {
                  await kwanApi.adminUploadAudio(fd);
                  setFeedback("Enregistrement audio déposé dans le stockage sécurisé.");
                  refreshAdminData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur d'upload.");
                }
              }}
              className="kwan-card lg:col-span-5 rounded-3xl p-6 space-y-3"
            >
              <h2 className="font-display text-lg font-bold text-[#C6F000]">Déposer un extrait natif</h2>
              <select
                value={audioForm.language_id}
                onChange={(e) => setAudioForm({ ...audioForm, language_id: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                {languages.map((l) => (
                  <option key={l.id as string} value={l.id as string}>{l.name as string}</option>
                ))}
              </select>
              <select
                value={audioForm.vocabulary_id}
                onChange={(e) => setAudioForm({ ...audioForm, vocabulary_id: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                <option value="">Associer à une entrée (optionnel)</option>
                {vocabulary.map((v) => (
                  <option key={v.id as string} value={v.id as string}>
                    {v.term_native as string} — {v.translation_fr as string}
                  </option>
                ))}
              </select>
              <input
                required
                placeholder="Titre de l'enregistrement"
                value={audioForm.title}
                onChange={(e) => setAudioForm({ ...audioForm, title: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <input
                type="file"
                required
                accept="audio/*"
                onChange={(e) => setAudioForm({ ...audioForm, file: e.target.files?.[0] || null })}
                className="w-full text-xs text-[#A1A1A1]"
              />
              <button type="submit" className="w-full rounded-full bg-[#C6F000] py-2.5 text-xs font-bold text-[#080A08]">
                Téléverser l&apos;audio
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {recordings.map((r) => (
                <div key={r.id as string} className="kwan-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1">
                    <p className="font-semibold text-white">{r.title as string}</p>
                    <p className="text-xs text-[#A1A1A1]">Type : {r.recording_type as string}</p>
                    <AudioPlayer audioUrl={r.audio_url as string} label="Écouter" compact />
                  </div>
                  <WorkflowActions
                    entityType="audio"
                    entityId={r.id as string}
                    currentStatus={r.workflow_status as string}
                    onTransition={handleTransition}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* LEÇONS & QUIZ */}
        {tab === "lessons" && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await kwanApi.adminCreateLesson(newLesson);
                  setFeedback(`Leçon « ${newLesson.title} » ajoutée.`);
                  setNewLesson({ ...newLesson, title: "", description: "" });
                  refreshAdminData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur.");
                }
              }}
              className="kwan-card lg:col-span-5 rounded-3xl p-6 space-y-3"
            >
              <h2 className="font-display text-lg font-bold text-[#C6F000]">Créer une leçon</h2>
              <select
                value={newLesson.language_id}
                onChange={(e) => setNewLesson({ ...newLesson, language_id: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                {languages.map((l) => (
                  <option key={l.id as string} value={l.id as string}>{l.name as string}</option>
                ))}
              </select>
              <select
                value={newLesson.level}
                onChange={(e) => setNewLesson({ ...newLesson, level: Number(e.target.value) })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                <option value={1}>Niveau 1 : Débutant</option>
                <option value={2}>Niveau 2 : Intermédiaire</option>
                <option value={3}>Niveau 3 : Avancé</option>
              </select>
              <input
                required
                placeholder="Titre de la leçon"
                value={newLesson.title}
                onChange={(e) => setNewLesson({ ...newLesson, title: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <textarea
                required
                rows={3}
                placeholder="Description pédagogique"
                value={newLesson.description}
                onChange={(e) => setNewLesson({ ...newLesson, description: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <button type="submit" className="w-full rounded-full bg-[#C6F000] py-2.5 text-xs font-bold text-[#080A08]">
                Créer la leçon
              </button>
            </form>

            <div className="lg:col-span-7 space-y-4">
              <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1A1]">
                Leçons ({lessons.length}) &amp; Quiz ({quizzes.length})
              </h3>
              {lessons.map((l) => (
                <div key={l.id as string} className="kwan-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">
                      Niveau {l.level as number} · {l.title as string}
                    </p>
                    <p className="text-xs text-[#A1A1A1]">{l.description as string}</p>
                  </div>
                  <WorkflowActions
                    entityType="lesson"
                    entityId={l.id as string}
                    currentStatus={l.workflow_status as string}
                    onTransition={handleTransition}
                  />
                </div>
              ))}
              {quizzes.map((q) => (
                <div key={q.id as string} className="kwan-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-[#C6F000]">{q.title as string}</p>
                    <p className="text-xs text-[#A1A1A1]">{q.questions_count as number} questions</p>
                  </div>
                  <WorkflowActions
                    entityType="quiz"
                    entityId={q.id as string}
                    currentStatus={q.workflow_status as string}
                    onTransition={handleTransition}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SOURCES DOCUMENTAIRES */}
        {tab === "sources" && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await kwanApi.adminCreateSource(newSource);
                  setFeedback(`Source « ${newSource.title} » ajoutée.`);
                  setNewSource({ ...newSource, title: "", authors: "" });
                  refreshAdminData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur.");
                }
              }}
              className="kwan-card lg:col-span-5 rounded-3xl p-6 space-y-3"
            >
              <h2 className="font-display text-lg font-bold text-[#C6F000]">Ajouter une source documentaire</h2>
              <select
                value={newSource.language_id}
                onChange={(e) => setNewSource({ ...newSource, language_id: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                {languages.map((l) => (
                  <option key={l.id as string} value={l.id as string}>{l.name as string}</option>
                ))}
              </select>
              <input
                required
                placeholder="Titre de l'ouvrage ou corpus"
                value={newSource.title}
                onChange={(e) => setNewSource({ ...newSource, title: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <input
                placeholder="Auteurs"
                value={newSource.authors}
                onChange={(e) => setNewSource({ ...newSource, authors: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <button type="submit" className="w-full rounded-full bg-[#C6F000] py-2.5 text-xs font-bold text-[#080A08]">
                Enregistrer la source
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              {sources.map((s) => (
                <div key={s.id as string} className="kwan-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-white">{s.title as string}</p>
                    <p className="text-xs text-[#A1A1A1]">{s.authors as string} · {s.source_type as string}</p>
                  </div>
                  <WorkflowActions
                    entityType="source"
                    entityId={s.id as string}
                    currentStatus={s.workflow_status as string}
                    onTransition={handleTransition}
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* UTILISATEURS & CONTRIBUTEURS */}
        {tab === "people" && (
          <div className="mt-8 grid gap-8 lg:grid-cols-12">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                try {
                  await kwanApi.adminCreateContributor(newContrib);
                  setFeedback(`Contributeur « ${newContrib.full_name} » enregistré.`);
                  setNewContrib({ ...newContrib, full_name: "", origin_locality: "" });
                  refreshAdminData();
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erreur.");
                }
              }}
              className="kwan-card lg:col-span-5 rounded-3xl p-6 space-y-3"
            >
              <h2 className="font-display text-lg font-bold text-[#C6F000]">Référencer un locuteur natif</h2>
              <input
                required
                placeholder="Nom complet"
                value={newContrib.full_name}
                onChange={(e) => setNewContrib({ ...newContrib, full_name: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <select
                value={newContrib.language_id}
                onChange={(e) => setNewContrib({ ...newContrib, language_id: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              >
                {languages.map((l) => (
                  <option key={l.id as string} value={l.id as string}>{l.name as string}</option>
                ))}
              </select>
              <input
                placeholder="Localité d'origine (ex: Fronan, Katiola)"
                value={newContrib.origin_locality}
                onChange={(e) => setNewContrib({ ...newContrib, origin_locality: e.target.value })}
                className="w-full rounded-xl border border-white/15 bg-[#080A08] px-3.5 py-2.5 text-xs"
              />
              <button type="submit" className="w-full rounded-full bg-[#C6F000] py-2.5 text-xs font-bold text-[#080A08]">
                Ajouter le contributeur
              </button>
            </form>

            <div className="lg:col-span-7 space-y-6">
              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C6F000]">
                  Contributeurs ({contributors.length})
                </h3>
                {contributors.map((c) => (
                  <div key={c.id as string} className="kwan-card rounded-2xl p-4">
                    <p className="font-semibold text-white">{c.full_name as string}</p>
                    <p className="text-xs text-[#A1A1A1]">
                      {c.role_title as string} · {(c.origin_locality as string) || "Côte d'Ivoire"}
                    </p>
                  </div>
                ))}
              </div>

              <div className="space-y-3">
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1A1]">
                  Utilisateurs ({users.length})
                </h3>
                {users.map((u) => (
                  <div key={u.id as string} className="kwan-card rounded-2xl p-4 flex items-center justify-between">
                    <div>
                      <p className="text-sm font-semibold text-white">{u.full_name as string}</p>
                      <p className="text-xs text-[#A1A1A1]">{u.email as string}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="rounded-full border border-white/15 px-3 py-1 font-mono text-[11px] text-[#C6F000]">
                        {u.role as string}
                      </span>
                      {u.role === "contributor" && u.is_active === false && (
                        <>
                          <span className="text-[11px] text-amber-200">En attente</span>
                          {user.role === "admin" && (
                            <button
                              type="button"
                              onClick={() => approveContributor(String(u.id))}
                              className="rounded-full bg-[#C6F000] px-3 py-1 text-[11px] font-semibold text-[#080A08]"
                            >
                              Approuver
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
