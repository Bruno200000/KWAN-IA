"use client";

import React, { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2 } from "lucide-react";

interface AudioPlayerProps {
  audioUrl?: string | null;
  spokenFallbackText?: string | null;
  label?: string;
  compact?: boolean;
  onPlayStateChange?: (playing: boolean) => void;
}

export default function AudioPlayer({
  audioUrl,
  spokenFallbackText,
  label = "Écouter",
  compact = false,
  onPlayStateChange,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
    };
  }, []);

  useEffect(() => {
    const interruptPlayback = () => {
      audioRef.current?.pause();
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      setPlaying(false);
      setProgress(0);
      onPlayStateChange?.(false);
    };
    window.addEventListener("kwan-interrupt", interruptPlayback);
    return () => window.removeEventListener("kwan-interrupt", interruptPlayback);
  }, [onPlayStateChange]);

  const togglePlay = () => {
    if (audioUrl) {
      if (!audioRef.current || audioRef.current.src !== new URL(audioUrl, window.location.origin).href) {
        if (audioRef.current) audioRef.current.pause();
        const audio = new Audio(audioUrl);
        audio.onended = () => {
          setPlaying(false);
          setProgress(0);
          onPlayStateChange?.(false);
        };
        audio.ontimeupdate = () => {
          if (audio.duration > 0) {
            setProgress(Math.round((audio.currentTime / audio.duration) * 100));
          }
        };
        audioRef.current = audio;
      }

      if (playing) {
        audioRef.current.pause();
        setPlaying(false);
        onPlayStateChange?.(false);
      } else {
        audioRef.current.play().catch(() => setPlaying(false));
        setPlaying(true);
        onPlayStateChange?.(true);
      }
      return;
    }

    if (spokenFallbackText && typeof window !== "undefined" && "speechSynthesis" in window) {
      if (playing) {
        window.speechSynthesis.cancel();
        setPlaying(false);
        onPlayStateChange?.(false);
      } else {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(spokenFallbackText);
        utter.lang = "fr-FR";
        utter.rate = 0.96;
        utter.onend = () => {
          setPlaying(false);
          setProgress(0);
          onPlayStateChange?.(false);
        };
        utter.onerror = () => {
          setPlaying(false);
          onPlayStateChange?.(false);
        };
        setPlaying(true);
        setProgress(50);
        onPlayStateChange?.(true);
        window.speechSynthesis.speak(utter);
      }
    }
  };

  return (
    <button
      type="button"
      onClick={togglePlay}
      className={`inline-flex items-center gap-2 rounded-full border transition-all ${
        playing
          ? "border-[#C6F000] bg-[#C6F000]/15 text-[#C6F000]"
          : "border-white/15 bg-[#151815] text-white hover:border-[#C6F000]/50 hover:text-[#C6F000]"
      } ${compact ? "px-3 py-1.5 text-xs" : "px-4 py-2 text-xs font-medium"}`}
      aria-label={playing ? "Mettre en pause l'audio" : label}
    >
      {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
      <span>{playing ? "Pause" : label}</span>
      {!compact && <Volume2 className="h-3.5 w-3.5 opacity-70" />}
      {playing && progress > 0 && (
        <span className="ml-1 h-1 w-8 overflow-hidden rounded-full bg-white/10">
          <span
            className="block h-full bg-[#C6F000] transition-all"
            style={{ width: `${progress}%` }}
          />
        </span>
      )}
    </button>
  );
}
