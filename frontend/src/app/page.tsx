"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  Volume2,
  MessageSquare,
  Languages,
  MapPin,
  Sparkles,
  Compass,
} from "lucide-react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import KwanSphere from "@/components/KwanSphere";
import VoiceModule from "@/components/VoiceModule";
import AudioPlayer from "@/components/AudioPlayer";
import { kwanApi } from "@/lib/api";
import type { LanguageSummary } from "@/lib/types";

const FALLBACK_LANGUAGES: LanguageSummary[] = [
  {
    id: "tagbana-init",
    slug: "tagbana",
    name: "Tagbana",
    endonym: "Tagwana / Tagouana",
    iso_code: "tgw",
    linguistic_family: "Niger-Congo · Volta-Congo (Gur) · Sénoufo méridional",
    primary_region: "Région du Hambol (Katiola, Niakara, Fronan, Timbé, Tafiré)",
    description:
      "Langue sénoufo méridionale parlée dans le centre-nord de la Côte d'Ivoire, au cœur du Hambol.",
    is_featured: true,
    badge_text: "PREMIÈRE LANGUE DISPONIBLE",
    workflow_status: "PUBLIE",
    asr_available: false,
    tts_available: false,
    lessons_count: 3,
    vocabulary_count: 24,
    varieties: [
      { id: "v1", language_id: "tagbana-init", slug: "katiola", name: "Katiola (Katiolo)", locality: "Katiola", workflow_status: "PUBLIE" },
      { id: "v2", language_id: "tagbana-init", slug: "fronan", name: "Fronan (Fohobélé)", locality: "Fronan", workflow_status: "PUBLIE" },
      { id: "v3", language_id: "tagbana-init", slug: "niakara", name: "Niakara (Tàkpér)", locality: "Niakara", workflow_status: "PUBLIE" },
    ],
    sample_phrase: "Fo gnin nän",
    sample_translation: "Bonjour (le matin)",
  },
];

