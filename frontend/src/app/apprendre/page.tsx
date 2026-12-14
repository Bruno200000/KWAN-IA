"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AudioPlayer from "@/components/AudioPlayer";
import { kwanApi } from "@/lib/api";
import type { LanguageSummary, Lesson, Quiz, VocabularyEntry } from "@/lib/types";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Mic,
  RefreshCw,
  RotateCcw,
  Square,
  Sparkles,
  Volume2,
} from "lucide-react";

const LEVELS = [
  { id: 1, label: "Niveau 1 : Débutant" },
  { id: 2, label: "Niveau 2 : Intermédiaire" },
  { id: 3, label: "Niveau 3 : Avancé" },
];

export default function ApprendrePage() {
  const [languages, setLanguages] = useState<LanguageSummary[]>([]);
  const [selectedLang, setSelectedLang] = useState<string>("tagbana");
  const [selectedLevel, setSelectedLevel] = useState<number>(1);
  const [activeTab, setActiveTab] = useState<"lessons" | "vocabulary" | "quiz" | "review">("lessons");
  const [vocabFilter, setVocabFilter] = useState<string>("");

  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [vocabulary, setVocabulary] = useState<VocabularyEntry[]>([]);
  const [quizzes, setQuizzes] = useState<Quiz[]>([]);
  const [progress, setProgress] = useState<{
    learned_words_count: number;
    total_vocab_count: number;
    total_lessons_count: number;
    average_mastery: number;
    review_items: VocabularyEntry[];
  } | null>(null);

  const [quizAnswers, setQuizAnswers] = useState<Record<string, number[]>>({});
  const [quizResults, setQuizResults] = useState<Record<string, { score: number; total: number; percentage: number }>>({});
  const [recordingVocabId, setRecordingVocabId] = useState<string | null>(null);
  const [practiceStatus, setPracticeStatus] = useState<Record<string, string>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const loadLanguageData = useCallback(async (slug: string, level: number, cat: string) => {
    try {
      const [ls, vc, qz, pr] = await Promise.all([
        kwanApi.getLessons(slug, level),
        kwanApi.getVocabulary(slug, undefined, cat || undefined),
        kwanApi.getQuizzes(slug),
        kwanApi.getProgress(slug),
      ]);
      setLessons(ls);
      setVocabulary(vc);
      setQuizzes(qz);
      setProgress(pr);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Erreur de chargement.");
    }
  }, []);

  useEffect(() => {
    kwanApi.getLanguages().then(setLanguages).catch(() => {});
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      kwanApi.getLessons(selectedLang, selectedLevel),
      kwanApi.getVocabulary(selectedLang, undefined, vocabFilter || undefined),
      kwanApi.getQuizzes(selectedLang),
      kwanApi.getProgress(selectedLang),
    ])
      .then(([ls, vc, qz, pr]) => {
        if (cancelled) return;
        setLessons(ls);
        setVocabulary(vc);
        setQuizzes(qz);
        setProgress(pr);
      })
      .catch((err) => {
        if (!cancelled) {
          setStatusMessage(err instanceof Error ? err.message : "Erreur de chargement.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedLang, selectedLevel, vocabFilter]);

  const markWordLearned = async (entry: VocabularyEntry) => {
    try {
      await kwanApi.recordProgress(selectedLang, entry.id, undefined, 35);
      const updated = await kwanApi.getProgress(selectedLang);
      setProgress(updated);
      setStatusMessage(`« ${entry.term_native} » ajouté à vos révisions !`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Erreur d'enregistrement.");
    }
  };

  const togglePracticeMic = async (entry: VocabularyEntry) => {
    if (recordingVocabId === entry.id) {
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setRecordingVocabId(null);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = async () => {
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setPracticeStatus((p) => ({ ...p, [entry.id]: "Envoi en cours..." }));
        try {
          await kwanApi.voiceConverse(blob, selectedLang, undefined, entry.term_native);
          await kwanApi.recordProgress(selectedLang, entry.id, undefined, 25);
          const updated = await kwanApi.getProgress(selectedLang);
          setProgress(updated);
          setPracticeStatus((p) => ({
            ...p,
            [entry.id]: "Répétition enregistrée dans votre parcours.",
          }));
        } catch {
          setPracticeStatus((p) => ({
            ...p,
            [entry.id]: "Erreur lors de l'envoi audio.",
          }));
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecordingVocabId(entry.id);
    } catch {
      setStatusMessage("Microphone indisponible pour la répétition vocale.");
    }
  };

  const handleSelectOption = (quizId: string, qIdx: number, optIdx: number, totalQ: number) => {
    setQuizAnswers((prev) => {
      const curr = prev[quizId] ? [...prev[quizId]] : new Array(totalQ).fill(-1);
      curr[qIdx] = optIdx;
      return { ...prev, [quizId]: curr };
    });
  };

  const handleSubmitQuiz = async (quiz: Quiz) => {
    const answers = quizAnswers[quiz.id] || new Array(quiz.questions.length).fill(-1);
    try {
      const res = await kwanApi.submitQuiz(quiz.id, answers);
      setQuizResults((prev) => ({ ...prev, [quiz.id]: res }));
      const updated = await kwanApi.getProgress(selectedLang);
      setProgress(updated);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : "Erreur de soumission.");
    }
  };

  const progressPct =
    progress && progress.total_vocab_count > 0
      ? Math.min(100, Math.round((progress.learned_words_count / progress.total_vocab_count) * 100))
      : 0;

  return (
    <div className="min-h-screen bg-[#080A08] text-white">
      <Navbar />

      <main className="mx-auto max-w-7xl px-4 pt-28 pb-20 sm:px-6 lg:px-8">
        {/* Header & Progression */}
        <div className="flex flex-col justify-between gap-6 border-b border-white/10 pb-8 lg:flex-row lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
              Espace Apprentissage
            </p>
            <h1 className="mt-2 font-display text-3xl font-bold sm:text-4xl">
              Apprenez à votre rythme
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#A1A1A1]">
              Mots, expressions, phrases, prononciation répétée, exercices et quiz progressifs.
            </p>
          </div>

          <div className="kwan-card flex flex-wrap items-center gap-6 rounded-3xl px-6 py-4">
            <div>
              <label htmlFor="learn-lang" className="block text-[10px] uppercase tracking-[0.16em] text-[#A1A1A1]">
                Langue active
              </label>
              <select
                id="learn-lang"
                value={selectedLang}
                onChange={(e) => setSelectedLang(e.target.value)}
                className="mt-1 rounded-xl border border-white/15 bg-[#080A08] px-3 py-1.5 text-sm font-semibold text-[#C6F000] outline-none"
              >
                {languages.map((l) => (
                  <option key={l.slug} value={l.slug}>
                    {l.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="min-w-[180px]">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A1A1A1]">Progression</span>
                <span className="font-mono font-bold text-[#C6F000]">{progressPct}%</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-[#C6F000] transition-all duration-500"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
              <p className="mt-1 text-[11px] text-[#A1A1A1]">
                {progress?.learned_words_count || 0} / {progress?.total_vocab_count || 0} notions pratiquées
              </p>
            </div>
          </div>
        </div>

        {statusMessage && (
          <div className="mt-6 flex items-center justify-between rounded-2xl border border-[#C6F000]/35 bg-[#C6F000]/10 px-4 py-3 text-xs text-[#C6F000]">
            <span>{statusMessage}</span>
            <button type="button" onClick={() => setStatusMessage(null)} className="underline">
              Fermer
            </button>
          </div>
        )}

        {/* Navigation par onglets et niveaux */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="flex w-full flex-nowrap gap-2 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
            {[
              { id: "lessons", label: "Leçons par niveau", icon: BookOpen },
              { id: "vocabulary", label: "Mots, Expressions & Phrases", icon: Volume2 },
              { id: "quiz", label: "Quiz & Exercices", icon: Award },
              { id: "review", label: `Révisions (${progress?.review_items.length || 0})`, icon: RotateCcw },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`inline-flex shrink-0 items-center gap-2 rounded-full px-4 py-2.5 text-xs font-semibold transition ${
                    active
                      ? "bg-[#C6F000] text-[#080A08]"
                      : "border border-white/15 bg-[#151815] text-white hover:border-[#C6F000]/40"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {activeTab === "lessons" && (
            <div className="flex flex-wrap gap-2">
              {LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => setSelectedLevel(lvl.id)}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition ${
                    selectedLevel === lvl.id
                      ? "border border-[#C6F000] bg-[#C6F000]/15 text-[#C6F000]"
                      : "border border-white/10 bg-[#151815] text-[#A1A1A1] hover:text-white"
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* CONTENU : LEÇONS PAR NIVEAU */}
        {activeTab === "lessons" && (
          <div className="mt-8 space-y-6">
            {lessons.length === 0 ? (
              <div className="kwan-card rounded-3xl p-8 text-center text-sm text-[#A1A1A1]">
                Aucune leçon publiée pour ce niveau dans cette langue pour le moment. Les contributeurs ajoutent progressivement le corpus.
              </div>
            ) : (
              lessons.map((lesson) => (
                <section key={lesson.id} className="kwan-card rounded-3xl p-6 sm:p-8">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                      <span className="rounded-full bg-[#C6F000]/15 px-3 py-1 text-[11px] font-semibold text-[#C6F000]">
                        {lesson.level_label}
                      </span>
                      <h2 className="mt-3 font-display text-2xl font-bold">{lesson.title}</h2>
                      <p className="mt-1.5 text-sm text-[#A1A1A1]">{lesson.description}</p>
                    </div>
                    <span className="font-mono text-xs text-[#A1A1A1]">
                      ~{lesson.estimated_minutes} min · {lesson.items.length} éléments
                    </span>
                  </div>

                  <div className="mt-6 grid gap-4 md:grid-cols-2">
                    {lesson.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#080A08] p-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="rounded-full border border-white/10 px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-[#A1A1A1]">
                              {item.category}
                            </span>
                            {item.variety_name && (
                              <span className="text-[11px] text-[#C6F000]">{item.variety_name}</span>
                            )}
                          </div>
                          <p className="mt-2.5 font-display text-xl font-bold text-white">
                            {item.term_native}
                          </p>
                          {item.phonetic_ipa && (
                            <p className="font-mono text-xs text-[#C6F000]/90">/{item.phonetic_ipa}/</p>
                          )}
                          <p className="mt-1.5 text-sm font-medium text-white/90">
                            {item.translation_fr}
                          </p>
                          {item.usage_context && (
                            <p className="mt-1 text-xs text-[#A1A1A1]">{item.usage_context}</p>
                          )}
                        </div>

                        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                          <AudioPlayer
                            audioUrl={item.audio_url}
                            spokenFallbackText={`${item.term_native}. En français : ${item.translation_fr}`}
                            label={item.has_native_audio ? "Voix native" : "Écouter guide"}
                            compact
                          />
                          <button
                            type="button"
                            onClick={() => togglePracticeMic(item)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition ${
                              recordingVocabId === item.id
                                ? "border-red-400 bg-red-500/20 text-red-200"
                                : "border-white/15 bg-[#151815] text-white hover:border-[#C6F000]/50"
                            }`}
                          >
                            {recordingVocabId === item.id ? (
                              <>
                                <Square className="h-3 w-3 fill-current" /> Stop
                              </>
                            ) : (
                              <>
                                <Mic className="h-3 w-3 text-[#C6F000]" /> Répéter
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => markWordLearned(item)}
                            className="ml-auto inline-flex items-center gap-1 rounded-full bg-[#C6F000]/15 px-3 py-1.5 text-xs font-medium text-[#C6F000] hover:bg-[#C6F000] hover:text-[#080A08]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" /> Acquis
                          </button>
                        </div>
                        {practiceStatus[item.id] && (
                          <p className="mt-2 text-[11px] text-[#C6F000]">{practiceStatus[item.id]}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              ))
            )}
          </div>
        )}

        {/* CONTENU : VOCABULAIRE FILTRABLE */}
        {activeTab === "vocabulary" && (
          <div className="mt-8 space-y-6">
            <div className="flex flex-wrap gap-2">
              {[
                { id: "", label: "Tout" },
                { id: "mot", label: "Mots" },
                { id: "expression", label: "Expressions" },
                { id: "phrase", label: "Phrases" },
              ].map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setVocabFilter(cat.id)}
                  className={`rounded-full px-4 py-1.5 text-xs font-medium ${
                    vocabFilter === cat.id
                      ? "bg-white text-[#080A08]"
                      : "border border-white/15 bg-[#151815] text-[#A1A1A1]"
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {vocabulary.map((entry) => (
                <div key={entry.id} className="kwan-card flex flex-col justify-between rounded-3xl p-5">
                  <div>
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="uppercase tracking-wider text-[#C6F000]">{entry.category}</span>
                      <span className="text-[#A1A1A1]">{entry.variety_name || "Tronc commun"}</span>
                    </div>
                    <h3 className="mt-2 font-display text-xl font-bold">{entry.term_native}</h3>
                    {entry.phonetic_ipa && (
                      <p className="font-mono text-xs text-[#A1A1A1]">/{entry.phonetic_ipa}/</p>
                    )}
                    <p className="mt-2 text-sm text-white/95">{entry.translation_fr}</p>
                    {entry.cultural_note && (
                      <p className="mt-2 text-xs text-[#A1A1A1]">{entry.cultural_note}</p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/10 pt-3">
                    <AudioPlayer
                      audioUrl={entry.audio_url}
                      spokenFallbackText={`${entry.term_native}. Signification : ${entry.translation_fr}`}
                      label="Écouter"
                      compact
                    />
                    <button
                      type="button"
                      onClick={() => markWordLearned(entry)}
                      className="rounded-full border border-[#C6F000]/35 px-3 py-1.5 text-xs text-[#C6F000] hover:bg-[#C6F000] hover:text-[#080A08]"
                    >
                      + Révision
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* CONTENU : QUIZ */}
        {activeTab === "quiz" && (
          <div className="mt-8 space-y-6">
            {quizzes.length === 0 ? (
              <div className="kwan-card rounded-3xl p-8 text-center text-sm text-[#A1A1A1]">
                Aucun quiz publié pour cette langue pour le moment.
              </div>
            ) : (
              quizzes.map((quiz) => {
                const answers = quizAnswers[quiz.id] || [];
                const res = quizResults[quiz.id];
                return (
                  <div key={quiz.id} className="kwan-card rounded-3xl p-6 sm:p-8">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-xs font-semibold uppercase tracking-[0.16em] text-[#C6F000]">
                          Niveau {quiz.level}
                        </span>
                        <h2 className="mt-1 font-display text-2xl font-bold">{quiz.title}</h2>
                      </div>
                      {res && (
                        <div className="rounded-full bg-[#C6F000] px-4 py-1.5 text-xs font-bold text-[#080A08]">
                          Score : {res.score}/{res.total} ({res.percentage}%)
                        </div>
                      )}
                    </div>

                    <div className="mt-6 space-y-5">
                      {quiz.questions.map((q, qIdx) => (
                        <div key={q.id} className="rounded-2xl border border-white/10 bg-[#080A08] p-4">
                          <p className="text-sm font-semibold text-white">
                            {qIdx + 1}. {q.question_fr}
                          </p>
                          <div className="mt-3 grid gap-2 sm:grid-cols-2">
                            {q.options_json.map((opt, optIdx) => {
                              const selected = answers[qIdx] === optIdx;
                              return (
                                <button
                                  key={opt}
                                  type="button"
                                  onClick={() =>
                                    handleSelectOption(quiz.id, qIdx, optIdx, quiz.questions.length)
                                  }
                                  className={`rounded-xl border px-4 py-2.5 text-left text-xs font-medium transition ${
                                    selected
                                      ? "border-[#C6F000] bg-[#C6F000]/15 text-[#C6F000]"
                                      : "border-white/10 bg-[#151815] text-[#A1A1A1] hover:text-white"
                                  }`}
                                >
                                  {opt}
                                </button>
                              );
                            })}
                          </div>
                          {res && q.explanation_fr && (
                            <p className="mt-2.5 text-xs text-[#C6F000]/90">{q.explanation_fr}</p>
                          )}
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSubmitQuiz(quiz)}
                      className="mt-6 inline-flex items-center gap-2 rounded-full bg-[#C6F000] px-6 py-3 text-xs font-bold text-[#080A08] transition hover:bg-[#d7ff26]"
                    >
                      <Sparkles className="h-4 w-4" />
                      Valider le quiz
                    </button>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* CONTENU : RÉVISION DES MOTS DÉJÀ APPRIS */}
        {activeTab === "review" && (
          <div className="mt-8 space-y-6">
            <div className="flex items-center justify-between">
              <p className="text-sm text-[#A1A1A1]">
                Consolidez votre mémoire avec les mots et expressions déjà pratiqués.
              </p>
              <button
                type="button"
                onClick={() => loadLanguageData(selectedLang, selectedLevel, vocabFilter)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/15 px-3.5 py-1.5 text-xs text-white hover:border-[#C6F000]"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Actualiser
              </button>
            </div>

            {!progress || progress.review_items.length === 0 ? (
              <div className="kwan-card rounded-3xl p-8 text-center text-sm text-[#A1A1A1]">
                Aucun mot encore enregistré dans votre file de révision. Cliquez sur « Acquis » ou complétez un quiz pour commencer !
              </div>
            ) : (
              <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                {progress.review_items.map((item) => (
                  <div key={item.id} className="kwan-card rounded-3xl p-5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono text-[#C6F000]">
                        Maîtrise : {item.mastery_score ?? 0}%
                      </span>
                      <span className="text-[#A1A1A1]">
                        {item.review_count ?? 1} révision(s)
                      </span>
                    </div>
                    <h3 className="mt-2 font-display text-xl font-bold">{item.term_native}</h3>
                    <p className="mt-1 text-sm text-white/90">{item.translation_fr}</p>
                    <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
                      <AudioPlayer
                        audioUrl={item.audio_url}
                        spokenFallbackText={`${item.term_native}. ${item.translation_fr}`}
                        label="Écouter"
                        compact
                      />
                      <button
                        type="button"
                        onClick={() => markWordLearned(item)}
                        className="rounded-full bg-[#C6F000]/15 px-3 py-1.5 text-xs font-medium text-[#C6F000] hover:bg-[#C6F000] hover:text-[#080A08]"
                      >
                        Révisé ✓
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}
