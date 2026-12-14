"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AudioPlayer from "@/components/AudioPlayer";
import { kwanApi } from "@/lib/api";
import type { LanguageDetail, LanguageSummary, VocabularyEntry } from "@/lib/types";
import { BookMarked, GitBranch, MapPin, Search, Users } from "lucide-react";

function LanguesContent() {
  const searchParams = useSearchParams();
  const initialLang = searchParams.get("lang") || "tagbana";

  const [languages, setLanguages] = useState<LanguageSummary[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string>(initialLang);
  const [detail, setDetail] = useState<LanguageDetail | null>(null);
  const [vocab, setVocab] = useState<VocabularyEntry[]>([]);
  const [varietyFilter, setVarietyFilter] = useState<string>("");
  const [searchQuery, setSearchQuery] = useState<string>("");

  useEffect(() => {
    kwanApi.getLanguages().then(setLanguages).catch(() => {});
  }, []);

  useEffect(() => {
    kwanApi.getLanguageDetail(selectedSlug).then(setDetail).catch(() => {});
  }, [selectedSlug]);

  useEffect(() => {
    kwanApi
      .getVocabulary(selectedSlug, varietyFilter || undefined, undefined, searchQuery || undefined)
      .then(setVocab)
      .catch(() => {});
  }, [selectedSlug, varietyFilter, searchQuery]);

  return (
    <main className="mx-auto max-w-7xl px-4 pt-28 pb-20 sm:px-6 lg:px-8">
      <div className="flex flex-col justify-between gap-6 border-b border-white/10 pb-8 md:flex-row md:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
            Base de connaissances linguistiques
          </p>
          <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
            Patrimoine des langues ivoiriennes
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#A1A1A1]">
            Chaque langue est documentée par famille, région, variétés dialectales séparées,
            sources académiques et contributions de locuteurs natifs.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {languages.map((l) => (
            <button
              key={l.slug}
              type="button"
              onClick={() => {
                setSelectedSlug(l.slug);
                setVarietyFilter("");
              }}
              className={`rounded-full px-4 py-2 text-xs font-semibold transition ${
                selectedSlug === l.slug
                  ? "bg-[#C6F000] text-[#080A08]"
                  : "border border-white/15 bg-[#151815] text-white hover:border-[#C6F000]/50"
              }`}
            >
              {l.name}
            </button>
          ))}
        </div>
      </div>

      {detail && (
        <div className="mt-10 space-y-10">
          {/* Fiche identitaire */}
          <section className="kwan-card rounded-3xl p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="font-display text-3xl font-bold">{detail.name}</h2>
                  {detail.iso_code && (
                    <span className="rounded-full border border-white/15 px-3 py-0.5 font-mono text-xs text-[#C6F000]">
                      ISO 639-3 : {detail.iso_code}
                    </span>
                  )}
                </div>
                <p className="mt-2 flex items-center gap-2 text-xs text-[#C6F000]">
                  <GitBranch className="h-3.5 w-3.5" />
                  <span>{detail.linguistic_family}</span>
                </p>
                <p className="mt-1 flex items-center gap-2 text-xs text-[#A1A1A1]">
                  <MapPin className="h-3.5 w-3.5" />
                  <span>{detail.primary_region}</span>
                </p>
              </div>

              <div className="flex gap-2">
                <Link
                  href="/apprendre"
                  className="rounded-full bg-[#C6F000] px-5 py-2.5 text-xs font-bold text-[#080A08]"
                >
                  Apprendre cette langue
                </Link>
              </div>
            </div>

            <p className="mt-5 text-sm leading-relaxed text-white/90">{detail.description}</p>
            {detail.cultural_notes && (
              <p className="mt-3 rounded-2xl border border-white/10 bg-[#080A08] p-4 text-xs leading-relaxed text-[#A1A1A1]">
                <strong className="text-white">Repère culturel :</strong> {detail.cultural_notes}
              </p>
            )}

            {/* Variétés & dialectes */}
            {detail.varieties.length > 0 && (
              <div className="mt-6">
                <h3 className="text-xs font-semibold uppercase tracking-[0.16em] text-[#A1A1A1]">
                  Variétés et dialectes documentés (isolés sans mélange)
                </h3>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setVarietyFilter("")}
                    className={`rounded-full px-3.5 py-1.5 text-xs ${
                      varietyFilter === ""
                        ? "bg-white text-[#080A08] font-semibold"
                        : "border border-white/15 text-[#A1A1A1]"
                    }`}
                  >
                    Toutes les variétés
                  </button>
                  {detail.varieties.map((v) => (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setVarietyFilter(v.slug)}
                      className={`rounded-full px-3.5 py-1.5 text-xs ${
                        varietyFilter === v.slug
                          ? "bg-[#C6F000] text-[#080A08] font-semibold"
                          : "border border-white/15 bg-[#080A08] text-white/85"
                      }`}
                    >
                      {v.name} · {v.locality}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* Lexique vérifié */}
          <section className="space-y-4">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <h3 className="font-display text-2xl font-bold">
                Vocabulaire, expressions et phrases ({vocab.length})
              </h3>
              <div className="relative w-full sm:w-72">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A1A1A1]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Rechercher un mot ou sens..."
                  className="w-full rounded-full border border-white/15 bg-[#151815] py-2 pl-10 pr-4 text-xs text-white outline-none focus:border-[#C6F000]"
                />
              </div>
            </div>

            {vocab.length === 0 ? (
              <div className="kwan-card rounded-3xl p-6 text-sm text-[#A1A1A1]">
                Aucune entrée validée pour ce filtre. Les contributeurs alimentent progressivement cette base.
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {vocab.map((item) => (
                  <div key={item.id} className="kwan-card rounded-3xl p-5 space-y-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="uppercase tracking-wider text-[#C6F000]">{item.category}</span>
                      <span className="text-[#A1A1A1]">{item.variety_name || "Tronc commun"}</span>
                    </div>
                    <p className="font-display text-lg font-bold">{item.term_native}</p>
                    {item.phonetic_ipa && (
                      <p className="font-mono text-xs text-[#A1A1A1]">/{item.phonetic_ipa}/</p>
                    )}
                    <p className="text-sm text-white/90">{item.translation_fr}</p>
                    <div className="pt-2">
                      <AudioPlayer
                        audioUrl={item.audio_url}
                        spokenFallbackText={`${item.term_native}. ${item.translation_fr}`}
                        label={item.has_native_audio ? "Voix native" : "Écouter"}
                        compact
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Règles grammaticales, sources & contributeurs */}
          <div className="grid gap-6 lg:grid-cols-3">
            <section className="kwan-card rounded-3xl p-6 space-y-4">
              <h3 className="font-display text-lg font-bold text-[#C6F000]">
                Règles grammaticales
              </h3>
              {detail.grammar_rules.length === 0 ? (
                <p className="text-xs text-[#A1A1A1]">Documentation grammaticale en cours de rédaction.</p>
              ) : (
                detail.grammar_rules.map((rule) => (
                  <div key={rule.id} className="rounded-2xl border border-white/10 bg-[#080A08] p-4">
                    <h4 className="text-sm font-semibold text-white">{rule.title}</h4>
                    <p className="mt-1.5 text-xs leading-relaxed text-[#A1A1A1]">{rule.summary}</p>
                  </div>
                ))
              )}
            </section>

            <section className="kwan-card rounded-3xl p-6 space-y-4">
              <h3 className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#C6F000]">
                <BookMarked className="h-4 w-4" />
                Sources documentaires
              </h3>
              {detail.documentary_sources.length === 0 ? (
                <p className="text-xs text-[#A1A1A1]">Aucune source rattachée pour l&apos;instant.</p>
              ) : (
                detail.documentary_sources.map((src) => (
                  <div key={src.id} className="rounded-2xl border border-white/10 bg-[#080A08] p-4">
                    <p className="text-sm font-semibold text-white">{src.title}</p>
                    <p className="mt-1 text-xs text-[#C6F000]">
                      {src.authors} {src.publication_year ? `(${src.publication_year})` : ""}
                    </p>
                    {src.notes && <p className="mt-1 text-xs text-[#A1A1A1]">{src.notes}</p>}
                  </div>
                ))
              )}
            </section>

            <section className="kwan-card rounded-3xl p-6 space-y-4">
              <h3 className="inline-flex items-center gap-2 font-display text-lg font-bold text-[#C6F000]">
                <Users className="h-4 w-4" />
                Locuteurs &amp; Contributeurs
              </h3>
              {detail.contributors.length === 0 ? (
                <p className="text-xs text-[#A1A1A1]">Appel à contributeurs natifs ouvert.</p>
              ) : (
                detail.contributors.map((c) => (
                  <div key={c.id} className="rounded-2xl border border-white/10 bg-[#080A08] p-4">
                    <p className="text-sm font-semibold text-white">{c.full_name}</p>
                    <p className="text-xs text-[#C6F000]">{c.role_title}</p>
                    {c.origin_locality && (
                      <p className="mt-1 text-xs text-[#A1A1A1]">{c.origin_locality}</p>
                    )}
                  </div>
                ))
              )}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}

export default function LanguesPage() {
  return (
    <div className="min-h-screen bg-[#080A08] text-white">
      <Navbar />
      <Suspense fallback={<div className="pt-32 text-center text-sm text-[#A1A1A1]">Chargement...</div>}>
        <LanguesContent />
      </Suspense>
      <Footer />
    </div>
  );
}
