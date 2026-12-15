# KWAN AI — *« KWAN, l'intelligence de nos langues. »*

Plateforme web d'intelligence artificielle dédiée à l'apprentissage, la compréhension, la transmission et la préservation des langues africaines (priorité **Tagbana / Hambol**, Côte d'Ivoire, avec architecture extensible vers Djimini, Djamala, Mangoro, Dioula et d'autres langues).

## Architecture

- **Frontend (`frontend/`)** : Next.js (App Router), TypeScript, Tailwind CSS, Framer Motion, Lucide Icons, Web Audio API + MediaRecorder.
- **Backend (`backend/`)** : Python FastAPI, SQLAlchemy, RAG linguistique vérifié, interfaces indépendantes ASR (`app/services/asr.py`), TTS (`app/services/tts.py`), Stockage (`app/services/storage.py`), LLM (`app/services/llm.py`).
- **Base de données** : SQLite local par défaut pour démarrage immédiat, et schéma PostgreSQL + Supabase + `pgvector` prêt dans `backend/sql/supabase_pgvector.sql` (et `docker-compose.yml`).

## Démarrage local rapide

### 1. Backend FastAPI
```powershell
cd backend
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend Next.js
```powershell
cd frontend
npm.cmd run dev
```

Ouvrir http://localhost:3000.

## Comptes de démonstration
- Administrateur : `admin@kwan.ai` / `kwan-admin-2026` — connexion sur `/admin/connexion`
- Contributeur natif : `contributeur@kwan.ai` / `kwan-contrib-2026` — connexion sur `/connexion`
- Apprenant : `apprenant@kwan.ai` / `kwan-learn-2026` — connexion sur `/connexion`

Les inscriptions apprenant et contributeur sont enregistrées dans la base de données configurée
par `NEON_DATABASE_URL` ou `DATABASE_URL`.
