import {
  DEFAULT_IDENTITY,
  DEFAULT_OBJECTIVES,
  DEFAULT_QUESTIONS,
  DEFAULT_QUIZ_SETTINGS,
  EXAMPLES_DATA,
  MATERI_DATA
} from './data/defaults';
import type {
  AppIdentity,
  DetailedQuizItem,
  QuizQuestion,
  QuizResultRecord,
  QuizSettings,
  RoomConfig,
  TeacherAccount,
  TopicStat
} from './data/defaults';
import { buildMiniGraphSVG, escapeHTML } from './mathEngine';
import {
  addSimPoint,
  applyFuncPreset,
  drawSimulation,
  initSimCanvasEvents,
  loadSimPreset,
  onCustomFuncInput,
  removeSimPoint,
  renderSimParamPanel,
  resetCurrentSimParams,
  resetSimViewport,
  resizeSimCanvas,
  setPointPreset,
  setSimMode,
  setSimObjectType,
  setSimParam,
  swapComboOrder,
  toggleCombo3,
  toggleSimSteps,
  updateComboParam,
  updateSimPoint,
  zoomSim
} from './simulation';
import type { SimMode } from './simulation';
import { CloudSync, normalizeRoomCode } from './cloudSync';
import type { RoomBootstrapPayload, RoomBundle } from './cloudSync';

/* =====================================================================
   1. UTILITIES, TOAST, MODAL & CALMING STUDY AUDIO ENGINE
   ===================================================================== */
function showToast(msg: string, type: 'success' | 'error' | 'warning' | 'info' = 'info'): void {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const styles: Record<string, string> = {
    success: 'bg-emerald-600 text-white',
    error: 'bg-rose-600 text-white',
    warning: 'bg-amber-500 text-slate-950',
    info: 'bg-slate-800 text-white'
  };
  const el = document.createElement('div');
  el.className = `pointer-events-auto px-4 py-2.5 rounded-2xl shadow-xl text-xs font-bold flex items-center gap-2 transition-all duration-300 ${styles[type] || styles.info}`;
  el.textContent = msg;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateY(8px)';
    setTimeout(() => el.remove(), 300);
  }, 3200);
}

let modalConfirmCallback: (() => void) | null = null;

function openCustomModal(title: string, desc: string, onConfirm: () => void): void {
  const titleEl = document.getElementById('cmodal-title');
  const descEl = document.getElementById('cmodal-desc');
  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;
  modalConfirmCallback = onConfirm;
  document.getElementById('custom-modal')?.classList.remove('hidden');
}

function closeCustomModal(): void {
  document.getElementById('custom-modal')?.classList.add('hidden');
  modalConfirmCallback = null;
}

function copyTextToClipboard(text: string): boolean {
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => {});
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.setAttribute('readonly', '');
  ta.style.position = 'fixed';
  ta.style.left = '-9999px';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

function downloadBlobFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Calming Study Music + UI Sound Effects (Default Volume 85%) */
const SoundFX = {
  ctx: null as AudioContext | null,
  masterGain: null as GainNode | null,
  enabled: true,
  volume: 0.85,
  musicStarted: false,
  musicTimer: null as ReturnType<typeof setInterval> | null,
  chordIndex: 0,
  chords: [
    [261.63, 329.63, 392.00, 493.88],
    [220.00, 261.63, 329.63, 392.00],
    [174.61, 220.00, 261.63, 329.63],
    [196.00, 246.94, 293.66, 329.63]
  ],
  melody: [523.25, 587.33, 659.25, 783.99, 659.25, 587.33, 523.25, 493.88],
  ensureCtx(): AudioContext | null {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.enabled ? this.volume : 0;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  },
  syncUI(): void {
    const btn = document.getElementById('btn-sound-toggle');
    const slider = document.getElementById('sound-volume-slider') as HTMLInputElement | null;
    const lbl = document.getElementById('sound-volume-label');
    const pct = Math.round(this.volume * 100);
    if (btn) btn.textContent = (!this.enabled || pct === 0) ? '🔇' : (pct < 45 ? '🔉' : '🔊');
    if (slider) slider.value = String(this.enabled ? pct : 0);
    if (lbl) lbl.textContent = `${this.enabled ? pct : 0}%`;
  },
  setVolume(pct: string | number): void {
    const val = Math.max(0, Math.min(100, Number(pct) || 0));
    this.volume = val / 100;
    this.enabled = val > 0;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.08);
    }
    if (this.enabled && !this.musicStarted) this.startMusic();
    this.syncUI();
  },
  toggle(): void {
    this.enabled = !this.enabled;
    if (this.enabled && this.volume === 0) this.volume = 0.85;
    this.ensureCtx();
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.08);
    }
    if (this.enabled && !this.musicStarted) this.startMusic();
    this.syncUI();
  },
  startMusic(): void {
    if (this.musicStarted || !this.enabled) return;
    const ctx = this.ensureCtx();
    if (!ctx) return;
    this.musicStarted = true;
    const playStep = () => {
      if (!this.enabled || !this.ctx || !this.masterGain) return;
      const now = this.ctx.currentTime;
      const chord = this.chords[this.chordIndex % this.chords.length];
      chord.forEach((freq) => {
        if (!this.ctx || !this.masterGain) return;
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.045, now + 0.9);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 3.8);
        osc.connect(g);
        g.connect(this.masterGain);
        osc.start(now);
        osc.stop(now + 4.0);
      });

      const melFreq = this.melody[this.chordIndex % this.melody.length];
      const mOsc = this.ctx.createOscillator();
      const mGain = this.ctx.createGain();
      mOsc.type = 'triangle';
      mOsc.frequency.value = melFreq;
      mGain.gain.setValueAtTime(0.0001, now + 0.6);
      mGain.gain.linearRampToValueAtTime(0.032, now + 0.85);
      mGain.gain.exponentialRampToValueAtTime(0.0005, now + 3.2);
      mOsc.connect(mGain);
      mGain.connect(this.masterGain);
      mOsc.start(now + 0.6);
      mOsc.stop(now + 3.4);

      this.chordIndex++;
    };
    playStep();
    this.musicTimer = setInterval(playStep, 4000);
  },
  play(type: 'click' | 'success' | 'error'): void {
    if (!this.enabled || this.volume <= 0) return;
    const ctx = this.ensureCtx();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    if (type === 'success') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(523.25, now);
      osc.frequency.setValueAtTime(659.25, now + 0.08);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.3);
    } else if (type === 'error') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.linearRampToValueAtTime(175, now + 0.22);
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.26);
    } else {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(680, now);
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }
};

function toggleSound(): void { SoundFX.toggle(); }
function setAudioVolume(val: string | number): void { SoundFX.setVolume(val); }

/* =====================================================================
   2. LOCAL CACHE + MEMORY FALLBACK STORAGE
   ===================================================================== */
const STORAGE_PREFIX = 'tf_xii_v2_';
const MemoryStore: Record<string, unknown> = {};

function loadStore<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + key);
    if (raw !== null) {
      return JSON.parse(raw) as T;
    }
  } catch {
    // localStorage may be unavailable in restricted contexts
  }
  if (Object.prototype.hasOwnProperty.call(MemoryStore, key)) {
    return JSON.parse(JSON.stringify(MemoryStore[key])) as T;
  }
  return JSON.parse(JSON.stringify(fallback)) as T;
}

function saveStore<T>(key: string, value: T): void {
  const cloned = JSON.parse(JSON.stringify(value));
  MemoryStore[key] = cloned;
  try {
    window.localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(cloned));
  } catch {
    // ignore quota errors
  }
}

function roomKey(base: string, roomCode: string | null): string {
  return roomCode ? `${base}__${roomCode}` : base;
}

/* =====================================================================
   3. AUTHENTICATION, ROOM ISOLATION & SHARE QUIZ LOGIC
   ===================================================================== */
const AuthState = {
  loggedIn: false,
  role: null as 'teacher' | 'student' | null,
  roomCode: null as string | null,
  teacher: null as Partial<TeacherAccount> | null,
  studentSessionResultIds: [] as number[]
};

let appIdentity: AppIdentity = JSON.parse(JSON.stringify(DEFAULT_IDENTITY));
let appObjectives: string[] = JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES));
let appProgress: Record<string, boolean> = {};
let questionBank: QuizQuestion[] = JSON.parse(JSON.stringify(DEFAULT_QUESTIONS));
let quizHistory: QuizResultRecord[] = [];
let quizSettings: QuizSettings = JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS));
let selectedEvalIndex = 0;
let selectedEvalRecordId: number | null = null;
let knownResultIds = new Set<number>();
let initialResultsLoaded = false;
let pendingUrlRoomCode: string | null = null;
let pendingUrlAutoQuiz = false;
let pendingUrlRoomSnapshot: RoomBootstrapPayload | null = null;
let urlAutoJoinStarted = false;
let currentMateriTopic = 'konsep';

interface PendingResultItem {
  roomCode: string;
  record: QuizResultRecord;
}

function enqueuePendingResult(roomCode: string, record: QuizResultRecord): void {
  const queue = loadStore<PendingResultItem[]>('PENDING_RESULTS', []);
  const filtered = queue.filter((item) => Number(item.record?.id) !== Number(record.id));
  filtered.push({ roomCode, record });
  saveStore('PENDING_RESULTS', filtered);
}

async function flushPendingResults(): Promise<void> {
  const queue = loadStore<PendingResultItem[]>('PENDING_RESULTS', []);
  if (!Array.isArray(queue) || queue.length === 0) return;
  const remaining: PendingResultItem[] = [];
  for (const item of queue) {
    if (!item?.roomCode || !item?.record) continue;
    const ok = await CloudSync.saveResult(item.roomCode, item.record);
    if (!ok) {
      remaining.push(item);
    }
  }
  saveStore('PENDING_RESULTS', remaining);
}

function sanitizeEmailKey(email: string): string {
  return String(email || '').trim().toLowerCase().replace(/[^a-z0-9]/g, '_');
}

function simplePasswordHash(pass: string): string {
  const str = String(pass || '');
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 'h_' + (h >>> 0).toString(16);
}

function generateRoomCode(email: string): string {
  const hashRaw = simplePasswordHash(email + '_' + Date.now()).slice(2).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const hashPart = (hashRaw + 'ABCD').slice(0, 4);
  const randRaw = Math.random().toString(36).slice(2).toUpperCase().replace(/[^A-Z0-9]/g, '');
  const randPart = (randRaw + 'XY').slice(0, 2);
  return `TF-${hashPart}${randPart}`;
}

function compactRoomKey(code: string): string {
  return normalizeRoomCode(code).replace(/[^A-Z0-9]/g, '');
}

function findLocalRoomByCode(rawCode: string): RoomConfig | null {
  const normalized = normalizeRoomCode(rawCode);
  if (!normalized) return null;
  const rooms = loadStore<Record<string, RoomConfig>>('ROOMS', {});
  if (rooms[normalized]) return rooms[normalized];
  const targetCompact = compactRoomKey(normalized);
  for (const [key, val] of Object.entries(rooms)) {
    if (compactRoomKey(key) === targetCompact || compactRoomKey(val?.roomCode || '') === targetCompact) {
      return val;
    }
  }
  return null;
}

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((encoded.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

const DEFAULT_QUESTION_IDS = new Set(DEFAULT_QUESTIONS.map((q) => Number(q.id)));

function buildShareSnapshotToken(): string {
  try {
    const basePayload: Record<string, unknown> = {
      r: AuthState.roomCode || '',
      g: appIdentity.guru || DEFAULT_IDENTITY.guru,
      sk: appIdentity.sekolah || DEFAULT_IDENTITY.sekolah,
      k: appIdentity.kelas || DEFAULT_IDENTITY.kelas,
      m: appIdentity.materi || DEFAULT_IDENTITY.materi,
      t: appIdentity.tahun || DEFAULT_IDENTITY.tahun,
      c: quizSettings.count || 12,
      tm: quizSettings.time || 20,
      tp: quizSettings.topic || 'all'
    };

    const customQuestions = questionBank
      .filter((q) => !DEFAULT_QUESTION_IDS.has(Number(q.id)))
      .slice(0, 5);

    if (customQuestions.length > 0) {
      const withCustom = toBase64Url(JSON.stringify({ ...basePayload, x: customQuestions }));
      if (withCustom.length <= 1600) {
        return withCustom;
      }
    }
    return toBase64Url(JSON.stringify(basePayload));
  } catch {
    return '';
  }
}

function parseShareSnapshotToken(token: string | null): RoomBootstrapPayload | null {
  if (!token) return null;
  try {
    const parsed = JSON.parse(fromBase64Url(token)) as Record<string, unknown>;
    const guru = String(parsed.g || '').trim();
    if (!guru) return null;
    const sekolah = String(parsed.sk || DEFAULT_IDENTITY.sekolah).trim();
    const identity: AppIdentity = {
      ...DEFAULT_IDENTITY,
      guru,
      sekolah,
      kelas: String(parsed.k || DEFAULT_IDENTITY.kelas),
      materi: String(parsed.m || DEFAULT_IDENTITY.materi),
      tahun: String(parsed.t || DEFAULT_IDENTITY.tahun)
    };
    const qs: QuizSettings = {
      count: Number(parsed.c) || DEFAULT_QUIZ_SETTINGS.count,
      time: Number(parsed.tm) || DEFAULT_QUIZ_SETTINGS.time,
      topic: String(parsed.tp || DEFAULT_QUIZ_SETTINGS.topic)
    };
    const extraQuestions = Array.isArray(parsed.x) ? (parsed.x as QuizQuestion[]) : [];
    return {
      teacherName: guru,
      schoolName: sekolah,
      identity,
      quizSettings: qs,
      extraQuestions
    };
  } catch {
    return null;
  }
}

function seedDefaultTeacherInMemory(): void {
  const defaultEmail = 'lachidir@smkn5konsel.sch.id';
  const emailKey = sanitizeEmailKey(defaultEmail);
  const roomCode = 'TF-SMKN5K';
  const accounts = loadStore<Record<string, TeacherAccount>>('ACCOUNTS', {});
  if (!accounts[emailKey]) {
    accounts[emailKey] = {
      email: defaultEmail,
      emailKey,
      passwordHash: simplePasswordHash('123456'),
      name: DEFAULT_IDENTITY.guru,
      school: DEFAULT_IDENTITY.sekolah,
      roomCode,
      createdAt: Date.now()
    };
    saveStore('ACCOUNTS', accounts);
  }
  const rooms = loadStore<Record<string, RoomConfig>>('ROOMS', {});
  if (!rooms[roomCode]) {
    rooms[roomCode] = {
      roomCode,
      teacherEmail: defaultEmail,
      teacherName: DEFAULT_IDENTITY.guru,
      schoolName: DEFAULT_IDENTITY.sekolah,
      identity: JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
      objectives: JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
      quizSettings: JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS)),
      updatedAt: Date.now()
    };
    saveStore('ROOMS', rooms);
  }
}

function fillDefaultTeacherAccount(): void {
  const emailEl = document.getElementById('login-email') as HTMLInputElement | null;
  const passEl = document.getElementById('login-password') as HTMLInputElement | null;
  if (emailEl) emailEl.value = 'lachidir@smkn5konsel.sch.id';
  if (passEl) passEl.value = '123456';
  SoundFX.play('click');
}

function showAuthFeedback(msg: string, type: 'error' | 'success' | 'info' = 'error'): void {
  const el = document.getElementById('auth-feedback');
  if (!el) return;
  if (!msg) {
    el.classList.add('hidden');
    return;
  }
  const styles: Record<string, string> = {
    error: 'bg-rose-50 text-rose-700 border border-rose-200',
    success: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
    info: 'bg-indigo-50 text-indigo-700 border border-indigo-200'
  };
  el.className = `p-3 rounded-xl text-xs font-semibold ${styles[type] || styles.info}`;
  el.textContent = msg;
  el.classList.remove('hidden');
}

