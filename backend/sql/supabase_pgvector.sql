-- KWAN AI : Schéma PostgreSQL + Supabase + pgvector
-- Exécutable sur Supabase SQL Editor ou PostgreSQL 16+ avec l'extension pgvector.

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Langues
CREATE TABLE IF NOT EXISTS languages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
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
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'BROUILLON', -- BROUILLON | EN_ATTENTE_DE_VALIDATION | VALIDE | PUBLIE
    asr_available BOOLEAN DEFAULT FALSE,
    tts_available BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Variétés & Dialectes (jamais mélangés automatiquement)
CREATE TABLE IF NOT EXISTS dialect_varieties (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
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
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    full_name VARCHAR(160) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(32) NOT NULL DEFAULT 'learner', -- learner | contributor | admin
    preferred_language_slug VARCHAR(64) DEFAULT 'tagbana',
    is_active BOOLEAN DEFAULT TRUE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS contributors (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE SET NULL,
    full_name VARCHAR(160) NOT NULL,
    language_id UUID REFERENCES languages(id) ON DELETE SET NULL,
    variety_id UUID REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    origin_locality VARCHAR(160),
    role_title VARCHAR(120) NOT NULL DEFAULT 'Locuteur natif validateur',
    is_verified BOOLEAN DEFAULT FALSE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Sources documentaires
CREATE TABLE IF NOT EXISTS documentary_sources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    authors VARCHAR(255),
    publication_year INTEGER,
    source_type VARCHAR(80) NOT NULL DEFAULT 'Etude linguistique',
    reference_url TEXT,
    notes TEXT,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'VALIDE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 5. Vocabulaire & Traductions (avec vecteur pgvector pour RAG)
CREATE TABLE IF NOT EXISTS vocabulary_entries (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id UUID REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    category VARCHAR(40) NOT NULL DEFAULT 'mot', -- mot | expression | phrase
    term_native VARCHAR(255) NOT NULL,
    phonetic_ipa VARCHAR(255),
    translation_fr TEXT NOT NULL,
    literal_meaning_fr TEXT,
    usage_context TEXT,
    cultural_note TEXT,
    part_of_speech VARCHAR(64),
    source_id UUID REFERENCES documentary_sources(id) ON DELETE SET NULL,
    contributor_id UUID REFERENCES contributors(id) ON DELETE SET NULL,
    validated_by_id UUID REFERENCES users(id) ON DELETE SET NULL,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'BROUILLON',
    embedding vector(256),
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Règles grammaticales
CREATE TABLE IF NOT EXISTS grammar_rules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id UUID REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    summary TEXT NOT NULL,
    examples_json JSONB DEFAULT '[]'::jsonb,
    source_id UUID REFERENCES documentary_sources(id) ON DELETE SET NULL,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'BROUILLON',
    embedding vector(256),
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 7. Enregistrements audio (liés à Supabase Storage bucket 'kwan-audio')
CREATE TABLE IF NOT EXISTS audio_recordings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id UUID REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    vocabulary_id UUID REFERENCES vocabulary_entries(id) ON DELETE SET NULL,
    contributor_id UUID REFERENCES contributors(id) ON DELETE SET NULL,
    title VARCHAR(200) NOT NULL,
    storage_path TEXT NOT NULL,
    mime_type VARCHAR(80) NOT NULL DEFAULT 'audio/wav',
    duration_seconds REAL,
    recording_type VARCHAR(40) NOT NULL DEFAULT 'native_speaker', -- native_speaker | user_practice
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'EN_ATTENTE_DE_VALIDATION',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 8. Leçons & Quiz
CREATE TABLE IF NOT EXISTS lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    variety_id UUID REFERENCES dialect_varieties(id) ON DELETE SET NULL,
    level INTEGER NOT NULL CHECK (level IN (1, 2, 3)), -- 1: Débutant, 2: Intermédiaire, 3: Avancé
    title VARCHAR(200) NOT NULL,
    description TEXT NOT NULL,
    order_index INTEGER NOT NULL DEFAULT 1,
    estimated_minutes INTEGER DEFAULT 10,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'PUBLIE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS lesson_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    vocabulary_id UUID NOT NULL REFERENCES vocabulary_entries(id) ON DELETE CASCADE,
    order_index INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS quizzes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID REFERENCES lessons(id) ON DELETE CASCADE,
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    workflow_status VARCHAR(40) NOT NULL DEFAULT 'PUBLIE',
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS quiz_questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
    question_fr TEXT NOT NULL,
    options_json JSONB NOT NULL,
    correct_option_index INTEGER NOT NULL,
    explanation_fr TEXT,
    vocabulary_id UUID REFERENCES vocabulary_entries(id) ON DELETE SET NULL
);

-- 9. Progression utilisateur & Révision espacée
CREATE TABLE IF NOT EXISTS user_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES users(id) ON DELETE CASCADE,
    client_session_id VARCHAR(120),
    language_id UUID NOT NULL REFERENCES languages(id) ON DELETE CASCADE,
    lesson_id UUID REFERENCES lessons(id) ON DELETE CASCADE,
    vocabulary_id UUID REFERENCES vocabulary_entries(id) ON DELETE CASCADE,
    mastery_score INTEGER NOT NULL DEFAULT 0, -- 0 à 100
    review_count INTEGER NOT NULL DEFAULT 0,
    last_reviewed_at TIMESTAMPTZ DEFAULT NOW(),
    next_review_at TIMESTAMPTZ DEFAULT NOW()
);

-- Index vectoriel pgvector pour la recherche RAG rapide
CREATE INDEX IF NOT EXISTS idx_vocab_embedding ON vocabulary_entries USING ivfflat (embedding vector_cosine_ops) WITH (lists = 50);
CREATE INDEX IF NOT EXISTS idx_grammar_embedding ON grammar_rules USING ivfflat (embedding vector_cosine_ops) WITH (lists = 20);
