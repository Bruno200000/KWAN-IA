"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AudioPlayer from "@/components/AudioPlayer";
import { kwanApi } from "@/lib/api";
import type { ChatResponse, LanguageSummary, VerifiedCitation } from "@/lib/types";
import { AlertTriangle, CheckCircle2, Loader2, Mic, Send, Sparkles, Square } from "lucide-react";

interface MessageItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations?: VerifiedCitation[];
  unverifiedWarning?: string | null;
  verifiedFound?: boolean;
  audioUrl?: string | null;
}

interface BrowserSpeechRecognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: {
    results: ArrayLike<{ 0: { transcript: string }; isFinal: boolean }>;
  }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const QUICK_PROMPTS = [
  "Comment dit-on bonjour le matin en Tagbana ?",
  "Quelle est la réponse traditionnelle d'un homme à une salutation ?",
  "Explique-moi les prénoms d'ordre de naissance à Katiola.",
  "Quels sont les pronoms personnels en Tagbana ?",
  "Comment dit-on ordinateur quantique en Tagbana ?",
];

export default function AssistantPage() {
  const [languages, setLanguages] = useState<LanguageSummary[]>([]);
  const [selectedLang, setSelectedLang] = useState("tagbana");
  const [rawVariety, setRawVariety] = useState("katiola");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [messages, setMessages] = useState<MessageItem[]>([
    {
      id: "welcome",
      role: "assistant",
      content:
        "Bienvenue dans l'assistant conversationnel KWAN. Posez-moi une question en français, demandez une traduction vérifiée, une explication culturelle ou des exemples d'utilisation. Si une expression n'est pas encore attestée dans notre corpus, je vous le signalerai avec transparence.",
      verifiedFound: true,
    },
  ]);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const speechRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognizedTextRef = useRef("");
  const recognitionDoneRef = useRef<Promise<void> | null>(null);
  const resolveRecognitionRef = useRef<(() => void) | null>(null);
  const unmountingRef = useRef(false);

  useEffect(() => {
    kwanApi.getLanguages().then(setLanguages).catch(() => {});
  }, []);

  useEffect(() => {
    return () => {
      unmountingRef.current = true;
      speechRecognitionRef.current?.stop();
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const currentLang = languages.find((l) => l.slug === selectedLang);
  const varieties = useMemo(() => currentLang?.varieties || [], [currentLang]);
  const selectedVariety = useMemo(() => {
    if (varieties.length === 0) return "";
    return varieties.some((v) => v.slug === rawVariety) ? rawVariety : varieties[0].slug;
  }, [varieties, rawVariety]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    window.dispatchEvent(new Event("kwan-interrupt"));
    const userMsg: MessageItem = {
      id: `u-${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res: ChatResponse = await kwanApi.chat(
        trimmed,
        selectedLang,
        selectedVariety || undefined
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: res.reply,
          citations: res.citations,
          unverifiedWarning: res.unverified_warning,
          verifiedFound: res.verified_translation_found,
          audioUrl: res.suggested_audio_url,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          content:
            err instanceof Error
              ? err.message
              : "Impossible de joindre KWAN pour le moment.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const toggleVoice = async () => {
    if (recording) {
      try {
        speechRecognitionRef.current?.stop();
      } catch {
        // Recognition may already have stopped after a browser error.
      }
      recorderRef.current?.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setRecording(false);
      return;
    }
    try {
      window.dispatchEvent(new Event("kwan-interrupt"));
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      recognizedTextRef.current = "";
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(stream);
      const SpeechCtor =
        (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition })
          .SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition })
          .webkitSpeechRecognition;
      if (SpeechCtor) {
        const recognition = new SpeechCtor();
        recognition.lang = "fr-FR";
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.maxAlternatives = 1;
        recognitionDoneRef.current = new Promise((resolve) => {
          resolveRecognitionRef.current = resolve;
        });
        recognition.onresult = (event) => {
          const transcripts: string[] = [];
          for (let i = 0; i < event.results.length; i++) {
            if (event.results[i].isFinal) {
              transcripts.push(event.results[i][0].transcript);
            }
          }
          recognizedTextRef.current = transcripts.join(" ").trim();
        };
        const finishRecognition = () => resolveRecognitionRef.current?.();
        recognition.onend = finishRecognition;
        recognition.onerror = finishRecognition;
        try {
          recognition.start();
          speechRecognitionRef.current = recognition;
        } catch {
          finishRecognition();
        }
      }
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      rec.onstop = async () => {
        if (unmountingRef.current) return;
        setLoading(true);
        try {
          if (recognitionDoneRef.current) {
            await Promise.race([
              recognitionDoneRef.current,
              new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
            ]);
          }
          const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
          const res = await kwanApi.voiceConverse(
            blob,
            selectedLang,
            selectedVariety || undefined,
            recognizedTextRef.current || undefined
          );
          setMessages((prev) => [
            ...prev,
            { id: `vu-${Date.now()}`, role: "user", content: `[Message vocal] ${res.transcription}` },
            {
              id: `va-${Date.now()}`,
              role: "assistant",
              content: res.kwan_reply,
              citations: res.citations,
              unverifiedWarning: res.unverified_warning,
              verifiedFound: res.verified_translation_found,
              audioUrl: res.tts_audio_url,
            },
          ]);
        } catch (err) {
          setMessages((prev) => [
            ...prev,
            {
              id: `voice-err-${Date.now()}`,
              role: "assistant",
              content:
                err instanceof Error ? err.message : "Impossible de traiter le message vocal.",
            },
          ]);
        } finally {
          speechRecognitionRef.current = null;
          recognitionDoneRef.current = null;
          resolveRecognitionRef.current = null;
          setLoading(false);
        }
      };
      recorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      speechRecognitionRef.current?.stop();
      streamRef.current?.getTracks().forEach((t) => t.stop());
      setMessages((prev) => [
        ...prev,
        {
          id: `mic-err-${Date.now()}`,
          role: "assistant",
          content: "Accès au microphone indisponible. Vous pouvez écrire votre demande ci-dessous.",
        },
      ]);
    }
  };

  return (
    <div className="min-h-screen bg-[#080A08] text-white">
      <Navbar />

      <main className="mx-auto max-w-5xl px-4 pt-28 pb-16 sm:px-6 lg:px-8">
        <div className="flex flex-col justify-between gap-4 border-b border-white/10 pb-6 sm:flex-row sm:items-end">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.2em] text-[#C6F000]">
              <Sparkles className="h-3.5 w-3.5" />
              Assistant Conversationnel RAG
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold">Parler avec KWAN</h1>
            <p className="mt-1 text-sm text-[#A1A1A1]">
              Connecté au corpus documentaire vérifié · Zéro traduction inventée.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <select
              value={selectedLang}
              onChange={(e) => setSelectedLang(e.target.value)}
              className="rounded-full border border-white/15 bg-[#151815] px-4 py-2 text-xs font-semibold text-[#C6F000] outline-none"
              aria-label="Sélectionner la langue"
            >
              {languages.map((l) => (
                <option key={l.slug} value={l.slug}>
                  {l.name}
                </option>
              ))}
            </select>

            <select
              value={selectedVariety}
              disabled={varieties.length === 0}
              onChange={(e) => setRawVariety(e.target.value)}
              className="rounded-full border border-white/15 bg-[#151815] px-4 py-2 text-xs font-semibold text-white outline-none disabled:opacity-50"
              aria-label="Sélectionner la variété"
            >
              {varieties.length === 0 ? (
                <option value="">Variété standard</option>
              ) : (
                varieties.map((v) => (
                  <option key={v.slug} value={v.slug}>
                    {v.name}
                  </option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Prompts suggérés */}
        <div className="mt-5 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => sendMessage(q)}
              className="rounded-full border border-white/10 bg-[#151815] px-3.5 py-1.5 text-xs text-[#A1A1A1] transition hover:border-[#C6F000]/50 hover:text-white"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Fil de conversation */}
        <div className="mt-6 space-y-4 rounded-3xl border border-white/10 bg-[#151815]/45 p-4 sm:p-6 min-h-[400px]">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3.5 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-[#C6F000] text-[#080A08] font-medium"
                    : "border border-white/10 bg-[#080A08] text-white/95"
                }`}
              >
                {m.unverifiedWarning && (
                  <div className="mb-2.5 flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                    <span>{m.unverifiedWarning}</span>
                  </div>
                )}

                <p className="whitespace-pre-line">{m.content}</p>

                {m.role === "assistant" && (
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <AudioPlayer
                      audioUrl={m.audioUrl}
                      spokenFallbackText={m.content}
                      label="Écouter"
                      compact
                    />
                    {m.verifiedFound && m.citations && m.citations.length > 0 && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#C6F000]/15 px-2.5 py-1 text-[11px] text-[#C6F000]">
                        <CheckCircle2 className="h-3 w-3" />
                        {m.citations.length} source(s) vérifiée(s)
                      </span>
                    )}
                  </div>
                )}

                {m.citations && m.citations.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-white/10 pt-2.5">
                    {m.citations.map((c) => (
                      <div
                        key={c.vocabulary_id}
                        className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#A1A1A1]"
                      >
                        <span>
                          <strong className="text-white">{c.term_native}</strong> → {c.translation_fr}
                          {c.variety_name ? ` (${c.variety_name})` : ""}
                        </span>
                        {c.source_title && (
                          <span className="font-mono text-[10px] text-[#C6F000]/80">
                            {c.source_title}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && (
            <div className="flex items-center gap-2 text-xs text-[#C6F000]">
              <Loader2 className="h-4 w-4 animate-spin" />
              KWAN consulte la base documentaire vérifiée...
            </div>
          )}
        </div>

        {/* Barre de saisie */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="mt-4 flex items-center gap-2"
        >
          <button
            type="button"
            onClick={toggleVoice}
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full transition ${
              recording
                ? "bg-red-500 text-white"
                : "border border-[#C6F000]/40 bg-[#151815] text-[#C6F000] hover:bg-[#C6F000] hover:text-[#080A08]"
            }`}
            aria-label={
              recording
                ? "Arrêter le micro"
                : "Parler à l'assistant et interrompre la réponse en cours"
            }
          >
            {recording ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Posez une question, demandez une traduction ou une explication culturelle..."
            className="h-12 flex-1 rounded-full border border-white/15 bg-[#151815] px-5 text-sm text-white placeholder:text-[#A1A1A1] outline-none focus:border-[#C6F000]"
          />

          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex h-12 items-center gap-2 rounded-full bg-[#C6F000] px-6 text-xs font-bold text-[#080A08] transition hover:bg-[#d7ff26] disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
            Envoyer
          </button>
        </form>
      </main>

      <Footer />
    </div>
  );
}