function switchAuthTab(tab: 'login' | 'register' | 'student'): void {
  showAuthFeedback('');
  (['login', 'register', 'student'] as const).forEach((t) => {
    const btn = document.getElementById(`auth-tab-${t}`);
    const form = document.getElementById(`auth-form-${t}`);
    if (btn) {
      btn.className = t === tab
        ? 'py-2.5 rounded-xl bg-white text-primary-700 shadow-sm transition'
        : 'py-2.5 rounded-xl text-slate-600 hover:text-slate-900 transition';
    }
    if (form) form.classList.toggle('hidden', t !== tab);
  });
}

async function handleTeacherRegister(e: Event): Promise<void> {
  e.preventDefault();
  showAuthFeedback('');
  const name = (document.getElementById('reg-name') as HTMLInputElement).value.trim();
  const school = (document.getElementById('reg-school') as HTMLInputElement).value.trim();
  const email = (document.getElementById('reg-email') as HTMLInputElement).value.trim().toLowerCase();
  const pass = (document.getElementById('reg-password') as HTMLInputElement).value;
  const pass2 = (document.getElementById('reg-password-confirm') as HTMLInputElement).value;

  if (pass !== pass2) {
    showAuthFeedback('Konfirmasi kata sandi tidak cocok.');
    return;
  }

  const btn = document.getElementById('btn-register-submit') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = '⏳ Membuat ruang kelas Anda...';

  try {
    const emailKey = sanitizeEmailKey(email);
    const accounts = loadStore<Record<string, TeacherAccount>>('ACCOUNTS', {});
    let existing: TeacherAccount | null = accounts[emailKey] || null;
    const cloudAcc = await CloudSync.getTeacherAccount(emailKey);
    if (cloudAcc) existing = cloudAcc;
    if (existing) {
      showAuthFeedback('Email ini sudah terdaftar. Silakan masuk melalui tab Login Guru.');
      return;
    }

    const roomCode = generateRoomCode(email);
    const accountObj: TeacherAccount = {
      email,
      emailKey,
      passwordHash: simplePasswordHash(pass),
      name,
      school,
      roomCode,
      createdAt: Date.now()
    };

    const initIdentity: AppIdentity = { ...DEFAULT_IDENTITY, guru: name, sekolah: school };
    const initRoomObj: RoomConfig = {
      roomCode,
      teacherEmail: email,
      teacherName: name,
      schoolName: school,
      identity: initIdentity,
      objectives: [...DEFAULT_OBJECTIVES],
      quizSettings: { ...DEFAULT_QUIZ_SETTINGS },
      updatedAt: Date.now()
    };

    const seededQuestions: QuizQuestion[] = JSON.parse(JSON.stringify(DEFAULT_QUESTIONS));

    accounts[emailKey] = accountObj;
    saveStore('ACCOUNTS', accounts);
    const rooms = loadStore<Record<string, RoomConfig>>('ROOMS', {});
    rooms[roomCode] = initRoomObj;
    saveStore('ROOMS', rooms);

    saveStore(roomKey('IDENTITY', roomCode), initIdentity);
    saveStore(roomKey('OBJECTIVES', roomCode), initRoomObj.objectives);
    saveStore(roomKey('QUIZ_SETTINGS', roomCode), initRoomObj.quizSettings);
    saveStore(roomKey('QUESTIONS', roomCode), seededQuestions);
    saveStore(roomKey('HISTORY', roomCode), []);

    let syncedOk = await CloudSync.createTeacherAccount(emailKey, accountObj, initRoomObj, seededQuestions);
    if (!syncedOk) {
      const fallbackBundle = await CloudSync.syncTeacherRoom(roomCode, {
        account: accountObj,
        room: initRoomObj,
        questions: seededQuestions,
        replaceQuestions: true
      });
      syncedOk = Boolean(fallbackBundle);
    }

    SoundFX.play('success');
    await enterAppSession('teacher', roomCode, accountObj, initRoomObj, false, {
      roomCode,
      room: initRoomObj,
      questions: seededQuestions,
      results: []
    });
    showToast(
      syncedOk
        ? `Akun guru berhasil dibuat! Kode Kelas Anda: ${roomCode}`
        : `Akun guru dibuat (lokal). Kode Kelas: ${roomCode}. Pastikan koneksi online saat membagikan ke siswa.`,
      syncedOk ? 'success' : 'warning'
    );
  } catch (err) {
    showAuthFeedback('Gagal mendaftar: ' + (err instanceof Error ? err.message : 'Coba lagi.'));
  } finally {
    btn.disabled = false;
    btn.textContent = '✨ Daftar & Masuk ke Media';
  }
}

async function handleTeacherLogin(e: Event): Promise<void> {
  e.preventDefault();
  showAuthFeedback('');
  const email = (document.getElementById('login-email') as HTMLInputElement).value.trim().toLowerCase();
  const pass = (document.getElementById('login-password') as HTMLInputElement).value;
  const emailKey = sanitizeEmailKey(email);
  const passHash = simplePasswordHash(pass);

  const btn = document.getElementById('btn-login-submit') as HTMLButtonElement;
  btn.disabled = true;
  btn.textContent = '⏳ Memeriksa akun...';

  try {
    let acc: TeacherAccount | null = await CloudSync.getTeacherAccount(emailKey);
    let fromLocalOnly = false;
    if (!acc) {
      const accounts = loadStore<Record<string, TeacherAccount>>('ACCOUNTS', {});
      acc = accounts[emailKey] || null;
      if (acc) fromLocalOnly = true;
    }
    if (!acc) {
      showAuthFeedback('Akun belum terdaftar. Silakan klik tab "Daftar Guru" atau gunakan Akun Guru Bawaan.');
      return;
    }
    if (acc.passwordHash !== passHash) {
      showAuthFeedback('Kata sandi salah. Silakan periksa kembali.');
      SoundFX.play('error');
      return;
    }

    // Keep local cache updated
    const accounts = loadStore<Record<string, TeacherAccount>>('ACCOUNTS', {});
    accounts[emailKey] = acc;
    saveStore('ACCOUNTS', accounts);

    let bundle: RoomBundle | null = await CloudSync.getRoomBundle(acc.roomCode);
    let roomObj: RoomConfig | null = bundle ? bundle.room : null;

    if (!roomObj || fromLocalOnly) {
      const localRoom = findLocalRoomByCode(acc.roomCode);
      const localIdentity = loadStore<AppIdentity>(roomKey('IDENTITY', acc.roomCode), {
        ...DEFAULT_IDENTITY,
        guru: acc.name || DEFAULT_IDENTITY.guru,
        sekolah: acc.school || DEFAULT_IDENTITY.sekolah
      });
      const localObjectives = loadStore<string[]>(roomKey('OBJECTIVES', acc.roomCode), DEFAULT_OBJECTIVES);
      const localSettings = loadStore<QuizSettings>(roomKey('QUIZ_SETTINGS', acc.roomCode), DEFAULT_QUIZ_SETTINGS);
      const localQuestions = loadStore<QuizQuestion[]>(roomKey('QUESTIONS', acc.roomCode), DEFAULT_QUESTIONS);

      const syncRoomPayload: RoomConfig = roomObj || localRoom || {
        roomCode: acc.roomCode,
        teacherEmail: acc.email,
        teacherName: acc.name || localIdentity.guru,
        schoolName: acc.school || localIdentity.sekolah,
        identity: localIdentity,
        objectives: localObjectives,
        quizSettings: localSettings,
        updatedAt: Date.now()
      };

      const synced = await CloudSync.syncTeacherRoom(acc.roomCode, {
        account: acc,
        room: syncRoomPayload,
        questions: localQuestions
      });
      if (synced) {
        bundle = synced;
        roomObj = synced.room;
      } else {
        roomObj = syncRoomPayload;
      }
    }

    SoundFX.play('success');
    await enterAppSession('teacher', roomObj.roomCode || acc.roomCode, acc, roomObj, false, bundle);
    showToast(`Selamat datang, ${acc.name}!`, 'success');
  } catch (err) {
    showAuthFeedback('Gagal masuk: ' + (err instanceof Error ? err.message : 'Coba lagi.'));
  } finally {
    btn.disabled = false;
    btn.textContent = '🔐 Masuk sebagai Guru';
  }
}

async function handleStudentJoin(e: Event | null, directCode: string | null = null, autoOpenQuiz = false): Promise<void> {
  if (e) e.preventDefault();
  showAuthFeedback('');
  const inpEl = document.getElementById('student-room-code-input') as HTMLInputElement | null;
  const rawCode = directCode || inpEl?.value || '';
  const roomCode = normalizeRoomCode(rawCode);
  if (!roomCode) {
    showAuthFeedback('Masukkan Kode Kelas dari guru Anda.');
    return;
  }

  const btn = document.getElementById('btn-student-join') as HTMLButtonElement | null;
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Menghubungkan ke kelas...';
  }

  try {
    // 1. Always query authoritative server directly (case-insensitive & dash-insensitive)
    let bundle: RoomBundle | null = await CloudSync.getRoomBundle(roomCode);
    let roomObj: RoomConfig | null = bundle ? bundle.room : null;

    // 2. If server doesn't have the room yet, try safe bootstrap from shared link snapshot (&s=...)
    if (!roomObj && pendingUrlRoomSnapshot) {
      const bootstrapped = await CloudSync.bootstrapRoom(roomCode, pendingUrlRoomSnapshot);
      if (bootstrapped) {
        bundle = bootstrapped;
        roomObj = bootstrapped.room;
      } else {
        // Offline fallback directly from link snapshot
        roomObj = {
          roomCode,
          teacherEmail: '',
          teacherName: pendingUrlRoomSnapshot.teacherName,
          schoolName: pendingUrlRoomSnapshot.schoolName || DEFAULT_IDENTITY.sekolah,
          identity: pendingUrlRoomSnapshot.identity || {
            ...DEFAULT_IDENTITY,
            guru: pendingUrlRoomSnapshot.teacherName,
            sekolah: pendingUrlRoomSnapshot.schoolName || DEFAULT_IDENTITY.sekolah
          },
          objectives: JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
          quizSettings: pendingUrlRoomSnapshot.quizSettings || { ...DEFAULT_QUIZ_SETTINGS },
          updatedAt: Date.now()
        };
        const baseQs: QuizQuestion[] = JSON.parse(JSON.stringify(DEFAULT_QUESTIONS));
        const extras = Array.isArray(pendingUrlRoomSnapshot.extraQuestions)
          ? pendingUrlRoomSnapshot.extraQuestions
          : [];
        bundle = {
          roomCode,
          room: roomObj,
          questions: [...extras, ...baseQs],
          results: []
        };
      }
    }

    // 3. Fallback to local browser storage (same-device offline mode)
    if (!roomObj) {
      roomObj = findLocalRoomByCode(roomCode);
    }

    if (!roomObj) {
      showAuthFeedback(
        `Kode Kelas "${roomCode}" tidak ditemukan. Pastikan kode dari guru sudah benar dan guru telah membuka link aplikasi yang sama.`
      );
      return;
    }

    const canonicalCode = roomObj.roomCode || roomCode;
    // Cache room locally for smoother reloads
    const rooms = loadStore<Record<string, RoomConfig>>('ROOMS', {});
    rooms[canonicalCode] = roomObj;
    saveStore('ROOMS', rooms);

    SoundFX.play('success');
    await enterAppSession(
      'student',
      canonicalCode,
      { name: roomObj.teacherName, school: roomObj.schoolName },
      roomObj,
      autoOpenQuiz,
      bundle
    );
    showToast(`Terhubung ke kelas ${roomObj.teacherName || canonicalCode}!`, 'success');
  } catch (err) {
    showAuthFeedback('Gagal membuka kelas: ' + (err instanceof Error ? err.message : 'Coba lagi.'));
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🎓 Masuk & Buka Kuis Guru';
    }
  }
}

async function enterAppSession(
  role: 'teacher' | 'student',
  roomCode: string,
  teacherObj: Partial<TeacherAccount> | null,
  roomObj: RoomConfig | null,
  autoOpenQuiz = false,
  preloadedBundle: RoomBundle | null = null
): Promise<void> {
  AuthState.loggedIn = true;
  AuthState.role = role;
  AuthState.roomCode = roomCode;
  AuthState.teacher = teacherObj || {};

  // Restore student's own session result IDs if same room
  try {
    const savedIds = sessionStorage.getItem(`tf_student_ids_${roomCode}`);
    AuthState.studentSessionResultIds = savedIds ? JSON.parse(savedIds) : [];
  } catch {
    AuthState.studentSessionResultIds = [];
  }

  document.body.classList.toggle('student-mode', role === 'student');

  const fallbackIdentity: AppIdentity = (roomObj && roomObj.identity)
    ? roomObj.identity
    : {
        ...DEFAULT_IDENTITY,
        guru: (teacherObj && teacherObj.name) || DEFAULT_IDENTITY.guru,
        sekolah: (teacherObj && teacherObj.school) || DEFAULT_IDENTITY.sekolah
      };

  appIdentity = (roomObj && roomObj.identity)
    ? JSON.parse(JSON.stringify(roomObj.identity))
    : loadStore(roomKey('IDENTITY', roomCode), fallbackIdentity);

  appObjectives = (roomObj && Array.isArray(roomObj.objectives))
    ? JSON.parse(JSON.stringify(roomObj.objectives))
    : loadStore(roomKey('OBJECTIVES', roomCode), DEFAULT_OBJECTIVES);

  quizSettings = (roomObj && roomObj.quizSettings)
    ? { ...DEFAULT_QUIZ_SETTINGS, ...roomObj.quizSettings }
    : loadStore(roomKey('QUIZ_SETTINGS', roomCode), DEFAULT_QUIZ_SETTINGS);

  appProgress = loadStore(roomKey('PROGRESS', roomCode), {});
  questionBank = loadStore(roomKey('QUESTIONS', roomCode), DEFAULT_QUESTIONS);
  quizHistory = loadStore(roomKey('HISTORY', roomCode), []);
  selectedEvalIndex = 0;
  selectedEvalRecordId = null;
  knownResultIds = new Set<number>();
  initialResultsLoaded = false;

  // Flush any previously queued student submissions first
  flushPendingResults().catch(() => {});

  // Apply authoritative bundle from server (use preloaded bundle if available to avoid extra requests)
  const bundle = preloadedBundle || (await CloudSync.getRoomBundle(roomCode));
  if (bundle) {
    if (Array.isArray(bundle.questions) && bundle.questions.length > 0) {
      questionBank = bundle.questions;
      saveStore(roomKey('QUESTIONS', roomCode), questionBank);
    }
    if (Array.isArray(bundle.results)) {
      quizHistory = bundle.results;
      saveStore(roomKey('HISTORY', roomCode), quizHistory);
    }
  } else if (role === 'teacher') {
    // Self-heal teacher's room onto server in background if server was freshly restarted
    ensureTeacherRoomSynced().catch(() => {});
  }

  quizHistory.forEach((r) => knownResultIds.add(Number(r.id)));
  initialResultsLoaded = true;

  const badge = document.getElementById('header-account-badge');
  if (badge) {
    badge.classList.remove('hidden');
    badge.classList.add('flex');
  }
  const iconEl = document.getElementById('header-account-icon');
  const nameEl = document.getElementById('header-account-name');
  const pillEl = document.getElementById('header-room-pill');
  if (iconEl) iconEl.textContent = role === 'teacher' ? '👨‍🏫' : '🎓';
  if (nameEl) {
    nameEl.textContent = role === 'teacher'
      ? (appIdentity.guru || 'Guru')
      : `Siswa (${appIdentity.guru || 'Kelas'})`;
  }
  if (pillEl) pillEl.textContent = roomCode;

  const sBanner = document.getElementById('student-room-banner');
  if (sBanner) {
    if (role === 'student') {
      sBanner.classList.remove('hidden');
      const tInfo = document.getElementById('student-room-teacher-info');
      const codeBadge = document.getElementById('student-room-code-badge');
      if (tInfo) tInfo.textContent = `${appIdentity.guru} — ${appIdentity.sekolah}`;
      if (codeBadge) codeBadge.textContent = roomCode;
    } else {
      sBanner.classList.add('hidden');
    }
  }

  applyQuizSettingsToStartForm();
  CloudSync.subscribeRoom(roomCode);

  document.getElementById('auth-gate-screen')?.classList.add('hidden');
  renderIdentity();
  renderObjectives();
  updateProgressUI();
  updateQuizBankCountHint();
  resetQuizToStart();
  switchQuizMode('student');
  renderEvaluationPage();
  navigateTo(autoOpenQuiz || role === 'student' ? 'kuis' : 'beranda');
}

