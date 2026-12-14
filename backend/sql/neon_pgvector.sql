-- KWAN IA : Schéma optimisé pour Neon Serverless PostgreSQL + pgvector
-- Copiez/collez dans le SQL Editor de votre projet Neon (https://console.neon.tech)
-- ou laissez FastAPI créer et initialiser les tables automatiquement au démarrage.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Langues
CREATE TABLE IF NOT EXISTS languages (
    id VARCHAR(36) PRIMARY KEY,
    slug VARCHAR(64) UNIQUE NOT NULL,
    name VARCHAR(120) NOT NULL,
    endonym VARCHAR(120),
    iso_code VARCHAR(16),
    linguistic_family VARCHAR(160) NOT NULL,
    primary_region VARCHAR(160) NOT NULL,
    description TEXT NOT NULL,
    cultural_notes TEXT,
    is_featured BOOLEAN DEFAULT FALSE,
    badge_text VARCHAR(80),
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'BROUILLON',
    asr_available BOOLEAN DEFAULT FALSE,
    tts_available BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Variétés & Dialectes (strictement isolées)
CREATE TABLE IF NOT EXISTS dialect_varieties (
    id VARCHAR(36) PRIMARY KEY,
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    slug VARCHAR(64) NOT NULL,
    name VARCHAR(120) NOT NULL,
    locality VARCHAR(160) NOT NULL,
    description TEXT,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'BROUILLON',
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE(language_id, slug)
);

-- 3. Utilisateurs & Contributeurs
CREATE TABLE IF NOT EXISTS users (
    id VARCHAR(36) PRIMARY KEY,
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'learner',
    preferred_language_slug VARCHAR(64) DEFAULT 'tagbana',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contributors (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    full_name VARCHAR(160) NOT NULL,
    language_id VARCHAR(36) REFERENCES languages(id) ON DELETE SET NULL,
    variety_id VARCHAR(36) REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    origin_locality VARCHAR(160),
    role_title VARCHAR(120) NOT NULL DEFAULT 'Locuteur natif validateur',
    is_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Sources documentaires
CREATE TABLE IF NOT EXISTS documentary_sources (
    id VARCHAR(36) PRIMARY KEY,
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    authors VARCHAR(255),
    publication_year INTEGER,
    source_type VARCHAR(80) NOT NULL DEFAULT 'Etude linguistique',
    reference_url TEXT,
    notes TEXT,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'VALIDE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Vocabulaire & Traductions (avec pgvector 256 dimensions pour RAG Neon)
CREATE TABLE IF NOT EXISTS vocabulary_entries (
    id VARCHAR(36) PRIMARY KEY,
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id VARCHAR(36) REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'mot',
    term_native VARCHAR(255) NOT NULL,
    phonetic_ipa VARCHAR(255),
    translation_fr TEXT NOT NULL,
    literal_meaning_fr TEXT,
    usage_context TEXT,
    cultural_note TEXT,
    part_of_speech VARCHAR(64),
    source_id VARCHAR(36) REFERENCES documentary_sources(id) ON DELETE SET NULL,
    contributor_id VARCHAR(36) REFERENCES contributors(id) ON DELETE SET NULL,
    validated_by_id VARCHAR(36) REFERENCES users(id) ON DELETE SET NULL,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'BROUILLON',
    embedding_json JSONB,
    embedding vector(256),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Règles grammaticales
CREATE TABLE IF NOT EXISTS grammar_rules (
    id VARCHAR(36) PRIMARY KEY,
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id VARCHAR(36) REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    summary TEXT NOT NULL,
    examples_json JSONB DEFAULT '[]'::jsonb,
    source_id VARCHAR(36) REFERENCES documentary_sources(id) ON DELETE SET NULL,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'BROUILLON',
    embedding_json JSONB,
    embedding vector(256),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Enregistrements audio
CREATE TABLE IF NOT EXISTS audio_recordings (
    id VARCHAR(36) PRIMARY KEY,
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id VARCHAR(36) REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    vocabulary_id VARCHAR(36) REFERENCES vocabulary_entries(id) ON DELETE SET NULL,
    contributor_id VARCHAR(36) REFERENCES contributors(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    storage_path TEXT NOT NULL,
    mime_type VARCHAR(80) NOT NULL DEFAULT 'audio/wav',
    duration_seconds REAL,
    recording_type VARCHAR(40) NOT NULL DEFAULT 'native_speaker',
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'EN_ATTENTE_DE_VALIDATION',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Leçons & Quiz
CREATE TABLE IF NOT EXISTS lessons (
    id VARCHAR(36) PRIMARY KEY,
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id VARCHAR(36) REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    level INTEGER NOT NULL CHECK (level IN (1, 2, 3)),
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 1,
    estimated_minutes INTEGER DEFAULT 10,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'PUBLIE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lesson_items (
    id VARCHAR(36) PRIMARY KEY,
    lesson_id VARCHAR(36) NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    vocabulary_id VARCHAR(36) NOT NULL REFERENCES vocabulary_entries(id) ON DELETE CASCADE,
    order_index INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS quizzes (
    id VARCHAR(36) PRIMARY KEY,
    lesson_id VARCHAR(36) REFERENCES lessons(id) ON DELETE CASCADE,
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'PUBLIE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quiz_questions (
    id VARCHAR(36) PRIMARY KEY,
    quiz_id VARCHAR(36) NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_fr TEXT NOT NULL,
    options_json JSONB NOT NULL,
    correct_option_index INTEGER NOT NULL,
    explanation_fr TEXT,
    vocabulary_id VARCHAR(36) REFERENCES vocabulary_entries(id) ON DELETE SET NULL
);

-- 9. Progression utilisateur & Journal de conversations
CREATE TABLE IF NOT EXISTS user_progress (
    id VARCHAR(36) PRIMARY KEY,
    user_id VARCHAR(36) REFERENCES users(id) ON DELETE CASCADE,
    client_session_id VARCHAR(120),
    language_id VARCHAR(36) NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    lesson_id VARCHAR(36) REFERENCES lessons(id) ON DELETE CASCADE,
    vocabulary_id VARCHAR(36) REFERENCES vocabulary_entries(id) ON DELETE CASCADE,
    mastery_score INTEGER NOT NULL DEFAULT 0,
    review_count INTEGER NOT NULL DEFAULT 0,
    last_reviewed_at TIMESTAMPTZ DEFAULT NOW(),
    next_review_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS conversation_logs (
    id VARCHAR(36) PRIMARY KEY,
    client_session_id VARCHAR(120),
    language_slug VARCHAR(64) NOT NULL,
    variety_slug VARCHAR(64),
    interaction_mode VARCHAR(32) DEFAULT 'text',
    user_message TEXT NOT NULL,
    assistant_reply TEXT NOT NULL,
    verified_only BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index HNSW pgvector sur Neon pour recherche sémantique rapide
CREATE INDEX IF NOT EXISTS idx_neon_vocab_hnsw ON vocabulary_entries USING hnsw (embedding vector_cosine_ops);
CREATE INDEX IF NOT EXISTS idx_neon_grammar_hnsw ON grammar_rules USING hnsw (embedding vector_cosine_ops);