export default function HomePage() {
  const [languages, setLanguages] = useState<LanguageSummary[]>(FALLBACK_LANGUAGES);
  const [selectedLangSlug, setSelectedLangSlug] = useState<string>("tagbana");
  const [sphereVoiceResult, setSphereVoiceResult] = useState<import("@/lib/types").VoiceConverseResponse | null>(null);
  const [voiceActivity, setVoiceActivity] = useState({
    audioLevel: 0,
    isListening: false,
    isProcessing: false,
    isPlayingAudio: false,
  });

  useEffect(() => {
    let active = true;
    kwanApi
      .getLanguages()
      .then((list) => {
        if (active && list.length > 0) {
          setLanguages(list);
        }
      })
      .catch(() => {
        // Fallback initial gracefully preserved on network error
      });
    return () => {
      active = false;
    };
  }, []);

  const activeLang = languages.find((l) => l.slug === selectedLangSlug) || languages[0];

  const learningPillars = [
    {
      num: "01",
      title: "APPRENTISSAGE",
      desc: "Découvrez les mots, expressions et phrases du quotidien.",
      icon: BookOpen,
      href: "/apprendre",
    },
    {
      num: "02",
      title: "PRONONCIATION",
      desc: "Écoutez les prononciations enregistrées par des locuteurs natifs.",
      icon: Volume2,
      href: "/apprendre",
    },
    {
      num: "03",
      title: "CONVERSATION",
      desc: "Discutez avec KWAN dans la langue sélectionnée.",
      icon: MessageSquare,
      href: "/assistant",
    },
    {
      num: "04",
      title: "TRADUCTION",
      desc: "Comprenez les expressions et leur signification en français.",
      icon: Languages,
      href: "/assistant",
    },
  ];

  const steps = [
    {
      num: "01",
      title: "Choisissez votre langue.",
      desc: "Sélectionnez le Tagbana (Katiola, Fronan, Niakara...) ou explorez les langues ivoiriennes disponibles.",
    },
    {
      num: "02",
      title: "Parlez avec KWAN.",
      desc: "Interagissez par la voix ou par écrit avec une intelligence ancrée sur des corpus vérifiés.",
    },
    {
      num: "03",
      title: "Apprenez et améliorez votre prononciation.",
      desc: "Répétez les expressions, complétez les quiz par niveau et révisez votre vocabulaire.",
    },
  ];

  return (
    <div className="min-h-screen bg-[#080A08] text-white">
      <Navbar />

      {/* SECTION 2 : HERO BANNER */}
      <section
        id="accueil"
        className="kwan-subtle-grid relative overflow-hidden pt-24 pb-16 sm:pt-32 lg:pt-36 lg:pb-28"
      >
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8">
          {/* Gauche : Titre, description & Module vocal interactif */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="min-w-0 lg:col-span-7 space-y-5 sm:space-y-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-[#C6F000]/35 bg-[#151815] px-4 py-1.5 text-xs font-medium text-[#C6F000]">
              <Sparkles className="h-3.5 w-3.5" />
              <span>L&apos;intelligence de nos langues</span>
            </div>

            <h1 className="font-display text-3xl font-bold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-6xl">
              Nos langues ont une <span className="text-[#C6F000]">histoire</span>.{" "}
              KWAN leur donne une <span className="text-[#C6F000]">voix</span>.
            </h1>

            <p className="max-w-2xl text-base leading-relaxed text-[#A1A1A1] sm:text-lg">
              Découvrez, apprenez et transmettez les langues ivoiriennes grâce à une
              intelligence artificielle conçue pour préserver notre patrimoine linguistique.
            </p>

            <VoiceModule
              languages={languages}
              selectedLangSlug={selectedLangSlug}
              onSelectLangSlug={setSelectedLangSlug}
              externalVoiceResult={sphereVoiceResult}
              onVoiceActivityChange={setVoiceActivity}
            />
          </motion.div>

          {/* Droite : Sphère lumineuse interactive KWAN AI */}
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.75, delay: 0.1 }}
            className="lg:col-span-5 flex flex-col items-center justify-center"
          >
            <KwanSphere
              audioLevel={voiceActivity.audioLevel}
              isListening={voiceActivity.isListening}
              isProcessing={voiceActivity.isProcessing}
              isPlayingAudio={voiceActivity.isPlayingAudio}
              activeLanguageSlug={activeLang?.slug || "tagbana"}
              activeLanguageName={activeLang?.name || "Tagbana"}
              activeVarietySlug={activeLang?.varieties?.[0]?.slug}
              onSphereConversationResult={(res) => setSphereVoiceResult(res)}
            />
          </motion.div>
        </div>
      </section>

      {/* SECTION 3 : DÉCOUVRIR NOS LANGUES */}
      <section id="langues" className="border-t border-white/10 py-20 lg:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
                Découvrir nos langues
              </p>
              <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Une richesse linguistique à redécouvrir.
              </h2>
            </div>
            <Link
              href="/langues"
              className="inline-flex items-center gap-2 text-sm font-semibold text-[#C6F000] hover:underline"
            >
              Explorer la base de connaissances
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {languages.map((lang, idx) => (
              <motion.article
                key={lang.slug}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.2 }}
                transition={{ duration: 0.45, delay: idx * 0.06 }}
                className={`kwan-card flex flex-col justify-between rounded-3xl p-6 ${
                  lang.is_featured
                    ? "border-[#C6F000]/45 shadow-[0_0_40px_-14px_rgba(198,240,0,0.28)]"
                    : ""
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="font-display text-2xl font-bold text-white">{lang.name}</h3>
                    {lang.badge_text && (
                      <span
                        className={`rounded-full px-3 py-1 text-[10px] font-bold tracking-[0.12em] ${
                          lang.is_featured
                            ? "bg-[#C6F000] text-[#080A08]"
                            : "border border-white/15 bg-[#080A08] text-[#A1A1A1]"
                        }`}
                      >
                        {lang.badge_text}
                      </span>
                    )}
                  </div>

                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-[#C6F000]">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    <span>{lang.primary_region}</span>
                  </p>

                  <p className="mt-4 text-sm leading-relaxed text-[#A1A1A1]">
                    {lang.description}
                  </p>
                </div>

                <div className="mt-6 space-y-4 border-t border-white/10 pt-4">
                  <div className="flex items-center justify-between text-xs text-[#A1A1A1]">
                    <span>
                      Leçons disponibles :{" "}
                      <strong className="font-mono text-white">{lang.lessons_count}</strong>
                    </span>
                    <span className="font-mono text-[11px]">
                      {lang.varieties.length > 0
                        ? `${lang.varieties.length} variétés`
                        : "Corpus en cours"}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <Link
                      href={`/langues?lang=${lang.slug}`}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-bold text-[#080A08] transition hover:bg-[#C6F000]"
                    >
                      Découvrir
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>

                    <AudioPlayer
                      audioUrl={lang.sample_audio_url}
                      spokenFallbackText={
                        lang.sample_phrase
                          ? `${lang.name}. Exemple vérifié : ${lang.sample_phrase}, ce qui signifie ${lang.sample_translation}.`
                          : `${lang.name}. Langue parlée dans la région : ${lang.primary_region}.`
                      }
                      label="Écouter un extrait"
                      compact
                    />
                  </div>
                </div>
              </motion.article>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 4 : APPRENDRE AVEC KWAN */}
      <section className="border-t border-white/10 bg-[#151815]/35 py-20 lg:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
              Méthode KWAN
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Apprenez en parlant.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {learningPillars.map((pillar, idx) => {
              const Icon = pillar.icon;
              return (
                <motion.div
                  key={pillar.title}
                  initial={{ opacity: 0, y: 16 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.4, delay: idx * 0.08 }}
                >
                  <Link
                    href={pillar.href}
                    className="kwan-card group flex h-full flex-col justify-between rounded-3xl p-6"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-[#C6F000]/30 bg-[#080A08] text-[#C6F000]">
                          <Icon className="h-5 w-5" />
                        </span>
                        <span className="font-mono text-xs text-[#A1A1A1]">{pillar.num}</span>
                      </div>
                      <h3 className="mt-6 font-display text-base font-bold tracking-wide text-white group-hover:text-[#C6F000] transition-colors">
                        {pillar.title}
                      </h3>
                      <p className="mt-2.5 text-sm leading-relaxed text-[#A1A1A1]">
                        {pillar.desc}
                      </p>
                    </div>
                    <span className="mt-6 inline-flex items-center gap-1 text-xs font-semibold text-[#C6F000]">
                      Explorer <ArrowRight className="h-3.5 w-3.5" />
                    </span>
                  </Link>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 5 : COMMENT ÇA MARCHE ? */}
      <section className="border-t border-white/10 py-20 lg:py-28">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
              Comment ça marche ?
            </p>
            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Trois étapes pour renouer avec votre langue.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {steps.map((step, idx) => (
              <motion.div
                key={step.num}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.25 }}
                transition={{ duration: 0.5, delay: idx * 0.12 }}
                className="kwan-card rounded-3xl p-7"
              >
                <span className="font-mono text-3xl font-bold text-[#C6F000]">{step.num}</span>
                <h3 className="mt-4 font-display text-xl font-bold text-white">{step.title}</h3>
                <p className="mt-3 text-sm leading-relaxed text-[#A1A1A1]">{step.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* SECTION 6 : NOTRE MISSION */}
      <section id="mission" className="border-t border-white/10 bg-[#151815]/40 py-20 lg:py-28">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 sm:px-6 lg:grid-cols-12 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="lg:col-span-7 space-y-6"
          >
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
              Notre mission
            </p>
            <h2 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl lg:text-5xl">
              Préserver nos langues, transmettre notre héritage.
            </h2>
            <p className="text-base leading-relaxed text-[#A1A1A1] sm:text-lg">
              KWAN est né d&apos;une conviction : nos langues sont une richesse qui mérite
              d&apos;être préservée et transmise aux générations futures.
            </p>
            <p className="text-base leading-relaxed text-[#A1A1A1] sm:text-lg">
              Notre ambition est de construire une intelligence artificielle capable de comprendre
              les langues africaines et de contribuer à leur transmission.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="lg:col-span-5"
          >
            <div className="kwan-card rounded-3xl p-7 space-y-5">
              <div className="flex items-center gap-3 text-[#C6F000]">
                <Compass className="h-5 w-5" />
                <span className="text-xs font-bold uppercase tracking-[0.16em]">
                  Intégrité linguistique
                </span>
              </div>
              <ul className="space-y-3.5 text-sm text-[#A1A1A1]">
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C6F000]" />
                  <span>
                    <strong className="text-white">Aucune traduction inventée :</strong> KWAN
                    s&apos;appuie sur une base documentaire et des locuteurs natifs validés.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C6F000]" />
                  <span>
                    <strong className="text-white">Respect des dialectes :</strong> les variétés
                    (Katiola, Fronan, Niakara...) restent strictement identifiées sans mélange.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#C6F000]" />
                  <span>
                    <strong className="text-white">Architecture vocale évolutive :</strong> prête à
                    accueillir des modèles ASR &amp; TTS dédiés aux langues ivoiriennes.
                  </span>
                </li>
              </ul>
            </div>
          </motion.div>
        </div>
      </section>

      {/* SECTION 7 : CALL TO ACTION */}
      <section className="border-t border-white/10 py-20 lg:py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[2.2rem] border border-[#C6F000]/35 bg-[#080A08] px-6 py-16 text-center shadow-[0_0_80px_-24px_rgba(198,240,0,0.3)] sm:px-12 lg:py-20">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(198,240,0,0.12)_0%,transparent_65%)]" />
            <div className="relative z-10 mx-auto max-w-3xl space-y-8">
              <h2 className="font-display text-3xl font-bold leading-tight text-[#C6F000] sm:text-4xl lg:text-5xl">
                Et si vous commenciez à parler votre langue autrement ?
              </h2>
              <div>
                <Link
                  href="/apprendre"
                  className="inline-flex items-center gap-2 rounded-full bg-[#C6F000] px-8 py-4 text-xs font-bold tracking-[0.12em] text-[#080A08] transition-all hover:scale-105 hover:bg-[#d7ff26] kwan-glow"
                >
                  DÉCOUVRIR KWAN
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 8 : FOOTER */}
      <Footer />
    </div>
  );
}