function applyQuizSettingsToStartForm(): void {
  const cInp = document.getElementById('quiz-count-input') as HTMLInputElement | null;
  const tInp = document.getElementById('quiz-time-input') as HTMLInputElement | null;
  const fInp = document.getElementById('quiz-topic-filter') as HTMLSelectElement | null;
  if (cInp) {
    cInp.max = String(Math.max(1, questionBank.length));
    cInp.value = String(Math.min(quizSettings.count || 12, Math.max(1, questionBank.length)));
  }
  if (tInp) tInp.value = String(quizSettings.time || 20);
  if (fInp) fInp.value = quizSettings.topic || 'all';
}

function confirmLogout(): void {
  openCustomModal(
    'Keluar dari Sesi Saat Ini?',
    AuthState.role === 'teacher'
      ? 'Anda akan keluar dari akun guru dan kembali ke halaman Login.'
      : 'Anda akan keluar dari ruang kelas ini dan kembali ke halaman masuk.',
    logoutAccount
  );
}

function logoutAccount(): void {
  if (QuizState.timerId) {
    clearInterval(QuizState.timerId);
    QuizState.timerId = null;
  }
  QuizState.active = false;
  if (window.CloudSync) window.CloudSync.unsubscribeRoom();
  AuthState.loggedIn = false;
  AuthState.role = null;
  AuthState.roomCode = null;
  AuthState.teacher = null;
  AuthState.studentSessionResultIds = [];
  document.body.classList.remove('student-mode');
  const badge = document.getElementById('header-account-badge');
  if (badge) {
    badge.classList.add('hidden');
    badge.classList.remove('flex');
  }
  document.getElementById('auth-gate-screen')?.classList.remove('hidden');
  switchAuthTab('login');
  showToast('Anda telah keluar dari sesi.');
}

function getShareQuizURL(): string {
  const base = window.location.href.split('?')[0].split('#')[0];
  const token = buildShareSnapshotToken();
  const baseQuery = `${base}?kelas=${encodeURIComponent(AuthState.roomCode || '')}&mulai=kuis`;
  return token ? `${baseQuery}&s=${encodeURIComponent(token)}` : baseQuery;
}

async function ensureTeacherRoomSynced(replaceQuestions = false): Promise<boolean> {
  if (AuthState.role !== 'teacher' || !AuthState.roomCode) return false;
  const roomPayload: RoomConfig = {
    roomCode: AuthState.roomCode,
    teacherEmail: AuthState.teacher?.email || '',
    teacherName: appIdentity.guru,
    schoolName: appIdentity.sekolah,
    identity: appIdentity,
    objectives: appObjectives,
    quizSettings,
    updatedAt: Date.now()
  };
  const rooms = loadStore<Record<string, RoomConfig>>('ROOMS', {});
  rooms[AuthState.roomCode] = roomPayload;
  saveStore('ROOMS', rooms);

  const synced = await CloudSync.syncTeacherRoom(AuthState.roomCode, {
    account: AuthState.teacher,
    room: roomPayload,
    questions: questionBank,
    replaceQuestions
  });
  return Boolean(synced);
}

function openShareQuizModal(): void {
  if (AuthState.role !== 'teacher' || !AuthState.roomCode) {
    showToast('Fitur berbagi hanya tersedia untuk akun guru yang login.', 'warning');
    return;
  }
  SoundFX.play('click');
  // Ensure room, settings, and question bank are live on server before sharing
  ensureTeacherRoomSynced().catch(() => {});

  const bankEl = document.getElementById('share-bank-count');
  const countEl = document.getElementById('share-q-count') as HTMLInputElement | null;
  const timeEl = document.getElementById('share-q-time') as HTMLInputElement | null;
  const topicEl = document.getElementById('share-q-topic') as HTMLSelectElement | null;
  const codeEl = document.getElementById('share-room-code-display');
  const linkEl = document.getElementById('share-quiz-link-input') as HTMLInputElement | null;

  if (bankEl) bankEl.textContent = String(questionBank.length);
  if (countEl) {
    countEl.value = String(quizSettings.count || 12);
    countEl.max = String(Math.max(5, questionBank.length));
  }
  if (timeEl) timeEl.value = String(quizSettings.time || 20);
  if (topicEl) topicEl.value = quizSettings.topic || 'all';
  if (codeEl) codeEl.textContent = AuthState.roomCode;
  if (linkEl) linkEl.value = getShareQuizURL();
  document.getElementById('share-quiz-modal')?.classList.remove('hidden');
}

function closeShareQuizModal(): void {
  document.getElementById('share-quiz-modal')?.classList.add('hidden');
}

function saveShareQuizSettings(e: Event): void {
  e.preventDefault();
  if (AuthState.role !== 'teacher' || !AuthState.roomCode) return;
  quizSettings = {
    count: parseInt((document.getElementById('share-q-count') as HTMLInputElement).value, 10) || 12,
    time: parseInt((document.getElementById('share-q-time') as HTMLInputElement).value, 10) || 20,
    topic: (document.getElementById('share-q-topic') as HTMLSelectElement).value || 'all'
  };
  saveStore(roomKey('QUIZ_SETTINGS', AuthState.roomCode), quizSettings);
  syncCurrentRoomConfig();
  ensureTeacherRoomSynced().catch(() => {});
  const linkEl = document.getElementById('share-quiz-link-input') as HTMLInputElement | null;
  if (linkEl) linkEl.value = getShareQuizURL();
  applyQuizSettingsToStartForm();
  SoundFX.play('success');
  showToast('Pengaturan kuis untuk siswa berhasil disimpan!', 'success');
}

function copyRoomCode(): void {
  if (!AuthState.roomCode) return;
  ensureTeacherRoomSynced().catch(() => {});
  copyTextToClipboard(AuthState.roomCode);
  SoundFX.play('success');
  showToast(`Kode Kelas ${AuthState.roomCode} disalin!`, 'success');
}

function copyShareLink(): void {
  ensureTeacherRoomSynced().catch(() => {});
  copyTextToClipboard(getShareQuizURL());
  SoundFX.play('success');
  showToast('Link kuis berhasil disalin!', 'success');
}

function shareToWhatsApp(): void {
  ensureTeacherRoomSynced().catch(() => {});
  const link = getShareQuizURL();
  const msg = [
    `Halo siswa-siswi *${appIdentity.sekolah}*!`,
    `Silakan kerjakan *Kuis Interaktif Matematika Kelas ${appIdentity.kelas} — ${appIdentity.materi}* dari *${appIdentity.guru}*.`,
    ``,
    `🔗 Link Kuis: ${link}`,
    `🔑 Kode Kelas: *${AuthState.roomCode}*`,
    `📝 Jumlah Soal: ${quizSettings.count} soal | ⏱️ Waktu: ${quizSettings.time} menit`,
    ``,
    `Jika link membuka halaman masuk, pilih tab *Siswa* lalu masukkan Kode Kelas di atas. Selamat mengerjakan!`
  ].join('\n');
  copyTextToClipboard(msg);
  const a = document.createElement('a');
  a.href = `https://wa.me/?text=${encodeURIComponent(msg)}`;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  showToast('Pesan WhatsApp dibuka & juga disalin ke clipboard!', 'success');
}

function syncCurrentRoomConfig(): void {
  if (AuthState.role !== 'teacher' || !AuthState.roomCode) return;
  const roomPayload: RoomConfig = {
    roomCode: AuthState.roomCode,
    teacherEmail: AuthState.teacher?.email || '',
    teacherName: appIdentity.guru,
    schoolName: appIdentity.sekolah,
    identity: appIdentity,
    objectives: appObjectives,
    quizSettings,
    updatedAt: Date.now()
  };
  const rooms = loadStore<Record<string, RoomConfig>>('ROOMS', {});
  rooms[AuthState.roomCode] = roomPayload;
  saveStore('ROOMS', rooms);
  CloudSync.saveRoomConfig(AuthState.roomCode, roomPayload).catch(() => {});
}

/* =====================================================================
   4. NAVIGATION, IDENTITY, OBJECTIVES & TOOLBAR UTILITIES
   ===================================================================== */
const PAGE_TITLES: Record<string, string> = {
  beranda: 'Beranda',
  petunjuk: 'Petunjuk Penggunaan',
  tujuan: 'Tujuan Pembelajaran',
  'peta-konsep': 'Peta Konsep',
  materi: 'Materi Pembelajaran',
  simulasi: 'Laboratorium Simulasi Transformasi',
  'contoh-soal': 'Contoh Soal & Pembahasan',
  kuis: 'Kuis Interaktif & Bank Soal',
  evaluasi: 'Evaluasi Hasil Belajar',
  profil: 'Profil Pengembang'
};

function toggleSidebar(open: boolean): void {
  const sb = document.getElementById('sidebar-nav');
  const ov = document.getElementById('mobile-drawer-overlay');
  if (!sb || !ov) return;
  if (open) {
    sb.classList.remove('-translate-x-full');
    ov.classList.remove('hidden');
  } else {
    sb.classList.add('-translate-x-full');
    ov.classList.add('hidden');
  }
}

function navigateTo(pageId: string): void {
  SoundFX.play('click');
  document.querySelectorAll('.page-section').forEach((s) => s.classList.remove('active'));
  const target = document.getElementById(`page-${pageId}`);
  if (target) target.classList.add('active');

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    const active = btn.getAttribute('data-nav') === pageId;
    btn.className = active
      ? 'nav-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition bg-primary-600 text-white shadow-sm'
      : 'nav-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition text-slate-700 hover:bg-slate-100';
  });

  const titleEl = document.getElementById('header-page-title');
  if (titleEl) titleEl.textContent = PAGE_TITLES[pageId] || 'Transformasi Fungsi';
  toggleSidebar(false);

  if (pageId === 'simulasi') {
    setTimeout(() => {
      resizeSimCanvas();
      drawSimulation();
    }, 40);
  } else if (pageId === 'evaluasi') {
    renderEvaluationPage();
    refreshEvaluationData(false).catch(() => {});
  } else if (pageId === 'materi') {
    renderMateri(currentMateriTopic || 'konsep');
  } else if (pageId === 'contoh-soal') {
    renderExamples();
  }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function togglePresentationMode(): void {
  document.body.classList.toggle('presentation-mode');
  const on = document.body.classList.contains('presentation-mode');
  const lbl = document.getElementById('label-presentation-mode');
  if (lbl) lbl.textContent = on ? 'Belajar Mandiri' : 'Presentasi';
  SoundFX.play('click');
  showToast(on ? 'Mode Presentasi Guru aktif (sidebar disembunyikan)' : 'Mode Belajar Mandiri aktif');
  if (document.getElementById('page-simulasi')?.classList.contains('active')) {
    setTimeout(() => {
      resizeSimCanvas();
      drawSimulation();
    }, 80);
  }
}

function toggleFormulas(): void {
  document.body.classList.toggle('hide-formulas');
  const hidden = document.body.classList.contains('hide-formulas');
  const lbl = document.getElementById('label-toggle-formulas');
  if (lbl) lbl.textContent = hidden ? 'Tampilkan Rumus' : 'Sembunyikan Rumus';
  SoundFX.play('click');
  showToast(hidden ? 'Rumus disamarkan — arahkan kursor untuk mengintip' : 'Semua rumus ditampilkan');
}

function toggleFullscreen(): void {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() =>
      showToast('Browser tidak mendukung layar penuh di jendela ini', 'warning')
    );
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function renderIdentity(): void {
  const setText = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };
  setText('view-mapel', appIdentity.mapel);
  setText('view-jenjang-kelas', `${appIdentity.jenjang} — Kelas ${appIdentity.kelas}`);
  setText('view-materi', appIdentity.materi);
  setText('view-tahun', appIdentity.tahun);
  setText('view-sekolah', appIdentity.sekolah);
  setText('view-guru', appIdentity.guru);
  setText('header-school-subtitle', `${appIdentity.sekolah} • ${appIdentity.guru}`);
  setText('hero-badge-kelas', `${appIdentity.mapel} Kelas ${appIdentity.kelas}`);
  setText('profil-guru-name', appIdentity.guru);
  setText('profil-school-name', appIdentity.sekolah);
  setText('eval-school-header', `${appIdentity.sekolah} • Guru: ${appIdentity.guru}`);
}

function toggleIdentityEdit(force?: boolean): void {
  if (AuthState.role !== 'teacher') return;
  const form = document.getElementById('identity-form');
  if (!form) return;
  const show = typeof force === 'boolean' ? force : form.classList.contains('hidden');
  if (show) {
    (document.getElementById('id-mapel') as HTMLInputElement).value = appIdentity.mapel;
    (document.getElementById('id-jenjang') as HTMLInputElement).value = appIdentity.jenjang;
    (document.getElementById('id-kelas') as HTMLInputElement).value = appIdentity.kelas;
    (document.getElementById('id-materi') as HTMLInputElement).value = appIdentity.materi;
    (document.getElementById('id-sekolah') as HTMLInputElement).value = appIdentity.sekolah;
    (document.getElementById('id-guru') as HTMLInputElement).value = appIdentity.guru;
    (document.getElementById('id-tahun') as HTMLInputElement).value = appIdentity.tahun;
  }
  form.classList.toggle('hidden', !show);
}

function saveIdentity(e: Event): void {
  e.preventDefault();
  if (AuthState.role !== 'teacher') return;
  appIdentity = {
    mapel: (document.getElementById('id-mapel') as HTMLInputElement).value.trim(),
    jenjang: (document.getElementById('id-jenjang') as HTMLInputElement).value.trim(),
    kelas: (document.getElementById('id-kelas') as HTMLInputElement).value.trim(),
    materi: (document.getElementById('id-materi') as HTMLInputElement).value.trim(),
    sekolah: (document.getElementById('id-sekolah') as HTMLInputElement).value.trim(),
    guru: (document.getElementById('id-guru') as HTMLInputElement).value.trim(),
    tahun: (document.getElementById('id-tahun') as HTMLInputElement).value.trim()
  };
  saveStore(roomKey('IDENTITY', AuthState.roomCode), appIdentity);
  const accName = document.getElementById('header-account-name');
  if (accName) accName.textContent = appIdentity.guru;
  syncCurrentRoomConfig();
  renderIdentity();
  toggleIdentityEdit(false);
  SoundFX.play('success');
  showToast('Identitas media berhasil disimpan!', 'success');
}

function renderObjectives(): void {
  const list = document.getElementById('objectives-list');
  if (!list) return;
  list.innerHTML = appObjectives
    .map(
      (obj, i) => `
      <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex items-start justify-between gap-3">
        <div class="flex items-start gap-3 flex-1">
          <span class="w-7 h-7 rounded-lg bg-primary-600 text-white text-xs font-extrabold flex items-center justify-center shrink-0 mt-0.5">${i + 1}</span>
          <p id="obj-text-${i}" class="text-sm text-slate-800 leading-relaxed flex-1">${escapeHTML(obj)}</p>
          <input id="obj-edit-${i}" type="text" value="${escapeHTML(obj)}" class="hidden flex-1 px-3 py-1.5 rounded-lg border border-primary-400 text-sm bg-white">
        </div>
        <div class="teacher-only flex items-center gap-1 shrink-0">
          <button id="obj-btn-edit-${i}" onclick="startEditObjective(${i})" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-primary-50 text-xs font-bold text-slate-600">✏️</button>
          <button id="obj-btn-save-${i}" onclick="saveEditObjective(${i})" class="hidden px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold">💾</button>
          <button onclick="deleteObjective(${i})" class="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-xs font-bold text-rose-600">🗑️</button>
        </div>
      </div>
    `
    )
    .join('');
}

