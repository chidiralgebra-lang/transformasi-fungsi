import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  DEFAULT_IDENTITY,
  DEFAULT_OBJECTIVES,
  DEFAULT_QUESTIONS,
  DEFAULT_QUIZ_SETTINGS
} from './src/data/defaults.ts';
import type {
  QuizQuestion,
  QuizResultRecord,
  RoomConfig,
  TeacherAccount
} from './src/data/defaults.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';
const DATA_DIR = path.resolve(__dirname, '.data');
const DB_FILE = path.join(DATA_DIR, 'store.json');

interface DatabaseSchema {
  accounts: Record<string, TeacherAccount>;
  rooms: Record<string, RoomConfig>;
  questionsByRoom: Record<string, QuizQuestion[]>;
  resultsByRoom: Record<string, QuizResultRecord[]>;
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

function sanitizeKey(input: string): string {
  return String(input || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
}

function sanitizeRoomCode(input: string): string {
  return String(input || '')
    .trim()
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D\s_]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function compactRoomKey(input: string): string {
  return sanitizeRoomCode(input).replace(/[^A-Z0-9]/g, '');
}

function resolveExistingRoomCode(rawInput: string): string | null {
  const normalized = sanitizeRoomCode(rawInput);
  if (!normalized) return null;
  if (db.rooms[normalized]) return normalized;

  const targetCompact = compactRoomKey(normalized);
  if (!targetCompact) return null;

  // 1. Match existing rooms ignoring dashes/spaces
  for (const key of Object.keys(db.rooms)) {
    if (compactRoomKey(key) === targetCompact) {
      return key;
    }
  }

  // 2. Self-heal from registered teacher account if room config was missing
  for (const acc of Object.values(db.accounts)) {
    if (acc && compactRoomKey(acc.roomCode) === targetCompact) {
      const canonical = sanitizeRoomCode(acc.roomCode);
      const now = Date.now();
      db.rooms[canonical] = {
        roomCode: canonical,
        teacherEmail: acc.email,
        teacherName: acc.name || DEFAULT_IDENTITY.guru,
        schoolName: acc.school || DEFAULT_IDENTITY.sekolah,
        identity: {
          ...structuredClone(DEFAULT_IDENTITY),
          guru: acc.name || DEFAULT_IDENTITY.guru,
          sekolah: acc.school || DEFAULT_IDENTITY.sekolah
        },
        objectives: structuredClone(DEFAULT_OBJECTIVES),
        quizSettings: structuredClone(DEFAULT_QUIZ_SETTINGS),
        updatedAt: now
      };
      if (!Array.isArray(db.questionsByRoom[canonical]) || db.questionsByRoom[canonical].length === 0) {
        db.questionsByRoom[canonical] = DEFAULT_QUESTIONS.map((q, idx) => ({
          ...structuredClone(q),
          roomCode: canonical,
          createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
        }));
      }
      if (!Array.isArray(db.resultsByRoom[canonical])) {
        db.resultsByRoom[canonical] = [];
      }
      persistDatabase().catch(() => {});
      return canonical;
    }
  }

  // 3. Self-heal if questions exist for this room code
  for (const key of Object.keys(db.questionsByRoom)) {
    if (compactRoomKey(key) === targetCompact && Array.isArray(db.questionsByRoom[key]) && db.questionsByRoom[key].length > 0) {
      const canonical = sanitizeRoomCode(key);
      db.rooms[canonical] = {
        roomCode: canonical,
        teacherEmail: '',
        teacherName: DEFAULT_IDENTITY.guru,
        schoolName: DEFAULT_IDENTITY.sekolah,
        identity: structuredClone(DEFAULT_IDENTITY),
        objectives: structuredClone(DEFAULT_OBJECTIVES),
        quizSettings: structuredClone(DEFAULT_QUIZ_SETTINGS),
        updatedAt: Date.now()
      };
      if (!Array.isArray(db.resultsByRoom[canonical])) {
        db.resultsByRoom[canonical] = [];
      }
      persistDatabase().catch(() => {});
      return canonical;
    }
  }

  // 4. Self-heal if student results exist for this room code
  for (const key of Object.keys(db.resultsByRoom)) {
    if (compactRoomKey(key) === targetCompact && Array.isArray(db.resultsByRoom[key]) && db.resultsByRoom[key].length > 0) {
      const canonical = sanitizeRoomCode(key);
      db.rooms[canonical] = {
        roomCode: canonical,
        teacherEmail: '',
        teacherName: DEFAULT_IDENTITY.guru,
        schoolName: DEFAULT_IDENTITY.sekolah,
        identity: structuredClone(DEFAULT_IDENTITY),
        objectives: structuredClone(DEFAULT_OBJECTIVES),
        quizSettings: structuredClone(DEFAULT_QUIZ_SETTINGS),
        updatedAt: Date.now()
      };
      if (!Array.isArray(db.questionsByRoom[canonical])) {
        const now = Date.now();
        db.questionsByRoom[canonical] = DEFAULT_QUESTIONS.map((q, idx) => ({
          ...structuredClone(q),
          roomCode: canonical,
          createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
        }));
      }
      persistDatabase().catch(() => {});
      return canonical;
    }
  }

  return null;
}

function ensureRoomRecord(roomCode: string): RoomConfig {
  const canonical = resolveExistingRoomCode(roomCode) || sanitizeRoomCode(roomCode);
  if (!db.rooms[canonical]) {
    const matchedAcc = Object.values(db.accounts).find((a) => compactRoomKey(a.roomCode) === compactRoomKey(canonical));
    db.rooms[canonical] = {
      roomCode: canonical,
      teacherEmail: matchedAcc?.email || '',
      teacherName: matchedAcc?.name || DEFAULT_IDENTITY.guru,
      schoolName: matchedAcc?.school || DEFAULT_IDENTITY.sekolah,
      identity: {
        ...structuredClone(DEFAULT_IDENTITY),
        guru: matchedAcc?.name || DEFAULT_IDENTITY.guru,
        sekolah: matchedAcc?.school || DEFAULT_IDENTITY.sekolah
      },
      objectives: structuredClone(DEFAULT_OBJECTIVES),
      quizSettings: structuredClone(DEFAULT_QUIZ_SETTINGS),
      updatedAt: Date.now()
    };
  }
  if (!Array.isArray(db.questionsByRoom[canonical])) {
    const now = Date.now();
    db.questionsByRoom[canonical] = DEFAULT_QUESTIONS.map((q, idx) => ({
      ...structuredClone(q),
      roomCode: canonical,
      createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
    }));
  }
  if (!Array.isArray(db.resultsByRoom[canonical])) {
    db.resultsByRoom[canonical] = [];
  }
  return db.rooms[canonical];
}

function createInitialDatabase(): DatabaseSchema {
  const defaultEmail = 'lachidir@smkn5konsel.sch.id';
  const emailKey = sanitizeKey(defaultEmail);
  const roomCode = 'TF-SMKN5K';
  const now = Date.now();

  return {
    accounts: {
      [emailKey]: {
        email: defaultEmail,
        emailKey,
        passwordHash: simplePasswordHash('123456'),
        name: DEFAULT_IDENTITY.guru,
        school: DEFAULT_IDENTITY.sekolah,
        roomCode,
        createdAt: now
      }
    },
    rooms: {
      [roomCode]: {
        roomCode,
        teacherEmail: defaultEmail,
        teacherName: DEFAULT_IDENTITY.guru,
        schoolName: DEFAULT_IDENTITY.sekolah,
        identity: structuredClone(DEFAULT_IDENTITY),
        objectives: structuredClone(DEFAULT_OBJECTIVES),
        quizSettings: structuredClone(DEFAULT_QUIZ_SETTINGS),
        updatedAt: now
      }
    },
    questionsByRoom: {
      [roomCode]: DEFAULT_QUESTIONS.map((q, idx) => ({
        ...structuredClone(q),
        roomCode,
        createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
      }))
    },
    resultsByRoom: {
      [roomCode]: []
    }
  };
}

let db: DatabaseSchema = createInitialDatabase();
let writeChain: Promise<void> = Promise.resolve();

function loadDatabase(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<DatabaseSchema>;
      const initial = createInitialDatabase();
      db = {
        accounts: { ...initial.accounts, ...(parsed.accounts || {}) },
        rooms: { ...initial.rooms, ...(parsed.rooms || {}) },
        questionsByRoom: { ...initial.questionsByRoom, ...(parsed.questionsByRoom || {}) },
        resultsByRoom: { ...initial.resultsByRoom, ...(parsed.resultsByRoom || {}) }
      };
      // Ensure default teacher room always has questions if missing
      if (!Array.isArray(db.questionsByRoom['TF-SMKN5K'])) {
        db.questionsByRoom['TF-SMKN5K'] = initial.questionsByRoom['TF-SMKN5K'];
      }
      if (!Array.isArray(db.resultsByRoom['TF-SMKN5K'])) {
        db.resultsByRoom['TF-SMKN5K'] = [];
      }
    } else {
      persistDatabaseSync();
    }
  } catch (err) {
    console.error('[DB] Failed to load store.json, using fresh seeded DB:', err);
    db = createInitialDatabase();
    persistDatabaseSync();
  }
}

