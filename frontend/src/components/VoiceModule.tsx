"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Mic,
  Square,
  Play,
  Pause,
  ChevronDown,
  Send,
  AlertCircle,
  CheckCircle2,
  Loader2,
  Volume2,
} from "lucide-react";
import { kwanApi } from "@/lib/api";
import type { LanguageSummary, VoiceConverseResponse } from "@/lib/types";

interface VoiceModuleProps {
  languages: LanguageSummary[];
  selectedLangSlug: string;
  onSelectLangSlug: (slug: string) => void;
  externalVoiceResult?: VoiceConverseResponse | null;
  onVoiceActivityChange: (activity: {
    audioLevel: number;
    isListening: boolean;
    isProcessing: boolean;
    isPlayingAudio: boolean;
  }) => void;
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

export default function VoiceModule({
  languages,
  selectedLangSlug,
  onSelectLangSlug,
  externalVoiceResult,
  onVoiceActivityChange,
}: VoiceModuleProps) {
  const activeLanguage =
    languages.find((l) => l.slug === selectedLangSlug) || languages[0] || null;
  const varieties = useMemo(() => activeLanguage?.varieties || [], [activeLanguage]);

  const [rawVarietySlug, setRawVarietySlug] = useState<string>("katiola");
  const selectedVarietySlug = useMemo(() => {
    if (varieties.length === 0) return "";
    return varieties.some((v) => v.slug === rawVarietySlug)
      ? rawVarietySlug
      : varieties[0].slug;
  }, [varieties, rawVarietySlug]);

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isPlayingResult, setIsPlayingResult] = useState(false);
  const [bars, setBars] = useState<number[]>(new Array(18).fill(0.14));
  const [transcription, setTranscription] = useState<string>("");
  const [kwanReply, setKwanReply] = useState<string>("");
  const [voiceResult, setVoiceResult] = useState<VoiceConverseResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assistInput, setAssistInput] = useState<string>("");

  const displayedResult = externalVoiceResult || voiceResult;
  const displayedTranscription = externalVoiceResult?.transcription || transcription;
  const displayedReply = externalVoiceResult?.kwan_reply || kwanReply;

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const chunksRef = useRef<Blob[]>([]);
  const resultAudioRef = useRef<HTMLAudioElement | null>(null);
  const speechRecognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognizedTextRef = useRef("");
  const recognitionDoneRef = useRef<Promise<void> | null>(null);
  const resolveRecognitionRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
      resultAudioRef.current?.pause();
      speechRecognitionRef.current?.stop();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    const stopPlayback = () => {
      resultAudioRef.current?.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      setIsPlayingResult(false);
    };
    window.addEventListener("kwan-interrupt", stopPlayback);
    return () => window.removeEventListener("kwan-interrupt", stopPlayback);
  }, []);

  const syncActivity = (
    audioLevel: number,
    listening: boolean,
    processing: boolean,
    playing: boolean
  ) => {
    onVoiceActivityChange({
      audioLevel,
      isListening: listening,
      isProcessing: processing,
      isPlayingAudio: playing,
    });
  };

  const stopRecording = () => {
    try {
      speechRecognitionRef.current?.stop();
    } catch {
      // Recognition may already have stopped after a browser error.
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
    setIsRecording(false);
    setBars(new Array(18).fill(0.14));
    syncActivity(0, false, true, false);
  };

  const interruptPlayback = () => {
    resultAudioRef.current?.pause();
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("kwan-interrupt"));
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    }
    setIsPlayingResult(false);
    syncActivity(0, false, false, false);
  };

  const startRecording = async () => {
    setErrorMsg(null);
    interruptPlayback();
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setErrorMsg(
        "L'accès au microphone n'est pas disponible sur ce navigateur. Utilisez le champ texte assisté ci-dessous."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          channelCount: 1,
        },
      });
      streamRef.current = stream;
      recognizedTextRef.current = "";

      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const audioCtx = new AudioContextCtor();
      audioCtxRef.current = audioCtx;
      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      source.connect(analyser);

      const dataArray = new Uint8Array(analyser.frequencyBinCount);
      const updateMeter = () => {
        analyser.getByteFrequencyData(dataArray);
        const nextBars: number[] = [];
        let sum = 0;
        for (let i = 0; i < 18; i++) {
          const val = (dataArray[i % dataArray.length] || 0) / 255;
          sum += val;
          nextBars.push(Math.max(0.14, Math.min(1, val * 1.25)));
        }
        const avg = sum / 18;
        setBars(nextBars);
        syncActivity(avg, true, false, false);
        rafRef.current = requestAnimationFrame(updateMeter);
      };
      rafRef.current = requestAnimationFrame(updateMeter);

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 32000 })
        : new MediaRecorder(stream);

      chunksRef.current = [];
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

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        setIsProcessing(true);
        syncActivity(0, false, true, false);
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        try {
          if (recognitionDoneRef.current) {
            await Promise.race([
              recognitionDoneRef.current,
              new Promise<void>((resolve) => window.setTimeout(resolve, 1500)),
            ]);
          }
          const res = await kwanApi.voiceConverse(
            blob,
            selectedLangSlug,
            selectedVarietySlug || undefined,
            recognizedTextRef.current || assistInput.trim() || undefined
          );
          setVoiceResult(res);
          setTranscription(res.transcription);
          setKwanReply(res.kwan_reply);
        } catch (err) {
          setErrorMsg(
            err instanceof Error ? err.message : "Impossible de traiter l'enregistrement audio."
          );
        } finally {
          speechRecognitionRef.current = null;
          recognitionDoneRef.current = null;
          resolveRecognitionRef.current = null;
          setIsProcessing(false);
          syncActivity(0, false, false, false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);
      syncActivity(0.2, true, false, false);
    } catch {
      setErrorMsg(
        "Autorisation microphone refusée ou périphérique indisponible. Vous pouvez toutefois poser votre question ci-dessous."
      );
      syncActivity(0, false, false, false);
    }
  };

  const handleAssistTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const query = assistInput.trim();
    if (!query) return;
    interruptPlayback();
    setErrorMsg(null);
    setIsProcessing(true);
    syncActivity(0.25, false, true, false);
    try {
      const chatRes = await kwanApi.chat(
        query,
        selectedLangSlug,
        selectedVarietySlug || undefined
      );
      setTranscription(query);
      setKwanReply(chatRes.reply);
      setVoiceResult({
        recording_id: "text-assisted",
        uploaded_audio_url: "",
        transcription: query,
        asr_status: "assisted_text_input",
        asr_provider: "text_assist",
        asr_supported_for_language: activeLanguage?.asr_available ?? false,
        kwan_reply: chatRes.reply,
        tts_status: chatRes.suggested_audio_url ? "native_corpus_audio" : "french_browser_guide",
        tts_audio_url: chatRes.suggested_audio_url,
        verified_translation_found: chatRes.verified_translation_found,
        unverified_warning: chatRes.unverified_warning,
        citations: chatRes.citations,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur de connexion à KWAN.");
    } finally {
      setIsProcessing(false);
      syncActivity(0, false, false, false);
    }
  };

  const togglePlayResult = () => {
    if (isPlayingResult) {
      resultAudioRef.current?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setIsPlayingResult(false);
      syncActivity(0, false, false, false);
      return;
    }

    const audioUrl = voiceResult?.tts_audio_url || voiceResult?.uploaded_audio_url;
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      resultAudioRef.current = audio;
      audio.onended = () => {
        setIsPlayingResult(false);
        syncActivity(0, false, false, false);
      };
      audio.onerror = () => {
        setIsPlayingResult(false);
        syncActivity(0, false, false, false);
      };
      setIsPlayingResult(true);
      syncActivity(0.55, false, false, true);
      audio.play().catch(() => {
        setIsPlayingResult(false);
        syncActivity(0, false, false, false);
      });
      return;
    }

    if (kwanReply && typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(kwanReply);
      utter.lang = "fr-FR";
      utter.rate = 0.98;
      utter.onend = () => {
        setIsPlayingResult(false);
        syncActivity(0, false, false, false);
      };
      setIsPlayingResult(true);
      syncActivity(0.45, false, false, true);
      window.speechSynthesis.speak(utter);
    }
  };

  return (
    <div className="kwan-card rounded-3xl p-5 sm:p-6 backdrop-blur-xl">
      {/* 1 & 2. Sélecteur de langue et sélecteur de variété/dialecte */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label
            htmlFor="hero-language-select"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A1A1A1]"
          >
            Choisir une langue
          </label>
          <div className="relative">
            <select
              id="hero-language-select"
              value={selectedLangSlug}
              onChange={(e) => onSelectLangSlug(e.target.value)}
              className="w-full appearance-none rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 pr-10 text-sm font-semibold text-white outline-none transition focus:border-[#C6F000]"
            >
              {languages.map((lang) => (
                <option key={lang.slug} value={lang.slug}>
                  {lang.name.toUpperCase()}
                </option>
              ))}
            </select>
            <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C6F000]" />
          </div>
        </div>

        <div>
          <label
            htmlFor="hero-variety-select"
            className="mb-1.5 block text-[11px] font-semibold uppercase tracking-[0.16em] text-[#A1A1A1]"
          >
            Choisir une variété
          </label>
          <div className="relative">
            <select
              id="hero-variety-select"
              value={selectedVarietySlug}
              disabled={varieties.length === 0}
              onChange={(e) => setRawVarietySlug(e.target.value)}
              className="w-full appearance-none rounded-2xl border border-white/15 bg-[#080A08] px-4 py-3 pr-10 text-sm font-semibold text-white outline-none transition focus:border-[#C6F000] disabled:opacity-50"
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
            <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#C6F000]" />
          </div>
        </div>
      </div>

      {/* 3, 4, 5, 6. Animation sonore + Microphone circulaire vert citron + Stop + Play/Pause */}
      <div className="mt-5 flex flex-col items-center rounded-2xl border border-white/8 bg-[#080A08]/80 px-4 py-5">
        {/* Visualisation sonore */}
        <div
          className="mb-4 flex h-10 items-center justify-center gap-1"
          aria-label="Visualisation sonore en temps réel"
        >
          {bars.map((height, idx) => (
            <motion.span
              key={idx}
              animate={{
                height: isRecording
                  ? `${Math.round(height * 38)}px`
                  : isProcessing
                    ? ["8px", "26px", "8px"]
                    : "6px",
              }}
              transition={
                isProcessing
                  ? { duration: 0.9, repeat: Infinity, delay: idx * 0.04 }
                  : { duration: 0.08 }
              }
              className={`w-1.5 rounded-full ${
                isRecording || isProcessing ? "bg-[#C6F000]" : "bg-white/20"
              }`}
            />
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          {/* Bouton microphone circulaire vert citron */}
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isProcessing}
            className={`relative flex h-16 w-16 items-center justify-center rounded-full transition-all focus:outline-none focus:ring-4 focus:ring-[#C6F000]/30 ${
              isRecording
                ? "bg-white text-[#080A08] shadow-[0_0_32px_rgba(255,255,255,0.45)]"
                : "bg-[#C6F000] text-[#080A08] kwan-glow hover:scale-105 hover:bg-[#d7ff26]"
            } disabled:opacity-60`}
            aria-label={
              isRecording
                ? "Arrêter l'enregistrement"
                : "Parler avec KWAN et interrompre la réponse en cours"
            }
          >
            {isProcessing ? (
              <Loader2 className="h-6 w-6 animate-spin" />
            ) : (
              <Mic className="h-6 w-6" />
            )}
          </button>

          {/* Bouton arrêter l'enregistrement */}
          {isRecording && (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex items-center gap-2 rounded-full border border-red-400/40 bg-red-500/15 px-4 py-2 text-xs font-semibold text-red-200 transition hover:bg-red-500/25"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              Arrêter l&apos;enregistrement
            </button>
          )}

          {/* Bouton Play/Pause pour écouter le résultat */}
          {(displayedReply || displayedResult?.uploaded_audio_url) && (
            <button
              type="button"
              onClick={togglePlayResult}
              className="inline-flex items-center gap-2 rounded-full border border-[#C6F000]/40 bg-[#151815] px-4 py-2 text-xs font-semibold text-[#C6F000] transition hover:bg-[#C6F000]/15"
            >
              {isPlayingResult ? (
                <>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" />
                  Écouter le résultat
                </>
              )}
              <Volume2 className="h-3.5 w-3.5 opacity-80" />
            </button>
          )}
        </div>

        <p className="mt-3 text-xs font-medium text-white">
          {isRecording
            ? "Parlez en français · Cliquez pour envoyer"
            : isProcessing
              ? "Traitement audio & vérification linguistique..."
              : "Appuyez pour parler avec KWAN"}
        </p>

        {/* Champ texte assisté pour tester ou contourner l'absence de micro */}
        <form onSubmit={handleAssistTextSubmit} className="mt-4 flex w-full gap-2">
          <input
            type="text"
            value={assistInput}
            onChange={(e) => setAssistInput(e.target.value)}
            placeholder={`Ex: Comment dit-on bonjour le matin en ${activeLanguage?.name || "Tagbana"} ?`}
            className="flex-1 rounded-full border border-white/10 bg-[#151815] px-4 py-2 text-xs text-white placeholder:text-[#A1A1A1]/70 outline-none focus:border-[#C6F000]"
          />
          <button
            type="submit"
            disabled={isProcessing || !assistInput.trim()}
            className="inline-flex items-center gap-1.5 rounded-full border border-[#C6F000]/40 bg-[#C6F000]/15 px-3.5 py-2 text-xs font-semibold text-[#C6F000] transition hover:bg-[#C6F000] hover:text-[#080A08] disabled:opacity-40"
            aria-label="Envoyer la question"
          >
            <Send className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Demander</span>
          </button>
        </form>
      </div>

      {errorMsg && (
        <div className="mt-3 flex items-start gap-2 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 7 & 8. Zone de transcription et espace de réponse KWAN */}
      <AnimatePresence>
        {(displayedTranscription || displayedReply) && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="mt-4 space-y-3"
          >
            {displayedTranscription && (
              <div className="rounded-2xl border border-white/10 bg-[#080A08] p-3.5">
                <div className="mb-1 flex items-center justify-between text-[11px] uppercase tracking-[0.14em] text-[#A1A1A1]">
                  <span>Transcription / Entrée</span>
                  <span className="font-mono text-[10px] text-[#C6F000]">
                    {displayedResult?.asr_status === "assisted_text_input"
                      ? "Français transcrit par le navigateur"
                      : displayedResult?.asr_supported_for_language
                        ? "ASR natif actif"
                        : "ASR des langues locales en construction"}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-white/90">{displayedTranscription}</p>
              </div>
            )}

            {displayedReply && (
              <div className="rounded-2xl border border-[#C6F000]/25 bg-[#151815] p-3.5">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#C6F000]">
                    Réponse de KWAN
                  </span>
                  {displayedResult?.verified_translation_found ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#C6F000]/15 px-2.5 py-0.5 text-[10px] font-medium text-[#C6F000]">
                      <CheckCircle2 className="h-3 w-3" />
                      Source vérifiée
                    </span>
                  ) : (
                    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] text-[#A1A1A1]">
                      Mode transparent
                    </span>
                  )}
                </div>
                <p className="whitespace-pre-line text-xs leading-relaxed text-white/95">
                  {displayedReply}
                </p>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      <p className="mt-4 text-center text-xs text-[#A1A1A1]">
        Vous pouvez parler naturellement. KWAN vous accompagne dans votre apprentissage.
      </p>
    </div>
  );
}