function toggleAddObjectiveForm(force?: boolean): void {
  if (AuthState.role !== 'teacher') return;
  const form = document.getElementById('add-objective-form');
  if (!form) return;
  if (typeof force === 'boolean') form.classList.toggle('hidden', !force);
  else form.classList.toggle('hidden');
}

function addObjective(e: Event): void {
  e.preventDefault();
  if (AuthState.role !== 'teacher') return;
  const inp = document.getElementById('new-objective-input') as HTMLInputElement;
  const val = inp.value.trim();
  if (!val) return;
  appObjectives.push(val);
  saveStore(roomKey('OBJECTIVES', AuthState.roomCode), appObjectives);
  syncCurrentRoomConfig();
  inp.value = '';
  toggleAddObjectiveForm(false);
  renderObjectives();
  SoundFX.play('success');
  showToast('Tujuan pembelajaran ditambahkan', 'success');
}

function startEditObjective(i: number): void {
  document.getElementById(`obj-text-${i}`)?.classList.add('hidden');
  document.getElementById(`obj-edit-${i}`)?.classList.remove('hidden');
  document.getElementById(`obj-btn-edit-${i}`)?.classList.add('hidden');
  document.getElementById(`obj-btn-save-${i}`)?.classList.remove('hidden');
}

function saveEditObjective(i: number): void {
  if (AuthState.role !== 'teacher') return;
  const inp = document.getElementById(`obj-edit-${i}`) as HTMLInputElement | null;
  const val = inp?.value.trim() || '';
  if (!val) return;
  appObjectives[i] = val;
  saveStore(roomKey('OBJECTIVES', AuthState.roomCode), appObjectives);
  syncCurrentRoomConfig();
  renderObjectives();
  SoundFX.play('success');
  showToast('Tujuan pembelajaran diperbarui', 'success');
}

function deleteObjective(i: number): void {
  if (AuthState.role !== 'teacher') return;
  openCustomModal('Hapus Tujuan Pembelajaran?', 'Tujuan pembelajaran ini akan dihapus dari daftar.', () => {
    appObjectives.splice(i, 1);
    saveStore(roomKey('OBJECTIVES', AuthState.roomCode), appObjectives);
    syncCurrentRoomConfig();
    renderObjectives();
    showToast('Tujuan pembelajaran dihapus');
  });
}

function resetObjectives(): void {
  if (AuthState.role !== 'teacher') return;
  openCustomModal('Reset Tujuan Pembelajaran?', 'Daftar akan dikembalikan ke 9 tujuan pembelajaran awal.', () => {
    appObjectives = [...DEFAULT_OBJECTIVES];
    saveStore(roomKey('OBJECTIVES', AuthState.roomCode), appObjectives);
    syncCurrentRoomConfig();
    renderObjectives();
    showToast('Tujuan pembelajaran dikembalikan ke awal');
  });
}

function updateProgressUI(): void {
  const topics = ['konsep', 'translasi', 'refleksi', 'dilatasi', 'rotasi', 'kombinasi'];
  const done = topics.filter((t) => appProgress[t]).length;
  const pct = Math.round((done / topics.length) * 100);
  const txtEl = document.getElementById('sidebar-progress-text');
  const barEl = document.getElementById('sidebar-progress-bar');
  const homeMat = document.getElementById('home-stat-materi');
  const homeScore = document.getElementById('home-stat-score');
  const homeBank = document.getElementById('home-stat-bank');
  if (txtEl) txtEl.textContent = `${done}/${topics.length}`;
  if (barEl) barEl.style.width = `${pct}%`;
  if (homeMat) homeMat.textContent = `${done} / ${topics.length}`;
  const visibleHist = getVisibleQuizHistory();
  if (homeScore) homeScore.textContent = visibleHist.length > 0 ? String(visibleHist[0].score) : '-';
  if (homeBank) homeBank.textContent = `${questionBank.length} Soal Variatif`;
}

/* Simple Safe Calculator */
let calcExpr = '';

function toggleCalculator(force?: boolean): void {
  const el = document.getElementById('calc-modal');
  if (!el) return;
  if (typeof force === 'boolean') el.classList.toggle('hidden', !force);
  else el.classList.toggle('hidden');
  SoundFX.play('click');
}

function calcAppend(ch: string): void {
  calcExpr += ch;
  const disp = document.getElementById('calc-display') as HTMLInputElement | null;
  if (disp) disp.value = calcExpr;
}

function calcClear(): void {
  calcExpr = '';
  const disp = document.getElementById('calc-display') as HTMLInputElement | null;
  if (disp) disp.value = '0';
}

function calcBackspace(): void {
  calcExpr = calcExpr.slice(0, -1);
  const disp = document.getElementById('calc-display') as HTMLInputElement | null;
  if (disp) disp.value = calcExpr || '0';
}

function calcFunc(fn: 'sin' | 'cos' | 'sqrt'): void {
  const disp = document.getElementById('calc-display') as HTMLInputElement | null;
  const cur = parseFloat(disp?.value || '0') || 0;
  let res = 0;
  if (fn === 'sin') res = Math.sin((cur * Math.PI) / 180);
  else if (fn === 'cos') res = Math.cos((cur * Math.PI) / 180);
  else if (fn === 'sqrt') res = cur >= 0 ? Math.sqrt(cur) : NaN;
  const out = isNaN(res) ? 'Error' : String(Number(res.toFixed(6)));
  calcExpr = out === 'Error' ? '' : out;
  if (disp) disp.value = out;
}

function calcEqual(): void {
  if (!calcExpr) return;
  const disp = document.getElementById('calc-display') as HTMLInputElement | null;
  try {
    if (!/^[0-9+\-*/().\s]+$/.test(calcExpr)) throw new Error('Invalid');
    const val = Function('"use strict"; return (' + calcExpr + ')')() as number;
    const out = Number.isFinite(val) ? String(Number(val.toFixed(6))) : 'Error';
    calcExpr = out === 'Error' ? '' : out;
    if (disp) disp.value = out;
  } catch {
    calcExpr = '';
    if (disp) disp.value = 'Error';
  }
}

/* =====================================================================
   5. MATERI PEMBELAJARAN
   ===================================================================== */
const MATERI_ORDER = ['konsep', 'translasi', 'refleksi', 'dilatasi', 'rotasi', 'kombinasi'];

function openMateriTopic(topic: string): void {
  navigateTo('materi');
  renderMateri(topic);
}

function toggleMateriDone(topic: string): void {
  appProgress[topic] = !appProgress[topic];
  saveStore(roomKey('PROGRESS', AuthState.roomCode), appProgress);
  updateProgressUI();
  renderMateri(topic);
  SoundFX.play(appProgress[topic] ? 'success' : 'click');
  showToast(appProgress[topic] ? 'Materi ditandai selesai dipelajari!' : 'Status selesai dibatalkan', appProgress[topic] ? 'success' : 'info');
}

function renderMateri(topic: string): void {
  const key = MATERI_DATA[topic] ? topic : 'konsep';
  currentMateriTopic = key;
  const data = MATERI_DATA[key];
  const isDone = !!appProgress[key];

  // Update active tab styling
  MATERI_ORDER.forEach((t) => {
    const tabBtn = document.getElementById(`mtab-${t}`);
    if (!tabBtn) return;
    const active = t === key;
    const doneMark = appProgress[t] ? ' ✅' : '';
    const baseText = tabBtn.textContent?.replace(/\s*✅$/, '') || t;
    tabBtn.textContent = baseText + doneMark;
    tabBtn.className = active
      ? 'materi-tab px-3.5 py-2 rounded-xl text-xs font-bold transition bg-primary-600 text-white shadow-sm'
      : 'materi-tab px-3.5 py-2 rounded-xl text-xs font-bold transition bg-slate-100 text-slate-700 hover:bg-slate-200';
  });

  const idx = MATERI_ORDER.indexOf(key);
  const prevTopic = idx > 0 ? MATERI_ORDER[idx - 1] : null;
  const nextTopic = idx < MATERI_ORDER.length - 1 ? MATERI_ORDER[idx + 1] : null;

  const container = document.getElementById('materi-content-container');
  if (!container) return;

  container.innerHTML = `
    <div class="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-5">
      <div class="space-y-1.5">
        <span class="inline-block px-2.5 py-0.5 rounded-full bg-primary-100 text-primary-800 text-[11px] font-bold">${escapeHTML(data.badge)}</span>
        <h2 class="text-2xl font-extrabold text-slate-900">${escapeHTML(data.title)}</h2>
        <p class="text-sm text-slate-600 leading-relaxed max-w-3xl">${escapeHTML(data.summary)}</p>
      </div>
      <div class="flex flex-wrap gap-2 shrink-0">
        <button onclick="setSimMode('${escapeHTML(data.simMode)}'); navigateTo('simulasi');" class="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 text-xs font-extrabold shadow-xs transition">
          📈 Coba di Simulasi
        </button>
        <button onclick="toggleMateriDone('${key}')" class="px-4 py-2 rounded-xl text-xs font-bold border transition ${
          isDone
            ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700'
            : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-300'
        }">
          ${isDone ? '✅ Sudah Dipahami' : '☑️ Tandai Selesai'}
        </button>
      </div>
    </div>

    <div class="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div class="lg:col-span-7 space-y-4">
        ${data.sections
          .map(
            (sec) => `
          <div class="p-5 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
            <h3 class="font-extrabold text-slate-800 text-sm sm:text-base">${escapeHTML(sec.heading)}</h3>
            <p class="text-xs sm:text-sm text-slate-700 leading-relaxed">${escapeHTML(sec.body)}</p>
          </div>
        `
          )
          .join('')}

        <div class="p-5 rounded-2xl bg-indigo-50/80 border border-indigo-200 space-y-2.5">
          <h3 class="font-extrabold text-indigo-900 text-sm flex items-center gap-2"><span>📐</span> Ringkasan Rumus Kunci</h3>
          <div class="formula-box space-y-1.5">
            ${data.formulas
              .map(
                (f) => `<div class="px-3.5 py-2 rounded-xl bg-white border border-indigo-100 font-mono text-xs text-indigo-950 font-semibold">${escapeHTML(f)}</div>`
              )
              .join('')}
          </div>
        </div>
      </div>

      <div class="lg:col-span-5 space-y-4">
        <div class="p-5 rounded-2xl bg-white border border-slate-200 shadow-xs text-center space-y-2">
          <div class="text-xs font-extrabold text-slate-600 uppercase tracking-wide">Ilustrasi Grafik Kartesius</div>
          <div class="flex justify-center">${buildMiniGraphSVG(data.graph.orig, data.graph.trans, data.graph.caption)}</div>
        </div>

        <div class="p-5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-3">
          <div class="text-xs font-extrabold text-emerald-800 uppercase tracking-wide">💡 Contoh Penerapan Cepat</div>
          <p class="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">${escapeHTML(data.example.q)}</p>
          <div class="space-y-1.5 pt-1 border-t border-emerald-200/70 text-xs text-slate-700 leading-relaxed">
            ${data.example.steps.map((st) => `<p>${escapeHTML(st)}</p>`).join('')}
          </div>
        </div>
      </div>
    </div>

    <div class="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
      ${
        prevTopic
          ? `<button onclick="renderMateri('${prevTopic}')" class="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold">← Materi Sebelumnya</button>`
          : '<div></div>'
      }
      ${
        nextTopic
          ? `<button onclick="renderMateri('${nextTopic}')" class="px-5 py-2 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold">Materi Berikutnya →</button>`
          : `<button onclick="navigateTo('simulasi')" class="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold">Lanjut ke Laboratorium Simulasi →</button>`
      }
    </div>
  `;
}

/* =====================================================================
   6. CONTOH SOAL & PEMBAHASAN BERTAHAP
   ===================================================================== */
function renderExamples(): void {
  const list = document.getElementById('examples-list');
  if (!list) return;
  const topicFilter = (document.getElementById('example-filter-topic') as HTMLSelectElement | null)?.value || 'all';
  const diffFilter = (document.getElementById('example-filter-diff') as HTMLSelectElement | null)?.value || 'all';

  const filtered = EXAMPLES_DATA.filter((ex) => {
    const okTopic = topicFilter === 'all' || ex.topic === topicFilter;
    const okDiff = diffFilter === 'all' || ex.difficulty === diffFilter;
    return okTopic && okDiff;
  });

  if (filtered.length === 0) {
    list.innerHTML = `<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-sm text-slate-500">Tidak ada contoh soal yang sesuai dengan filter.</div>`;
    return;
  }

  const diffColors: Record<string, string> = {
    Mudah: 'bg-emerald-100 text-emerald-800',
    Sedang: 'bg-amber-100 text-amber-800',
    Menantang: 'bg-rose-100 text-rose-800'
  };

  list.innerHTML = filtered
    .map(
      (ex) => `
      <div class="bg-white rounded-3xl border border-slate-200 p-5 sm:p-6 shadow-sm space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2.5 py-1 rounded-lg bg-primary-600 text-white text-xs font-extrabold">Contoh #${ex.id}</span>
            <span class="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">${escapeHTML(ex.topic)}</span>
            <span class="px-2.5 py-1 rounded-lg text-xs font-bold ${diffColors[ex.difficulty] || 'bg-slate-100 text-slate-700'}">${escapeHTML(ex.difficulty)}</span>
          </div>
          <div class="flex items-center gap-2">
            ${
              ex.simPreset
                ? `<button onclick="openExampleInSim(${ex.id})" class="px-3 py-1.5 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-900 text-xs font-bold transition">📈 Visualisasikan</button>`
                : ''
            }
            <button onclick="toggleExampleSolution(${ex.id})" id="ex-toggle-btn-${ex.id}" class="px-3.5 py-1.5 rounded-xl bg-primary-50 hover:bg-primary-100 text-primary-700 text-xs font-bold transition">👁️ Buka Pembahasan</button>
          </div>
        </div>

        <div>
          <h3 class="font-extrabold text-slate-800 text-sm sm:text-base">${escapeHTML(ex.title)}</h3>
          <p class="text-xs sm:text-sm text-slate-700 mt-1.5 leading-relaxed">${escapeHTML(ex.question)}</p>
        </div>

        <div id="ex-solution-${ex.id}" class="hidden pt-4 border-t border-slate-200 space-y-4">
          <div class="grid grid-cols-1 ${ex.graph ? 'lg:grid-cols-12' : ''} gap-4 items-start">
            <div class="${ex.graph ? 'lg:col-span-7' : ''} space-y-3">
              <div class="formula-box p-3 rounded-xl bg-indigo-50 border border-indigo-100 font-mono text-xs text-indigo-900 font-bold">
                📐 Rumus: ${escapeHTML(ex.formula)}
              </div>
              <div class="space-y-1.5 text-xs sm:text-sm text-slate-700 leading-relaxed">
                ${ex.steps
                  .map(
                    (st, idx) => `<div class="flex items-start gap-2"><span class="w-5 h-5 rounded-md bg-slate-200 text-slate-700 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">${idx + 1}</span><span>${escapeHTML(st)}</span></div>`
                  )
                  .join('')}
              </div>
              <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-extrabold text-emerald-900">
                ✅ Jawaban Akhir: ${escapeHTML(ex.finalAnswer)}
              </div>
            </div>
            ${
              ex.graph
                ? `<div class="lg:col-span-5 flex justify-center">${buildMiniGraphSVG(ex.graph.orig, ex.graph.trans, ex.graph.caption)}</div>`
                : ''
            }
          </div>
        </div>
      </div>
    `
    )
    .join('');
}

