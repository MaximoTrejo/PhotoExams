import { Injectable, inject, signal, computed } from '@angular/core';
import { Platform } from '@ionic/angular/standalone';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import {
  ActivePracticeSession,
  AiFeedback,
  AuthUserState,
  EvaluateAnswerResponse,
  FeedbackErrorItem,
  FeedbackSuggestionItem,
  GenerateQuestionsResponse,
  PracticeInsertPayload,
  PracticeRecord,
  QuestionReviewItem,
  SyllabusRecord,
  SyllabusUpsertPayload,
  TopicEvaluationRow,
  TranscribeAudioResponse,
  VocabularyItem,
} from '../models/photo-exam.models';

@Injectable({
  providedIn: 'root',
})
export class PhotoExamService {
  private readonly platform = inject(Platform);
  private readonly supabase: SupabaseClient;
  private lastRandomSeed = 0;
  private authInitPromise: Promise<AuthUserState | null> | null = null;
  private readonly syllabusStorageKey = 'photoexams_syllabus_cache_v2_level5';

  private readonly defaultExamSyllabus = `LEVEL 5 (ENGLISH FILE INTERMEDIATE — UNITS 1A TO 5B)

GRAMMAR:
- 1A. Present Simple, Present Continuous & Action/Non-action Verbs (routines/facts vs actions in progress right now).
- 1B. Future Forms: be going to (plans/intentions & predictions with visible evidence), Present Continuous (concrete arrangements), will / won't (spontaneous decisions, promises, offers, opinion predictions), shall (offers/suggestions with I/we).
- 2A. Present Perfect Simple vs. Past Simple: life experiences (ever/never), recent actions with present result (just, already, yet) vs finished past actions at a specific time.
- 2B. Present Perfect + for / since & Present Perfect Continuous (have/has been + verb-ing): actions that started in the past and continue now, or very recent continuous actions with visible results (How long...?).
- 3A. Comparatives & Superlatives (-er than, more/less ... than, (not) as ... as, the same as, the -est, the most/least; irregulars: better/best, worse/worst, further/furthest).
- 3B. Articles: a/an (jobs, first mention, What a/an...!, frequency), the (already mentioned, unique, clear reference, city places, superlatives), no article (general plurals/uncountables, meals, days, months, next/last, at/to/from home/work/school/church).
- 4A. Obligation, Prohibition & Advice: have to / don't have to / had to (external rules), must / mustn't (obligation/prohibition), should / shouldn't / ought to (advice).
- 4B. Ability & Possibility: can / could / be able to (future: will be able to, Present Perfect: have been able to, infinitive: to be able to).
- 5A. Narrative Tenses: Past Simple (main events / interrupting action), Past Continuous (background scene / action in progress / simultaneous actions with while), Past Perfect (had + past participle: action that happened before another past action).
- 5B. Past & Present Habits: used to / didn't use to / Did ... use to? (past habits contrasted with not ... any more) vs usually / normally + Present Simple.

VOCABULARY & EXPRESSIONS BY UNIT:
- 1A How we eat: fresh, frozen, raw, tinned, hot/spicy, low-fat, grilled, steamed, street food, seafood, ready meals, takeaways, chef, waiter, atmosphere, service, eating out, eating on the run, cut down on, fizzy drinks, allergic/intolerant, cheer yourself up, miss, couldn't live without, snack, topping, filling, food supplements, carbs, protein, fibre, chew, digest, fill you up, blood sugar/pressure, heart disease, stress levels. Agree/disagree: I agree with that / I don't think you're right / I think it depends.
- 1B Happy families & Personality: immediate/extended family, siblings, only child, relative, single parent, stepmother, brother-in-law, blended/multi-generational family, affectionate, charming, outgoing/sociable, self-confident, reliable, sensible (vs sensitive), sympathetic, shy, moody, spoilt, selfish, rebellious, anxious, insecure, mean, lazy, get on with, argue about, sort out arguments, family get-together, have very little contact with, move away from, travel abroad, sibling rivalry.
- 2A Spend or save: coins, bank notes, currency, credit/debit card, PIN, wallet/purse, bills, mortgage, loan, house insurance, deposit, household essentials, second-hand, parcel, afford, borrow vs lend, owe, pay back, waste money on, save for, budget, take out a loan, inherit, regret, fall for a scam, suspicious, fake, block or report, scammer, transfer money, need vs want, tap water, socialize cheaply.
- 2B Life-changing (Strong adjectives & Charity): tiny, huge/enormous, filthy (muy sucio), boiling, freezing, exhausted, starving, furious, terrified, delighted, amazed, fascinating, hilarious (muy gracioso), positive, charity, remote rural area, bake sale, raise money, take part in, support a charity, donations, sponsors, go viral, make a difference, set a target, fight hunger/food waste.
- 3A Transport & Driving: the Underground/Tube, coach, taxi, e-scooter, motorbike, platform, carriage, terminal, motorway, cycle lane, speed camera, stuck in a traffic jam, luggage, passenger, crash, adjusting the satnav/radio, reaching for something, talking to a passenger, get around, change trains, drop someone off, it takes (+ time), run every (+ time), book in advance, rush hour, slow down, keep your eyes on the road, driving licence, speed limit.
- 3B Challenging stereotypes & Prepositions: action figures, dolls, construction toys, dressing-up clothes, soft toys, toy vehicles, gendered vs gender-neutral colours/toys, outdated gender stereotype, look forward to, keen on, closest to, famous for, believe in, tired of, pleased with, depend on, spend money on, proud of, apologize to sb for sth, harmful vs harmless, make assumptions, prejudice, achieve full potential. Generalizing: Generally speaking / In general / On the whole / They tend to...
- 4A Modern manners & Phone language: dialling a number, messaging/texting, leaving a voice note, scrolling through photos, talking on speakerphone, taking selfies, putting phone on the table, switching off / on silent, hang up, go off, put on hold, be cut off, line's engaged/busy, monthly contract / pay as you go, get in touch, good/bad manners, polite vs rude, tidy up after yourself, acquaintances, colleagues, ask permission, holding the door, being considerate, littering.
- 4B Skills & -ed/-ing adjectives: create a website, use an Excel spreadsheet, type fast, play an instrument/chess, do yoga, ride a bike, knit/sew, -ed (depressed, excited, amazed, disappointed, tired, embarrassed, frightened, bored, frustrated) vs -ing (amazing, tiring, embarrassing, boring, exciting, frustrating), I'd love to be able to..., hopeless at, after a lot of effort, pick up, feedback, measure progress, fluent/fluently, hooked on, determination, something clicked, frightened of heights.
- 5A Good sports: referee, umpire, teammates, spectators, court, course, circuit, changing room, finish line, net, warm up, work out, score, serve, draw/be tied, win a cup/medal/trophy, fair play, cheating, stay fit/get fitter, sports facilities, optional/compulsory, get injured/hurt, recover, lucky charm, cross your fingers, increase confidence/focus, cheat/fall over, heart-warming.
- 5B Best Friends Forever: meet, go out together, fall in love, share first kiss, propose, get married, close friends, partner, an ex, be on the same wavelength, have a spark, friendship, relationship, partnership, membership, leadership, have in common, keep in touch / lose touch, stay friends, see each other, give up, addicted to, overcome problems, different backgrounds, open-minded, unfollow, criticize. Friendship dilemmas: tell a secret, cancel plans at the last minute, spread a rumour, ask for favours, take someone's side, be jealous, talk behind your back, loyal, supportive, kind, honest, forgive vs lie/judge.
- Health & Parenting extra: cold, flu, food poisoning, stress, broken arm, sprained ankle, hay fever, runny nose, sore throat, cough, high temperature, aching bones, stomach ache, swollen ankle, get some rest, keep warm, paracetamol/vitamin C, prescription medicine, bandage, crutches, plaster, strict, set limits, punish, get into trouble, behave badly, tell someone off, ashamed, respect, praise, encourage, give confidence.`;