function persistDatabaseSync(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
  } catch (err) {
    console.error('[DB] Sync persist failed:', err);
  }
}

function persistDatabase(): Promise<void> {
  const snapshot = JSON.stringify(db, null, 2);
  writeChain = writeChain
    .then(async () => {
      await fs.promises.mkdir(DATA_DIR, { recursive: true });
      const tmpFile = `${DB_FILE}.${Date.now()}.${Math.random().toString(36).slice(2, 6)}.tmp`;
      await fs.promises.writeFile(tmpFile, snapshot, 'utf8');
      await fs.promises.rename(tmpFile, DB_FILE);
    })
    .catch((err) => {
      console.error('[DB] Async persist failed:', err);
    });
  return writeChain;
}

// SSE client registry per roomCode
const roomClients = new Map<string, Set<Response>>();

function broadcastRoomEvent(roomCode: string, eventType: string, payload: unknown): void {
  const targetCompact = compactRoomKey(roomCode);
  if (!targetCompact) return;
  const serialized = `event: ${eventType}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const [key, clients] of roomClients.entries()) {
    if (compactRoomKey(key) !== targetCompact || clients.size === 0) continue;
    for (const res of clients) {
      try {
        res.write(serialized);
      } catch {
        clients.delete(res);
      }
    }
  }
}

function sortQuestions(list: QuizQuestion[]): QuizQuestion[] {
  return [...list].sort((a, b) => Number(b.createdAt || b.id || 0) - Number(a.createdAt || a.id || 0));
}

function sortResults(list: QuizResultRecord[]): QuizResultRecord[] {
  return [...list].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
}

loadDatabase();

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Prevent stale browser/proxy caching on all API endpoints
  app.use('/api', (req: Request, res: Response, next) => {
    if (!req.path.endsWith('/events')) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });

  // ==================== API ROUTES ====================

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, status: 'online', runtime: 'express', supportsSSE: true, timestamp: Date.now() });
  });

  // Get teacher account by sanitized emailKey
  app.get('/api/accounts/:emailKey', (req: Request, res: Response) => {
    const emailKey = sanitizeKey(String(req.params.emailKey || ''));
    const account = db.accounts[emailKey];
    if (!account) {
      res.status(404).json({ ok: false, error: 'Akun tidak ditemukan' });
      return;
    }
    res.json({ ok: true, account });
  });

  // Create teacher account + initial room + default 30 questions
  app.post('/api/accounts', async (req: Request, res: Response) => {
    try {
      const { emailKey: rawEmailKey, account, initialRoom, initialQuestions } = req.body || {};
      const emailKey = sanitizeKey(rawEmailKey || account?.emailKey || account?.email || '');
      const roomCode = sanitizeRoomCode(account?.roomCode || initialRoom?.roomCode || '');

      if (!emailKey || !roomCode || !account?.email || !account?.passwordHash) {
        res.status(400).json({ ok: false, error: 'Data akun guru tidak lengkap.' });
        return;
      }

      if (db.accounts[emailKey]) {
        // Ensure existing account's room is also present
        ensureRoomRecord(db.accounts[emailKey].roomCode);
        res.status(409).json({ ok: false, error: 'Email ini sudah terdaftar.', account: db.accounts[emailKey] });
        return;
      }

      const now = Date.now();
      const normalizedAccount: TeacherAccount = {
        email: String(account.email).trim().toLowerCase(),
        emailKey,
        passwordHash: String(account.passwordHash),
        name: String(account.name || DEFAULT_IDENTITY.guru).trim(),
        school: String(account.school || DEFAULT_IDENTITY.sekolah).trim(),
        roomCode,
        createdAt: Number(account.createdAt) || now
      };

      const normalizedRoom: RoomConfig = {
        roomCode,
        teacherEmail: normalizedAccount.email,
        teacherName: normalizedAccount.name,
        schoolName: normalizedAccount.school,
        identity: initialRoom?.identity || {
          ...structuredClone(DEFAULT_IDENTITY),
          guru: normalizedAccount.name,
          sekolah: normalizedAccount.school
        },
        objectives: Array.isArray(initialRoom?.objectives)
          ? initialRoom.objectives
          : structuredClone(DEFAULT_OBJECTIVES),
        quizSettings: initialRoom?.quizSettings
          ? { ...DEFAULT_QUIZ_SETTINGS, ...initialRoom.quizSettings }
          : structuredClone(DEFAULT_QUIZ_SETTINGS),
        updatedAt: now
      };

      const seedQuestions: QuizQuestion[] = Array.isArray(initialQuestions) && initialQuestions.length > 0
        ? initialQuestions.map((q: QuizQuestion, idx: number) => ({
            ...q,
            roomCode,
            createdAt: q.createdAt || now - (initialQuestions.length - idx) * 1000
          }))
        : DEFAULT_QUESTIONS.map((q, idx) => ({
            ...structuredClone(q),
            roomCode,
            createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
          }));

      db.accounts[emailKey] = normalizedAccount;
      db.rooms[roomCode] = normalizedRoom;
      db.questionsByRoom[roomCode] = seedQuestions;
      if (!db.resultsByRoom[roomCode]) {
        db.resultsByRoom[roomCode] = [];
      }

      await persistDatabase();
      res.status(201).json({ ok: true, account: normalizedAccount, room: normalizedRoom });
    } catch (err) {
      console.error('[API] POST /api/accounts error:', err);
      res.status(500).json({ ok: false, error: 'Gagal membuat akun guru di server.' });
    }
  });

  // Get room config + questions + results (case-insensitive & dash-insensitive)
  app.get('/api/rooms/:roomCode', (req: Request, res: Response) => {
    const resolved = resolveExistingRoomCode(String(req.params.roomCode || ''));
    if (!resolved || !db.rooms[resolved]) {
      res.status(404).json({ ok: false, error: 'Kode Kelas tidak ditemukan.' });
      return;
    }
    const room = db.rooms[resolved];
    res.json({
      ok: true,
      roomCode: resolved,
      room,
      questions: sortQuestions(db.questionsByRoom[resolved] || []),
      results: sortResults(db.resultsByRoom[resolved] || [])
    });
  });

  // Idempotent self-healing sync from teacher browser (on login, share modal, or reconnect)
  app.post('/api/rooms/:roomCode/sync', async (req: Request, res: Response) => {
    try {
      const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
      if (!requested) {
        res.status(400).json({ ok: false, error: 'Kode Kelas tidak valid.' });
        return;
      }

      const canonical = resolveExistingRoomCode(requested) || requested;
      const { account, room, questions, replaceQuestions } = req.body || {};
      const now = Date.now();

      if (account && account.email && account.passwordHash) {
        const emailKey = sanitizeKey(account.emailKey || account.email);
        const existingAcc = db.accounts[emailKey];
        if (!existingAcc || existingAcc.passwordHash === String(account.passwordHash)) {
          db.accounts[emailKey] = {
            email: String(account.email).trim().toLowerCase(),
            emailKey,
            passwordHash: String(account.passwordHash),
            name: String(account.name || existingAcc?.name || DEFAULT_IDENTITY.guru).trim(),
            school: String(account.school || existingAcc?.school || DEFAULT_IDENTITY.sekolah).trim(),
            roomCode: canonical,
            createdAt: Number(account.createdAt || existingAcc?.createdAt) || now
          };
        }
      }

      const existingRoom = db.rooms[canonical];
      const updatedRoom: RoomConfig = {
        roomCode: canonical,
        teacherEmail: room?.teacherEmail ?? account?.email ?? existingRoom?.teacherEmail ?? '',
        teacherName: room?.teacherName ?? room?.identity?.guru ?? account?.name ?? existingRoom?.teacherName ?? DEFAULT_IDENTITY.guru,
        schoolName: room?.schoolName ?? room?.identity?.sekolah ?? account?.school ?? existingRoom?.schoolName ?? DEFAULT_IDENTITY.sekolah,
        identity: room?.identity ?? existingRoom?.identity ?? {
          ...structuredClone(DEFAULT_IDENTITY),
          guru: account?.name || DEFAULT_IDENTITY.guru,
          sekolah: account?.school || DEFAULT_IDENTITY.sekolah
        },
        objectives: Array.isArray(room?.objectives)
          ? room.objectives
          : (existingRoom?.objectives ?? structuredClone(DEFAULT_OBJECTIVES)),
        quizSettings: room?.quizSettings
          ? { ...DEFAULT_QUIZ_SETTINGS, ...room.quizSettings }
          : (existingRoom?.quizSettings ?? structuredClone(DEFAULT_QUIZ_SETTINGS)),
        updatedAt: now
      };
      db.rooms[canonical] = updatedRoom;

      const existingQuestions = db.questionsByRoom[canonical] || [];
      if (Array.isArray(questions) && questions.length > 0) {
        if (replaceQuestions || existingQuestions.length === 0) {
          db.questionsByRoom[canonical] = sortQuestions(
            questions
              .filter((q: QuizQuestion) => q && q.question)
              .map((q: QuizQuestion, idx: number) => ({
                ...q,
                id: Number(q.id) || now + idx,
                roomCode: canonical,
                createdAt: Number(q.createdAt) || now - (questions.length - idx) * 1000
              }))
          );
        } else {
          const map = new Map<number, QuizQuestion>();
          for (const q of existingQuestions) map.set(Number(q.id), q);
          for (let i = 0; i < questions.length; i++) {
            const q = questions[i] as QuizQuestion;
            if (!q || !q.question) continue;
            const id = Number(q.id) || now + i;
            if (!map.has(id)) {
              map.set(id, { ...q, id, roomCode: canonical, createdAt: Number(q.createdAt) || now + i });
            }
          }
          db.questionsByRoom[canonical] = sortQuestions(Array.from(map.values()));
        }
      } else if (existingQuestions.length === 0) {
        db.questionsByRoom[canonical] = DEFAULT_QUESTIONS.map((q, idx) => ({
          ...structuredClone(q),
          roomCode: canonical,
          createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
        }));
      }

      if (!Array.isArray(db.resultsByRoom[canonical])) {
        db.resultsByRoom[canonical] = [];
      }

      await persistDatabase();
      const sortedQuestions = sortQuestions(db.questionsByRoom[canonical] || []);
      const sortedResults = sortResults(db.resultsByRoom[canonical] || []);
      broadcastRoomEvent(canonical, 'room_config', updatedRoom);
      broadcastRoomEvent(canonical, 'questions', sortedQuestions);

      res.json({
        ok: true,
        roomCode: canonical,
        room: updatedRoom,
        questions: sortedQuestions,
        results: sortedResults
      });
    } catch (err) {
      console.error('[API] POST /api/rooms/:roomCode/sync error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menyinkronkan ruang kelas.' });
    }
  });

  // Safe non-destructive bootstrap when student opens a shared link on a fresh container
  app.post('/api/rooms/:roomCode/bootstrap', async (req: Request, res: Response) => {
    try {
      const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
      if (!requested || !/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(requested)) {
        res.status(400).json({ ok: false, error: 'Format Kode Kelas tidak valid.' });
        return;
      }

      // Never overwrite an already-existing authoritative room!
      const existingCode = resolveExistingRoomCode(requested);
      if (existingCode && db.rooms[existingCode]) {
        res.json({
          ok: true,
          bootstrapped: false,
          roomCode: existingCode,
          room: db.rooms[existingCode],
          questions: sortQuestions(db.questionsByRoom[existingCode] || []),
          results: sortResults(db.resultsByRoom[existingCode] || [])
        });
        return;
      }

      const payload = req.body || {};
      const teacherName = String(payload.teacherName || payload.identity?.guru || '').trim();
      if (!teacherName) {
        res.status(400).json({ ok: false, error: 'Data ruang kelas tidak lengkap.' });
        return;
      }

      const now = Date.now();
      const schoolName = String(payload.schoolName || payload.identity?.sekolah || DEFAULT_IDENTITY.sekolah).trim();
      const identity = {
        ...structuredClone(DEFAULT_IDENTITY),
        ...(payload.identity || {}),
        guru: teacherName,
        sekolah: schoolName
      };
      const quizSettings = payload.quizSettings
        ? { ...DEFAULT_QUIZ_SETTINGS, ...payload.quizSettings }
        : structuredClone(DEFAULT_QUIZ_SETTINGS);

      const newRoom: RoomConfig = {
        roomCode: requested,
        teacherEmail: '',
        teacherName,
        schoolName,
        identity,
        objectives: structuredClone(DEFAULT_OBJECTIVES),
        quizSettings,
        updatedAt: now
      };

      const baseQuestions: QuizQuestion[] = DEFAULT_QUESTIONS.map((q, idx) => ({
        ...structuredClone(q),
        roomCode: requested,
        createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
      }));

      const extra = Array.isArray(payload.extraQuestions) ? (payload.extraQuestions as QuizQuestion[]) : [];
      const qMap = new Map<number, QuizQuestion>();
      for (const q of baseQuestions) qMap.set(Number(q.id), q);
      for (let i = 0; i < extra.length; i++) {
        const q = extra[i];
        if (!q || !q.question || !q.topic || !q.type) continue;
        const id = Number(q.id) || now + i + 1;
        qMap.set(id, {
          ...q,
          id,
          roomCode: requested,
          createdAt: Number(q.createdAt) || now + i + 1
        });
      }

      const sortedQuestions = sortQuestions(Array.from(qMap.values()));
      db.rooms[requested] = newRoom;
      db.questionsByRoom[requested] = sortedQuestions;
      db.resultsByRoom[requested] = [];

      await persistDatabase();
      res.status(201).json({
        ok: true,
        bootstrapped: true,
        roomCode: requested,
        room: newRoom,
        questions: sortedQuestions,
        results: []
      });
    } catch (err) {
      console.error('[API] POST /api/rooms/:roomCode/bootstrap error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menyiapkan ruang kelas.' });
    }
  });

  // Update room config (identity, objectives, quizSettings)
  app.put('/api/rooms/:roomCode', async (req: Request, res: Response) => {
    try {
      const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
      if (!requested) {
        res.status(400).json({ ok: false, error: 'Kode Kelas tidak valid.' });
        return;
      }

      const roomCode = resolveExistingRoomCode(requested) || requested;
      const existing = db.rooms[roomCode];
      const payload = req.body || {};
      const updated: RoomConfig = {
        roomCode,
        teacherEmail: payload.teacherEmail ?? existing?.teacherEmail ?? '',
        teacherName: payload.teacherName ?? payload.identity?.guru ?? existing?.teacherName ?? DEFAULT_IDENTITY.guru,
        schoolName: payload.schoolName ?? payload.identity?.sekolah ?? existing?.schoolName ?? DEFAULT_IDENTITY.sekolah,
        identity: payload.identity ?? existing?.identity ?? structuredClone(DEFAULT_IDENTITY),
        objectives: Array.isArray(payload.objectives)
          ? payload.objectives
          : (existing?.objectives ?? structuredClone(DEFAULT_OBJECTIVES)),
        quizSettings: payload.quizSettings
          ? { ...DEFAULT_QUIZ_SETTINGS, ...payload.quizSettings }
          : (existing?.quizSettings ?? structuredClone(DEFAULT_QUIZ_SETTINGS)),
        updatedAt: Date.now()
      };

      db.rooms[roomCode] = updated;
      if (!db.questionsByRoom[roomCode]) {
        db.questionsByRoom[roomCode] = DEFAULT_QUESTIONS.map((q) => ({ ...structuredClone(q), roomCode }));
      }
      if (!db.resultsByRoom[roomCode]) {
        db.resultsByRoom[roomCode] = [];
      }

      await persistDatabase();
      broadcastRoomEvent(roomCode, 'room_config', updated);
      res.json({ ok: true, room: updated });
    } catch (err) {
      console.error('[API] PUT /api/rooms/:roomCode error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menyimpan konfigurasi ruang kelas.' });
    }
  });

  // Get room questions
  app.get('/api/rooms/:roomCode/questions', (req: Request, res: Response) => {
    const resolved = resolveExistingRoomCode(String(req.params.roomCode || '')) || sanitizeRoomCode(String(req.params.roomCode || ''));
    const list = sortQuestions(db.questionsByRoom[resolved] || []);
    res.json({ ok: true, questions: list });
  });

  // Upsert batch of questions in room
  app.post('/api/rooms/:roomCode/questions/batch', async (req: Request, res: Response) => {
    try {
      const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
      const incoming = Array.isArray(req.body?.questions) ? (req.body.questions as QuizQuestion[]) : [];
      if (!requested) {
        res.status(400).json({ ok: false, error: 'Kode Kelas tidak valid.' });
        return;
      }

      const room = ensureRoomRecord(requested);
      const roomCode = room.roomCode;
      const existing = db.questionsByRoom[roomCode] || [];
      const map = new Map<number, QuizQuestion>();
      for (const q of existing) {
        map.set(Number(q.id), q);
      }

      const now = Date.now();
      for (let i = 0; i < incoming.length; i++) {
        const q = incoming[i];
        if (!q || !q.question) continue;
        const id = Number(q.id) || now + i;
        map.set(id, {
          ...q,
          id,
          roomCode,
          createdAt: Number(q.createdAt) || now + i
        });
      }

      const sorted = sortQuestions(Array.from(map.values()));
      db.questionsByRoom[roomCode] = sorted;
      await persistDatabase();
      broadcastRoomEvent(roomCode, 'questions', sorted);
      res.json({ ok: true, questions: sorted });
    } catch (err) {
      console.error('[API] POST /questions/batch error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menyimpan bank soal.' });
    }
  });

  // Replace all questions in room
  app.put('/api/rooms/:roomCode/questions', async (req: Request, res: Response) => {
    try {
      const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
      const incoming = Array.isArray(req.body?.questions) ? (req.body.questions as QuizQuestion[]) : [];
      if (!requested) {
        res.status(400).json({ ok: false, error: 'Kode Kelas tidak valid.' });
        return;
      }

      const room = ensureRoomRecord(requested);
      const roomCode = room.roomCode;
      const now = Date.now();
      const normalized = incoming
        .filter((q) => q && q.question)
        .map((q, idx) => ({
          ...q,
          id: Number(q.id) || now + idx,
          roomCode,
          createdAt: Number(q.createdAt) || now - (incoming.length - idx) * 1000
        }));

      const sorted = sortQuestions(normalized);
      db.questionsByRoom[roomCode] = sorted;
      await persistDatabase();
      broadcastRoomEvent(roomCode, 'questions', sorted);
      res.json({ ok: true, questions: sorted });
    } catch (err) {
      console.error('[API] PUT /questions error:', err);
      res.status(500).json({ ok: false, error: 'Gagal memperbarui bank soal.' });
    }
  });

  // Delete one question in room
  app.delete('/api/rooms/:roomCode/questions/:id', async (req: Request, res: Response) => {
    try {
      const roomCode = resolveExistingRoomCode(String(req.params.roomCode || '')) || sanitizeRoomCode(String(req.params.roomCode || ''));
      const qid = Number(req.params.id);
      const existing = db.questionsByRoom[roomCode] || [];
      const filtered = sortQuestions(existing.filter((q) => Number(q.id) !== qid));
      db.questionsByRoom[roomCode] = filtered;
      await persistDatabase();
      broadcastRoomEvent(roomCode, 'questions', filtered);
      res.json({ ok: true, questions: filtered });
    } catch (err) {
      console.error('[API] DELETE /questions/:id error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menghapus soal.' });
    }
  });

  // Get all student results in room
  app.get('/api/rooms/:roomCode/results', (req: Request, res: Response) => {
    const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
    const roomCode = resolveExistingRoomCode(requested) || requested;
    const targetCompact = compactRoomKey(roomCode);
    const mergedMap = new Map<number, QuizResultRecord>();
    for (const [key, records] of Object.entries(db.resultsByRoom)) {
      if (compactRoomKey(key) === targetCompact && Array.isArray(records)) {
        for (const r of records) {
          if (r && r.studentName) mergedMap.set(Number(r.id), { ...r, roomCode });
        }
      }
    }
    const list = sortResults(Array.from(mergedMap.values()));
    res.json({ ok: true, roomCode, results: list });
  });

  // Save a student quiz result in room
  app.post('/api/rooms/:roomCode/results', async (req: Request, res: Response) => {
    try {
      const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
      const result = req.body?.result as QuizResultRecord | undefined;
      if (!requested || !result || !result.studentName) {
        res.status(400).json({ ok: false, error: 'Data hasil kuis tidak lengkap.' });
        return;
      }

      const room = ensureRoomRecord(requested);
      const roomCode = room.roomCode;
      const existing = db.resultsByRoom[roomCode] || [];
      const id = Number(result.id) || (Date.now() * 1000 + Math.floor(Math.random() * 1000));
      const record: QuizResultRecord = {
        ...result,
        id,
        roomCode
      };

      const filtered = existing.filter((r) => Number(r.id) !== id);
      const sorted = sortResults([record, ...filtered]);
      db.resultsByRoom[roomCode] = sorted;
      await persistDatabase();
      broadcastRoomEvent(roomCode, 'results', sorted);
      res.status(201).json({ ok: true, roomCode, result: record, results: sorted });
    } catch (err) {
      console.error('[API] POST /results error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menyimpan hasil kuis.' });
    }
  });

  // Delete single student result in room
  app.delete('/api/rooms/:roomCode/results/:id', async (req: Request, res: Response) => {
    try {
      const roomCode = resolveExistingRoomCode(String(req.params.roomCode || '')) || sanitizeRoomCode(String(req.params.roomCode || ''));
      const rid = Number(req.params.id);
      const existing = db.resultsByRoom[roomCode] || [];
      const filtered = sortResults(existing.filter((r) => Number(r.id) !== rid));
      db.resultsByRoom[roomCode] = filtered;
      await persistDatabase();
      broadcastRoomEvent(roomCode, 'results', filtered);
      res.json({ ok: true, results: filtered });
    } catch (err) {
      console.error('[API] DELETE /results/:id error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menghapus data siswa.' });
    }
  });

  // Clear all student results in room
  app.delete('/api/rooms/:roomCode/results', async (req: Request, res: Response) => {
    try {
      const roomCode = resolveExistingRoomCode(String(req.params.roomCode || '')) || sanitizeRoomCode(String(req.params.roomCode || ''));
      db.resultsByRoom[roomCode] = [];
      await persistDatabase();
      broadcastRoomEvent(roomCode, 'results', []);
      res.json({ ok: true, results: [] });
    } catch (err) {
      console.error('[API] DELETE /results error:', err);
      res.status(500).json({ ok: false, error: 'Gagal menghapus semua data siswa.' });
    }
  });

  // Real-time Server-Sent Events (SSE) stream per teacher room
  app.get('/api/rooms/:roomCode/events', (req: Request, res: Response) => {
    const requested = sanitizeRoomCode(String(req.params.roomCode || ''));
    if (!requested) {
      res.status(400).end();
      return;
    }
    const roomCode = resolveExistingRoomCode(requested) || requested;

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    if (!roomClients.has(roomCode)) {
      roomClients.set(roomCode, new Set());
    }
    roomClients.get(roomCode)!.add(res);

    // Immediately push current room snapshot
    const room = db.rooms[roomCode];
    if (room) {
      res.write(`event: room_config\ndata: ${JSON.stringify(room)}\n\n`);
    }
    const questions = sortQuestions(db.questionsByRoom[roomCode] || []);
    res.write(`event: questions\ndata: ${JSON.stringify(questions)}\n\n`);
    const results = sortResults(db.resultsByRoom[roomCode] || []);
    res.write(`event: results\ndata: ${JSON.stringify(results)}\n\n`);

    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const set = roomClients.get(roomCode);
      if (set) {
        set.delete(res);
        if (set.size === 0) roomClients.delete(roomCode);
      }
    });
  });

  // ==================== FRONTEND SERVING ====================
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[Server] Running on http://0.0.0.0:${PORT} (${IS_PROD ? 'production' : 'development'})`);
  });
}

startServer().catch((err) => {
  console.error('[Server] Fatal startup error:', err);
  process.exit(1);
});