function toggleExampleSolution(id: number): void {
  const sol = document.getElementById(`ex-solution-${id}`);
  const btn = document.getElementById(`ex-toggle-btn-${id}`);
  if (!sol) return;
  const hidden = sol.classList.toggle('hidden');
  if (btn) btn.textContent = hidden ? '👁️ Buka Pembahasan' : '🙈 Tutup Pembahasan';
  SoundFX.play('click');
}

function openExampleInSim(id: number): void {
  const ex = EXAMPLES_DATA.find((item) => item.id === id);
  if (!ex || !ex.simPreset) return;
  navigateTo('simulasi');
  setTimeout(() => {
    loadSimPreset(ex.simPreset!);
    resizeSimCanvas();
    drawSimulation();
  }, 60);
}

/* =====================================================================
   7. KUIS INTERAKTIF (MODE SISWA + TIMER + REVIEW)
   ===================================================================== */
interface ActiveQuizQuestion extends QuizQuestion {
  shuffledOptions?: { text: string; origIndex: number }[];
}

const QuizState = {
  active: false,
  questions: [] as ActiveQuizQuestion[],
  currentIdx: 0,
  answers: {} as Record<number, number | string>,
  timerId: null as ReturnType<typeof setInterval> | null,
  remainingSec: 0,
  totalSec: 0,
  studentName: '',
  studentClass: '',
  startedAt: 0
};

function updateQuizBankCountHint(): void {
  const hint = document.getElementById('quiz-bank-max-hint');
  const countInp = document.getElementById('quiz-count-input') as HTMLInputElement | null;
  if (hint) hint.textContent = String(questionBank.length);
  if (countInp) countInp.max = String(Math.max(1, questionBank.length));
  updateProgressUI();
}

function switchQuizMode(mode: 'student' | 'teacher'): void {
  if (mode === 'teacher' && AuthState.role !== 'teacher') {
    mode = 'student';
  }
  const sPanel = document.getElementById('quiz-student-panel');
  const tPanel = document.getElementById('quiz-teacher-panel');
  const sTab = document.getElementById('tab-quiz-student');
  const tTab = document.getElementById('tab-quiz-teacher');

  if (sPanel) sPanel.classList.toggle('hidden', mode !== 'student');
  if (tPanel) tPanel.classList.toggle('hidden', mode !== 'teacher');
  if (sTab) {
    sTab.className = mode === 'student'
      ? 'px-4 py-2 rounded-lg text-xs font-bold transition bg-white text-primary-700 shadow-xs'
      : 'px-4 py-2 rounded-lg text-xs font-bold transition text-slate-600 hover:text-slate-900';
  }
  if (tTab) {
    tTab.className = mode === 'teacher'
      ? 'teacher-only px-4 py-2 rounded-lg text-xs font-bold transition bg-white text-primary-700 shadow-xs'
      : 'teacher-only px-4 py-2 rounded-lg text-xs font-bold transition text-slate-600 hover:text-slate-900';
  }

  if (mode === 'teacher') {
    renderTeacherQuestionList();
  }
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function startQuiz(e: Event): void {
  e.preventDefault();
  const studentName = (document.getElementById('quiz-student-name') as HTMLInputElement).value.trim();
  const studentClass = (document.getElementById('quiz-student-class') as HTMLInputElement).value.trim();
  const requestedCount = parseInt((document.getElementById('quiz-count-input') as HTMLInputElement).value, 10) || 12;
  const minutes = Math.max(1, parseInt((document.getElementById('quiz-time-input') as HTMLInputElement).value, 10) || 20);
  const topicFilter = (document.getElementById('quiz-topic-filter') as HTMLSelectElement).value || 'all';

  if (!studentName) {
    showToast('Mohon isi Nama Lengkap Siswa terlebih dahulu.', 'warning');
    return;
  }

  const pool = topicFilter === 'all'
    ? [...questionBank]
    : questionBank.filter((q) => q.topic === topicFilter);

  if (pool.length === 0) {
    showToast(`Belum ada soal untuk topik "${topicFilter}" di bank soal.`, 'warning');
    return;
  }

  const selected = shuffleArray(pool)
    .slice(0, Math.min(requestedCount, pool.length))
    .map((q): ActiveQuizQuestion => {
      if (q.type === 'pg' && Array.isArray(q.options)) {
        const indexed = q.options.map((text, origIndex) => ({ text, origIndex }));
        return { ...q, shuffledOptions: shuffleArray(indexed) };
      }
      return { ...q };
    });

  if (QuizState.timerId) clearInterval(QuizState.timerId);
  QuizState.active = true;
  QuizState.questions = selected;
  QuizState.currentIdx = 0;
  QuizState.answers = {};
  QuizState.totalSec = minutes * 60;
  QuizState.remainingSec = minutes * 60;
  QuizState.studentName = studentName;
  QuizState.studentClass = studentClass || 'XII';
  QuizState.startedAt = Date.now();

  document.getElementById('quiz-start-card')?.classList.add('hidden');
  document.getElementById('quiz-review-area')?.classList.add('hidden');
  document.getElementById('quiz-active-area')?.classList.remove('hidden');

  updateQuizTimerUI();
  QuizState.timerId = setInterval(() => {
    QuizState.remainingSec--;
    updateQuizTimerUI();
    if (QuizState.remainingSec <= 0) {
      submitQuiz(true);
    }
  }, 1000);

  renderCurrentQuizQuestion();
  renderQuizNavGrid();
  SoundFX.play('success');
  showToast(`Kuis dimulai! ${selected.length} soal • ${minutes} menit`, 'info');
}

function updateQuizTimerUI(): void {
  const el = document.getElementById('quiz-timer-display');
  if (!el) return;
  const sec = Math.max(0, QuizState.remainingSec);
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  el.textContent = `${mm}:${ss}`;
}

function renderCurrentQuizQuestion(): void {
  const q = QuizState.questions[QuizState.currentIdx];
  if (!q) return;

  const numEl = document.getElementById('quiz-q-number');
  const topicEl = document.getElementById('quiz-q-topic');
  const diffEl = document.getElementById('quiz-q-diff');
  const textEl = document.getElementById('quiz-q-text');
  const graphEl = document.getElementById('quiz-q-graph');
  const optWrap = document.getElementById('quiz-options-container');

  if (numEl) numEl.textContent = `Soal ${QuizState.currentIdx + 1} / ${QuizState.questions.length}`;
  if (topicEl) topicEl.textContent = q.topic;
  if (diffEl) diffEl.textContent = q.difficulty || 'Sedang';
  if (textEl) textEl.textContent = q.question;

  if (graphEl) {
    if (q.graph && q.graph.orig) {
      graphEl.innerHTML = buildMiniGraphSVG(q.graph.orig, q.graph.trans || '', q.graph.caption || '');
      graphEl.classList.remove('hidden');
    } else {
      graphEl.innerHTML = '';
      graphEl.classList.add('hidden');
    }
  }

  if (optWrap) {
    const saved = QuizState.answers[QuizState.currentIdx];
    if (q.type === 'pg' && q.shuffledOptions) {
      const letters = ['A', 'B', 'C', 'D', 'E'];
      optWrap.innerHTML = q.shuffledOptions
        .map((opt, displayIdx) => {
          const isSelected = saved === opt.origIndex;
          return `
            <button type="button" onclick="selectQuizOption(${opt.origIndex})" class="w-full text-left p-3.5 rounded-2xl border-2 transition flex items-start gap-3 ${
              isSelected
                ? 'border-primary-600 bg-primary-50 text-primary-950 shadow-xs'
                : 'border-slate-200 bg-white hover:border-primary-300 hover:bg-slate-50 text-slate-800'
            }">
              <span class="w-7 h-7 rounded-lg text-xs font-extrabold flex items-center justify-center shrink-0 ${
                isSelected ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-600'
              }">${letters[displayIdx] || displayIdx + 1}</span>
              <span class="text-xs sm:text-sm font-semibold pt-0.5 leading-relaxed">${escapeHTML(opt.text)}</span>
            </button>
          `;
        })
        .join('');
    } else {
      const val = typeof saved === 'string' ? saved : '';
      optWrap.innerHTML = `
        <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
          <label class="block text-xs font-bold text-slate-600">Ketik Jawaban Singkat Anda:</label>
          <input id="quiz-isian-input" type="text" value="${escapeHTML(val)}" oninput="onQuizIsianInput(this.value)" placeholder="Contoh: (3, 12) atau 3" class="w-full px-4 py-3 rounded-xl border-2 border-primary-200 bg-white font-mono text-sm font-bold focus:border-primary-600 focus:outline-none">
          <p class="text-[11px] text-slate-500">Tips: Gunakan format yang diminta soal. Spasi dan huruf besar/kecil otomatis disesuaikan.</p>
        </div>
      `;
    }
  }

  const prevBtn = document.getElementById('btn-quiz-prev') as HTMLButtonElement | null;
  const nextBtn = document.getElementById('btn-quiz-next') as HTMLButtonElement | null;
  if (prevBtn) prevBtn.disabled = QuizState.currentIdx === 0;
  if (nextBtn) nextBtn.disabled = QuizState.currentIdx === QuizState.questions.length - 1;

  renderQuizNavGrid();
}

function selectQuizOption(origIndex: number): void {
  QuizState.answers[QuizState.currentIdx] = origIndex;
  SoundFX.play('click');
  renderCurrentQuizQuestion();
}

function onQuizIsianInput(val: string): void {
  if (val.trim()) QuizState.answers[QuizState.currentIdx] = val;
  else delete QuizState.answers[QuizState.currentIdx];
  renderQuizNavGrid();
}

function renderQuizNavGrid(): void {
  const grid = document.getElementById('quiz-nav-grid');
  const countEl = document.getElementById('quiz-answered-count');
  const barEl = document.getElementById('quiz-progress-bar');
  const total = QuizState.questions.length;

  let answered = 0;
  for (let i = 0; i < total; i++) {
    const a = QuizState.answers[i];
    if (a !== undefined && a !== null && String(a).trim() !== '') answered++;
  }

  if (countEl) countEl.textContent = `${answered} / ${total}`;
  if (barEl) barEl.style.width = `${total > 0 ? Math.round((answered / total) * 100) : 0}%`;

  if (grid) {
    grid.innerHTML = QuizState.questions
      .map((_, i) => {
        const isCurrent = i === QuizState.currentIdx;
        const a = QuizState.answers[i];
        const isAnswered = a !== undefined && a !== null && String(a).trim() !== '';
        const cls = isCurrent
          ? 'bg-primary-600 text-white ring-2 ring-primary-300'
          : isAnswered
            ? 'bg-emerald-500 text-white hover:bg-emerald-600'
            : 'bg-slate-200 text-slate-700 hover:bg-slate-300';
        return `<button type="button" onclick="goToQuizQuestion(${i})" class="h-9 rounded-xl text-xs font-extrabold transition ${cls}">${i + 1}</button>`;
      })
      .join('');
  }
}

function goToQuizQuestion(i: number): void {
  if (i < 0 || i >= QuizState.questions.length) return;
  QuizState.currentIdx = i;
  SoundFX.play('click');
  renderCurrentQuizQuestion();
}

function prevQuizQuestion(): void {
  if (QuizState.currentIdx > 0) goToQuizQuestion(QuizState.currentIdx - 1);
}

function nextQuizQuestion(): void {
  if (QuizState.currentIdx < QuizState.questions.length - 1) goToQuizQuestion(QuizState.currentIdx + 1);
}

function confirmSubmitQuiz(): void {
  const total = QuizState.questions.length;
  let answered = 0;
  for (let i = 0; i < total; i++) {
    const a = QuizState.answers[i];
    if (a !== undefined && a !== null && String(a).trim() !== '') answered++;
  }
  const unanswered = total - answered;
  const msg = unanswered > 0
    ? `Masih ada ${unanswered} soal yang belum dijawab. Yakin ingin mengumpulkan kuis sekarang?`
    : 'Semua soal sudah terjawab. Kumpulkan jawaban kuis sekarang untuk melihat nilai dan pembahasan?';
  openCustomModal('Kumpulkan Kuis Sekarang?', msg, () => submitQuiz(false));
}

function normalizeAnswerText(str: string): string {
  return String(str || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '')
    .replace(/,/g, ',')
    .replace(/[−–—]/g, '-')
    .replace(/\.0+(?![0-9])/g, '');
}

function getScoreCategory(score: number): string {
  if (score >= 90) return 'Sangat Baik';
  if (score >= 75) return 'Baik';
  if (score >= 60) return 'Cukup';
  return 'Perlu Pendampingan';
}

function submitQuiz(autoTimeout = false): void {
  if (!QuizState.active) return;
  if (QuizState.timerId) {
    clearInterval(QuizState.timerId);
    QuizState.timerId = null;
  }
  QuizState.active = false;

  const durationSec = Math.max(1, Math.round((Date.now() - QuizState.startedAt) / 1000));
  const topicStats: Record<string, TopicStat> = {};
  const detailedItems: DetailedQuizItem[] = [];
  let correctCount = 0;

  QuizState.questions.forEach((q, idx) => {
    if (!topicStats[q.topic]) topicStats[q.topic] = { correct: 0, total: 0 };
    topicStats[q.topic].total++;

    const rawAns = QuizState.answers[idx];
    let isCorrect = false;
    let userAnswerText = '(Tidak dijawab)';
    let correctAnswerText = '';

    if (q.type === 'pg' && Array.isArray(q.options)) {
      const correctIdx = Number(q.correct ?? 0);
      correctAnswerText = q.options[correctIdx] || '';
      if (typeof rawAns === 'number' && q.options[rawAns] !== undefined) {
        userAnswerText = q.options[rawAns];
        isCorrect = rawAns === correctIdx;
      }
    } else {
      correctAnswerText = q.answer || '';
      if (typeof rawAns === 'string' && rawAns.trim() !== '') {
        userAnswerText = rawAns.trim();
        isCorrect = normalizeAnswerText(userAnswerText) === normalizeAnswerText(correctAnswerText);
      }
    }

    if (isCorrect) {
      correctCount++;
      topicStats[q.topic].correct++;
    }

    detailedItems.push({
      id: q.id,
      type: q.type,
      topic: q.topic,
      difficulty: q.difficulty,
      question: q.question,
      userAnswer: userAnswerText,
      correctAnswer: correctAnswerText,
      isCorrect,
      formula: q.formula,
      explanation: q.explanation,
      graph: q.graph
    });
  });

  const totalQuestions = QuizState.questions.length;
  const wrongCount = totalQuestions - correctCount;
  const score = totalQuestions > 0 ? Math.round((correctCount / totalQuestions) * 100) : 0;

  const now = new Date();
  const dateStr = now.toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });

  const uniqueResultId = Date.now() * 1000 + Math.floor(Math.random() * 1000);
  const resultRecord: QuizResultRecord = {
    id: uniqueResultId,
    roomCode: AuthState.roomCode || undefined,
    studentName: QuizState.studentName,
    studentClass: QuizState.studentClass,
    date: dateStr,
    durationSec,
    score,
    correctCount,
    wrongCount,
    totalQuestions,
    category: getScoreCategory(score),
    topicStats,
    detailedItems
  };

  if (AuthState.role === 'student') {
    AuthState.studentSessionResultIds.unshift(resultRecord.id);
    try {
      if (AuthState.roomCode) {
        sessionStorage.setItem(
          `tf_student_ids_${AuthState.roomCode}`,
          JSON.stringify(AuthState.studentSessionResultIds)
        );
      }
    } catch {
      // ignore
    }
  }

  knownResultIds.add(Number(resultRecord.id));
  quizHistory.unshift(resultRecord);
  saveStore(roomKey('HISTORY', AuthState.roomCode), quizHistory);
  selectedEvalIndex = 0;
  selectedEvalRecordId = resultRecord.id;

  updateProgressUI();
  renderQuizReview(resultRecord);
  renderEvaluationPage();
  SoundFX.play(score >= 75 ? 'success' : 'click');

  if (AuthState.roomCode) {
    const targetRoomCode = AuthState.roomCode;
    CloudSync.saveResult(targetRoomCode, resultRecord)
      .then((ok) => {
        if (!ok) {
          enqueuePendingResult(targetRoomCode, resultRecord);
          showToast(
            autoTimeout
              ? `Waktu habis! Nilai Anda: ${score}. Hasil disimpan sementara dan akan dikirim ulang otomatis.`
              : `Kuis selesai! Nilai Anda: ${score}. Koneksi tidak stabil — hasil akan dikirim otomatis saat online.`,
            'warning'
          );
        } else {
          showToast(
            autoTimeout
              ? `Waktu habis! Kuis dikumpulkan otomatis. Nilai Anda: ${score} — Terkirim ke guru!`
              : `Kuis selesai! Nilai akhir Anda: ${score} (${resultRecord.category}) — Hasil terkirim ke guru!`,
            score >= 75 ? 'success' : 'info'
          );
        }
      })
      .catch(() => {
        enqueuePendingResult(targetRoomCode, resultRecord);
        showToast(`Kuis selesai! Nilai Anda: ${score}. Hasil akan dikirim otomatis saat online.`, 'warning');
      });
  } else {
    showToast(
      autoTimeout
        ? `Waktu habis! Kuis dikumpulkan otomatis. Nilai Anda: ${score}`
        : `Kuis selesai! Nilai akhir Anda: ${score} (${resultRecord.category})`,
      score >= 75 ? 'success' : 'info'
    );
  }
}

