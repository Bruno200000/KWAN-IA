"use client";

import { useSyncExternalStore } from "react";
import type { UserProfile } from "./types";

let cachedRaw: string | null = null;
let cachedUser: UserProfile | null = null;

function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener("kwan-auth-change", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("kwan-auth-change", callback);
  };
}

function getSnapshot(): UserProfile | null {
  const raw = window.localStorage.getItem("kwan_user");
  if (raw === cachedRaw) return cachedUser;
  cachedRaw = raw;
  if (!raw) {
    cachedUser = null;
    return null;
  }
  try {
    cachedUser = JSON.parse(raw) as UserProfile;
  } catch {
    cachedUser = null;
  }
  return cachedUser;
}

function getServerSnapshot(): UserProfile | null {
  return null;
}

export function useStoredUser(): UserProfile | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
