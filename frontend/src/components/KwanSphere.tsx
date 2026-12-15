"use client";

import React, { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { AlertCircle, Mic, Pause, Play, Send, Sparkles, Square } from "lucide-react";
import { kwanApi } from "@/lib/api";
import type { VoiceConverseResponse } from "@/lib/types";

const WELCOME_MESSAGE =
  "Bienvenue !\n\nJe suis AYA, votre assistante intelligente, conçue pour vous accompagner dans l'apprentissage de votre langue maternelle.\n\nAvec moi, vous pourrez découvrir de nouveaux mots, apprendre des expressions, améliorer votre prononciation et pratiquer des conversations dans votre langue.\n\nChoisissez simplement votre langue, activez votre microphone et commençons ensemble cette belle aventure à la découverte de nos langues et de nos cultures.je suis ravie de vous accompagner !";

interface KwanSphereProps {
  audioLevel: number; // 0..1
  isListening: boolean;
  isProcessing: boolean;
  isPlayingAudio: boolean;
  activeLanguageSlug?: string;
  activeLanguageName?: string;
  activeVarietySlug?: string;
  onSphereConversationResult?: (res: VoiceConverseResponse) => void;
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function KwanSphere({
  audioLevel,
  isListening,
  isProcessing,
  isPlayingAudio,
  activeLanguageSlug = "tagbana",
  activeLanguageName = "Tagbana",
  activeVarietySlug,
  onSphereConversationResult,
}: KwanSphereProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [sphereMicActive, setSphereMicActive] = useState(false);
  const [sphereProcessing, setSphereProcessing] = useState(false);
  const [sphereSpeaking, setSphereSpeaking] = useState(false);
  const [sphereLevel, setSphereLevel] = useState(0);
  const [consentCollect, setConsentCollect] = useState(true);
  const [corpusCount, setCorpusCount] = useState<number>(0);
  const [lastReply, setLastReply] = useState<string>("");
  const [lastAudioUrl, setLastAudioUrl] = useState<string | null>(null);
  const [quickPrompt, setQuickPrompt] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const levelRef = useRef(audioLevel);
  const stateRef = useRef({
    listening: isListening,
    processing: isProcessing,
    playing: isPlayingAudio,
  });

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number>(0);
  const speechRecRef = useRef<BrowserSpeechRecognition | null>(null);
  const recognizedRef = useRef<string>("");
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const stoppingRef = useRef<boolean>(false);

  // VAD (Détection automatique de fin de parole)
  const hasSpokenRef = useRef<boolean>(false);
  const lastSpeechAtRef = useRef<number>(0);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    let cancelled = false;
    kwanApi
      .getVoiceCorpusStats(activeLanguageSlug)
      .then((s) => {
        if (!cancelled) setCorpusCount(s.total_samples);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeLanguageSlug]);

  useEffect(() => {
    levelRef.current = Math.max(audioLevel, sphereLevel);
  }, [audioLevel, sphereLevel]);

  useEffect(() => {
    stateRef.current = {
      listening: isListening || sphereMicActive,
      processing: isProcessing || sphereProcessing,
      playing: isPlayingAudio || sphereSpeaking,
    };
  }, [isListening, sphereMicActive, isProcessing, sphereProcessing, isPlayingAudio, sphereSpeaking]);

  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioCtxRef.current?.close().catch(() => {});
      audioElRef.current?.pause();
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    const interruptPlayback = () => {
      audioElRef.current?.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      setSphereSpeaking(false);
    };
    window.addEventListener("kwan-interrupt", interruptPlayback);
    return () => window.removeEventListener("kwan-interrupt", interruptPlayback);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId = 0;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const size = 520;
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    const count = 260;
    const points: Array<{ x: number; y: number; z: number; phase: number }> = [];
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < count; i++) {
      const y = 1 - (i / (count - 1)) * 2;
      const radius = Math.sqrt(1 - y * y);
      const theta = goldenAngle * i;
      points.push({
        x: Math.cos(theta) * radius,
        y,
        z: Math.sin(theta) * radius,
        phase: i * 0.21,
      });
    }

    let t = 0;
    const render = () => {
      const { listening, processing, playing } = stateRef.current;
      const lvl = levelRef.current;
      const energy = listening
        ? 0.28 + lvl * 1.25
        : playing
          ? 0.5 + Math.abs(Math.sin(t * 4.5)) * 0.38
          : processing
            ? 0.38
            : 0.09;

      t += processing ? 0.034 : 0.014 + energy * 0.016;
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;

      const glow = ctx.createRadialGradient(cx, cy, 32, cx, cy, 240);
      glow.addColorStop(0, `rgba(198, 240, 0, ${0.26 + energy * 0.24})`);
      glow.addColorStop(0.5, `rgba(198, 240, 0, ${0.08 + energy * 0.09})`);
      glow.addColorStop(1, "rgba(8, 10, 8, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 240, 0, Math.PI * 2);
      ctx.fill();

      for (let r = 0; r < 3; r++) {
        const baseR = 148 + r * 30 + Math.sin(t * 2 + r) * (5 + energy * 16);
        ctx.beginPath();
        for (let a = 0; a <= Math.PI * 2 + 0.1; a += 0.07) {
          const wave =
            Math.sin(a * 6 + t * 3 + r) * (3 + energy * 15) +
            Math.cos(a * 3 - t * 2) * (2 + energy * 7);
          const rr = baseR + wave;
          const px = cx + Math.cos(a) * rr;
          const py = cy + Math.sin(a) * rr;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle = `rgba(198, 240, 0, ${0.24 - r * 0.05 + energy * 0.22})`;
        ctx.lineWidth = r === 0 ? 1.75 : 1.1;
        ctx.stroke();
      }

      const rotY = t * 0.65;
      const rotX = Math.sin(t * 0.35) * 0.28;
      const cosY = Math.cos(rotY);
      const sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX);
      const sinX = Math.sin(rotX);
      const baseSphereRadius = 124 + energy * 22;

      const projected = points.map((p) => {
        const pulse = 1 + Math.sin(t * 3 + p.phase) * (0.04 + energy * 0.16);
        const x1 = p.x * cosY - p.z * sinY;
        const z1 = p.z * cosY + p.x * sinY;
        const y2 = p.y * cosX - z1 * sinX;
        const z2 = z1 * cosX + p.y * sinX;
        const scale = 380 / (380 - z2 * 110);
        return {
          sx: cx + x1 * baseSphereRadius * pulse * scale,
          sy: cy + y2 * baseSphereRadius * pulse * scale,
          z: z2,
          scale,
        };
      });

      projected.sort((a, b) => a.z - b.z);

      for (let i = 0; i < projected.length; i++) {
        const pt = projected[i];
        const depthAlpha = Math.max(0.15, Math.min(1, (pt.z + 1.2) / 2.2));
        const isLime = i % 3 !== 0;
        ctx.fillStyle = isLime
          ? `rgba(198, 240, 0, ${depthAlpha * (0.68 + energy * 0.32)})`
          : `rgba(255, 255, 255, ${depthAlpha * 0.68})`;
        ctx.beginPath();
        ctx.arc(pt.sx, pt.sy, (1.6 + energy * 1.5) * pt.scale, 0, Math.PI * 2);
        ctx.fill();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, []);

  const stopSpeaking = () => {
    audioElRef.current?.pause();
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSphereSpeaking(false);
  };

  const speakResponse = (text: string, audioUrl?: string | null) => {
    stopSpeaking();
    if (audioUrl) {
      const audio = new Audio(audioUrl);
      audioElRef.current = audio;
      audio.onended = () => setSphereSpeaking(false);
      audio.onerror = () => setSphereSpeaking(false);
      setSphereSpeaking(true);
      audio.play().catch(() => setSphereSpeaking(false));
      return;
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window && text) {
      const utter = new SpeechSynthesisUtterance(text);
      const voices = window.speechSynthesis.getVoices();
      const frenchVoices = voices.filter((voice) => /^fr(?:-|$)/i.test(voice.lang));
      const isAfricanFrenchVoice = (voice: SpeechSynthesisVoice) =>
        /^fr-(CI|SN|CM|ML|BF|GN|CD|TG|NE|GA|BJ)\b/i.test(voice.lang);
      const isFeminineVoice = (voice: SpeechSynthesisVoice) =>
        /female|femme|denise|hortense|céline|celine|audrey|amélie|amelie|léa|lea|julie|samantha|zira|fatou|awa|adjoua/i.test(
          voice.name
        );
      const voice =
        frenchVoices.find((candidate) => isAfricanFrenchVoice(candidate) && isFeminineVoice(candidate)) ||
        frenchVoices.find(isFeminineVoice) ||
        frenchVoices.find(isAfricanFrenchVoice) ||
        frenchVoices[0];
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = "fr-FR";
      }
      utter.rate = 0.92;
      utter.pitch = 1.05;
      utter.onend = () => setSphereSpeaking(false);
      utter.onerror = () => setSphereSpeaking(false);
      setSphereSpeaking(true);
      window.speechSynthesis.speak(utter);
    }
  };

  const welcomeAya = () => {
    if (sphereMicActive) {
      stopSphereConversation();
      return;
    }
    window.dispatchEvent(new Event("kwan-interrupt"));
    setErrorMsg(null);
    setLastReply(WELCOME_MESSAGE);
    setLastAudioUrl(null);
    speakResponse(WELCOME_MESSAGE);
  };

  const stopSphereConversation = () => {
    if (stoppingRef.current) return;
    stoppingRef.current = true;
    try {
      speechRecRef.current?.stop();
    } catch {
      // ignore
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((t) => t.stop());
    audioCtxRef.current?.close().catch(() => {});
    setSphereMicActive(false);
    setSphereLevel(0);
  };

  const startSphereConversation = async () => {
    window.dispatchEvent(new Event("kwan-interrupt"));
    stopSpeaking();
    setErrorMsg(null);
    stoppingRef.current = false;
    hasSpokenRef.current = false;
    startedAtRef.current = performance.now();
    lastSpeechAtRef.current = performance.now();

    if (!navigator.mediaDevices?.getUserMedia) {
      setErrorMsg(
        "Microphone indisponible sur ce navigateur. Utilisez le champ texte sous la sphère."
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
      streamRef.current = stream;
      recognizedRef.current = "";

      const SpeechCtor =
        (window as unknown as { SpeechRecognition?: new () => BrowserSpeechRecognition }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: new () => BrowserSpeechRecognition }).webkitSpeechRecognition;
      if (SpeechCtor) {
        try {
          const rec = new SpeechCtor();
          rec.lang = "fr-FR";
          rec.interimResults = true;
          rec.maxAlternatives = 1;
          rec.onresult = (ev) => {
            let full = "";
            for (let i = 0; i < ev.results.length; i++) {
              full += (ev.results[i]?.[0]?.transcript || "") + " ";
            }
            const transcript = full.trim();
            if (transcript) {
              recognizedRef.current = transcript;
              hasSpokenRef.current = true;
              lastSpeechAtRef.current = performance.now();
            }
          };
          rec.onend = () => {
            if (recognizedRef.current && !stoppingRef.current) {
              stopSphereConversation();
            }
          };
          rec.onerror = () => {};
          rec.start();
          speechRecRef.current = rec;
        } catch {
          // ignore
        }
      }

      const AudioContextCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioContextCtor();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = () => {
        if (stoppingRef.current) return;
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] / 255;
        const avg = sum / data.length;
        const level = Math.min(1, avg * 1.6);
        setSphereLevel(level);

        const now = performance.now();
        // Détection de parole : seuil > 0.055
        if (avg > 0.055) {
          hasSpokenRef.current = true;
          lastSpeechAtRef.current = now;
        } else if (
          hasSpokenRef.current &&
          now - lastSpeechAtRef.current > 1250 &&
          now - startedAtRef.current > 1400
        ) {
          // L'utilisateur a fini de parler (silence 1.25s) -> envoi automatique !
          stopSphereConversation();
          return;
        } else if (!hasSpokenRef.current && now - startedAtRef.current > 8000) {
          // Délai max d'attente sans parole
          stopSphereConversation();
          return;
        }

        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);

      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      recorder.onstop = async () => {
        setSphereProcessing(true);
        const blob = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
        try {
          const res = await kwanApi.voiceConverse(
            blob,
            activeLanguageSlug,
            activeVarietySlug || undefined,
            recognizedRef.current || undefined,
            consentCollect
          );
          setLastReply(res.kwan_reply);
          setLastAudioUrl(res.tts_audio_url || null);
          if (typeof res.corpus_samples_count === "number") {
            setCorpusCount(res.corpus_samples_count);
          }
          onSphereConversationResult?.(res);
          speakResponse(res.kwan_reply, res.tts_audio_url);
        } catch (err) {
          setErrorMsg(
            err instanceof Error
              ? err.message
              : "Impossible de joindre le serveur KWAN. Réessayez dans un instant."
          );
        } finally {
          setSphereProcessing(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setSphereMicActive(true);
    } catch {
      setSphereMicActive(false);
      setErrorMsg("Autorisation microphone refusée ou périphérique indisponible.");
    }
  };

  const handleQuickTextAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = quickPrompt.trim();
    if (!q || sphereProcessing) return;
    window.dispatchEvent(new Event("kwan-interrupt"));
    setErrorMsg(null);
    setQuickPrompt("");
    setSphereProcessing(true);
    try {
      const chatRes = await kwanApi.chat(q, activeLanguageSlug, activeVarietySlug || undefined);
      setLastReply(chatRes.reply);
      setLastAudioUrl(chatRes.suggested_audio_url || null);
      speakResponse(chatRes.reply, chatRes.suggested_audio_url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible de joindre KWAN IA. Réessayez dans un instant."
      );
    } finally {
      setSphereProcessing(false);
    }
  };

  return (
    <div className="relative flex flex-col items-center justify-center">
      <motion.div
        animate={{
          scale:
            isListening || sphereMicActive
              ? 1.05
              : isProcessing || sphereProcessing
                ? [1, 1.03, 1]
                : 1,
        }}
        transition={{
          duration: isProcessing || sphereProcessing ? 1.4 : 0.3,
          repeat: isProcessing || sphereProcessing ? Infinity : 0,
        }}
        onClick={welcomeAya}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            welcomeAya();
          }
        }}
        title="Cliquez sur la sphère pour écouter le message de bienvenue d'AYA"
        className="relative flex cursor-pointer items-center justify-center focus:outline-none"
      >
        <div className="pointer-events-none absolute inset-6 rounded-full border border-[#C6F000]/15" />
        <canvas
          ref={canvasRef}
          className="h-[260px] w-[260px] sm:h-[380px] sm:w-[380px] lg:h-[500px] lg:w-[500px]"
          aria-label="Sphère interactive AYA · Cliquez pour écouter le message de bienvenue"
        />
      </motion.div>

      <div className="mt-1 flex w-full max-w-md flex-col items-center gap-3 text-center">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={sphereMicActive ? stopSphereConversation : startSphereConversation}
            className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-bold transition ${
              sphereMicActive
                ? "border border-red-400/50 bg-red-500/20 text-red-200"
                : "border border-[#C6F000]/45 bg-[#151815] text-[#C6F000] hover:bg-[#C6F000] hover:text-[#080A08]"
            }`}
          >
            {sphereMicActive ? (
              <>
                <Square className="h-3.5 w-3.5 fill-current" />
                Écoute active · Réponse auto dès que vous finissez
              </>
            ) : sphereProcessing ? (
              <>
                <Sparkles className="h-3.5 w-3.5 animate-pulse" />
                KWAN IA prépare la réponse...
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" />
                {sphereSpeaking
                  ? "Interrompre AYA et poser une question"
                  : `Parler avec AYA (${activeLanguageName})`}
              </>
            )}
          </button>

          {(sphereSpeaking || lastReply) && (
            <button
              type="button"
              onClick={
                sphereSpeaking
                  ? stopSpeaking
                  : () => speakResponse(lastReply, lastAudioUrl)
              }
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-bold transition ${
                sphereSpeaking
                  ? "bg-[#C6F000] text-[#080A08]"
                  : "border border-white/15 bg-[#151815] text-white hover:border-[#C6F000]"
              }`}
            >
              {sphereSpeaking ? (
                <>
                  <Pause className="h-3.5 w-3.5" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-[#C6F000]" /> Réécouter
                </>
              )}
            </button>
          )}
        </div>

        <p className="text-xs leading-relaxed text-[#A1A1A1]">
          Cliquez sur la sphère pour écouter le message de bienvenue d&apos;AYA. Activez le micro
          pour lui poser une question en français : le navigateur la transcrit et AYA répond dès
          que vous avez fini. La reconnaissance des langues locales est en cours de développement.
        </p>

        <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-[#A1A1A1]">
          <input
            type="checkbox"
            checked={consentCollect}
            onChange={(e) => setConsentCollect(e.target.checked)}
            className="accent-[#C6F000]"
          />
          <span>
            Participer à l&apos;amélioration de l&apos;accent {activeLanguageName} (
            <span className="font-mono text-[#C6F000]">{corpusCount}</span> extraits collectés)
          </span>
        </label>

        {errorMsg && (
          <div className="flex w-full items-start gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3 text-left text-xs text-amber-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {lastReply && (
          <div className="w-full rounded-2xl border border-[#C6F000]/25 bg-[#151815]/90 p-3.5 text-left text-xs leading-relaxed text-white/95">
            <span className="mb-1 inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#C6F000]">
              <Sparkles className="h-3 w-3" /> Réponse de la sphère KWAN IA
            </span>
            <p className="whitespace-pre-line">{lastReply}</p>
          </div>
        )}

        <form onSubmit={handleQuickTextAsk} className="flex w-full items-center gap-2">
          <input
            type="text"
            value={quickPrompt}
            onChange={(e) => setQuickPrompt(e.target.value)}
            placeholder={`Écrire à la sphère (${activeLanguageName} / français)...`}
            className="h-9 flex-1 rounded-full border border-white/15 bg-[#151815] px-4 text-xs text-white placeholder:text-[#A1A1A1]/70 outline-none focus:border-[#C6F000]"
          />
          <button
            type="submit"
            disabled={sphereProcessing || !quickPrompt.trim()}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#C6F000]/40 bg-[#151815] text-[#C6F000] transition hover:bg-[#C6F000] hover:text-[#080A08] disabled:opacity-40"
            aria-label="Envoyer la question à la sphère"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