function renderQuizReview(record: QuizResultRecord): void {
  document.getElementById('quiz-start-card')?.classList.add('hidden');
  document.getElementById('quiz-active-area')?.classList.add('hidden');
  document.getElementById('quiz-review-area')?.classList.remove('hidden');

  const titleEl = document.getElementById('review-header-title');
  const subEl = document.getElementById('review-header-sub');
  const listEl = document.getElementById('quiz-review-list');
  if (titleEl) titleEl.textContent = `Nilai: ${record.score} (${record.category})`;
  if (subEl) {
    subEl.textContent = `${record.studentName} • ${record.studentClass} • Benar ${record.correctCount}/${record.totalQuestions} • ${record.date}`;
  }
  if (!listEl) return;

  listEl.innerHTML = (record.detailedItems || [])
    .map(
      (item, idx) => `
      <div class="bg-white rounded-3xl border-2 p-5 shadow-xs space-y-3 ${
        item.isCorrect ? 'border-emerald-200' : 'border-rose-200'
      }">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2.5 py-1 rounded-lg text-xs font-extrabold ${
              item.isCorrect ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'
            }">Soal #${idx + 1} • ${item.isCorrect ? 'Benar ✓' : 'Salah ✕'}</span>
            <span class="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold">${escapeHTML(item.topic)}</span>
          </div>
        </div>
        <p class="text-xs sm:text-sm font-bold text-slate-800 leading-relaxed">${escapeHTML(item.question)}</p>
        ${
          item.graph && item.graph.orig
            ? `<div class="flex justify-center">${buildMiniGraphSVG(item.graph.orig, item.graph.trans || '', item.graph.caption || '')}</div>`
            : ''
        }
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          <div class="p-3 rounded-xl ${item.isCorrect ? 'bg-emerald-50 border border-emerald-200 text-emerald-900' : 'bg-rose-50 border border-rose-200 text-rose-900'}">
            <div class="text-[10px] font-bold uppercase opacity-75">Jawaban Anda</div>
            <div class="font-extrabold mt-0.5">${escapeHTML(item.userAnswer)}</div>
          </div>
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900">
            <div class="text-[10px] font-bold uppercase opacity-75">Kunci Jawaban Benar</div>
            <div class="font-extrabold mt-0.5">${escapeHTML(item.correctAnswer)}</div>
          </div>
        </div>
        ${
          item.formula
            ? `<div class="formula-box px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-100 font-mono text-xs text-indigo-900 font-bold">📐 Rumus: ${escapeHTML(item.formula)}</div>`
            : ''
        }
        <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
          <b>Pembahasan:</b> ${escapeHTML(item.explanation)}
        </div>
      </div>
    `
    )
    .join('');
}

function resetQuizToStart(): void {
  if (QuizState.timerId) {
    clearInterval(QuizState.timerId);
    QuizState.timerId = null;
  }
  QuizState.active = false;
  document.getElementById('quiz-start-card')?.classList.remove('hidden');
  document.getElementById('quiz-active-area')?.classList.add('hidden');
  document.getElementById('quiz-review-area')?.classList.add('hidden');
  applyQuizSettingsToStartForm();
}

/* =====================================================================
   8. PANEL BANK SOAL GURU (CRUD + CSV IMPORT/EXPORT)
   ===================================================================== */
