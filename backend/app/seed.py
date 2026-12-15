import io
import math
import struct
import wave
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    AudioRecording,
    Contributor,
    DialectVariety,
    DocumentarySource,
    GrammarRule,
    Language,
    Lesson,
    LessonItem,
    Quiz,
    QuizQuestion,
    User,
    VocabularyEntry,
    WorkflowStatus,
)
from app.services.rag import compute_text_embedding
from app.services.storage import get_storage_service

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
_DEMO_CREDENTIALS = {
    "admin@kwan.ai": "kwan-admin-2026",
    "contributeur@kwan.ai": "kwan-contrib-2026",
    "apprenant@kwan.ai": "kwan-learn-2026",
}


def _generate_warm_chime_wav(freq_hz: float = 432.0, duration_s: float = 0.65) -> bytes:
    """Génère un repère acoustique doux (signal WAV valide) pour prévisualisation studio sans simuler de voix humaine."""
    sample_rate = 22050
    num_samples = int(sample_rate * duration_s)
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        frames = bytearray()
        for i in range(num_samples):
            t = i / sample_rate
            env = math.sin(math.pi * min(1.0, t / 0.08)) * math.exp(-3.2 * t)
            val = 0.25 * env * (
                math.sin(2 * math.pi * freq_hz * t)
                + 0.4 * math.sin(2 * math.pi * (freq_hz * 1.5) * t)
            )
            sample = max(-32767, min(32767, int(val * 32767)))
            frames.extend(struct.pack("<h", sample))
        wf.writeframes(bytes(frames))
    return buf.getvalue()


def seed_database(db: Session) -> None:
    if db.query(Language).count() == 0:
        _seed_initial_core(db)
    _ensure_baoule_and_bete(db)


def deactivate_demo_accounts(db: Session) -> None:
    if not get_settings().is_production:
        return

    changed = False
    for email, password in _DEMO_CREDENTIALS.items():
        user = db.query(User).filter(User.email == email).first()
        if user and user.is_active and pwd_context.verify(password, user.password_hash):
            user.is_active = False
            changed = True

    verified_user_ids = {
        row[0]
        for row in db.query(Contributor.user_id)
        .filter(Contributor.user_id.is_not(None), Contributor.is_verified.is_(True))
        .all()
    }
    active_contributors = (
        db.query(User)
        .filter(User.role == "contributor", User.is_active.is_(True))
        .all()
    )
    for user in active_contributors:
        if user.id not in verified_user_ids:
            user.is_active = False
            changed = True

    if changed:
        db.commit()


def ensure_bootstrap_admin(db: Session) -> None:
    settings = get_settings()
    if not settings.is_production or not settings.BOOTSTRAP_ADMIN_EMAIL:
        return

    email = settings.BOOTSTRAP_ADMIN_EMAIL.lower().strip()
    user = db.query(User).filter(User.email == email).first()
    if user:
        if user.role != "admin":
            raise RuntimeError("Le compte bootstrap configuré existe avec un rôle non administrateur.")
        if not user.is_active:
            user.full_name = settings.BOOTSTRAP_ADMIN_NAME.strip()
            user.password_hash = pwd_context.hash(settings.BOOTSTRAP_ADMIN_PASSWORD)
            user.is_active = True
            db.commit()
        return

    db.add(
        User(
            email=email,
            full_name=settings.BOOTSTRAP_ADMIN_NAME.strip(),
            password_hash=pwd_context.hash(settings.BOOTSTRAP_ADMIN_PASSWORD),
            role="admin",
            preferred_language_slug="tagbana",
        )
    )
    db.commit()


