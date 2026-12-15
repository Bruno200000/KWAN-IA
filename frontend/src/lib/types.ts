export interface DialectVariety {
  id: string;
  language_id: string;
  slug: string;
  name: string;
  locality: string;
  description?: string | null;
  workflow_status: string;
}

export interface LanguageSummary {
  id: string;
  slug: string;
  name: string;
  endonym?: string | null;
  iso_code?: string | null;
  linguistic_family: string;
  primary_region: string;
  description: string;
  cultural_notes?: string | null;
  is_featured: boolean;
  badge_text?: string | null;
  workflow_status: string;
  asr_available: boolean;
  tts_available: boolean;
  lessons_count: number;
  vocabulary_count: number;
  varieties: DialectVariety[];
  sample_audio_url?: string | null;
  sample_phrase?: string | null;
  sample_translation?: string | null;
}

export interface VocabularyEntry {
  id: string;
  language_id: string;
  variety_id?: string | null;
  variety_name?: string | null;
  category: string;
  term_native: string;
  phonetic_ipa?: string | null;
  translation_fr: string;
  literal_meaning_fr?: string | null;
  usage_context?: string | null;
  cultural_note?: string | null;
  part_of_speech?: string | null;
  workflow_status: string;
  source_title?: string | null;
  audio_url?: string | null;
  has_native_audio: boolean;
  mastery_score?: number;
  review_count?: number;
}

export interface GrammarRule {
  id: string;
  language_id: string;
  variety_id?: string | null;
  title: string;
  summary: string;
  examples_json: Array<{ native?: string; fr?: string; note?: string }>;
  workflow_status: string;
}

export interface DocumentarySource {
  id: string;
  language_id: string;
  title: string;
  authors?: string | null;
  publication_year?: number | null;
  source_type: string;
  reference_url?: string | null;
  notes?: string | null;
  workflow_status: string;
}

export interface LanguageDetail extends LanguageSummary {
  grammar_rules: GrammarRule[];
  documentary_sources: DocumentarySource[];
  contributors: Array<{
    id: string;
    full_name: string;
    origin_locality?: string | null;
    role_title: string;
    is_verified: boolean;
  }>;
}

export interface Lesson {
  id: string;
  language_id: string;
  variety_id?: string | null;
  level: number;
  level_label: string;
  title: string;
  description: string;
  order_index: number;
  estimated_minutes: number;
  workflow_status: string;
  items: VocabularyEntry[];
  quiz_id?: string | null;
}

export interface QuizQuestion {
  id: string;
  question_fr: string;
  options_json: string[];
  correct_option_index: number;
  explanation_fr?: string | null;
  vocabulary_id?: string | null;
}

export interface Quiz {
  id: string;
  lesson_id?: string | null;
  language_id: string;
  title: string;
  level: number;
  workflow_status: string;
  questions: QuizQuestion[];
}

export interface VerifiedCitation {
  vocabulary_id: string;
  term_native: string;
  translation_fr: string;
  variety_name?: string | null;
  source_title?: string | null;
  audio_url?: string | null;
  has_native_audio: boolean;
  score: number;
}

export interface ChatResponse {
  reply: string;
  language_slug: string;
  variety_slug?: string | null;
  verified_translation_found: boolean;
  unverified_warning?: string | null;
  citations: VerifiedCitation[];
  suggested_audio_url?: string | null;
  tts_mode: string;
}

export interface VoiceConverseResponse {
  recording_id: string;
  uploaded_audio_url: string;
  transcription: string;
  asr_status: string;
  asr_provider: string;
  asr_supported_for_language: boolean;
  kwan_reply: string;
  tts_status: string;
  tts_audio_url?: string | null;
  verified_translation_found: boolean;
  unverified_warning?: string | null;
  citations: VerifiedCitation[];
  corpus_collected?: boolean;
  corpus_samples_count?: number;
}

export interface UserProfile {
  id: string;
  email: string;
  full_name: string;
  role: "learner" | "contributor" | "admin";
  preferred_language_slug: string;
}

export interface RegistrationResponse {
  access_token: string | null;
  pending_approval: boolean;
  user: UserProfile;
}
