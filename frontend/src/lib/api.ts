import type {
  ChatResponse,
  LanguageDetail,
  LanguageSummary,
  Lesson,
  Quiz,
  RegistrationResponse,
  UserProfile,
  VocabularyEntry,
  VoiceConverseResponse,
} from "./types";

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "";

export function getClientSessionId(): string {
  if (typeof window === "undefined") return "ssr";
  const key = "kwan_client_session_id";
  let sid = window.localStorage.getItem(key);
  if (!sid) {
    const uid =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    sid = `kwan-${uid}`;
    window.localStorage.setItem(key, sid);
  }
  return sid;
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("kwan_auth_token");
}

export function setAuthSession(token: string, user: UserProfile): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem("kwan_auth_token", token);
  window.localStorage.setItem("kwan_user", JSON.stringify(user));
  window.dispatchEvent(new Event("kwan-auth-change"));
}

export function getStoredUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  const raw = window.localStorage.getItem("kwan_user");
  if (!raw) return null;
  try {
    return JSON.parse(raw) as UserProfile;
  } catch {
    return null;
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem("kwan_auth_token");
  window.localStorage.removeItem("kwan_user");
  window.dispatchEvent(new Event("kwan-auth-change"));
}

async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init?.headers || {});
  if (token && !headers.has("Authorization")) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  if (!(init?.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new Error(
      "Connexion au serveur KWAN momentanément indisponible. Vérifiez votre réseau et réessayez."
    );
  }

  if (!res.ok) {
    let detail = `Erreur serveur (${res.status})`;
    try {
      const errBody = await res.json();
      if (errBody?.detail) detail = errBody.detail;
    } catch {
      // ignore non-JSON
    }
    throw new Error(detail);
  }

  return res.json() as Promise<T>;
}

export const kwanApi = {
  getLanguages: () => apiFetch<LanguageSummary[]>("/api/languages"),
  getLanguageDetail: (slug: string) => apiFetch<LanguageDetail>(`/api/languages/${slug}`),
  getVocabulary: (slug: string, varietySlug?: string, category?: string, search?: string) => {
    const params = new URLSearchParams();
    if (varietySlug) params.set("variety_slug", varietySlug);
    if (category) params.set("category", category);
    if (search) params.set("search", search);
    const qs = params.toString();
    return apiFetch<VocabularyEntry[]>(`/api/languages/${slug}/vocabulary${qs ? `?${qs}` : ""}`);
  },
  getLessons: (slug: string, level?: number) => {
    const qs = level ? `?level=${level}` : "";
    return apiFetch<Lesson[]>(`/api/learning/${slug}/lessons${qs}`);
  },
  getQuizzes: (slug: string) => apiFetch<Quiz[]>(`/api/learning/${slug}/quizzes`),
  submitQuiz: (quizId: string, answers: number[]) =>
    apiFetch<{ score: number; total: number; percentage: number; details: Array<{ is_correct: boolean; explanation_fr?: string }> }>(
      `/api/learning/quizzes/${quizId}/submit`,
      {
        method: "POST",
        body: JSON.stringify({ client_session_id: getClientSessionId(), answers }),
      }
    ),
  recordProgress: (languageSlug: string, vocabularyId?: string, lessonId?: string, masteryDelta = 25) =>
    apiFetch<{ id: string; mastery_score: number; review_count: number }>("/api/learning/progress", {
      method: "POST",
      body: JSON.stringify({
        client_session_id: getClientSessionId(),
        language_slug: languageSlug,
        vocabulary_id: vocabularyId,
        lesson_id: lessonId,
        mastery_delta: masteryDelta,
      }),
    }),
  getProgress: (languageSlug: string) =>
    apiFetch<{
      language_slug: string;
      learned_words_count: number;
      total_vocab_count: number;
      total_lessons_count: number;
      average_mastery: number;
      review_items: VocabularyEntry[];
    }>(`/api/learning/${languageSlug}/progress?client_session_id=${encodeURIComponent(getClientSessionId())}`),
  chat: (message: string, languageSlug: string, varietySlug?: string) =>
    apiFetch<ChatResponse>("/api/chat", {
      method: "POST",
      body: JSON.stringify({
        message,
        language_slug: languageSlug,
        variety_slug: varietySlug || null,
        client_session_id: getClientSessionId(),
      }),
    }),
  voiceConverse: (
    blob: Blob,
    languageSlug: string,
    varietySlug?: string,
    fallbackText?: string,
    consentCorpusCollection = true
  ) => {
    const form = new FormData();
    form.append("file", blob, "kwan-voice.webm");
    form.append("language_slug", languageSlug);
    if (varietySlug) form.append("variety_slug", varietySlug);
    if (fallbackText) form.append("fallback_text", fallbackText);
    form.append("consent_corpus_collection", String(consentCorpusCollection));
    form.append("client_session_id", getClientSessionId());
    return apiFetch<VoiceConverseResponse>("/api/voice/converse", {
      method: "POST",
      body: form,
    });
  },
  getVoiceCorpusStats: (languageSlug: string) =>
    apiFetch<{
      language_slug: string;
      language_name: string;
      total_samples: number;
      validated_samples: number;
    }>(`/api/voice/corpus-stats/${languageSlug}`),
  login: (email: string, password: string) =>
    apiFetch<{ access_token: string; user: UserProfile }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  register: (payload: {
    email: string;
    full_name: string;
    password: string;
    role?: "learner" | "contributor";
    preferred_language_slug?: string;
  }) =>
    apiFetch<RegistrationResponse>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  adminStats: () => apiFetch<Record<string, number>>("/api/admin/stats"),
  adminOverview: () => apiFetch<Record<string, unknown>>("/api/admin/overview"),
  adminCreateLanguage: (payload: Record<string, unknown>) =>
    apiFetch("/api/admin/languages", { method: "POST", body: JSON.stringify(payload) }),
  adminCreateVariety: (payload: Record<string, unknown>) =>
    apiFetch("/api/admin/varieties", { method: "POST", body: JSON.stringify(payload) }),
  adminCreateVocabulary: (payload: Record<string, unknown>) =>
    apiFetch("/api/admin/vocabulary", { method: "POST", body: JSON.stringify(payload) }),
  adminCreateLesson: (payload: Record<string, unknown>) =>
    apiFetch("/api/admin/lessons", { method: "POST", body: JSON.stringify(payload) }),
  adminCreateSource: (payload: Record<string, unknown>) =>
    apiFetch("/api/admin/sources", { method: "POST", body: JSON.stringify(payload) }),
  adminCreateContributor: (payload: Record<string, unknown>) =>
    apiFetch("/api/admin/contributors", { method: "POST", body: JSON.stringify(payload) }),
  adminActivateContributor: (userId: string) =>
    apiFetch(`/api/admin/users/${encodeURIComponent(userId)}/activate`, { method: "PATCH" }),
  adminCreateGrammar: (payload: Record<string, unknown>) =>
    apiFetch("/api/admin/grammar", { method: "POST", body: JSON.stringify(payload) }),
  adminUploadAudio: (form: FormData) =>
    apiFetch("/api/admin/audio", { method: "POST", body: form }),
  adminWorkflow: (entityType: string, entityId: string, targetStatus: string) =>
    apiFetch(`/api/admin/workflow/${entityType}/${entityId}`, {
      method: "PATCH",
      body: JSON.stringify({ target_status: targetStatus }),
    }),
};