def _ensure_baoule_and_bete(db: Session) -> None:
    """Ajoute Baoulé et Bété de manière idempotente si absents (utile sur base Neon déjà initialisée)."""
    admin_user = db.query(User).filter(User.role == "admin").first()
    if not db.query(Language).filter(Language.slug == "baoule").first():
        baoule = Language(
            slug="baoule",
            name="Baoulé",
            endonym="Bawle",
            iso_code="bci",
            linguistic_family="Niger-Congo · Kwa (groupe Akan-Tano)",
            primary_region="Centre de la Côte d'Ivoire (Yamoussoukro, Bouaké, Toumodi, Dimbokro)",
            description=(
                "Langue kwa majeure parlée dans le centre de la Côte d'Ivoire, apparentée à l'agni "
                "et au groupe akan. Ses salutations reflètent le moment du jour et le respect social."
            ),
            cultural_notes=(
                "En Baoulé, les salutations varient selon le moment (Agnia, Ahouè, Anouan) et le genre "
                "(Nja arè o pour un homme, Mô arè o pour une femme). « Akwaba » signifie Bienvenue et « Mô » exprime la gratitude."
            ),
            is_featured=False,
            badge_text="BASE VÉRIFIÉE",
            workflow_status=WorkflowStatus.PUBLIE.value,
            asr_available=False,
            tts_available=False,
        )
        db.add(baoule)
        db.flush()

        var_bouake = DialectVariety(
            language_id=baoule.id,
            slug="bouake",
            name="Bouaké (Walèbo / Faafouè)",
            locality="Bouaké · Gbêkê",
            description="Variété baoulé parlée dans la région du Gbêkê.",
            workflow_status=WorkflowStatus.PUBLIE.value,
        )
        var_yakro = DialectVariety(
            language_id=baoule.id,
            slug="yamoussoukro",
            name="Yamoussoukro (Nanafouè)",
            locality="Yamoussoukro · Bélier",
            description="Variété baoulé parlée autour de Yamoussoukro.",
            workflow_status=WorkflowStatus.PUBLIE.value,
        )
        db.add_all([var_bouake, var_yakro])
        db.flush()

        src_baoule = DocumentarySource(
            language_id=baoule.id,
            title="Lexique de salutations et civilités Baoulé (Kwa · Côte d'Ivoire)",
            authors="Corpus documentaire KWAN IA",
            publication_year=2025,
            source_type="Lexique vérifié",
            notes="Salutations temporelles (Agnia, Ahouè, Anouan), Akwaba et Mô.",
            workflow_status=WorkflowStatus.VALIDE.value,
        )
        db.add(src_baoule)
        db.flush()

        baoule_specs = [
            ("expression", "Agnia ?", "aɲa", "Bonjour (le matin)", "Es-tu sorti du sommeil ?", "Salutation matinale. On répond « Agnia ô ».", "Reflète le passage du repos nocturne au jour.", "salutation"),
            ("expression", "Ahouè ?", "awɛ", "Bonjour (l'après-midi)", "L'après-midi est-il là ?", "Salutation de milieu de journée. Réponse : « Ahouè ô ».", "Utilisée lorsque le soleil est haut.", "salutation"),
            ("expression", "Anouan ?", "anuã", "Bonsoir / Bonne nuit", "La nuit est-elle tombée ?", "Salutation du soir. Réponse : « Anouan ô ».", "Marque la civilité du soir.", "salutation"),
            ("mot", "Akwaba", "akwaba", "Bienvenue", None, "Formule d'accueil chaleureuse emblématique en Côte d'Ivoire.", "Partagée avec les langues akan voisines.", "salutation"),
            ("mot", "Mô", "mo", "Merci / Bravo / Bien travaillé", None, "Utilisé pour remercier ou accueillir quelqu'un de retour du travail.", "Très fréquent dans les échanges quotidiens.", "politesse"),
            ("expression", "Nja arè o", "ndʒa arɛ o", "Bonjour monsieur (salutation à un homme)", None, "Salutation respectueuse adressée à un homme.", "Les salutations baoulé distinguent l'interlocuteur.", "salutation"),
            ("expression", "Mô arè o", "mo arɛ o", "Bonjour madame (salutation à une femme)", None, "Salutation respectueuse adressée à une femme.", "Pendant féminin de Nja arè o.", "salutation"),
        ]
        baoule_entries = [
            VocabularyEntry(
                language_id=baoule.id,
                variety_id=var_bouake.id,
                category=cat,
                term_native=native,
                phonetic_ipa=ipa,
                translation_fr=fr,
                literal_meaning_fr=lit,
                usage_context=ctx,
                cultural_note=cult,
                part_of_speech=pos,
                source_id=src_baoule.id,
                validated_by_id=admin_user.id if admin_user else None,
                workflow_status=WorkflowStatus.PUBLIE.value,
                embedding_json=compute_text_embedding(" ".join(filter(None, [native, fr, lit, ctx, cult]))),
            )
            for cat, native, ipa, fr, lit, ctx, cult, pos in baoule_specs
        ]
        db.add_all(baoule_entries)
        db.flush()

        lesson_baoule = Lesson(
            language_id=baoule.id,
            variety_id=var_bouake.id,
            level=1,
            title="Salutations et accueil en Baoulé",
            description="Maîtrisez Agnia, Ahouè, Anouan, Akwaba et Mô.",
            order_index=1,
            estimated_minutes=8,
            workflow_status=WorkflowStatus.PUBLIE.value,
        )
        db.add(lesson_baoule)
        db.flush()
        for idx, entry in enumerate(baoule_entries, start=1):
            db.add(LessonItem(lesson_id=lesson_baoule.id, vocabulary_id=entry.id, order_index=idx))
        db.commit()

    if not db.query(Language).filter(Language.slug == "bete").first():
        bete = Language(
            slug="bete",
            name="Bété",
            endonym="Bhété / Bhɛtɩgbʋʋ",
            iso_code="bet",
            linguistic_family="Niger-Congo · Kru oriental",
            primary_region="Centre-Ouest de la Côte d'Ivoire (Gagnoa, Daloa, Guibéroua)",
            description=(
                "Ensemble de parlers kru orientaux du centre-ouest forestier de la Côte d'Ivoire, "
                "célèbre aussi pour le syllabaire pictographique inventé par Frédéric Bruly Bouabré."
            ),
            cultural_notes=(
                "Langue tonale structurée autour des variantes de Gagnoa, Daloa et Guibéroua."
            ),
            is_featured=False,
            badge_text="COLLECTE TERRAIN",
            workflow_status=WorkflowStatus.PUBLIE.value,
            asr_available=False,
            tts_available=False,
        )
        db.add(bete)
        db.flush()
        db.add_all([
            DialectVariety(
                language_id=bete.id,
                slug="gagnoa",
                name="Bété de Gagnoa",
                locality="Gagnoa · Gôh",
                description="Variété orientale parlée dans la région de Gagnoa.",
                workflow_status=WorkflowStatus.PUBLIE.value,
            ),
            DialectVariety(
                language_id=bete.id,
                slug="daloa",
                name="Bété de Daloa",
                locality="Daloa · Haut-Sassandra",
                description="Variété parlée autour de Daloa.",
                workflow_status=WorkflowStatus.PUBLIE.value,
            ),
        ])
        db.commit()