  public getDefaultLevel5Syllabus(): string {
    return this.defaultExamSyllabus;
  }

  // Estado reactivo compartido entre las páginas Syllabus, Practice y Feedback
  private readonly authUserSignal = signal<AuthUserState | null>(null);
  private readonly syllabusSignal = signal<SyllabusRecord | null>(null);
  private readonly activeSessionSignal = signal<ActivePracticeSession | null>(null);
  private readonly practiceHistorySignal = signal<PracticeRecord[]>([]);

  public readonly currentUser = this.authUserSignal.asReadonly();
  public readonly currentSyllabus = this.syllabusSignal.asReadonly();
  public readonly activeSession = this.activeSessionSignal.asReadonly();
  public readonly practiceHistory = this.practiceHistorySignal.asReadonly();
  public readonly isAuthenticated = computed(() => this.authUserSignal() !== null);

  constructor() {
    this.syllabusSignal.set(this.loadCachedOrDefaultSyllabus());

    this.supabase = createClient(
      environment.supabaseUrl,
      environment.supabasePublishableKey,
      {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      }
    );

    this.supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user && session.access_token) {
        this.authUserSignal.set(this.mapSupabaseUser(session.user));
      } else {
        this.authUserSignal.set(null);
      }
    });
  }

  private loadCachedOrDefaultSyllabus(): SyllabusRecord {
    try {
      const raw = localStorage.getItem(this.syllabusStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SyllabusRecord;
        if (parsed && typeof parsed.content === 'string' && parsed.content.trim().length > 0) {
          return parsed;
        }
      }
    } catch {
      // Ignorar errores de almacenamiento local
    }

    const now = new Date().toISOString();
    return {
      id: 'local-default-syllabus',
      user_id: 'local-user',
      content: this.defaultExamSyllabus,
      created_at: now,
      updated_at: now,
    };
  }

  private saveSyllabusToLocalCache(record: SyllabusRecord): void {
    try {
      localStorage.setItem(this.syllabusStorageKey, JSON.stringify(record));
    } catch {
      // Ignorar si el navegador restringe localStorage
    }
  }

  // ============================================================================
  // AUTENTICACIÓN Y SESIÓN DE USUARIO (RLS)
  // ============================================================================

  /**
   * Garantiza que exista una sesión autenticada válida (con access_token activo)
   * en Supabase para cumplir con RLS.
   */
  public async ensureAuthenticatedUser(): Promise<AuthUserState | null> {
    const existing = this.authUserSignal();
    if (existing) {
      return existing;
    }

    if (this.authInitPromise) {
      return this.authInitPromise;
    }

    this.authInitPromise = (async () => {
      try {
        const { data: sessionData, error: sessionError } =
          await this.supabase.auth.getSession();

        if (
          !sessionError &&
          sessionData.session?.user &&
          sessionData.session.access_token
        ) {
          const mapped = this.mapSupabaseUser(sessionData.session.user);
          this.authUserSignal.set(mapped);
          return mapped;
        }

        // Si no hay access_token válido, limpiamos el estado local
        this.authUserSignal.set(null);

        // Intentar autenticación anónima de Supabase si está habilitada en el proyecto
        const { data: anonData, error: anonError } =
          await this.supabase.auth.signInAnonymously();

        if (!anonError && anonData.session?.user && anonData.session.access_token) {
          const mapped = this.mapSupabaseUser(anonData.session.user);
          this.authUserSignal.set(mapped);
          return mapped;
        }

        return null;
      } catch {
        this.authUserSignal.set(null);
        return null;
      } finally {
        this.authInitPromise = null;
      }
    })();

    return this.authInitPromise;
  }

  /**
   * Inicia sesión con correo electrónico y contraseña.
   */
  public async signInWithEmail(email: string, password: string): Promise<AuthUserState> {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      throw new Error('Ingresa tu correo electrónico y contraseña.');
    }

    const { data, error } = await this.supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error || !data.session?.user) {
      throw new Error(this.translateSupabaseError(error?.message || 'No se pudo iniciar sesión.'));
    }

    const mapped = this.mapSupabaseUser(data.session.user);
    this.authUserSignal.set(mapped);
    return mapped;
  }

  /**
   * Registra un nuevo estudiante con correo electrónico y contraseña.
   * Devuelve `{ user, requiresEmailConfirmation }` según si Supabase exige confirmar el mail.
   */
  public async signUpWithEmail(
    email: string,
    password: string
  ): Promise<{ user: AuthUserState | null; requiresEmailConfirmation: boolean }> {
    const cleanEmail = email.trim();
    if (!cleanEmail || password.length < 6) {
      throw new Error('Ingresa un correo válido y una contraseña de al menos 6 caracteres.');
    }

    const { data, error } = await this.supabase.auth.signUp({
      email: cleanEmail,
      password,
    });

    if (error) {
      throw new Error(this.translateSupabaseError(error.message || 'No se pudo crear la cuenta.'));
    }

    // Si Supabase tiene activada la confirmación por correo, data.session será null hasta que inicie sesión
    if (!data.session || !data.session.access_token) {
      this.authUserSignal.set(null);
      return {
        user: null,
        requiresEmailConfirmation: true,
      };
    }

    const mapped = this.mapSupabaseUser(data.session.user);
    this.authUserSignal.set(mapped);
    return {
      user: mapped,
      requiresEmailConfirmation: false,
    };
  }

  /**
   * Cierra la sesión actual.
   */
  public async signOut(): Promise<void> {
    await this.supabase.auth.signOut();
    this.authUserSignal.set(null);
    this.activeSessionSignal.set(null);
    this.practiceHistorySignal.set([]);
  }

  private mapSupabaseUser(user: User): AuthUserState {
    return {
      id: user.id,
      email: user.email ?? null,
      isAnonymous: Boolean(user.is_anonymous),
    };
  }

  // ============================================================================
  // OPERACIONES DE RESUMEN (TABLA: syllabus + CACHÉ INSTANTÁNEA)
  // ============================================================================

  /**
   * Obtiene el resumen de gramática y vocabulario guardado por el estudiante.
   * Si ya está en memoria o en caché local, lo devuelve en 0ms sin esperar red,
   * y sincroniza silenciosamente en segundo plano con Supabase.
   */
  public async getSyllabus(forceRefresh = false): Promise<SyllabusRecord | null> {
    const cached = this.syllabusSignal();
    if (!forceRefresh && cached && cached.content.trim().length > 0) {
      void this.syncSyllabusInBackground();
      return cached;
    }

    const user = await this.ensureAuthenticatedUser();
    if (!user) {
      return cached ?? this.loadCachedOrDefaultSyllabus();
    }

    const { data, error } = await this.supabase
      .from('syllabus')
      .select('id, content, user_id, created_at, updated_at')
      .eq('user_id', user.id)
      .maybeSingle<SyllabusRecord>();

    if (!error && data && data.content.trim().length > 0) {
      this.syllabusSignal.set(data);
      this.saveSyllabusToLocalCache(data);
      return data;
    }

    return cached ?? this.loadCachedOrDefaultSyllabus();
  }

  private async syncSyllabusInBackground(): Promise<void> {
    try {
      const user = await this.ensureAuthenticatedUser();
      if (!user) {
        return;
      }
      const { data, error } = await this.supabase
        .from('syllabus')
        .select('id, content, user_id, created_at, updated_at')
        .eq('user_id', user.id)
        .maybeSingle<SyllabusRecord>();

      if (!error && data && data.content.trim().length > 0) {
        this.syllabusSignal.set(data);
        this.saveSyllabusToLocalCache(data);
      }
    } catch {
      // Silencioso en segundo plano
    }
  }

  /**
   * Crea o actualiza el resumen del estudiante guardándolo primero en caché local
   * instantánea y sincronizándolo en Supabase si hay sesión activa.
   */
  public async saveSyllabus(content: string): Promise<SyllabusRecord> {
    const trimmedContent = content.trim();
    if (!trimmedContent) {
      throw new Error('El resumen no puede estar vacío. Escribe o pega tus apuntes antes de guardar.');
    }

    const now = new Date().toISOString();
    const localRecord: SyllabusRecord = {
      id: this.syllabusSignal()?.id || 'local-syllabus',
      user_id: this.authUserSignal()?.id || 'local-user',
      content: trimmedContent,
      created_at: this.syllabusSignal()?.created_at || now,
      updated_at: now,
    };

    // Guardamos inmediatamente en memoria y en localStorage para que nunca se pierda ni pida recargar
    this.syllabusSignal.set(localRecord);
    this.saveSyllabusToLocalCache(localRecord);

    const user = await this.ensureAuthenticatedUser();
    if (!user) {
      return localRecord;
    }

    const payload: SyllabusUpsertPayload = {
      user_id: user.id,
      content: trimmedContent,
      updated_at: now,
    };

    const { data, error } = await this.supabase
      .from('syllabus')
      .upsert(payload, { onConflict: 'user_id' })
      .select('id, content, user_id, created_at, updated_at')
      .single<SyllabusRecord>();

    if (!error && data) {
      this.syllabusSignal.set(data);
      this.saveSyllabusToLocalCache(data);
      return data;
    }

    return localRecord;
  }

  // ============================================================================
  // IMÁGENES DE SITUACIONES COTIDIANAS CON PERSONAS (1, 2 O GRUPO)
  // ============================================================================

  /**
   * Catálogo curado de fotografías que muestran exclusivamente a 1, 2 o un grupo
   * de personas en situaciones cotidianas (clase, consultorio médico, oficina,
   * turistas en la calle, cafetería, estudio, cocina, compras, etc.), evitando
   * paisajes vacíos sin personas.
   */
  private readonly peopleSituationPool: readonly string[] = [
    // 1A: Comida, chefs en restaurante, street food, comiendo afuera
    'https://images.unsplash.com/photo-1556910103-1c02745aae4d?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1577219491135-ce391730fb2c?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?auto=format&fit=crop&w=800&h=600&q=80',
    // 1B & 5B: Familias, padres e hijos, amigos reunidos, pareja
    'https://images.unsplash.com/photo-1511632765486-a01980e01a18?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1543269865-cbf427effbad?auto=format&fit=crop&w=800&h=600&q=80',
    // 2A: Supermercado, compras, pagando en tienda, dinero / ahorro
    'https://images.unsplash.com/photo-1556740738-b6a63e27c4df?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=800&h=600&q=80',
    // 2B & 4B: Estudio, habilidades, personas trabajando en equipo o voluntariado
    'https://images.unsplash.com/photo-1523240795612-9a054b0db644?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1522202176988-66273c2fd55f?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1577896851231-70ef18881754?auto=format&fit=crop&w=800&h=600&q=80',
    // 3A: Transporte, ciclista en la ciudad, viajes, manejando
    'https://images.unsplash.com/photo-1517486808906-6ca8b3f04846?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1469854523086-cc02fe5d8800?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1541625602330-2277a4c46182?auto=format&fit=crop&w=800&h=600&q=80',
    // 3B & 4A: Trabajo, oficina, uso del celular en la mesa / cafetería / modales
    'https://images.unsplash.com/photo-1600880292203-757bb62b4baf?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1521017432531-fbd92d768814?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1542744173-8e7e53415bb0?auto=format&fit=crop&w=800&h=600&q=80',
    // 5A: Deportes, entrenando, partido
    'https://images.unsplash.com/photo-1517649763962-0c623066013b?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1526232761682-d26e03ac148e?auto=format&fit=crop&w=800&h=600&q=80',
    // Salud / consultorio médico
    'https://images.unsplash.com/photo-1579684385127-1ef15d508118?auto=format&fit=crop&w=800&h=600&q=80',
    'https://images.unsplash.com/photo-1584515979956-d9f6e5d09982?auto=format&fit=crop&w=800&h=600&q=80',
    // Retratos y escenas cotidianas adicionales con personas
    'https://images.unsplash.com/photo-1573497019940-1c28c88b4f3e?auto=format&fit=crop&w=800&h=600&q=80',
    'https://picsum.photos/id/1005/800/600',
    'https://picsum.photos/id/1011/800/600',
    'https://picsum.photos/id/1027/800/600',
    'https://picsum.photos/id/338/800/600',
    'https://picsum.photos/id/342/800/600',
  ];

  /**
   * Selecciona aleatoriamente una fotografía que siempre incluye 1, 2 o un grupo
   * de personas en situaciones cotidianas de examen oral, sin repetir la anterior
   * y permitiendo que el navegador aproveche la caché de CDN.
   */
  public generateRandomImageUrl(): string {
    const total = this.peopleSituationPool.length;
    let index = Math.floor(Math.random() * total);
    if (index === this.lastRandomSeed) {
      index = (index + 1) % total;
    }
    this.lastRandomSeed = index;
    return this.peopleSituationPool[index];
  }

  /**
   * Descarga la fotografía para obtener su URL estática y su representación en Base64.
   * De esta forma, el componente <ion-img> y el modelo multimodal Gemini analizan
   * exactamente la misma imagen.
   */
  public async preloadPracticeImage(
    picsumRandomUrl: string
  ): Promise<{ resolvedUrl: string; base64?: string; mimeType?: string }> {
    try {
      const response = await fetch(picsumRandomUrl, { mode: 'cors' });
      if (!response.ok) {
        throw new Error('No se pudo descargar la fotografía.');
      }

      const resolvedUrl = response.url || picsumRandomUrl;
      const blob = await response.blob();
      const mimeType = blob.type || 'image/jpeg';
      const base64 = await this.blobToBase64(blob);

      return {
        resolvedUrl,
        base64,
        mimeType,
      };
    } catch {
      // Si el navegador bloquea fetch por CORS o red lenta, mantenemos la URL original
      return {
        resolvedUrl: picsumRandomUrl,
      };
    }
  }

  private blobToBase64(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          const commaIndex = reader.result.indexOf(',');
          const base64Clean = (
            commaIndex !== -1 ? reader.result.slice(commaIndex + 1) : reader.result
          ).replace(/\s+/g, '');
          resolve(base64Clean);
        } else {
          reject(new Error('No se pudo convertir el archivo a Base64.'));
        }
      };
      reader.onerror = () => reject(new Error('Error leyendo los datos binarios.'));
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Envía el audio grabado por el estudiante en el navegador (móvil o escritorio)
   * a la Edge Function para que Gemini lo transcriba fielmente al inglés.
   */
  public async transcribeAudio(audioBlob: Blob): Promise<string> {
    if (!audioBlob || audioBlob.size === 0) {
      throw new Error('La grabación de audio está vacía. Intenta hablar más cerca del micrófono.');
    }

    const audioBase64 = await this.blobToBase64(audioBlob);
    const audioMimeType = (audioBlob.type || 'audio/webm').split(';')[0].trim();

    const { data, error } =
      await this.supabase.functions.invoke<TranscribeAudioResponse>(
        environment.geminiEdgeFunctionName,
        {
          body: {
            action: 'transcribe-audio',
            audioBase64,
            audioMimeType,
          },
        }
      );

    if (error) {
      throw new Error(
        this.translateEdgeFunctionError(
          error.message,
          'No se pudo transcribir tu grabación de voz en este momento. Inténtalo de nuevo.'
        )
      );
    }

    const transcript = (data?.transcript || '').trim();
    if (!transcript) {
      throw new Error(
        'No se detectó voz en inglés en la grabación. Intenta hablar con claridad cerca del micrófono.'
      );
    }

    return transcript;
  }

  // ============================================================================
  // COMUNICACIÓN CON GEMINI MEDIANTE SUPABASE EDGE FUNCTION (LEVEL 5 — 1A a 5B)
  // ============================================================================

  // Banco oficial de preguntas personales tomadas textualmente de las 7 Cards de LEVEL 5
  private readonly level5CardPersonalQuestions: readonly string[] = [
    // Card 7
    'Have you ever been to or watched a professional sporting event?',
    'What do you do when you are really bored?',
    'Men and women can never be equal. What do you think?',
    'What is the best memory you have of your family doing something together?',
    'What kind of songs did you use to listen to when you were a teenager?',
    // Card 9
    'Why are manners important? What do you think are some good manners?',
    'Sports people earn too much money. What do you think?',
    "What's the most embarrassing thing you've ever done? Or what's the silliest thing you've ever said to someone?",
    'What is your best friend like?',
    'Talk about three things you want to do right now.',
    // Card 8
    'What things are frightening for kids? Were you frightened by them?',
    "What's the most disgusting food you've ever eaten?",
    'What sport or game did you use to play but you have given up?',
    'How long does it take you to get to work from home?',
    'Have you ever had to take vitamins or food supplements?',
    // Card 1
    'Have you ever saved money for a long time to buy something special?',
    'What responsibilities do university students have?',
    'What should you do if you have a headache?',
    'Is it better to study English in a face-to-face class or online? Why?',
    'What kind of food did you use to like when you were a child?',
    // Card 1A
    'Have you ever saved money to buy something expensive? What was it?',
    'How long have you known your closest friend? When and where did you meet him or her?',
    'Do you prefer shopping online or in person at a physical store? Why?',
    // Card 3
    'What activities do you find most tiring at home or work?',
    'What food or drink did you use to hate as a child?',
    'Is there anything you have tried to do but have never been able to learn?',
    "Talk about what you must and mustn't do before taking a plane.",
    'Can you describe the last time you ate out?',
    // Card 1B
    "What shouldn't you do before going to bed?",
    'How has your personality changed over the years? What specific aspects have changed the most?',
    'When was the last time you ate out? Talk about it.',
    'What kind of free time activities did you use to do when you were younger?',
  ];

  // Preguntas personales adicionales del resumen de LEVEL 5 (Units 1A–5B, Salud, Modales y Tableros)
  private readonly level5ExtraPersonalQuestions: readonly string[] = [
    'Do you prefer getting up early or going to bed late? Why?',
    "What's the most relaxing way to travel?",
    'Who do you get on best with in your family?',
    'Are there any activities you are afraid of?',
    'What music are you most keen on?',
    'Which illnesses have you had over the last year? Did you go to the doctor?',
    'Which bad manners annoy you the most? What do you do when you see them?',
    "Tell me something you mustn't do in a cinema or while driving.",
    "Tell me something you don't have to do on holiday or if you shop online.",
    'Tell me something you had to do at home when you were a child.',
    'What things did you use to do with your parents, but do not do any more?',
    'How did you use to get in touch with your friends when you were a child? How do you usually get in touch now?',
    'What should and shouldn’t you do in a job interview?',
    'What should you do if you are invited for dinner at someone’s house?',
  ];

  private pickRandomPersonalQuestions(count = 5): string[] {
    const cardsShuffled = [...this.level5CardPersonalQuestions].sort(() => Math.random() - 0.5);
    const extrasShuffled = [...this.level5ExtraPersonalQuestions].sort(() => Math.random() - 0.5);
    // Garantiza mayoría de preguntas reales de las 7 Cards de Level 5 mezcladas con preguntas del resumen
    const combined = [...cardsShuffled.slice(0, 4), ...extrasShuffled.slice(0, 2)].sort(
      () => Math.random() - 0.5
    );
    return combined.slice(0, count);
  }

  /**
   * Normaliza cada pregunta de "1) Talk about the picture" para que sea siempre CORTA, GENERAL
   * y fiel al estilo de las tarjetas reales de LEVEL 5: solo adapta el sujeto (he/she/they)
   * y elimina detalles demasiado específicos o inventados sobre objetos de la foto.
   */
  private cleanLevel5PictureQuestion(rawQuestion: string): string {
    const q = rawQuestion
      .replace(/^\s*[-•*\d.)]+\s*/, '')
      .replace(/\s+/g, ' ')
      .trim();

    const isPlural =
      /\b(they|them|their|people|chefs|customers|friends|students|colleagues|couple|parents|kids|children)\b/i.test(
        q
      );
    const isFemale =
      !isPlural && /\b(she|her|woman|girl|lady|mother|wife)\b/i.test(q);

    const subj = isPlural ? 'they' : isFemale ? 'she' : 'he';
    const obj = isPlural ? 'them' : isFemale ? 'her' : 'him';
    const poss = isPlural ? 'their' : isFemale ? 'her' : 'his';
    const auxHave = isPlural ? 'have' : 'has';
    const auxBe = isPlural ? 'are' : 'is';
    const pastBe = isPlural ? 'were' : 'was';

    // 1. Past Perfect (5A): "What had ... done before ...?"
    if (/\bwhat\s+had\b/i.test(q) && /\bdone\b/i.test(q)) {
      return `What had ${subj} done before the picture was taken?`;
    }

    // 2. Past Continuous (5A): "Why was/were ... there? What was/were ... doing?"
    if (/\bwhy\s+(was|were)\b/i.test(q) || /\bwhat\s+(was|were)\s+.+?\bdoing\b/i.test(q)) {
      return `Why ${pastBe} ${subj} there? What ${pastBe} ${subj} doing?`;
    }

    // 3. Past Simple afterwards (5A): "What did ... do afterwards?"
    if (/\bwhat\s+did\b/i.test(q) && /\bafterwards\b/i.test(q)) {
      return `What did ${subj} do afterwards?`;
    }

    // 4. Mind / Past feelings (5A): "What was on ... mind? How did ... feel?"
    if (/\bon\s+(his|her|their)\s+mind\b/i.test(q) || /\bhow\s+did\s+.+?\bfeel\b/i.test(q)) {
      return `What was on ${poss} mind? How did ${subj} feel?`;
    }

    // 5. Present Perfect Simple + yet (2A): "What have and haven't ... done yet?"
    if (/\b(haven't|hasn't|yet)\b/i.test(q) && /\bdone\b/i.test(q)) {
      return isPlural
        ? "What have and haven't they done yet?"
        : `What has and hasn't ${subj} done yet?`;
    }

    // 6. Present Perfect Continuous (2B): "What have/has ... been doing?"
    if (/\b(have|has)\s+.+?\bbeen\s+doing\b/i.test(q)) {
      return `What ${auxHave} ${subj} been doing?`;
    }

    // 7. Present Perfect Simple (2A): "What has/have ... done?"
    if (/^what\s+(has|have)\s+.+?\bdone\b/i.test(q)) {
      return `What ${auxHave} ${subj} done?`;
    }

    // 8. Duration Present Perfect (2B): "How long have/has ... been there?"
    if (/^how\s+long\s+(have|has)\b/i.test(q)) {
      return `How long ${auxHave} ${subj} been there?`;
    }

    // 9. Transport / Time taken (3A): "How long did it take ...?"
    if (/^how\s+long\s+did\s+it\s+take\b/i.test(q)) {
      return `How long did it take ${obj} to get there?`;
    }

    // 10. Personality (1B): "Can you describe ... personality?"
    if (/\bpersonality\b/i.test(q)) {
      return `Can you describe ${poss} personality?`;
    }

    // 11. Feelings (1A / 4B): "How is/are ... feeling?"
    if (/^how\s+(is|are)\b/i.test(q) && /\bfeeling\b/i.test(q)) {
      return `How ${auxBe} ${subj} feeling?`;
    }

    // 12. Advice / Should (4A)
    if (/\bwhat\s+should\b/i.test(q) || /\bshouldn't\b/i.test(q)) {
      return `What should / shouldn't ${subj} do?`;
    }
    if (/\badvice\s+would\s+you\s+give\b/i.test(q)) {
      return `What advice would you give ${obj}?`;
    }

    // 13. Obligation / Rules / Must (4A)
    if (/\bwhat\s+rules\b/i.test(q)) {
      return 'What rules are there?';
    }
    if (/\b(must|mustn't)\b/i.test(q)) {
      return `What must / mustn't ${subj} do there?`;
    }
    if (/\b(have\s+to|has\s+to)\b/i.test(q)) {
      return isPlural ? 'What do they have to do?' : `What does ${subj} have to do?`;
    }

    // 14. Ability in the future (4B): "What will ... be able to do in the future?"
    if (/\bbe\s+able\s+to\b/i.test(q)) {
      return `What will ${subj} be able to do in the future?`;
    }

    // 15. Money / Payment (2A): "How is/are ... going to pay? Why?"
    if (/\bgoing\s+to\s+pay\b/i.test(q) || /\bdecide\s+to\s+pay\b/i.test(q)) {
      return `How ${auxBe} ${subj} going to pay? Why?`;
    }

    // 16. Future plans (1B): "What are ... plans for the evening / weekend?"
    if (/\bplans\s+for\s+the\b/i.test(q)) {
      return `What are ${poss} plans for the evening?`;
    }

    // 17. Going to do next / afterwards (1B)
    if (/\bgoing\s+to\s+do\b/i.test(q)) {
      return /\bafterwards\b/i.test(q)
        ? `What ${auxBe} ${subj} going to do afterwards?`
        : `What ${auxBe} ${subj} going to do next?`;
    }

    // 18. Future prediction (1B): "What will happen next?"
    if (/^what\s+will\s+happen\b/i.test(q)) {
      return 'What will happen next?';
    }

    // 19. Present Continuous general (1A): "What is/are ... doing?"
    if (/^what\s+(is|are)\s+.+?\bdoing\b/i.test(q)) {
      return `What ${auxBe} ${subj} doing?`;
    }

    // 20. Food general (1A)
    if (/\bkind\s+of\s+food\b/i.test(q)) {
      return /\bpreparing\b/i.test(q)
        ? 'What kind of food do you think they are preparing?'
        : 'What kind of food can you buy in that place?';
    }

    return q;
  }

  /**
   * Garantiza que la tarjeta tenga exactamente 5 preguntas variadas de LEVEL 5 sobre la imagen
   * cubriendo los tiempos clave del examen (Past Perfect / Present Perfect Simple & Continuous /
   * Should-Must / Future going to-will / Ability be able to), adaptando el sujeto a la foto.
   */
  private ensureLevel5PictureQuestions(questions: string[]): string[] {
    const joined = questions.join(' ');
    const isPlural =
      /\b(they|them|their|people|chefs|customers|friends|students|colleagues)\b/i.test(joined);
    const isFemale =
      !isPlural && /\b(she|her|woman|girl|mother)\b/i.test(joined);

    const subj = isPlural ? 'they' : isFemale ? 'she' : 'he';
    const auxHave = isPlural ? 'have' : 'has';
    const auxBe = isPlural ? 'are' : 'is';
    const poss = isPlural ? 'their' : isFemale ? 'her' : 'his';

    const level5Fallbacks: Array<{ test: RegExp; options: string[] }> = [
      {
        test: /\bhad\b|\bwas\b.*\bdoing\b|\bwere\b.*\bdoing\b/i,
        options: [
          `What had ${subj} done before the picture was taken?`,
          `Why ${isPlural ? 'were' : 'was'} ${subj} there? What ${isPlural ? 'were' : 'was'} ${subj} doing?`,
        ],
      },
      {
        test: /\b(have|has)\b.*\b(been|done|yet)\b/i,
        options: [
          `What ${auxHave} ${subj} been doing?`,
          `How long ${auxHave} ${subj} been there?`,
          `What ${auxHave} and ${auxHave}n't ${subj} done yet?`,
        ],
      },
      {
        test: /\b(should|shouldn't|must|mustn't|have to|has to|rules|advice)\b/i,
        options: [
          `What should / shouldn't ${subj} do?`,
          `What must / mustn't ${subj} do there?`,
        ],
      },
      {
        test: /\b(going to|will|plans|afterwards|next|be able to)\b/i,
        options: [
          `What ${auxBe} ${subj} going to do afterwards?`,
          `What will ${subj} be able to do in the future?`,
          'What will happen next?',
          `What are ${poss} plans for the evening?`,
        ],
      },
      {
        test: /\b(feeling|feel|personality|mind|take)\b/i,
        options: [
          `How ${auxBe} ${subj} feeling?`,
          `Can you describe ${poss} personality?`,
        ],
      },
    ];

    const unique: string[] = [];
    for (const q of questions) {
      if (q && !unique.some((existing) => existing.toLowerCase() === q.toLowerCase())) {
        unique.push(q);
      }
    }

    for (const bucket of level5Fallbacks) {
      if (unique.length >= 5) {
        break;
      }
      if (!unique.some((q) => bucket.test.test(q))) {
        const pick = bucket.options[Math.floor(Math.random() * bucket.options.length)];
        unique.push(pick);
      }
    }

    return unique.slice(0, 5);
  }

  /**
   * Solicita 5 preguntas de la imagen + 5 preguntas personales de LEVEL 5 + 3 palabras de vocabulario a Gemini.
   */
  public async generateQuestions(
    syllabusContent: string,
    imageUrl: string,
    imageBase64?: string,
    imageMimeType?: string
  ): Promise<{
    questions: string[];
    personalQuestions: string[];
    vocabulary: VocabularyItem[];
  }> {
    const cleanSyllabus = syllabusContent.trim();
    if (!cleanSyllabus) {
      throw new Error('No existe un resumen válido para generar las preguntas.');
    }

    const { data, error } =
      await this.supabase.functions.invoke<GenerateQuestionsResponse>(
        environment.geminiEdgeFunctionName,
        {
          body: {
            action: 'generate-questions',
            syllabus: cleanSyllabus,
            imageUrl,
            imageBase64,
            imageMimeType,
          },
        }
      );

    if (error) {
      throw new Error(
        this.translateEdgeFunctionError(
          error.message,
          'No se pudieron generar las preguntas en este momento. Por favor, inténtalo de nuevo.'
        )
      );
    }

    if (!data || !Array.isArray(data.questions) || data.questions.length === 0) {
      throw new Error(
        'La IA no devolvió preguntas válidas para esta fotografía. Intenta generar una nueva práctica.'
      );
    }

    const normalizedBase = data.questions
      .map((q) => this.cleanLevel5PictureQuestion(String(q).trim()))
      .filter((q) => q.length > 0);

    if (normalizedBase.length < 3) {
      throw new Error(
        'Se recibieron muy pocas preguntas. Por favor, vuelve a intentar generar las preguntas.'
      );
    }

    const cleanedQuestions = this.ensureLevel5PictureQuestions(normalizedBase);

    const rawPersonal = Array.isArray(data.personalQuestions)
      ? data.personalQuestions
          .map((q) => this.cleanLevel5PictureQuestion(String(q).trim()))
          .filter((q) => q.length > 0)
          .slice(0, 5)
      : [];

    // Combinamos preguntas reales de las 7 Cards de LEVEL 5 con las generadas por la IA sin duplicarlas
    const level5Picks = this.pickRandomPersonalQuestions(5);
    const mergedPersonal = Array.from(
      new Set([...level5Picks.slice(0, 3), ...rawPersonal, ...level5Picks.slice(3)])
    ).slice(0, 5);

    const personalQuestions =
      mergedPersonal.length === 5 ? mergedPersonal : this.pickRandomPersonalQuestions(5);

    const fallbackVocab: VocabularyItem[] = [
      {
        word: 'In the background',
        meaning: 'al fondo (de la imagen)',
        example: 'In the background, we can see the building.',
      },
      {
        word: 'Seem to be',
        meaning: 'parecer estar',
        example: 'They seem to be having an important conversation.',
      },
      {
        word: 'Point out',
        meaning: 'señalar / mostrar',
        example: 'One person is pointing out something to the other.',
      },
    ];

    const rawVocab = Array.isArray(data.vocabulary)
      ? data.vocabulary
          .filter((v) => v && v.word && v.meaning)
          .map((v) => ({
            word: String(v.word).trim(),
            meaning: String(v.meaning).trim(),
            example: String(v.example || '').trim(),
          }))
          .slice(0, 3)
      : [];

    const vocabulary =
      rawVocab.length === 3
        ? rawVocab
        : [...rawVocab, ...fallbackVocab].slice(0, 3);

    return {
      questions: cleanedQuestions,
      personalQuestions,
      vocabulary,
    };
  }

  /**
   * Solicita a Gemini la corrección constructiva de todas las respuestas del estudiante
   * (acepta respuestas escritas, grabaciones de voz individuales por pregunta, o ambas en un solo paso).
   */
  public async evaluateAnswer(params: {
    syllabusContent: string;
    imageUrl: string;
    questions: string[];
    userAnswer: string;
    imageBase64?: string;
    imageMimeType?: string;
    audioBlob?: Blob | null;
    audioParts?: Array<{ label: string; blob: Blob }>;
  }): Promise<AiFeedback> {
    const cleanAnswer = params.userAnswer.trim();
    const validAudioBlobs = (params.audioParts || []).filter(
      (item) => item.blob && item.blob.size > 0
    );
    const hasSingleAudio = Boolean(params.audioBlob && params.audioBlob.size > 0);
    const hasAudio = hasSingleAudio || validAudioBlobs.length > 0;

    if (!cleanAnswer && !hasAudio) {
      throw new Error('La respuesta del estudiante está vacía.');
    }

    let audioBase64: string | undefined;
    let audioMimeType: string | undefined;
    let serializedAudioParts:
      | Array<{ label: string; audioBase64: string; audioMimeType: string }>
      | undefined;

    if (validAudioBlobs.length > 0) {
      serializedAudioParts = await Promise.all(
        validAudioBlobs.map(async (item) => ({
          label: item.label,
          audioBase64: await this.blobToBase64(item.blob),
          audioMimeType: (item.blob.type || 'audio/mp4').split(';')[0].trim(),
        }))
      );
    } else if (params.audioBlob && params.audioBlob.size > 0) {
      audioBase64 = await this.blobToBase64(params.audioBlob);
      audioMimeType = (params.audioBlob.type || 'audio/mp4').split(';')[0].trim();
    }

    const { data, error } =
      await this.supabase.functions.invoke<EvaluateAnswerResponse>(
        environment.geminiEdgeFunctionName,
        {
          body: {
            action: 'evaluate-answer',
            syllabus: params.syllabusContent.trim(),
            imageUrl: params.imageUrl,
            questions: params.questions,
            userAnswer: cleanAnswer,
            imageBase64: params.imageBase64,
            imageMimeType: params.imageMimeType,
            audioBase64,
            audioMimeType,
            audioParts: serializedAudioParts,
          },
        }
      );

    if (error) {
      throw new Error(
        this.translateEdgeFunctionError(
          error.message,
          'No se pudo generar la retroalimentación en este momento. Por favor, inténtalo de nuevo.'
        )
      );
    }

    if (!data || !data.feedback) {
      throw new Error('La respuesta de evaluación de Gemini llegó incompleta.');
    }

    return this.normalizeFeedback(data.feedback);
  }

  // ============================================================================
  // GESTIÓN DE LA SESIÓN DE PRÁCTICA ACTIVA Y GUARDADO EN SUPABASE
  // ============================================================================

  /**
   * Inicia o actualiza la sesión de práctica activa en memoria.
   */
  public setActiveSession(session: ActivePracticeSession): void {
    this.activeSessionSignal.set(session);
  }

  /**
   * Actualiza la respuesta del estudiante y/o la retroalimentación en la sesión activa.
   */
  public updateActiveSession(partial: Partial<ActivePracticeSession>): void {
    const current = this.activeSessionSignal();
    if (!current) {
      return;
    }
    this.activeSessionSignal.set({
      ...current,
      ...partial,
    });
  }

  /**
   * Guarda la práctica completada en la tabla `practices` de Supabase.
   * Evita guardar duplicados si la práctica actual ya fue registrada (`savedPracticeId`).
   */
  public async saveCurrentPractice(): Promise<PracticeRecord> {
    const session = this.activeSessionSignal();
    if (!session || !session.feedback) {
      throw new Error('No hay una práctica evaluada lista para guardar.');
    }

    // Si ya fue guardada en esta sesión, evitamos crear un registro duplicado
    if (session.savedPracticeId) {
      const existingFromHistory = this.practiceHistorySignal().find(
        (item) => item.id === session.savedPracticeId
      );
      if (existingFromHistory) {
        return existingFromHistory;
      }
    }

    const user = await this.ensureAuthenticatedUser();
    if (!user) {
      throw new Error('No hay una sesión autenticada en Supabase para guardar la práctica.');
    }

    const serializedFeedback = JSON.stringify(session.feedback);

    const payload: PracticeInsertPayload = {
      user_id: user.id,
      image_url: session.resolvedImageUrl || session.imageUrl,
      generated_questions: session.questions,
      user_answer: session.userAnswer.trim(),
      ai_feedback: serializedFeedback,
    };

    const { data, error } = await this.supabase
      .from('practices')
      .insert(payload)
      .select('id, user_id, image_url, generated_questions, user_answer, ai_feedback, created_at')
      .single<PracticeRecord>();

    if (error || !data) {
      throw new Error(
        this.translateSupabaseError(
          error?.message || '',
          'No se pudo guardar la práctica en Supabase. Verifica tu conexión a internet.'
        )
      );
    }

    this.activeSessionSignal.set({
      ...session,
      savedPracticeId: data.id,
      savedCreatedAt: data.created_at,
    });

    this.practiceHistorySignal.update((prev) => [data, ...prev]);
    return data;
  }

  /**
   * Consulta el historial de prácticas del estudiante ordenadas desde la más reciente.
   */
  public async getPracticeHistory(limit = 10): Promise<PracticeRecord[]> {
    const user = await this.ensureAuthenticatedUser();
    if (!user) {
      return [];
    }

    const { data, error } = await this.supabase
      .from('practices')
      .select('id, user_id, image_url, generated_questions, user_answer, ai_feedback, created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(limit)
      .returns<PracticeRecord[]>();

    if (error || !data) {
      throw new Error(
        this.translateSupabaseError(
          error?.message || '',
          'No se pudo consultar el historial de prácticas.'
        )
      );
    }

    this.practiceHistorySignal.set(data);
    return data;
  }

  /**
   * Carga una práctica del historial en la vista de Feedback sin volver a guardarla.
   */
  public loadPracticeIntoFeedback(record: PracticeRecord, syllabusContent: string): void {
    const parsedFeedback = this.parseStoredFeedback(record.ai_feedback);
    this.activeSessionSignal.set({
      sessionKey: `history-${record.id}`,
      syllabusContent,
      imageUrl: record.image_url,
      resolvedImageUrl: record.image_url,
      questions: Array.isArray(record.generated_questions)
        ? record.generated_questions
        : [],
      userAnswer: record.user_answer,
      feedback: parsedFeedback,
      savedPracticeId: record.id,
      savedCreatedAt: record.created_at,
    });
  }

  /**
   * Convierte el campo `ai_feedback` almacenado en Supabase (JSON o texto Markdown)
   * en una estructura tipada `AiFeedback`.
   */
  public parseStoredFeedback(stored: string): AiFeedback {
    try {
      const parsed = JSON.parse(stored) as Partial<AiFeedback>;
      if (parsed && (Array.isArray(parsed.errores) || Array.isArray(parsed.aciertos))) {
        return this.normalizeFeedback(parsed);
      }
    } catch {
      // Si no es JSON, se procesa como bloques de texto por secciones
    }

    return {
      hasErrors: false,
      noErrorsMessage: 'La respuesta no presenta errores gramaticales relevantes.',
      errores: [],
      aciertos: [stored.trim() || 'Práctica registrada correctamente.'],
      sugerencias: [],
      rawMarkdown: stored,
    };
  }

  private normalizeFeedback(raw: Partial<AiFeedback>): AiFeedback {
    const errores: FeedbackErrorItem[] = Array.isArray(raw.errores)
      ? raw.errores
          .filter((item) => Boolean(item?.original || item?.corrected || item?.explanation))
          .map((item) => ({
            original: String(item.original || '').trim(),
            corrected: String(item.corrected || '').trim(),
            explanation: String(item.explanation || '').trim(),
          }))
      : [];

    const aciertos: string[] = Array.isArray(raw.aciertos)
      ? raw.aciertos.map((item) => String(item).trim()).filter((item) => item.length > 0)
      : [];

    const sugerencias: FeedbackSuggestionItem[] = Array.isArray(raw.sugerencias)
      ? raw.sugerencias
          .filter((item) => Boolean(item?.advice))
          .map((item) => ({
            advice: String(item.advice || '').trim(),
            example: item.example ? String(item.example).trim() : undefined,
          }))
      : [];

    const questionReviews: QuestionReviewItem[] = Array.isArray(raw.questionReviews)
      ? raw.questionReviews
          .filter((item) => Boolean(item?.title || item?.correction))
          .map((item) => ({
            title: String(item.title || 'Parte evaluada').trim(),
            studentAnswer: String(item.studentAnswer || '').trim(),
            correction: String(item.correction || '').trim(),
            simplePhrases: Array.isArray(item.simplePhrases)
              ? item.simplePhrases
                  .map((p) => String(p).trim())
                  .filter((p) => p.length > 0)
              : [],
            suggestedVocab: Array.isArray(item.suggestedVocab)
              ? item.suggestedVocab
                  .map((v) => String(v).trim())
                  .filter((v) => v.length > 0)
              : [],
          }))
      : [];

    const rawTopicGrid: TopicEvaluationRow[] = Array.isArray(raw.topicGrid)
      ? raw.topicGrid
          .filter((row) => Boolean(row?.topic || row?.howApplied || row?.simpleCorrection))
          .map((row) => ({
            topic: String(row.topic || 'Tema de la tarjeta').trim(),
            howApplied: String(row.howApplied || '-').trim(),
            simpleCorrection: String(row.simpleCorrection || '').trim(),
          }))
      : [];

    const fallbackTopicGrid: TopicEvaluationRow[] =
      rawTopicGrid.length > 0
        ? rawTopicGrid
        : questionReviews.length > 0
          ? questionReviews.map((qr) => ({
              topic: qr.title,
              howApplied: qr.studentAnswer || 'Respondido en la práctica',
              simpleCorrection: qr.correction,
            }))
          : [
              ...errores.map((err) => ({
                topic: 'Gramática / Estructura evaluada',
                howApplied: `"${err.original}"`,
                simpleCorrection: `Decir: "${err.corrected}" (${err.explanation})`,
              })),
              ...aciertos.map((ac) => ({
                topic: 'Tema aplicado correctamente',
                howApplied: ac,
                simpleCorrection: '✅ ¡Bien aplicado!',
              })),
            ];

    return {
      hasErrors: Boolean(errores.length > 0),
      noErrorsMessage:
        raw.noErrorsMessage?.trim() ||
        '¡Muy bien! Tu respuesta no presenta errores gramaticales relevantes.',
      errores,
      aciertos,
      sugerencias,
      questionReviews,
      topicGrid: fallbackTopicGrid,
      transcript: raw.transcript?.trim(),
      rawMarkdown: raw.rawMarkdown,
    };
  }

  // ============================================================================
  // MANEJO DE ERRORES AMIGABLES PARA EL ESTUDIANTE
  // ============================================================================

  private translateSupabaseError(rawMessage: string, fallback = 'Ocurrió un error al comunicarse con Supabase.'): string {
    const lower = (rawMessage || '').toLowerCase();

    if (lower.includes('failed to fetch') || lower.includes('network')) {
      return 'Se perdió la conexión con Supabase. Verifica tu conexión a internet e inténtalo de nuevo.';
    }
    if (lower.includes('invalid login credentials')) {
      return 'El correo o la contraseña son incorrectos.';
    }
    if (lower.includes('user already registered')) {
      return 'Este correo electrónico ya está registrado. Inicia sesión con tu contraseña.';
    }
    if (lower.includes('anonymous sign-ins are disabled')) {
      return 'El inicio de sesión anónimo está deshabilitado en Supabase. Inicia sesión con tu correo y contraseña o habilita "Anonymous Sign-Ins" en Supabase Auth.';
    }
    if (lower.includes('row-level security') || lower.includes('permission denied')) {
      return 'No tienes permisos para acceder a este registro. Inicia sesión con tu cuenta.';
    }
    if (lower.includes('relation') && lower.includes('does not exist')) {
      return 'Las tablas de la base de datos aún no existen. Ejecuta primero el script supabase/schema.sql en el SQL Editor de Supabase.';
    }

    return fallback;
  }

  private translateEdgeFunctionError(rawMessage: string, fallback: string): string {
    const lower = (rawMessage || '').toLowerCase();

    if (lower.includes('failed to fetch') || lower.includes('network')) {
      return 'No se pudo conectar con el servicio de evaluación. Verifica tu conexión a internet e inténtalo de nuevo.';
    }
    if (lower.includes('546') || lower.includes('worker_limit')) {
      return 'El servidor de Supabase superó su límite momentáneo al procesar la solicitud (Error 546). Inténtalo de nuevo o actualiza la Edge Function gemini-exam en Supabase.';
    }
    if (lower.includes('quota') || lower.includes('429')) {
      return 'El servicio de inteligencia artificial está recibiendo muchas consultas en este momento. Espera unos segundos e inténtalo de nuevo.';
    }

    return fallback;
  }
}