function renderTeacherQuestionList(): void {
  const listEl = document.getElementById('teacher-question-list');
  const countEl = document.getElementById('teacher-q-count');
  if (!listEl) return;

  const topicFilter = (document.getElementById('teacher-filter-topic') as HTMLSelectElement | null)?.value || 'all';
  const search = ((document.getElementById('teacher-search-input') as HTMLInputElement | null)?.value || '')
    .trim()
    .toLowerCase();

  const filtered = questionBank.filter((q) => {
    const okTopic = topicFilter === 'all' || q.topic === topicFilter;
    const okSearch = !search || q.question.toLowerCase().includes(search) || q.topic.toLowerCase().includes(search);
    return okTopic && okSearch;
  });

  if (countEl) countEl.textContent = String(filtered.length);

  if (filtered.length === 0) {
    listEl.innerHTML = `<div class="p-8 text-center text-xs text-slate-500 border border-dashed border-slate-300 rounded-2xl">Belum ada soal yang cocok dengan pencarian Anda.</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map((q) => {
      const answerSummary = q.type === 'pg' && Array.isArray(q.options)
        ? `Kunci: ${q.options[Number(q.correct ?? 0)] || '-'}`
        : `Kunci Isian: ${q.answer || '-'}`;
      return `
        <div class="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-2">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div class="flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
              <span class="px-2 py-0.5 rounded-md bg-primary-100 text-primary-800">${q.type === 'pg' ? 'Pilihan Ganda' : 'Isian Singkat'}</span>
              <span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700">${escapeHTML(q.topic)}</span>
              <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-800">${escapeHTML(q.difficulty)}</span>
            </div>
            <div class="flex items-center gap-1.5">
              <button onclick="openQuestionForm(${q.id})" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-primary-50 text-xs font-bold text-slate-700">✏️ Edit</button>
              <button onclick="deleteTeacherQuestion(${q.id})" class="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-rose-50 text-xs font-bold text-rose-600">🗑️ Hapus</button>
            </div>
          </div>
          <p class="text-xs sm:text-sm font-semibold text-slate-800 leading-relaxed">${escapeHTML(q.question)}</p>
          <div class="text-[11px] font-bold text-emerald-700">${escapeHTML(answerSummary)}</div>
        </div>
      `;
    })
    .join('');
}

function toggleQFormType(): void {
  const type = (document.getElementById('qform-type') as HTMLSelectElement).value;
  document.getElementById('qform-pg-wrap')?.classList.toggle('hidden', type !== 'pg');
  document.getElementById('qform-isian-wrap')?.classList.toggle('hidden', type !== 'isian');
}

function openQuestionForm(editId?: number): void {
  if (AuthState.role !== 'teacher') return;
  const modal = document.getElementById('question-form-modal');
  const titleEl = document.getElementById('qform-title');
  const idEl = document.getElementById('qform-id') as HTMLInputElement;
  const typeEl = document.getElementById('qform-type') as HTMLSelectElement;
  const topicEl = document.getElementById('qform-topic') as HTMLSelectElement;
  const diffEl = document.getElementById('qform-diff') as HTMLSelectElement;
  const qEl = document.getElementById('qform-question') as HTMLTextAreaElement;
  const corrIdxEl = document.getElementById('qform-correct-idx') as HTMLSelectElement;
  const ansTextEl = document.getElementById('qform-answer-text') as HTMLInputElement;
  const formulaEl = document.getElementById('qform-formula') as HTMLInputElement;
  const expEl = document.getElementById('qform-explanation') as HTMLTextAreaElement;

  const existing = editId !== undefined ? questionBank.find((item) => Number(item.id) === Number(editId)) : null;

  if (existing) {
    if (titleEl) titleEl.textContent = '✏️ Edit Soal Bank Guru';
    idEl.value = String(existing.id);
    typeEl.value = existing.type;
    topicEl.value = existing.topic;
    diffEl.value = existing.difficulty || 'Sedang';
    qEl.value = existing.question;
    for (let i = 0; i < 5; i++) {
      (document.getElementById(`qform-opt-${i}`) as HTMLInputElement).value = existing.options?.[i] || '';
    }
    corrIdxEl.value = String(existing.correct ?? 0);
    ansTextEl.value = existing.answer || '';
    formulaEl.value = existing.formula || '';
    expEl.value = existing.explanation || '';
  } else {
    if (titleEl) titleEl.textContent = '+ Tambah Soal Baru';
    idEl.value = '';
    typeEl.value = 'pg';
    topicEl.value = 'Translasi';
    diffEl.value = 'Sedang';
    qEl.value = '';
    for (let i = 0; i < 5; i++) {
      (document.getElementById(`qform-opt-${i}`) as HTMLInputElement).value = '';
    }
    corrIdxEl.value = '0';
    ansTextEl.value = '';
    formulaEl.value = '';
    expEl.value = '';
  }

  toggleQFormType();
  modal?.classList.remove('hidden');
}

function closeQuestionForm(): void {
  document.getElementById('question-form-modal')?.classList.add('hidden');
}

function saveTeacherQuestion(e: Event): void {
  e.preventDefault();
  if (AuthState.role !== 'teacher') return;

  const idRaw = (document.getElementById('qform-id') as HTMLInputElement).value;
  const type = (document.getElementById('qform-type') as HTMLSelectElement).value as 'pg' | 'isian';
  const topic = (document.getElementById('qform-topic') as HTMLSelectElement).value;
  const difficulty = (document.getElementById('qform-diff') as HTMLSelectElement).value;
  const question = (document.getElementById('qform-question') as HTMLTextAreaElement).value.trim();
  const formula = (document.getElementById('qform-formula') as HTMLInputElement).value.trim();
  const explanation = (document.getElementById('qform-explanation') as HTMLTextAreaElement).value.trim();

  if (!question || !explanation) {
    showToast('Pertanyaan dan pembahasan wajib diisi.', 'warning');
    return;
  }

  let newQ: QuizQuestion;
  const id = idRaw ? Number(idRaw) : Date.now();
  const existing = questionBank.find((q) => Number(q.id) === id);

  if (type === 'pg') {
    const opts: string[] = [];
    for (let i = 0; i < 5; i++) {
      const v = (document.getElementById(`qform-opt-${i}`) as HTMLInputElement).value.trim();
      if (v) opts.push(v);
    }
    if (opts.length < 2) {
      showToast('Isi minimal 2 opsi jawaban pilihan ganda.', 'warning');
      return;
    }
    let correct = parseInt((document.getElementById('qform-correct-idx') as HTMLSelectElement).value, 10) || 0;
    if (correct >= opts.length) correct = 0;
    newQ = {
      id,
      type: 'pg',
      topic,
      difficulty,
      question,
      options: opts,
      correct,
      formula,
      explanation,
      graph: existing?.graph,
      createdAt: existing?.createdAt || Date.now()
    };
  } else {
    const answer = (document.getElementById('qform-answer-text') as HTMLInputElement).value.trim();
    if (!answer) {
      showToast('Kunci jawaban isian singkat wajib diisi.', 'warning');
      return;
    }
    newQ = {
      id,
      type: 'isian',
      topic,
      difficulty,
      question,
      answer,
      formula,
      explanation,
      graph: existing?.graph,
      createdAt: existing?.createdAt || Date.now()
    };
  }

  const idx = questionBank.findIndex((q) => Number(q.id) === id);
  if (idx >= 0) questionBank[idx] = newQ;
  else questionBank.unshift(newQ);

  saveStore(roomKey('QUESTIONS', AuthState.roomCode), questionBank);
  if (AuthState.roomCode) {
    CloudSync.saveQuestionsBatch(AuthState.roomCode, [newQ]).catch(() => {});
  }

  closeQuestionForm();
  renderTeacherQuestionList();
  updateQuizBankCountHint();
  SoundFX.play('success');
  showToast(idx >= 0 ? 'Soal berhasil diperbarui!' : 'Soal baru berhasil ditambahkan!', 'success');
}

function deleteTeacherQuestion(id: number): void {
  if (AuthState.role !== 'teacher') return;
  openCustomModal('Hapus Soal Ini?', 'Soal akan dihapus dari bank soal ruang kelas Anda.', () => {
    questionBank = questionBank.filter((q) => Number(q.id) !== Number(id));
    saveStore(roomKey('QUESTIONS', AuthState.roomCode), questionBank);
    if (AuthState.roomCode) {
      CloudSync.deleteQuestion(AuthState.roomCode, id).catch(() => {});
    }
    renderTeacherQuestionList();
    updateQuizBankCountHint();
    showToast('Soal berhasil dihapus');
  });
}

function csvEscape(val: unknown): string {
  const s = String(val ?? '');
  if (/[",\n\r]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function parseCSVRows(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const next = text[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i++;
      row.push(field);
      if (row.some((cell) => cell.trim() !== '')) rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((cell) => cell.trim() !== '')) rows.push(row);
  return rows;
}

function downloadCSVTemplate(): void {
  const header = 'jenis,topik,kesulitan,pertanyaan,opsi_a,opsi_b,opsi_c,opsi_d,opsi_e,kunci,rumus,pembahasan';
  const sample1 = [
    'pg', 'Translasi', 'Mudah',
    'Bayangan titik A(2, -1) oleh translasi T(3, 4) adalah ...',
    '(5, 3)', '(-1, 3)', '(5, -5)', '(6, -4)', '(3, 5)',
    'A', "P'(x+a, y+b)", 'x\' = 2+3 = 5 dan y\' = -1+4 = 3, sehingga A\'(5, 3).'
  ].map(csvEscape).join(',');
  const sample2 = [
    'isian', 'Refleksi', 'Sedang',
    'Tuliskan bayangan titik B(4, -5) terhadap sumbu-X dalam format (x, y)!',
    '', '', '', '', '',
    '(4, 5)', '(x, y) -> (x, -y)', 'Refleksi sumbu-X mengubah tanda y: B\'(4, 5).'
  ].map(csvEscape).join(',');
  downloadBlobFile(`\uFEFF${header}\n${sample1}\n${sample2}\n`, 'template_bank_soal_transformasi_fungsi.csv', 'text/csv;charset=utf-8');
  SoundFX.play('success');
  showToast('Template CSV berhasil diunduh!', 'success');
}

function handleCSVImport(e: Event): void {
  if (AuthState.role !== 'teacher') return;
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = () => {
    try {
      const rawText = String(reader.result || '').replace(/^\uFEFF/, '');
      const rows = parseCSVRows(rawText);
      if (rows.length < 2) {
        showToast('File CSV kosong atau tidak memiliki baris soal.', 'warning');
        return;
      }

      const imported: QuizQuestion[] = [];
      const baseId = Date.now();
      const letterMap: Record<string, number> = { a: 0, b: 1, c: 2, d: 3, e: 4 };

      for (let r = 1; r < rows.length; r++) {
        const cols = rows[r];
        const jenisRaw = (cols[0] || 'pg').trim().toLowerCase();
        const type: 'pg' | 'isian' = jenisRaw === 'isian' ? 'isian' : 'pg';
        const topic = (cols[1] || 'Konsep Dasar').trim();
        const difficulty = (cols[2] || 'Sedang').trim();
        const question = (cols[3] || '').trim();
        if (!question) continue;

        const opts = [cols[4], cols[5], cols[6], cols[7], cols[8]]
          .map((s) => (s || '').trim())
          .filter(Boolean);
        const keyRaw = (cols[9] || '').trim();
        const formula = (cols[10] || '').trim();
        const explanation = (cols[11] || 'Pembahasan belum ditambahkan.').trim();

        if (type === 'pg' && opts.length >= 2) {
          let correctIdx = 0;
          const lowerKey = keyRaw.toLowerCase();
          if (lowerKey in letterMap) correctIdx = letterMap[lowerKey];
          else if (!isNaN(Number(lowerKey))) correctIdx = Math.max(0, Math.min(opts.length - 1, Number(lowerKey)));
          if (correctIdx >= opts.length) correctIdx = 0;
          imported.push({
            id: baseId + r,
            type: 'pg',
            topic,
            difficulty,
            question,
            options: opts,
            correct: correctIdx,
            formula,
            explanation,
            createdAt: baseId + r
          });
        } else if (type === 'isian' && keyRaw) {
          imported.push({
            id: baseId + r,
            type: 'isian',
            topic,
            difficulty,
            question,
            answer: keyRaw,
            formula,
            explanation,
            createdAt: baseId + r
          });
        }
      }

      if (imported.length === 0) {
        showToast('Tidak ada baris soal valid yang ditemukan pada CSV.', 'warning');
        return;
      }

      questionBank = [...imported, ...questionBank];
      saveStore(roomKey('QUESTIONS', AuthState.roomCode), questionBank);
      if (AuthState.roomCode) {
        CloudSync.saveQuestionsBatch(AuthState.roomCode, imported).catch(() => {});
      }
      renderTeacherQuestionList();
      updateQuizBankCountHint();
      SoundFX.play('success');
      showToast(`${imported.length} soal berhasil diimpor dari CSV!`, 'success');
    } catch {
      showToast('Gagal membaca file CSV. Periksa format kolom.', 'error');
    } finally {
      input.value = '';
    }
  };
  reader.readAsText(file);
}

function exportBankSoalCSV(): void {
  const header = 'jenis,topik,kesulitan,pertanyaan,opsi_a,opsi_b,opsi_c,opsi_d,opsi_e,kunci,rumus,pembahasan';
  const letters = ['A', 'B', 'C', 'D', 'E'];
  const lines = questionBank.map((q) => {
    const opts = q.options || [];
    const keyVal = q.type === 'pg' ? (letters[Number(q.correct ?? 0)] || 'A') : (q.answer || '');
    return [
      q.type,
      q.topic,
      q.difficulty,
      q.question,
      opts[0] || '',
      opts[1] || '',
      opts[2] || '',
      opts[3] || '',
      opts[4] || '',
      keyVal,
      q.formula || '',
      q.explanation || ''
    ].map(csvEscape).join(',');
  });
  downloadBlobFile(`\uFEFF${header}\n${lines.join('\n')}\n`, `bank_soal_${AuthState.roomCode || 'guru'}.csv`, 'text/csv;charset=utf-8');
  SoundFX.play('success');
  showToast('Bank soal berhasil diekspor ke CSV!', 'success');
}

function resetQuestionBankDefault(): void {
  if (AuthState.role !== 'teacher') return;
  openCustomModal(
    'Reset Bank Soal ke 30 Soal Bawaan?',
    'Seluruh soal kustom di ruang kelas Anda akan diganti kembali dengan 30 soal bawaan.',
    () => {
      questionBank = JSON.parse(JSON.stringify(DEFAULT_QUESTIONS));
      saveStore(roomKey('QUESTIONS', AuthState.roomCode), questionBank);
      if (AuthState.roomCode) {
        CloudSync.replaceAllQuestions(AuthState.roomCode, questionBank).catch(() => {});
      }
      renderTeacherQuestionList();
      updateQuizBankCountHint();
      SoundFX.play('success');
      showToast('Bank soal dikembalikan ke 30 soal bawaan!', 'success');
    }
  );
}

/* =====================================================================
   9. EVALUASI HASIL BELAJAR & EKSPOR LAPORAN
   ===================================================================== */
function getVisibleQuizHistory(): QuizResultRecord[] {
  if (AuthState.role === 'teacher') {
    return quizHistory;
  }
  const allowed = new Set(AuthState.studentSessionResultIds);
  return quizHistory.filter((r) => allowed.has(Number(r.id)));
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return m > 0 ? `${m} menit ${r} detik` : `${r} detik`;
}

function getSelectedEvalRecord(visible: QuizResultRecord[]): QuizResultRecord | null {
  if (visible.length === 0) return null;
  if (selectedEvalRecordId !== null) {
    const byId = visible.find((r) => Number(r.id) === Number(selectedEvalRecordId));
    if (byId) return byId;
  }
  if (selectedEvalIndex >= 0 && selectedEvalIndex < visible.length) {
    return visible[selectedEvalIndex];
  }
  return visible[0];
}

async function refreshEvaluationData(showFeedback = false): Promise<void> {
  if (!AuthState.roomCode) return;
  await flushPendingResults().catch(() => {});
  const freshResults = await CloudSync.getRoomResults(AuthState.roomCode);
  if (Array.isArray(freshResults)) {
    quizHistory = freshResults;
    saveStore(roomKey('HISTORY', AuthState.roomCode), quizHistory);
    quizHistory.forEach((r) => knownResultIds.add(Number(r.id)));
    initialResultsLoaded = true;
    updateProgressUI();
    renderEvaluationPage();
    if (showFeedback) {
      const count = getVisibleQuizHistory().length;
      showToast(
        count > 0
          ? `Data diperbarui: ${count} hasil pengerjaan siswa ditemukan.`
          : `Data diperbarui. Belum ada siswa yang menyelesaikan kuis untuk kode ${AuthState.roomCode}.`,
        count > 0 ? 'success' : 'info'
      );
    }
  } else if (showFeedback) {
    showToast('Tidak dapat menghubungi server. Menampilkan data lokal tersimpan.', 'warning');
  }
}

function renderEvaluationPage(): void {
  const emptyEl = document.getElementById('evaluasi-empty');
  const contentEl = document.getElementById('evaluasi-content');
  const visible = getVisibleQuizHistory();

  const setText = (id: string, val: string) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('eval-empty-room-code', AuthState.roomCode || '-');
  setText('eval-room-code-badge', `Kode: ${AuthState.roomCode || '-'}`);

  if (visible.length === 0) {
    emptyEl?.classList.remove('hidden');
    contentEl?.classList.add('hidden');
    return;
  }

  emptyEl?.classList.add('hidden');
  contentEl?.classList.remove('hidden');

  // Position all-students list first for teachers, and personal rapor card first for students
  const allStudentsCard = document.getElementById('eval-all-students-card');
  const raporCard = document.getElementById('printable-eval-card');
  if (allStudentsCard && raporCard) {
    if (AuthState.role === 'teacher') {
      allStudentsCard.classList.remove('order-2');
      allStudentsCard.classList.add('order-1');
      raporCard.classList.remove('order-1');
      raporCard.classList.add('order-2');
    } else {
      raporCard.classList.remove('order-2');
      raporCard.classList.add('order-1');
      allStudentsCard.classList.remove('order-1');
      allStudentsCard.classList.add('order-2');
    }
  }

  // Teacher class-wide summary metrics across ALL students who completed the quiz
  if (AuthState.role === 'teacher') {
    const scores = visible.map((r) => Number(r.score) || 0);
    const avg = scores.length > 0 ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
    const maxScore = scores.length > 0 ? Math.max(...scores) : 0;
    const passed = scores.filter((s) => s >= 75).length;
    setText('eval-stat-total-students', String(visible.length));
    setText('eval-stat-avg-score', String(avg));
    setText('eval-stat-max-score', String(maxScore));
    setText('eval-stat-passed', `${passed}/${visible.length}`);
  }

  const rec = getSelectedEvalRecord(visible) || visible[0];
  selectedEvalRecordId = Number(rec.id);
  selectedEvalIndex = Math.max(0, visible.findIndex((r) => Number(r.id) === Number(rec.id)));

  setText('eval-school-header', `${appIdentity.sekolah} • Guru: ${appIdentity.guru}`);
  setText('eval-name', rec.studentName);
  setText('eval-class', rec.studentClass);
  setText('eval-date', rec.date);
  setText('eval-duration', formatDuration(rec.durationSec));
  setText('eval-score', String(rec.score));
  setText('eval-correct', String(rec.correctCount));
  setText('eval-wrong', String(rec.wrongCount));
  setText('eval-total', String(rec.totalQuestions));

  const badgeEl = document.getElementById('eval-category-badge');
  if (badgeEl) {
    const style = rec.score >= 90
      ? 'bg-emerald-100 text-emerald-800'
      : rec.score >= 75
        ? 'bg-indigo-100 text-indigo-800'
        : rec.score >= 60
          ? 'bg-amber-100 text-amber-800'
          : 'bg-rose-100 text-rose-800';
    badgeEl.className = `px-4 py-2 rounded-xl font-extrabold text-sm ${style}`;
    badgeEl.textContent = `Kategori: ${rec.category}`;
  }

  // Topic Mastery Bars
  const barsWrap = document.getElementById('eval-topic-bars');
  if (barsWrap) {
    const entries = Object.entries(rec.topicStats || {});
    barsWrap.innerHTML = entries
      .map(([topic, stat]) => {
        const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
        const barColor = pct >= 80 ? 'bg-emerald-500' : pct >= 60 ? 'bg-amber-500' : 'bg-rose-500';
        const note = pct >= 80 ? 'Sangat Menguasai' : pct >= 60 ? 'Cukup Baik' : 'Perlu Latihan Ulang';
        return `
          <div class="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
            <div class="flex items-center justify-between text-xs font-bold">
              <span class="text-slate-800">${escapeHTML(topic)}</span>
              <span class="text-slate-600">${stat.correct}/${stat.total} benar (${pct}%) • ${note}</span>
            </div>
            <div class="w-full h-2.5 bg-slate-200 rounded-full overflow-hidden">
              <div class="h-full ${barColor} rounded-full transition-all duration-300" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // History list (for teachers: filterable, sortable table/list of ALL students who used this room code)
  setText(
    'eval-history-heading',
    AuthState.role === 'teacher' ? 'Data Semua Siswa yang Sudah Mengerjakan' : 'Riwayat Pengerjaan Anda Sesi Ini'
  );
  setText(
    'eval-history-desc',
    AuthState.role === 'teacher'
      ? `Menampilkan seluruh hasil kuis siswa yang masuk menggunakan Kode Kelas ${AuthState.roomCode || '-'} secara real-time. Klik baris siswa untuk melihat rapor detail & pembahasan.`
      : 'Klik salah satu riwayat di bawah untuk melihat rapor dan pembahasannya.'
  );
  setText('eval-history-count', String(visible.length));

  const histWrap = document.getElementById('eval-history-list');
  if (histWrap) {
    if (AuthState.role === 'teacher') {
      const searchQ = ((document.getElementById('eval-search-input') as HTMLInputElement | null)?.value || '')
        .trim()
        .toLowerCase();
      const sortBy = (document.getElementById('eval-sort-select') as HTMLSelectElement | null)?.value || 'newest';

      let list = [...visible];
      if (searchQ) {
        list = list.filter(
          (item) =>
            (item.studentName || '').toLowerCase().includes(searchQ) ||
            (item.studentClass || '').toLowerCase().includes(searchQ) ||
            (item.category || '').toLowerCase().includes(searchQ)
        );
      }

      if (sortBy === 'highest') {
        list.sort((a, b) => Number(b.score) - Number(a.score) || Number(b.id) - Number(a.id));
      } else if (sortBy === 'lowest') {
        list.sort((a, b) => Number(a.score) - Number(b.score) || Number(b.id) - Number(a.id));
      } else if (sortBy === 'name') {
        list.sort((a, b) => (a.studentName || '').localeCompare(b.studentName || '', 'id'));
      } else {
        list.sort((a, b) => Number(b.id) - Number(a.id));
      }

      if (list.length === 0) {
        histWrap.innerHTML = `<div class="p-6 text-center text-xs text-slate-500 bg-slate-50 rounded-2xl border border-slate-200">Tidak ada data siswa yang cocok dengan pencarian "${escapeHTML(searchQ)}".</div>`;
      } else {
        const rowsHtml = list
          .map((item, idx) => {
            const isSelected = Number(item.id) === Number(rec.id);
            const scoreStyle = item.score >= 90
              ? 'bg-emerald-100 text-emerald-800'
              : item.score >= 75
                ? 'bg-indigo-100 text-indigo-800'
                : item.score >= 60
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-rose-100 text-rose-800';
            return `
              <tr onclick="selectEvalRecordById(${Number(item.id)})" class="cursor-pointer border-b border-slate-100 transition ${
                isSelected ? 'bg-primary-50/90' : 'hover:bg-slate-50'
              }">
                <td class="py-2.5 px-3 font-bold text-slate-500">${idx + 1}</td>
                <td class="py-2.5 px-3">
                  <div class="font-extrabold text-slate-800">${escapeHTML(item.studentName)}</div>
                  <div class="text-[11px] text-slate-500 sm:hidden">${escapeHTML(item.studentClass)} • ${escapeHTML(item.date)}</div>
                </td>
                <td class="py-2.5 px-3 hidden sm:table-cell font-semibold text-slate-700">${escapeHTML(item.studentClass)}</td>
                <td class="py-2.5 px-3 hidden md:table-cell text-slate-600">
                  <div>${escapeHTML(item.date)}</div>
                  <div class="text-[10px] text-slate-400">${formatDuration(item.durationSec)}</div>
                </td>
                <td class="py-2.5 px-3 text-center font-bold text-slate-700">
                  <span class="text-emerald-700">${item.correctCount}</span> / <span class="text-slate-500">${item.totalQuestions}</span>
                </td>
                <td class="py-2.5 px-3 text-center">
                  <span class="inline-block px-2.5 py-1 rounded-lg font-extrabold ${scoreStyle}">${item.score}</span>
                  <div class="text-[10px] font-semibold text-slate-500 mt-0.5 hidden sm:block">${escapeHTML(item.category)}</div>
                </td>
                <td class="py-2.5 px-3 text-right whitespace-nowrap">
                  <button type="button" onclick="event.stopPropagation(); selectEvalRecordById(${Number(item.id)}, true);" class="px-2.5 py-1 rounded-lg bg-primary-600 hover:bg-primary-700 text-white font-bold text-[11px] mr-1">Detail</button>
                  <button type="button" onclick="event.stopPropagation(); deleteEvalRecord(${Number(item.id)});" class="px-2 py-1 rounded-lg bg-white border border-rose-200 text-rose-600 hover:bg-rose-50 font-bold text-[11px]">🗑️</button>
                </td>
              </tr>
            `;
          })
          .join('');

        histWrap.innerHTML = `
          <div class="overflow-x-auto rounded-2xl border border-slate-200">
            <table class="w-full text-left border-collapse">
              <thead>
                <tr class="bg-slate-50 border-b border-slate-200 text-[11px] font-extrabold uppercase text-slate-500">
                  <th class="py-2.5 px-3 w-10">No</th>
                  <th class="py-2.5 px-3">Nama Siswa</th>
                  <th class="py-2.5 px-3 hidden sm:table-cell">Kelas</th>
                  <th class="py-2.5 px-3 hidden md:table-cell">Tanggal &amp; Durasi</th>
                  <th class="py-2.5 px-3 text-center">Benar</th>
                  <th class="py-2.5 px-3 text-center">Nilai</th>
                  <th class="py-2.5 px-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                ${rowsHtml}
              </tbody>
            </table>
          </div>
        `;
      }
    } else {
      histWrap.innerHTML = visible
        .map(
          (item, idx) => `
          <div onclick="selectEvalRecord(${idx})" class="cursor-pointer p-3.5 rounded-2xl border transition flex flex-wrap items-center justify-between gap-2 ${
            Number(item.id) === Number(rec.id)
              ? 'bg-primary-50 border-primary-400 shadow-xs'
              : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
          }">
            <div>
              <div class="font-extrabold text-slate-800">${escapeHTML(item.studentName)} <span class="font-semibold text-slate-500">(${escapeHTML(item.studentClass)})</span></div>
              <div class="text-[11px] text-slate-500">${escapeHTML(item.date)} • Benar ${item.correctCount}/${item.totalQuestions} • ${formatDuration(item.durationSec)}</div>
            </div>
            <div class="flex items-center gap-2">
              <span class="px-3 py-1 rounded-xl font-extrabold ${
                item.score >= 75 ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'
              }">Nilai: ${item.score}</span>
            </div>
          </div>
        `
        )
        .join('');
    }
  }
}

function selectEvalRecord(idx: number): void {
  const visible = getVisibleQuizHistory();
  selectedEvalIndex = idx;
  selectedEvalRecordId = visible[idx] ? Number(visible[idx].id) : null;
  SoundFX.play('click');
  renderEvaluationPage();
}

function selectEvalRecordById(id: number, scrollToRapor = false): void {
  const visible = getVisibleQuizHistory();
  const idx = visible.findIndex((r) => Number(r.id) === Number(id));
  if (idx < 0) return;
  selectedEvalIndex = idx;
  selectedEvalRecordId = Number(id);
  SoundFX.play('click');
  renderEvaluationPage();
  if (scrollToRapor) {
    document.getElementById('printable-eval-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
}

function deleteEvalRecord(id: number): void {
  if (AuthState.role !== 'teacher') return;
  openCustomModal('Hapus Data Nilai Siswa?', 'Data hasil evaluasi siswa ini akan dihapus permanen.', () => {
    quizHistory = quizHistory.filter((r) => Number(r.id) !== Number(id));
    knownResultIds.delete(Number(id));
    saveStore(roomKey('HISTORY', AuthState.roomCode), quizHistory);
    if (AuthState.roomCode) {
      CloudSync.deleteResult(AuthState.roomCode, id).catch(() => {});
    }
    if (selectedEvalRecordId === Number(id)) {
      selectedEvalRecordId = null;
      selectedEvalIndex = 0;
    }
    updateProgressUI();
    renderEvaluationPage();
    showToast('Data siswa berhasil dihapus');
  });
}

function confirmClearAllStudentData(): void {
  if (AuthState.role !== 'teacher') return;
  openCustomModal(
    'Hapus Semua Data Nilai Siswa?',
    'Seluruh riwayat nilai siswa di ruang kelas Anda akan dihapus bersih.',
    () => {
      quizHistory = [];
      knownResultIds.clear();
      saveStore(roomKey('HISTORY', AuthState.roomCode), []);
      if (AuthState.roomCode) {
        CloudSync.clearAllResults(AuthState.roomCode).catch(() => {});
      }
      selectedEvalIndex = 0;
      selectedEvalRecordId = null;
      updateProgressUI();
      renderEvaluationPage();
      showToast('Semua data nilai siswa telah dihapus');
    }
  );
}

function openSelectedQuizReview(): void {
  const visible = getVisibleQuizHistory();
  const rec = getSelectedEvalRecord(visible);
  if (!rec) return;
  navigateTo('kuis');
  switchQuizMode('student');
  renderQuizReview(rec);
}

function printEvaluationReport(): void {
  window.print();
}

function downloadEvaluationReport(): void {
  const visible = getVisibleQuizHistory();
  const rec = getSelectedEvalRecord(visible);
  if (!rec) return;
  const rows = Object.entries(rec.topicStats || {})
    .map(([topic, stat]) => {
      const pct = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
      return `<tr><td style="padding:8px;border:1px solid #cbd5e1;">${escapeHTML(topic)}</td><td style="padding:8px;border:1px solid #cbd5e1;text-align:center;">${stat.correct} / ${stat.total}</td><td style="padding:8px;border:1px solid #cbd5e1;text-align:center;"><b>${pct}%</b></td></tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html><html lang="id"><head><meta charset="UTF-8"><title>Rapor Evaluasi - ${escapeHTML(rec.studentName)}</title></head>
  <body style="font-family:Arial,sans-serif;max-width:720px;margin:32px auto;color:#0f172a;line-height:1.6;">
    <h2 style="margin-bottom:4px;">Laporan Evaluasi Hasil Belajar — ${escapeHTML(appIdentity.materi)}</h2>
    <p style="margin-top:0;color:#475569;">${escapeHTML(appIdentity.sekolah)} • Guru: ${escapeHTML(appIdentity.guru)} • Tahun ${escapeHTML(appIdentity.tahun)}</p>
    <hr style="border:none;border-top:1px solid #cbd5e1;margin:16px 0;">
    <p><b>Nama Siswa:</b> ${escapeHTML(rec.studentName)}<br><b>Kelas:</b> ${escapeHTML(rec.studentClass)}<br><b>Tanggal:</b> ${escapeHTML(rec.date)}<br><b>Durasi:</b> ${formatDuration(rec.durationSec)}</p>
    <div style="padding:16px;background:#eef2ff;border-radius:12px;margin:16px 0;">
      <b style="font-size:20px;">Nilai Akhir: ${rec.score} (${escapeHTML(rec.category)})</b><br>
      Benar: ${rec.correctCount} | Salah: ${rec.wrongCount} | Total Soal: ${rec.totalQuestions}
    </div>
    <h3>Penguasaan per Topik</h3>
    <table style="width:100%;border-collapse:collapse;">
      <thead><tr style="background:#f1f5f9;"><th style="padding:8px;border:1px solid #cbd5e1;text-align:left;">Topik</th><th style="padding:8px;border:1px solid #cbd5e1;">Benar/Total</th><th style="padding:8px;border:1px solid #cbd5e1;">Persentase</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  </body></html>`;
  downloadBlobFile(html, `rapor_${rec.studentName.replace(/\s+/g, '_')}.html`, 'text/html;charset=utf-8');
  SoundFX.play('success');
  showToast('Laporan HTML berhasil diunduh!', 'success');
}

function exportStudentResultsCSV(): void {
  const visible = getVisibleQuizHistory();
  if (visible.length === 0) {
    showToast('Belum ada data nilai siswa untuk diekspor.', 'warning');
    return;
  }
  const header = 'Nama Siswa,Kelas,Tanggal,Durasi (Detik),Nilai,Kategori,Benar,Salah,Total Soal';
  const lines = visible.map((r) =>
    [r.studentName, r.studentClass, r.date, r.durationSec, r.score, r.category, r.correctCount, r.wrongCount, r.totalQuestions]
      .map(csvEscape)
      .join(',')
  );
  downloadBlobFile(`\uFEFF${header}\n${lines.join('\n')}\n`, `rekap_nilai_${AuthState.roomCode || 'kelas'}.csv`, 'text/csv;charset=utf-8');
  SoundFX.play('success');
  showToast('Rekap nilai siswa diekspor ke CSV!', 'success');
}

/* =====================================================================
   10. CLOUD SYNC REAL-TIME CALLBACKS & INITIALIZATION
   ===================================================================== */
function setupCloudCallbacks(): void {
  window.onCloudRoomConfigUpdated = function (roomData: RoomConfig) {
    if (!roomData || roomData.roomCode !== AuthState.roomCode) return;
    if (roomData.identity) {
      appIdentity = roomData.identity;
      saveStore(roomKey('IDENTITY', AuthState.roomCode), appIdentity);
      renderIdentity();
      if (AuthState.role === 'student') {
        const el = document.getElementById('student-room-teacher-info');
        if (el) el.textContent = `${appIdentity.guru} — ${appIdentity.sekolah}`;
      }
    }
    if (Array.isArray(roomData.objectives)) {
      appObjectives = roomData.objectives;
      saveStore(roomKey('OBJECTIVES', AuthState.roomCode), appObjectives);
      renderObjectives();
    }
    if (roomData.quizSettings) {
      quizSettings = { ...DEFAULT_QUIZ_SETTINGS, ...roomData.quizSettings };
      saveStore(roomKey('QUIZ_SETTINGS', AuthState.roomCode), quizSettings);
      if (!QuizState.active) applyQuizSettingsToStartForm();
    }
  };

  window.onCloudQuestionsUpdated = function (cloudItems: QuizQuestion[]) {
    if (!AuthState.roomCode) return;
    questionBank = cloudItems;
    saveStore(roomKey('QUESTIONS', AuthState.roomCode), questionBank);
    updateQuizBankCountHint();
    const teacherPanel = document.getElementById('quiz-teacher-panel');
    if (teacherPanel && !teacherPanel.classList.contains('hidden')) {
      renderTeacherQuestionList();
    }
  };

  window.onCloudHistoryUpdated = function (cloudHistory: QuizResultRecord[]) {
    if (!AuthState.roomCode) return;

    // Detect brand-new student submissions for real-time teacher notification
    const incomingNew = initialResultsLoaded
      ? cloudHistory.filter((r) => !knownResultIds.has(Number(r.id)))
      : [];

    quizHistory = cloudHistory;
    quizHistory.forEach((r) => knownResultIds.add(Number(r.id)));
    initialResultsLoaded = true;
    saveStore(roomKey('HISTORY', AuthState.roomCode), quizHistory);

    const visible = getVisibleQuizHistory();
    if (selectedEvalIndex >= visible.length) selectedEvalIndex = 0;
    updateProgressUI();
    renderEvaluationPage();

    if (AuthState.role === 'teacher' && incomingNew.length > 0) {
      const latest = incomingNew[0];
      SoundFX.play('success');
      showToast(
        incomingNew.length === 1
          ? `📊 Hasil kuis masuk: ${latest.studentName} (${latest.studentClass}) — Nilai ${latest.score}`
          : `📊 ${incomingNew.length} hasil kuis siswa baru telah masuk di Evaluasi Hasil Belajar!`,
        'success'
      );
    }
  };

  window.onCloudReady = function () {
    if (pendingUrlRoomCode && !AuthState.loggedIn && !urlAutoJoinStarted) {
      urlAutoJoinStarted = true;
      const code = pendingUrlRoomCode;
      const autoQuiz = pendingUrlAutoQuiz;
      pendingUrlRoomCode = null;
      handleStudentJoin(null, code, autoQuiz);
    } else if (AuthState.loggedIn && AuthState.roomCode) {
      CloudSync.subscribeRoom(AuthState.roomCode);
    }
  };
}

export function bindGlobalWindowAPI(): void {
  const api: Record<string, unknown> = {
    // Auth & Share
    switchAuthTab,
    handleTeacherLogin,
    handleTeacherRegister,
    handleStudentJoin,
    fillDefaultTeacherAccount,
    confirmLogout,
    logoutAccount,
    openShareQuizModal,
    closeShareQuizModal,
    saveShareQuizSettings,
    copyRoomCode,
    copyShareLink,
    shareToWhatsApp,
    // Navigation & Toolbar
    toggleSidebar,
    navigateTo,
    togglePresentationMode,
    toggleFormulas,
    toggleFullscreen,
    toggleSound,
    setAudioVolume,
    toggleCalculator,
    calcAppend,
    calcClear,
    calcBackspace,
    calcFunc,
    calcEqual,
    closeCustomModal,
    // Identity & Objectives
    toggleIdentityEdit,
    saveIdentity,
    toggleAddObjectiveForm,
    addObjective,
    startEditObjective,
    saveEditObjective,
    deleteObjective,
    resetObjectives,
    // Materi
    openMateriTopic,
    renderMateri,
    toggleMateriDone,
    // Simulasi
    setSimMode: (m: SimMode) => { SoundFX.play('click'); setSimMode(m); },
    setSimObjectType: (t: 'function' | 'points') => { SoundFX.play('click'); setSimObjectType(t); },
    applyFuncPreset,
    onCustomFuncInput,
    setPointPreset,
    addSimPoint,
    removeSimPoint,
    updateSimPoint,
    setSimParam,
    updateComboParam,
    swapComboOrder: () => { SoundFX.play('click'); swapComboOrder(); },
    toggleCombo3,
    resetCurrentSimParams: () => { SoundFX.play('click'); resetCurrentSimParams(); },
    renderSimParamPanel,
    zoomSim,
    resetSimViewport: () => { SoundFX.play('click'); resetSimViewport(); },
    toggleSimSteps: () => { SoundFX.play('click'); toggleSimSteps(); },
    // Contoh Soal
    renderExamples,
    toggleExampleSolution,
    openExampleInSim,
    // Kuis & Bank Soal
    switchQuizMode,
    startQuiz,
    selectQuizOption,
    onQuizIsianInput,
    goToQuizQuestion,
    prevQuizQuestion,
    nextQuizQuestion,
    confirmSubmitQuiz,
    resetQuizToStart,
    renderTeacherQuestionList,
    openQuestionForm,
    closeQuestionForm,
    toggleQFormType,
    saveTeacherQuestion,
    deleteTeacherQuestion,
    downloadCSVTemplate,
    handleCSVImport,
    exportBankSoalCSV,
    resetQuestionBankDefault,
    // Evaluasi
    selectEvalRecord,
    selectEvalRecordById,
    refreshEvaluationData,
    deleteEvalRecord,
    confirmClearAllStudentData,
    openSelectedQuizReview,
    printEvaluationReport,
    downloadEvaluationReport,
    exportStudentResultsCSV
  };

  Object.assign(window, api);
}

export function initApp(): void {
  seedDefaultTeacherInMemory();
  bindGlobalWindowAPI();
  setupCloudCallbacks();

  // Wire custom confirm button
  const confirmBtn = document.getElementById('cmodal-confirm-btn');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', () => {
      const cb = modalConfirmCallback;
      closeCustomModal();
      if (typeof cb === 'function') cb();
    });
  }

  // Start gentle study audio on first user interaction
  const startAudioOnce = () => {
    if (SoundFX.enabled && !SoundFX.musicStarted) {
      SoundFX.startMusic();
    }
    window.removeEventListener('pointerdown', startAudioOnce);
    window.removeEventListener('keydown', startAudioOnce);
  };
  window.addEventListener('pointerdown', startAudioOnce, { once: true });
  window.addEventListener('keydown', startAudioOnce, { once: true });

  SoundFX.syncUI();
  renderIdentity();
  renderObjectives();
  renderMateri('konsep');
  renderExamples();
  initSimCanvasEvents();
  setSimObjectType('function');
  setSimMode('translasi');
  updateProgressUI();

  window.addEventListener('resize', () => {
    if (document.getElementById('page-simulasi')?.classList.contains('active')) {
      resizeSimCanvas();
      drawSimulation();
    }
  });

  window.addEventListener('online', () => {
    flushPendingResults().catch(() => {});
    if (AuthState.loggedIn && AuthState.roomCode) {
      refreshEvaluationData(false).catch(() => {});
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && AuthState.loggedIn && AuthState.roomCode) {
      flushPendingResults().catch(() => {});
      if (AuthState.role === 'teacher') {
        refreshEvaluationData(false).catch(() => {});
      }
    }
  });

  // Check URL parameters for student direct room link (?kelas=TF-SMKN5K&mulai=kuis)
  const params = new URLSearchParams(window.location.search);
  const urlRoom = params.get('kelas') || params.get('kode') || params.get('room');
  const urlStart = params.get('mulai');
  const urlSnap = params.get('s');
  if (urlRoom) {
    pendingUrlRoomCode = normalizeRoomCode(urlRoom);
    pendingUrlAutoQuiz = urlStart === 'kuis';
    pendingUrlRoomSnapshot = parseShareSnapshotToken(urlSnap);
    switchAuthTab('student');
    const codeInp = document.getElementById('student-room-code-input') as HTMLInputElement | null;
    if (codeInp) codeInp.value = pendingUrlRoomCode;
    if (pendingUrlRoomCode && !urlAutoJoinStarted) {
      urlAutoJoinStarted = true;
      const code = pendingUrlRoomCode;
      const autoQuiz = pendingUrlAutoQuiz;
      pendingUrlRoomCode = null;
      handleStudentJoin(null, code, autoQuiz);
    }
  }
}