def _seed_initial_core(db: Session) -> None:
    settings = get_settings()
    contributor_user = None
    if settings.is_production:
        admin_user = User(
            email=settings.BOOTSTRAP_ADMIN_EMAIL.lower().strip(),
            full_name=settings.BOOTSTRAP_ADMIN_NAME.strip(),
            password_hash=pwd_context.hash(settings.BOOTSTRAP_ADMIN_PASSWORD),
            role="admin",
            preferred_language_slug="tagbana",
        )
        db.add(admin_user)
    else:
        admin_user = User(
            email="admin@kwan.ai",
            full_name="Aya Coulibaly (Admin KWAN)",
            password_hash=pwd_context.hash(_DEMO_CREDENTIALS["admin@kwan.ai"]),
            role="admin",
            preferred_language_slug="tagbana",
        )
        contributor_user = User(
            email="contributeur@kwan.ai",
            full_name="Zié Ouattara (Locuteur Katiola)",
            password_hash=pwd_context.hash(_DEMO_CREDENTIALS["contributeur@kwan.ai"]),
            role="contributor",
            preferred_language_slug="tagbana",
        )
        learner_user = User(
            email="apprenant@kwan.ai",
            full_name="Gnélé Koné (Apprenante)",
            password_hash=pwd_context.hash(_DEMO_CREDENTIALS["apprenant@kwan.ai"]),
            role="learner",
            preferred_language_slug="tagbana",
        )
        db.add_all(
            [admin_user, contributor_user, learner_user]
        )
    db.flush()

    # 2. Langues de Côte d'Ivoire (données géographiques et linguistiques vérifiées)
    tagbana = Language(
        slug="tagbana",
        name="Tagbana",
        endonym="Tagwana / Tagouana",
        iso_code="tgw",
        linguistic_family="Niger-Congo · Atlantique-Congo · Volta-Congo (Gur) · Sénoufo méridional",
        primary_region="Région du Hambol (Katiola, Niakaramandougou, Fronan, Timbé, Tafiré)",
        description=(
            "Langue sénoufo méridionale parlée dans le centre-nord de la Côte d'Ivoire, "
            "au cœur de la région du Hambol. Étroitement apparentée au djimini et au niarafolo, "
            "elle porte un riche patrimoine oral incluant le Gbofe d'Afounkaha."
        ),
        cultural_notes=(
            "La société tagbana est organisée autour de grands foyers claniques (Katiolo, Fohobélé, "
            "Tapkinlin, Trafi, Tchédanlan). Le Gbofe d'Afounkaha (musique de trompes traversières) "
            "est inscrit au patrimoine culturel immatériel de l'UNESCO. Les salutations traduisent "
            "un profond respect pour la paix du foyer et la santé."
        ),
        is_featured=True,
        badge_text="PREMIÈRE LANGUE DISPONIBLE",
        workflow_status=WorkflowStatus.PUBLIE.value,
        asr_available=False,
        tts_available=False,
    )

    djimini = Language(
        slug="djimini",
        name="Djimini",
        endonym="Jimini / Dyimini",
        iso_code="dyi",
        linguistic_family="Niger-Congo · Volta-Congo (Gur) · Sénoufo méridional (sous-groupe Tagwana-Djimini)",
        primary_region="Nord-Est de la Côte d'Ivoire (Département de Dabakala et région du Hambol)",
        description=(
            "Langue sénoufo méridionale très proche du tagbana, parlée principalement dans le "
            "département de Dabakala. Elle forme avec le tagbana un continuum linguistique majeur."
        ),
        cultural_notes="Proche parent du tagbana dans la branche sénoufo méridionale du groupe gur.",
        is_featured=False,
        badge_text="EN STRUCTURATION",
        workflow_status=WorkflowStatus.PUBLIE.value,
        asr_available=False,
        tts_available=False,
    )

    djamala = Language(
        slug="djamala",
        name="Djamala",
        endonym="Diamala / Dyamala",
        iso_code="dyi-dja",
        linguistic_family="Niger-Congo · Volta-Congo (Gur) · Branche Sénoufo (continuum Djimini-Tagbana)",
        primary_region="Nord-Est de la Côte d'Ivoire (zones de Dabakala et Katiola)",
        description=(
            "Variété et parler sénoufo étroitement associé au djimini et au tagbana dans le nord-est "
            "ivoirien, marqué par des échanges historiques avec les routes commerciales mandingues."
        ),
        cultural_notes="Héritage historique ancien de la région de Dabakala et Katiola.",
        is_featured=False,
        badge_text="CORPUS INITIAL",
        workflow_status=WorkflowStatus.PUBLIE.value,
        asr_available=False,
        tts_available=False,
    )

    mangoro = Language(
        slug="mangoro",
        name="Mangoro",
        endonym="Mangoro",
        iso_code="mge-ci",
        linguistic_family="Niger-Congo · Mandé (Mandé-Nord)",
        primary_region="Centre-Nord de la Côte d'Ivoire (notamment autour de Katiola)",
        description=(
            "Langue mandé parlée au cœur de l'aire sénoufo autour de Katiola. Le peuple mangoro est "
            "célèbre pour son savoir-faire ancestral de poterie (les potières de Katiola)."
        ),
        cultural_notes="Bien que géographiquement entouré de langues gur/sénoufo, le mangoro appartient à la branche mandé.",
        is_featured=False,
        badge_text="COLLECTE TERRAIN",
        workflow_status=WorkflowStatus.PUBLIE.value,
        asr_available=False,
        tts_available=False,
    )

    dioula = Language(
        slug="dioula",
        name="Dioula",
        endonym="Jula / Julakan",
        iso_code="dyu",
        linguistic_family="Niger-Congo · Mandé (Mandé-Ouest · sous-groupe Mandingue)",
        primary_region="Ensemble de la Côte d'Ivoire (Nord, Nord-Ouest et grands centres urbains)",
        description=(
            "Langue mandingue véhiculaire majeure en Côte d'Ivoire, mutuellement intelligible avec le "
            "bambara et le malinké, au cœur des échanges quotidiens, commerciaux et intercommunautaires."
        ),
        cultural_notes="Les salutations dioula valorisent la paix (« Hɛɛrɛ »), le travail et la famille.",
        is_featured=False,
        badge_text="BASE VÉRIFIÉE",
        workflow_status=WorkflowStatus.PUBLIE.value,
        asr_available=False,
        tts_available=False,
    )

    db.add_all([tagbana, djimini, djamala, mangoro, dioula])
    db.flush()

    # 3. Variétés et dialectes (séparés strictement, sans mélange)
    var_katiola = DialectVariety(
        language_id=tagbana.id,
        slug="katiola",
        name="Katiola (Katiolo)",
        locality="Katiola · Hambol",
        description="Variété parlée dans l'aire urbaine et les villages katiolo autour de Katiola.",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    var_fronan = DialectVariety(
        language_id=tagbana.id,
        slug="fronan",
        name="Fronan (Fohobélé / Fròʔò)",
        locality="Fronan · Hambol",
        description="Variété tagbana du sous-groupe Fohobélé documentée dans les études phonologiques.",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    var_niakara = DialectVariety(
        language_id=tagbana.id,
        slug="niakara",
        name="Niakara (Tapkinlin / Tàkpér)",
        locality="Niakaramandougou · Hambol",
        description="Variété parlée autour de Niakara (Tàkpér), objet de travaux lexicaux de référence.",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    var_timbe = DialectVariety(
        language_id=tagbana.id,
        slug="timbe",
        name="Timbé (Tchédanlan)",
        locality="Timbé · Hambol",
        description="Variété associée au clan Tchédanlan dans la sous-préfecture de Timbé.",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    var_tafire = DialectVariety(
        language_id=tagbana.id,
        slug="tafire",
        name="Tafiré (Trafi)",
        locality="Tafiré · Hambol",
        description="Variété parlée dans le secteur de Tafiré au nord du Hambol.",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    var_dabakala = DialectVariety(
        language_id=djimini.id,
        slug="dabakala",
        name="Dabakala (Djimini central)",
        locality="Dabakala",
        description="Parler principal du département de Dabakala.",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    var_dioula_ci = DialectVariety(
        language_id=dioula.id,
        slug="dioula-ivoirien",
        name="Dioula véhiculaire de Côte d'Ivoire",
        locality="Bouaké · Korhogo · Abidjan",
        description="Forme véhiculaire standard utilisée à travers la Côte d'Ivoire.",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    db.add_all([var_katiola, var_fronan, var_niakara, var_timbe, var_tafire, var_dabakala, var_dioula_ci])
    db.flush()

    # 4. Contributeurs & Sources documentaires
    contrib_katiola = Contributor(
        user_id=contributor_user.id if contributor_user else None,
        full_name="Zié Ouattara",
        language_id=tagbana.id,
        variety_id=var_katiola.id,
        origin_locality="Katiola (Hambol)",
        role_title="Locuteur natif & Référent culturel",
        is_verified=True,
    )
    contrib_dioula = Contributor(
        full_name="Mariam Touré",
        language_id=dioula.id,
        variety_id=var_dioula_ci.id,
        origin_locality="Bouaké",
        role_title="Locutrice native & Enseignante",
        is_verified=True,
    )
    db.add_all([contrib_katiola, contrib_dioula])
    db.flush()

    src_clamens = DocumentarySource(
        language_id=tagbana.id,
        title="Essai de grammaire sénoufo tagwana",
        authors="R.P. Clamens",
        publication_year=1952,
        source_type="Grammaire historique",
        notes="Ouvrage de référence sur les classes nominales, pronoms et structures du tagbana.",
        workflow_status=WorkflowStatus.VALIDE.value,
    )
    src_takper = DocumentarySource(
        language_id=tagbana.id,
        title="Le Tàkpér : esquisse phonologique et corpus lexical",
        authors="G. Hérault & J. Mlanhoro",
        publication_year=1973,
        source_type="Étude linguistique (ILA Abidjan)",
        notes="Analyse phonologique, tons et lexique du parler tagbana de Niakara.",
        workflow_status=WorkflowStatus.VALIDE.value,
    )
    src_oral_katiola = DocumentarySource(
        language_id=tagbana.id,
        title="Corpus des salutations, pronoms et noms d'ordre de naissance du Hambol",
        authors="Tradition orale Tagbana · Katiola",
        publication_year=2025,
        source_type="Corpus communautaire vérifié",
        notes="Formules de salutations quotidiennes, pronoms personnels et anthroponymie sénoufo.",
        workflow_status=WorkflowStatus.VALIDE.value,
    )
    src_dioula = DocumentarySource(
        language_id=dioula.id,
        title="Lexique fondamental du Dioula véhiculaire de Côte d'Ivoire",
        authors="Corpus pédagogique KWAN AI",
        publication_year=2025,
        source_type="Manuel pédagogique vérifié",
        notes="Salutations et formules de politesse courantes en Côte d'Ivoire.",
        workflow_status=WorkflowStatus.VALIDE.value,
    )
    src_djimini = DocumentarySource(
        language_id=djimini.id,
        title="Jinmiriye sɛnrɛ kara sɛwɛ · Syllabaire et phonologie du Djimini",
        authors="Documentation linguistique SIL / Dabakala",
        publication_year=2024,
        source_type="Documentation linguistique",
        notes="Autonyme Jinmiire, système vocalique, consonnes co-articulées (gb, kp) et tons grammaticaux.",
        workflow_status=WorkflowStatus.VALIDE.value,
    )
    src_mangoro = DocumentarySource(
        language_id=mangoro.id,
        title="Lexique de la poterie traditionnelle Mangoro de Katiola",
        authors="Études anthropologiques et linguistiques · Katiola",
        publication_year=2024,
        source_type="Étude ethno-linguistique",
        notes="Termes techniques de poterie et lexique culturel mangoro.",
        workflow_status=WorkflowStatus.VALIDE.value,
    )
    db.add_all([src_clamens, src_takper, src_oral_katiola, src_dioula, src_djimini, src_mangoro])
    db.flush()

    # 5. Vocabulaire vérifié (Tagbana prioritaire + Dioula)
    tagbana_vocab_specs = [
        # Niveau 1 : Salutations & bases
        ("expression", "Fo gnin nän", "fo ɲĩ nã", "Bonjour (le matin)", "Salutation au lever du jour", "Utilisé le matin dès le réveil pour saluer avec respect.", "Les salutations sénoufo-tagbana s'enquièrent toujours de la paix du foyer.", "salutation", var_katiola.id),
        ("expression", "Fo tchangue nän", "fo tʃãɡe nã", "Bonjour / Bon après-midi", "Salutation au soleil de la journée", "Utilisé en milieu de journée et l'après-midi.", "Référence directe à l'astre du jour dans les formules de politesse.", "salutation", var_katiola.id),
        ("expression", "Fo pliguénan", "fo pligenã", "Bonsoir", "Salutation du soir / de la tombée de la nuit", "Employé en fin d'après-midi et à la tombée du soir.", "Marque la transition vers le repos du foyer.", "salutation", var_katiola.id),
        ("expression", "Tchangôgue nän", "tʃãɡoɡe nã", "Bonne soirée / Bonne nuit", "Salutation nocturne", "Variante courante pour saluer à la nuit tombée.", "Attestée dans le répertoire des salutations de Katiola.", "salutation", var_katiola.id),
        ("phrase", "Mbah a yéléman yah", "mba a jelemã ja", "Et la paix / santé chez toi aussi (réponse masculine)", "Réponse traditionnelle d'un homme à une salutation", "Réponse conventionnelle donnée par un homme pour confirmer la paix au foyer.", "Les réponses traditionnelles tagbana comportent une marque sociale selon le locuteur.", "salutation", var_katiola.id),
        ("phrase", "M’bafooo à yéléman ya", "mbafoː a jelemã ja", "Et la paix / santé chez toi aussi (réponse féminine)", "Réponse traditionnelle d'une femme à une salutation", "Réponse conventionnelle donnée par une femme lors de l'échange de salutations.", "Reflète l'étiquette et la civilité dans les cours familiales de Katiola.", "salutation", var_katiola.id),
        # Pronoms personnels (Niveau 1 & 2)
        ("mot", "Mih", "mi", "Je / Moi / Mon", None, "Pronom personnel de la 1re personne du singulier.", "Base essentielle pour construire ses premières phrases.", "pronom", None),
        ("mot", "Mounh", "mũ", "Tu / Toi / Ton", None, "Pronom personnel de la 2e personne du singulier.", "Utilisé dans les échanges directs au quotidien.", "pronom", None),
        ("mot", "Hou", "hu", "Il / Elle / Son / Sa", None, "Pronom personnel de la 3e personne du singulier.", "Désigne une tierce personne sans distinction de genre grammatical.", "pronom", None),
        ("mot", "Oloh", "olo", "Nous / Notre", None, "Pronom personnel de la 1re personne du pluriel.", "Exprime le collectif et l'appartenance communautaire.", "pronom", None),
        ("mot", "Yéléh", "jele", "Vous / Votre", None, "Pronom personnel de la 2e personne du pluriel.", "Utilisé pour s'adresser à plusieurs personnes.", "pronom", None),
        ("mot", "Péh", "pe", "Ils / Elles / Leur", None, "Pronom personnel de la 3e personne du pluriel.", "Désigne un groupe de personnes.", "pronom", None),
        # Noms essentiels & culturels (Niveau 2 & 3)
        ("mot", "Kpague", "kpaɡe", "Maison / Foyer", None, "Désigne l'habitation ou le foyer familial.", "Centre de la vie sociale dans le Hambol.", "nom", var_katiola.id),
        ("mot", "Katchole", "katʃole", "Cour / Concession familiale", None, "Désigne la grande cour familiale traditionnelle.", "Lieu d'accueil et de dialogue intergénérationnel.", "nom", var_katiola.id),
        ("mot", "Tchôlô", "tʃolo", "Femme / Épouse", None, "Désigne une femme ou une épouse.", "Forme également attestée sous la variante Tchôhou.", "nom", None),
        ("mot", "Djafôhou", "dʒafohu", "Enfant / Fils", None, "Désigne l'enfant ou le fils dans le cercle familial.", "Mot clé du vocabulaire de parenté.", "nom", None),
        ("mot", "Gnin", "ɲĩ", "Jour / Journée", None, "Désigne le jour (retrouvé dans « Fo gnin nän »).", "Permet de situer le moment dans le temps.", "nom", None),
        ("mot", "Yabligue", "jabliɡe", "Nuit", None, "Désigne la nuit.", "Utilisé dans les repères temporels quotidiens.", "nom", None),
        # Niveau 3 : Anthroponymie & patrimoine sénoufo-tagbana
        ("mot", "Zié", "zje", "Prénom du 1er garçon (ordre de naissance)", None, "Donné traditionnellement au premier fils d'une famille.", "Dans la tradition sénoufo/tagbana, l'ordre de naissance détermine un nom identitaire.", "nom propre", var_katiola.id),
        ("mot", "Gnélé", "ɲele", "Prénom de la 1re fille (ordre de naissance)", None, "Donné traditionnellement à la première fille d'une famille.", "Pendant féminin de Zié dans l'anthroponymie du Hambol.", "nom propre", var_katiola.id),
        ("mot", "Zana", "zana", "Prénom du 2e garçon (ordre de naissance)", None, "Attribué au deuxième garçon selon la tradition sénoufo.", "Fait partie du cycle traditionnel Zié, Zana, N'Golo, Bêh, Dôh, Mbaha.", "nom propre", var_katiola.id),
        ("mot", "Gnôh", "ɲo", "Prénom de la 2e fille (ordre de naissance)", None, "Attribué à la deuxième fille selon la tradition sénoufo.", "Fait partie du cycle féminin Gnélé, Gnôh, Gnire, Bara, Zele, Gnaman.", "nom propre", var_katiola.id),
        ("mot", "N’Golo", "ŋɡolo", "Prénom du 3e garçon (ordre de naissance)", None, "Attribué au troisième fils dans la tradition tagbana.", "Symbole de continuité familiale.", "nom propre", var_katiola.id),
        ("mot", "Gnire", "ɲire", "Prénom de la 3e fille (ordre de naissance)", None, "Attribué à la troisième fille dans la tradition tagbana.", "Transmis de génération en génération.", "nom propre", var_katiola.id),
    ]

    tagbana_entries = []
    for cat, native, ipa, fr, lit, ctx, cult, pos, var_id in tagbana_vocab_specs:
        doc_text = " ".join(filter(None, [native, fr, lit, ctx, cult, pos]))
        entry = VocabularyEntry(
            language_id=tagbana.id,
            variety_id=var_id,
            category=cat,
            term_native=native,
            phonetic_ipa=ipa,
            translation_fr=fr,
            literal_meaning_fr=lit,
            usage_context=ctx,
            cultural_note=cult,
            part_of_speech=pos,
            source_id=src_oral_katiola.id,
            contributor_id=contrib_katiola.id,
            validated_by_id=admin_user.id,
            workflow_status=WorkflowStatus.PUBLIE.value,
            embedding_json=compute_text_embedding(doc_text),
        )
        tagbana_entries.append(entry)

    # Dioula vocabulaire vérifié
    dioula_vocab_specs = [
        ("expression", "I ni ce", "i ni tʃe", "Bonjour / Merci / Salutations (à une personne)", None, "Salutation polyvalente utilisée à tout moment de la journée.", "Au pluriel, on emploie « Aw ni ce ».", "salutation"),
        ("expression", "I ni sogoma", "i ni sɔɡɔma", "Bonjour (le matin)", None, "Salutation matinale adressée à une personne.", "Réponse courante : « Nba » ou « Hɛɛrɛ ».", "salutation"),
        ("expression", "I ni tile", "i ni tile", "Bon après-midi", None, "Utilisé lorsque le soleil est haut.", "Tile signifie soleil / journée.", "salutation"),
        ("expression", "I ni wula", "i ni wula", "Bonsoir", None, "Salutation de fin de journée et soirée.", "Très fréquent dans les quartiers et marchés.", "salutation"),
        ("phrase", "I ka kɛnɛ ?", "i ka kɛnɛ", "Comment vas-tu ? / Es-tu en bonne santé ?", None, "Question essentielle après la salutation initiale.", "On répond généralement « Hɛɛrɛ dorso » ou « Tɔrɔ tɛ » (pas de souci).", "salutation"),
        ("mot", "Abaraka", "abaraka", "Merci", None, "Expression courante de gratitude en Côte d'Ivoire.", "On entend aussi « I ni baraji ».", "politesse"),
        ("expression", "K'an bɛn", "kã bɛ̃", "Au revoir / À bientôt", "Que nous nous retrouvions", "Formule chaleureuse pour prendre congé.", "Utilisée au quotidien partout en Côte d'Ivoire.", "salutation"),
    ]
    dioula_entries = []
    for cat, native, ipa, fr, lit, ctx, cult, pos in dioula_vocab_specs:
        doc_text = " ".join(filter(None, [native, fr, lit, ctx, cult, pos]))
        dioula_entries.append(
            VocabularyEntry(
                language_id=dioula.id,
                variety_id=var_dioula_ci.id,
                category=cat,
                term_native=native,
                phonetic_ipa=ipa,
                translation_fr=fr,
                literal_meaning_fr=lit,
                usage_context=ctx,
                cultural_note=cult,
                part_of_speech=pos,
                source_id=src_dioula.id,
                contributor_id=contrib_dioula.id,
                validated_by_id=admin_user.id,
                workflow_status=WorkflowStatus.PUBLIE.value,
                embedding_json=compute_text_embedding(doc_text),
            )
        )

    djimini_vocab_specs = [
        ("mot", "Jinmiire", "dʒĩmiːre", "Langue djimini (autonyme)", None, "Désigne la langue elle-même chez les locuteurs de Dabakala.", "Forme également écrite Jinmiriye dans les syllabaires officiels.", "nom", var_dabakala.id),
        ("expression", "N'ba !", "mba", "Salutation / Acquiescement traditionnel", None, "Marque de salutation et de réponse respectueuse dans le continuum sénoufo.", "Attestée dans les salutations familiales et villageoises de Dabakala.", "salutation", var_dabakala.id),
        ("mot", "Gbeyt", "ɡbejt", "Enclume sacrée des forgerons", None, "Désigne l'enclume rituelle liée à la métallurgie traditionnelle.", "Symbole spirituel majeur de la culture djimini-sénoufo.", "nom", var_dabakala.id),
    ]
    djimini_entries = [
        VocabularyEntry(
            language_id=djimini.id,
            variety_id=var_id,
            category=cat,
            term_native=native,
            phonetic_ipa=ipa,
            translation_fr=fr,
            literal_meaning_fr=lit,
            usage_context=ctx,
            cultural_note=cult,
            part_of_speech=pos,
            source_id=src_djimini.id,
            validated_by_id=admin_user.id,
            workflow_status=WorkflowStatus.PUBLIE.value,
            embedding_json=compute_text_embedding(" ".join(filter(None, [native, fr, ctx, cult]))),
        )
        for cat, native, ipa, fr, lit, ctx, cult, pos, var_id in djimini_vocab_specs
    ]

    mangoro_vocab_specs = [
        ("mot", "Bangodiga", "baŋɡodiɡa", "Carrière / Site d'extraction d'argile", None, "Désigne les gisements d'argile exploités autour de Katiola.", "Terme clé du patrimoine des potières de Katiola.", "nom"),
        ("mot", "Woyahou", "woyahu", "Outil pour racler l'intérieur des poteries", None, "Utilisé lors du façonnage pour affiner la paroi interne.", "Transmis dans les ateliers familiaux mangoro.", "nom"),
        ("mot", "Djetoun", "dʒetũ", "Outil pour lisser les bords des poteries", None, "Sert à parachever et lisser le col et les rebords de l'argile.", "Savoir-faire emblématique de Katiola.", "nom"),
        ("mot", "Temin", "temĩ", "Tamis pour l'argile pilée", None, "Permet de tamiser l'argile réduite en poudre au mortier.", "Étape préparatoire indispensable avant le modelage.", "nom"),
        ("expression", "Banibah", "baniba", "Le succès malgré tout", None, "Expression identitaire et symbolique mangoro.", "Portée comme devise de persévérance à Katiola.", "expression"),
    ]
    mangoro_entries = [
        VocabularyEntry(
            language_id=mangoro.id,
            variety_id=None,
            category=cat,
            term_native=native,
            phonetic_ipa=ipa,
            translation_fr=fr,
            literal_meaning_fr=lit,
            usage_context=ctx,
            cultural_note=cult,
            part_of_speech=pos,
            source_id=src_mangoro.id,
            validated_by_id=admin_user.id,
            workflow_status=WorkflowStatus.PUBLIE.value,
            embedding_json=compute_text_embedding(" ".join(filter(None, [native, fr, ctx, cult]))),
        )
        for cat, native, ipa, fr, lit, ctx, cult, pos in mangoro_vocab_specs
    ]

    db.add_all(tagbana_entries + dioula_entries + djimini_entries + mangoro_entries)
    db.flush()

    # 6. Règles grammaticales documentées
    rule_tones = GrammarRule(
        language_id=tagbana.id,
        variety_id=None,
        title="Système tonal du Tagbana",
        summary=(
            "Le tagbana est une langue à tons (haut, moyen, bas et modulations). La hauteur mélodique "
            "distingue le sens lexical des mots et marque certaines relations grammaticales."
        ),
        examples_json=[
            {"native": "Gnin", "note": "Jour — la réalisation tonale et nasale doit être respectée."},
        ],
        source_id=src_takper.id,
        workflow_status=WorkflowStatus.PUBLIE.value,
        embedding_json=compute_text_embedding("Système tonal tons haut moyen bas tagbana phonologie"),
    )
    rule_classes = GrammarRule(
        language_id=tagbana.id,
        variety_id=None,
        title="Classes nominales sénoufo",
        summary=(
            "Comme les autres langues gur/sénoufo, les noms tagbana s'organisent en classes nominales "
            "marquées par des suffixes singulier/pluriel et des accords pronominaux spécifiques."
        ),
        examples_json=[
            {"native": "Kpague", "fr": "Maison / Foyer"},
            {"native": "Tchôlô", "fr": "Femme"},
        ],
        source_id=src_clamens.id,
        workflow_status=WorkflowStatus.PUBLIE.value,
        embedding_json=compute_text_embedding("Classes nominales sénoufo suffixes singulier pluriel tagbana"),
    )
    rule_dioula = GrammarRule(
        language_id=dioula.id,
        variety_id=var_dioula_ci.id,
        title="Structure des salutations en Dioula (I ni ... / Aw ni ...)",
        summary=(
            "Les salutations se construisent avec le pronom « I » (tu) ou « Aw » (vous) suivi de « ni » "
            "et du moment de la journée ou de l'activité (sogoma, tile, wula, baara)."
        ),
        examples_json=[
            {"native": "I ni sogoma", "fr": "Bonjour (le matin)"},
            {"native": "Aw ni ce", "fr": "Bonjour à tous"},
        ],
        source_id=src_dioula.id,
        workflow_status=WorkflowStatus.PUBLIE.value,
        embedding_json=compute_text_embedding("Structure salutations dioula I ni Aw ni sogoma tile wula"),
    )
    db.add_all([rule_tones, rule_classes, rule_dioula])
    db.flush()

    # 7. Fichiers repères acoustiques de démonstration (clairement typés 'reference_chime', pas de fausse voix tagbana)
    storage = get_storage_service()
    chime_bytes = _generate_warm_chime_wav(440.0, 0.55)
    chime_path = storage.save_bytes("audio/demos", "kwan_studio_cue.wav", chime_bytes, "audio/wav")
    demo_rec = AudioRecording(
        language_id=tagbana.id,
        variety_id=var_katiola.id,
        vocabulary_id=tagbana_entries[0].id,
        contributor_id=contrib_katiola.id,
        title="Repère studio KWAN · Fo gnin nän (en attente de voix native)",
        storage_path=chime_path,
        mime_type="audio/wav",
        duration_seconds=0.55,
        recording_type="reference_cue",
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    db.add(demo_rec)
    db.flush()

    # 8. Leçons structurées par niveaux (1: Débutant, 2: Intermédiaire, 3: Avancé)
    lesson_1 = Lesson(
        language_id=tagbana.id,
        variety_id=var_katiola.id,
        level=1,
        title="Saluer avec respect à Katiola",
        description="Maîtrisez les salutations du matin, de l'après-midi et du soir ainsi que les réponses traditionnelles.",
        order_index=1,
        estimated_minutes=8,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    lesson_2 = Lesson(
        language_id=tagbana.id,
        variety_id=None,
        level=2,
        title="Pronoms personnels et vie du foyer",
        description="Apprenez à vous situer dans l'échange (Mih, Mounh, Hou, Oloh...) et nommer la maison et la famille.",
        order_index=2,
        estimated_minutes=12,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    lesson_3 = Lesson(
        language_id=tagbana.id,
        variety_id=var_katiola.id,
        level=3,
        title="Noms d'ordre de naissance et culture du Hambol",
        description="Découvrez le système anthroponymique sénoufo-tagbana (Zié, Gnélé, Zana, Gnôh, N'Golo, Gnire).",
        order_index=3,
        estimated_minutes=15,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    lesson_dioula_1 = Lesson(
        language_id=dioula.id,
        variety_id=var_dioula_ci.id,
        level=1,
        title="Premiers échanges et politesse en Dioula",
        description="Les salutations essentielles pour communiquer au marché, en famille et dans la rue.",
        order_index=1,
        estimated_minutes=8,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    lesson_djimini_1 = Lesson(
        language_id=djimini.id,
        variety_id=var_dabakala.id,
        level=1,
        title="Découvrir le Jinmiire (Djimini de Dabakala)",
        description="Repères d'identité linguistique, salutation N'ba et patrimoine culturel de Dabakala.",
        order_index=1,
        estimated_minutes=8,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    lesson_mangoro_1 = Lesson(
        language_id=mangoro.id,
        variety_id=None,
        level=1,
        title="Lexique culturel des potières Mangoro",
        description="Apprenez les mots attestés de l'artisanat et de la persévérance mangoro à Katiola.",
        order_index=1,
        estimated_minutes=8,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    db.add_all([lesson_1, lesson_2, lesson_3, lesson_dioula_1, lesson_djimini_1, lesson_mangoro_1])
    db.flush()

    # Lier les entrées de vocabulaire aux leçons
    for idx, entry in enumerate(tagbana_entries[:6], start=1):
        db.add(LessonItem(lesson_id=lesson_1.id, vocabulary_id=entry.id, order_index=idx))
    for idx, entry in enumerate(tagbana_entries[6:18], start=1):
        db.add(LessonItem(lesson_id=lesson_2.id, vocabulary_id=entry.id, order_index=idx))
    for idx, entry in enumerate(tagbana_entries[18:], start=1):
        db.add(LessonItem(lesson_id=lesson_3.id, vocabulary_id=entry.id, order_index=idx))
    for idx, entry in enumerate(dioula_entries, start=1):
        db.add(LessonItem(lesson_id=lesson_dioula_1.id, vocabulary_id=entry.id, order_index=idx))
    for idx, entry in enumerate(djimini_entries, start=1):
        db.add(LessonItem(lesson_id=lesson_djimini_1.id, vocabulary_id=entry.id, order_index=idx))
    for idx, entry in enumerate(mangoro_entries, start=1):
        db.add(LessonItem(lesson_id=lesson_mangoro_1.id, vocabulary_id=entry.id, order_index=idx))

    # 9. Quiz interactifs
    quiz_1 = Quiz(
        lesson_id=lesson_1.id,
        language_id=tagbana.id,
        title="Quiz Niveau 1 · Salutations en Tagbana",
        level=1,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    quiz_2 = Quiz(
        lesson_id=lesson_2.id,
        language_id=tagbana.id,
        title="Quiz Niveau 2 · Pronoms & Foyer",
        level=2,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    quiz_3 = Quiz(
        lesson_id=lesson_3.id,
        language_id=tagbana.id,
        title="Quiz Niveau 3 · Culture & Prénoms traditionnels",
        level=3,
        workflow_status=WorkflowStatus.PUBLIE.value,
    )
    db.add_all([quiz_1, quiz_2, quiz_3])
    db.flush()

    db.add_all([
        QuizQuestion(
            quiz_id=quiz_1.id,
            question_fr="Comment salue-t-on le matin en Tagbana ?",
            options_json=["Fo gnin nän", "Fo pliguénan", "Kpague", "Oloh"],
            correct_option_index=0,
            explanation_fr="« Fo gnin nän » est la salutation du matin (Gnin signifie le jour).",
            vocabulary_id=tagbana_entries[0].id,
        ),
        QuizQuestion(
            quiz_id=quiz_1.id,
            question_fr="Que signifie « Fo pliguénan » ?",
            options_json=["Bonjour (matin)", "Bonsoir", "Enfant", "Maison"],
            correct_option_index=1,
            explanation_fr="« Fo pliguénan » s'emploie le soir / à la tombée du jour.",
            vocabulary_id=tagbana_entries[2].id,
        ),
        QuizQuestion(
            quiz_id=quiz_1.id,
            question_fr="Quelle réponse traditionnelle donne un homme après une salutation ?",
            options_json=["Mbah a yéléman yah", "Fo tchangue nän", "Yabligue", "Péh"],
            correct_option_index=0,
            explanation_fr="« Mbah a yéléman yah » souhaite paix et santé en retour.",
            vocabulary_id=tagbana_entries[4].id,
        ),
        QuizQuestion(
            quiz_id=quiz_2.id,
            question_fr="Comment dit-on « Nous / Notre » en Tagbana ?",
            options_json=["Mih", "Mounh", "Oloh", "Péh"],
            correct_option_index=2,
            explanation_fr="« Oloh » est le pronom de la 1re personne du pluriel.",
            vocabulary_id=tagbana_entries[9].id,
        ),
        QuizQuestion(
            quiz_id=quiz_2.id,
            question_fr="Que désigne le mot « Kpague » ?",
            options_json=["La nuit", "La maison / le foyer", "Le soleil", "Le premier garçon"],
            correct_option_index=1,
            explanation_fr="« Kpague » désigne la maison ou le foyer.",
            vocabulary_id=tagbana_entries[12].id,
        ),
        QuizQuestion(
            quiz_id=quiz_3.id,
            question_fr="Quel prénom traditionnel désigne la première fille dans la tradition sénoufo-tagbana ?",
            options_json=["Gnôh", "Gnélé", "Gnire", "Zié"],
            correct_option_index=1,
            explanation_fr="« Gnélé » est attribué à la première fille (et Zié au premier garçon).",
            vocabulary_id=tagbana_entries[19].id,
        ),
    ])

    db.commit()
