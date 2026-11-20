import { getStore } from '@netlify/blobs';
import type { Context } from '@netlify/functions';
import {
  DEFAULT_IDENTITY,
  DEFAULT_OBJECTIVES,
  DEFAULT_QUESTIONS,
  DEFAULT_QUIZ_SETTINGS
} from '../../src/data/defaults';
import type {
  QuizQuestion,
  QuizResultRecord,
  RoomConfig,
  TeacherAccount
} from '../../src/data/defaults';

const STORE_NAME = 'transformasi-fungsi-db';
const DEFAULT_EMAIL = 'lachidir@smkn5konsel.sch.id';
const DEFAULT_ROOM_CODE = 'TF-SMKN5K';

export interface BlobStoreLike {
  get: (key: string, options?: { type?: 'json' | 'text'; consistency?: 'strong' | 'eventual' }) => Promise<unknown>;
  setJSON: (key: string, data: unknown) => Promise<unknown>;
  delete: (key: string) => Promise<unknown>;
  list: (options?: { prefix?: string; paginate?: boolean }) => Promise<{ blobs: Array<{ key: string }> }> | AsyncIterable<{ blobs: Array<{ key: string }> }>;
}

const JSON_HEADERS: Record<string, string> = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
  Pragma: 'no-cache',
  Expires: '0',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization'
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS
  });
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

function sortQuestions(list: QuizQuestion[]): QuizQuestion[] {
  return [...list].sort((a, b) => Number(b.createdAt || b.id || 0) - Number(a.createdAt || a.id || 0));
}

function sortResults(list: QuizResultRecord[]): QuizResultRecord[] {
  return [...list].sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
}

function buildDefaultQuestions(roomCode: string, now = Date.now()): QuizQuestion[] {
  return DEFAULT_QUESTIONS.map((q, idx) => ({
    ...JSON.parse(JSON.stringify(q)),
    roomCode,
    createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
  }));
}

function buildDefaultTeacherAccount(now = Date.now()): TeacherAccount {
  const emailKey = sanitizeKey(DEFAULT_EMAIL);
  return {
    email: DEFAULT_EMAIL,
    emailKey,
    passwordHash: simplePasswordHash('123456'),
    name: DEFAULT_IDENTITY.guru,
    school: DEFAULT_IDENTITY.sekolah,
    roomCode: DEFAULT_ROOM_CODE,
    createdAt: now
  };
}

function buildDefaultRoomConfig(now = Date.now()): RoomConfig {
  return {
    roomCode: DEFAULT_ROOM_CODE,
    teacherEmail: DEFAULT_EMAIL,
    teacherName: DEFAULT_IDENTITY.guru,
    schoolName: DEFAULT_IDENTITY.sekolah,
    identity: JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
    objectives: JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
    quizSettings: JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS)),
    updatedAt: now
  };
}

async function getJson<T>(store: BlobStoreLike, key: string): Promise<T | null> {
  try {
    const data = await store.get(key, { type: 'json', consistency: 'strong' });
    return (data as T | null) ?? null;
  } catch {
    return null;
  }
}

async function listKeysByPrefix(store: BlobStoreLike, prefix: string): Promise<string[]> {
  const keys: string[] = [];
  const raw = store.list({ prefix, paginate: true });
  const resolved = raw && typeof (raw as Promise<unknown>).then === 'function' ? await raw : raw;
  if (resolved && Symbol.asyncIterator in Object(resolved)) {
    for await (const page of resolved as AsyncIterable<{ blobs: Array<{ key: string }> }>) {
      for (const b of page.blobs || []) {
        if (b?.key) keys.push(b.key);
      }
    }
  } else {
    const single = resolved as { blobs?: Array<{ key: string }> } | null;
    for (const b of single?.blobs || []) {
      if (b?.key) keys.push(b.key);
    }
  }
  return keys;
}

async function ensureDefaultSeeded(store: BlobStoreLike): Promise<void> {
  const defaultRoom = await getJson<RoomConfig>(store, `rooms/${DEFAULT_ROOM_CODE}`);
  if (defaultRoom) return;
  const now = Date.now();
  const acc = buildDefaultTeacherAccount(now);
  const room = buildDefaultRoomConfig(now);
  await Promise.all([
    store.setJSON(`accounts/${acc.emailKey}`, acc),
    store.setJSON(`rooms/${DEFAULT_ROOM_CODE}`, room),
    store.setJSON(`aliases/${compactRoomKey(DEFAULT_ROOM_CODE)}`, { roomCode: DEFAULT_ROOM_CODE }),
    store.setJSON(`questions/${DEFAULT_ROOM_CODE}`, buildDefaultQuestions(DEFAULT_ROOM_CODE, now))
  ]);
}

async function resolveExistingRoomCode(store: BlobStoreLike, rawInput: string): Promise<string | null> {
  const normalized = sanitizeRoomCode(rawInput);
  if (!normalized) return null;

  if (compactRoomKey(normalized) === compactRoomKey(DEFAULT_ROOM_CODE)) {
    await ensureDefaultSeeded(store);
    return DEFAULT_ROOM_CODE;
  }

  // 1. Direct exact room lookup
  const direct = await getJson<RoomConfig>(store, `rooms/${normalized}`);
  if (direct) return direct.roomCode || normalized;

  // 2. O(1) compact alias lookup (handles TF9CD92B -> TF-9CD92B, lowercase, spaces, Unicode dashes)
  const compact = compactRoomKey(normalized);
  if (!compact) return null;
  const alias = await getJson<{ roomCode?: string }>(store, `aliases/${compact}`);
  if (alias?.roomCode) {
    const aliasedRoom = await getJson<RoomConfig>(store, `rooms/${alias.roomCode}`);
    if (aliasedRoom) return aliasedRoom.roomCode || alias.roomCode;
  }

  // 3. Fallback scan of existing room keys if alias was not written yet
  const roomKeys = await listKeysByPrefix(store, 'rooms/');
  for (const rk of roomKeys) {
    const code = rk.slice('rooms/'.length);
    if (compactRoomKey(code) === compact) {
      await store.setJSON(`aliases/${compact}`, { roomCode: code }).catch(() => {});
      return code;
    }
  }

  return null;
}

async function ensureRoomRecord(store: BlobStoreLike, rawRoomCode: string): Promise<RoomConfig> {
  const existingCode = await resolveExistingRoomCode(store, rawRoomCode);
  const canonical = existingCode || sanitizeRoomCode(rawRoomCode);
  let room = await getJson<RoomConfig>(store, `rooms/${canonical}`);
  if (!room) {
    const now = Date.now();
    room = {
      roomCode: canonical,
      teacherEmail: '',
      teacherName: DEFAULT_IDENTITY.guru,
      schoolName: DEFAULT_IDENTITY.sekolah,
      identity: JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
      objectives: JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
      quizSettings: JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS)),
      updatedAt: now
    };
    await Promise.all([
      store.setJSON(`rooms/${canonical}`, room),
      store.setJSON(`aliases/${compactRoomKey(canonical)}`, { roomCode: canonical })
    ]);
  }
  const existingQuestions = await getJson<QuizQuestion[]>(store, `questions/${canonical}`);
  if (!Array.isArray(existingQuestions)) {
    await store.setJSON(`questions/${canonical}`, buildDefaultQuestions(canonical));
  }
  return room;
}

async function getRoomQuestions(store: BlobStoreLike, roomCode: string): Promise<QuizQuestion[]> {
  const list = await getJson<QuizQuestion[]>(store, `questions/${roomCode}`);
  if (Array.isArray(list)) return sortQuestions(list);
  return [];
}

async function getRoomResults(store: BlobStoreLike, roomCode: string): Promise<QuizResultRecord[]> {
  const prefix = `results/${roomCode}/`;
  const keys = await listKeysByPrefix(store, prefix);
  if (keys.length === 0) return [];

  const records: QuizResultRecord[] = [];
  const BATCH_SIZE = 25;
  for (let i = 0; i < keys.length; i += BATCH_SIZE) {
    const batch = keys.slice(i, i + BATCH_SIZE);
    const items = await Promise.all(batch.map((k) => getJson<QuizResultRecord>(store, k)));
    for (const item of items) {
      if (item && item.studentName) {
        records.push({ ...item, roomCode });
      }
    }
  }
  return sortResults(records);
}

function extractApiSegments(requestUrl: string): string[] {
  const url = new URL(requestUrl);
  let pathname = url.pathname;
  if (pathname.startsWith('/.netlify/functions/api')) {
    pathname = pathname.slice('/.netlify/functions/api'.length);
  } else if (pathname.startsWith('/api')) {
    pathname = pathname.slice('/api'.length);
  }
  return pathname
    .split('/')
    .filter(Boolean)
    .map((s) => decodeURIComponent(s));
}

async function parseJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const text = await request.text();
    if (!text) return {};
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function createApiHandler(getStoreFn: () => BlobStoreLike) {
  return async function handleRequest(request: Request, _context?: Context): Promise<Response> {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: JSON_HEADERS });
    }

    const segments = extractApiSegments(request.url);
    const method = request.method.toUpperCase();

    // GET /api/health
    if (segments.length === 1 && segments[0] === 'health' && method === 'GET') {
      return jsonResponse({
        ok: true,
        status: 'online',
        runtime: 'netlify',
        supportsSSE: false,
        storage: 'netlify-blobs',
        timestamp: Date.now()
      });
    }

    let store: BlobStoreLike;
    try {
      store = getStoreFn();
    } catch (err) {
      console.error('[Netlify API] Failed to initialize Netlify Blobs store:', err);
      return jsonResponse({ ok: false, error: 'Penyimpanan Netlify Blobs belum siap.' }, 500);
    }

    try {
      // ==================== ACCOUNTS ====================
      // GET /api/accounts/:emailKey
      if (segments[0] === 'accounts' && segments.length === 2 && method === 'GET') {
        const emailKey = sanitizeKey(segments[1]);
        if (emailKey === sanitizeKey(DEFAULT_EMAIL)) {
          await ensureDefaultSeeded(store);
        }
        const account = await getJson<TeacherAccount>(store, `accounts/${emailKey}`);
        if (!account) {
          return jsonResponse({ ok: false, error: 'Akun tidak ditemukan' }, 404);
        }
        return jsonResponse({ ok: true, account });
      }

      // POST /api/accounts
      if (segments[0] === 'accounts' && segments.length === 1 && method === 'POST') {
        const body = await parseJsonBody(request);
        const account = body.account as Partial<TeacherAccount> | undefined;
        const initialRoom = body.initialRoom as Partial<RoomConfig> | undefined;
        const initialQuestions = body.initialQuestions as QuizQuestion[] | undefined;

        const emailKey = sanitizeKey(String(body.emailKey || account?.emailKey || account?.email || ''));
        const roomCode = sanitizeRoomCode(String(account?.roomCode || initialRoom?.roomCode || ''));

        if (!emailKey || !roomCode || !account?.email || !account?.passwordHash) {
          return jsonResponse({ ok: false, error: 'Data akun guru tidak lengkap.' }, 400);
        }

        if (emailKey === sanitizeKey(DEFAULT_EMAIL)) {
          await ensureDefaultSeeded(store);
        }

        const existingAcc = await getJson<TeacherAccount>(store, `accounts/${emailKey}`);
        if (existingAcc) {
          await ensureRoomRecord(store, existingAcc.roomCode);
          return jsonResponse(
            { ok: false, error: 'Email ini sudah terdaftar.', account: existingAcc },
            409
          );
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
            ...JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
            guru: normalizedAccount.name,
            sekolah: normalizedAccount.school
          },
          objectives: Array.isArray(initialRoom?.objectives)
            ? initialRoom.objectives
            : JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
          quizSettings: initialRoom?.quizSettings
            ? { ...DEFAULT_QUIZ_SETTINGS, ...initialRoom.quizSettings }
            : JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS)),
          updatedAt: now
        };

        const seedQuestions: QuizQuestion[] = Array.isArray(initialQuestions) && initialQuestions.length > 0
          ? initialQuestions.map((q, idx) => ({
              ...q,
              roomCode,
              createdAt: Number(q.createdAt) || now - (initialQuestions.length - idx) * 1000
            }))
          : buildDefaultQuestions(roomCode, now);

        await Promise.all([
          store.setJSON(`accounts/${emailKey}`, normalizedAccount),
          store.setJSON(`rooms/${roomCode}`, normalizedRoom),
          store.setJSON(`aliases/${compactRoomKey(roomCode)}`, { roomCode }),
          store.setJSON(`questions/${roomCode}`, sortQuestions(seedQuestions))
        ]);

        return jsonResponse({ ok: true, account: normalizedAccount, room: normalizedRoom }, 201);
      }

      // ==================== ROOMS ====================
      if (segments[0] === 'rooms' && segments.length >= 2) {
        const rawRoomParam = segments[1];
        const subRoute = segments[2] || '';
        const subId = segments[3] || '';

        // GET /api/rooms/:roomCode/events (SSE not held open on serverless — client polls automatically)
        if (subRoute === 'events' && method === 'GET') {
          return new Response(null, { status: 204, headers: JSON_HEADERS });
        }

        // GET /api/rooms/:roomCode
        if (!subRoute && method === 'GET') {
          const resolved = await resolveExistingRoomCode(store, rawRoomParam);
          if (!resolved) {
            return jsonResponse({ ok: false, error: 'Kode Kelas tidak ditemukan.' }, 404);
          }
          const [room, questions, results] = await Promise.all([
            getJson<RoomConfig>(store, `rooms/${resolved}`),
            getRoomQuestions(store, resolved),
            getRoomResults(store, resolved)
          ]);
          if (!room) {
            return jsonResponse({ ok: false, error: 'Kode Kelas tidak ditemukan.' }, 404);
          }
          return jsonResponse({
            ok: true,
            roomCode: resolved,
            room,
            questions,
            results
          });
        }

        // PUT /api/rooms/:roomCode
        if (!subRoute && method === 'PUT') {
          const requested = sanitizeRoomCode(rawRoomParam);
          if (!requested) {
            return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
          }
          const canonical = (await resolveExistingRoomCode(store, requested)) || requested;
          const existing = await getJson<RoomConfig>(store, `rooms/${canonical}`);
          const payload = (await parseJsonBody(request)) as Partial<RoomConfig>;

          const updated: RoomConfig = {
            roomCode: canonical,
            teacherEmail: payload.teacherEmail ?? existing?.teacherEmail ?? '',
            teacherName: payload.teacherName ?? payload.identity?.guru ?? existing?.teacherName ?? DEFAULT_IDENTITY.guru,
            schoolName: payload.schoolName ?? payload.identity?.sekolah ?? existing?.schoolName ?? DEFAULT_IDENTITY.sekolah,
            identity: payload.identity ?? existing?.identity ?? JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
            objectives: Array.isArray(payload.objectives)
              ? payload.objectives
              : (existing?.objectives ?? JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES))),
            quizSettings: payload.quizSettings
              ? { ...DEFAULT_QUIZ_SETTINGS, ...payload.quizSettings }
              : (existing?.quizSettings ?? JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS))),
            updatedAt: Date.now()
          };

          await Promise.all([
            store.setJSON(`rooms/${canonical}`, updated),
            store.setJSON(`aliases/${compactRoomKey(canonical)}`, { roomCode: canonical })
          ]);

          const existingQ = await getJson<QuizQuestion[]>(store, `questions/${canonical}`);
          if (!Array.isArray(existingQ)) {
            await store.setJSON(`questions/${canonical}`, buildDefaultQuestions(canonical));
          }

          return jsonResponse({ ok: true, room: updated });
        }

        // POST /api/rooms/:roomCode/sync
        if (subRoute === 'sync' && method === 'POST') {
          const requested = sanitizeRoomCode(rawRoomParam);
          if (!requested) {
            return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
          }
          const canonical = (await resolveExistingRoomCode(store, requested)) || requested;
          const body = await parseJsonBody(request);
          const account = body.account as Partial<TeacherAccount> | undefined;
          const room = body.room as Partial<RoomConfig> | undefined;
          const incomingQuestions = body.questions as QuizQuestion[] | undefined;
          const replaceQuestions = Boolean(body.replaceQuestions);
          const now = Date.now();

          if (account && account.email && account.passwordHash) {
            const emailKey = sanitizeKey(String(account.emailKey || account.email));
            const existingAcc = await getJson<TeacherAccount>(store, `accounts/${emailKey}`);
            if (!existingAcc || existingAcc.passwordHash === String(account.passwordHash)) {
              const syncedAcc: TeacherAccount = {
                email: String(account.email).trim().toLowerCase(),
                emailKey,
                passwordHash: String(account.passwordHash),
                name: String(account.name || existingAcc?.name || DEFAULT_IDENTITY.guru).trim(),
                school: String(account.school || existingAcc?.school || DEFAULT_IDENTITY.sekolah).trim(),
                roomCode: canonical,
                createdAt: Number(account.createdAt || existingAcc?.createdAt) || now
              };
              await store.setJSON(`accounts/${emailKey}`, syncedAcc);
            }
          }

          const existingRoom = await getJson<RoomConfig>(store, `rooms/${canonical}`);
          const updatedRoom: RoomConfig = {
            roomCode: canonical,
            teacherEmail: room?.teacherEmail ?? account?.email ?? existingRoom?.teacherEmail ?? '',
            teacherName: room?.teacherName ?? room?.identity?.guru ?? account?.name ?? existingRoom?.teacherName ?? DEFAULT_IDENTITY.guru,
            schoolName: room?.schoolName ?? room?.identity?.sekolah ?? account?.school ?? existingRoom?.schoolName ?? DEFAULT_IDENTITY.sekolah,
            identity: room?.identity ?? existingRoom?.identity ?? {
              ...JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
              guru: account?.name || DEFAULT_IDENTITY.guru,
              sekolah: account?.school || DEFAULT_IDENTITY.sekolah
            },
            objectives: Array.isArray(room?.objectives)
              ? room.objectives
              : (existingRoom?.objectives ?? JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES))),
            quizSettings: room?.quizSettings
              ? { ...DEFAULT_QUIZ_SETTINGS, ...room.quizSettings }
              : (existingRoom?.quizSettings ?? JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS))),
            updatedAt: now
          };

          const existingQuestions = await getRoomQuestions(store, canonical);
          let finalQuestions = existingQuestions;
          if (Array.isArray(incomingQuestions) && incomingQuestions.length > 0) {
            if (replaceQuestions || existingQuestions.length === 0) {
              finalQuestions = sortQuestions(
                incomingQuestions
                  .filter((q) => q && q.question)
                  .map((q, idx) => ({
                    ...q,
                    id: Number(q.id) || now + idx,
                    roomCode: canonical,
                    createdAt: Number(q.createdAt) || now - (incomingQuestions.length - idx) * 1000
                  }))
              );
            } else {
              const map = new Map<number, QuizQuestion>();
              for (const q of existingQuestions) map.set(Number(q.id), q);
              for (let i = 0; i < incomingQuestions.length; i++) {
                const q = incomingQuestions[i];
                if (!q || !q.question) continue;
                const id = Number(q.id) || now + i;
                if (!map.has(id)) {
                  map.set(id, { ...q, id, roomCode: canonical, createdAt: Number(q.createdAt) || now + i });
                }
              }
              finalQuestions = sortQuestions(Array.from(map.values()));
            }
          } else if (existingQuestions.length === 0) {
            finalQuestions = buildDefaultQuestions(canonical, now);
          }

          await Promise.all([
            store.setJSON(`rooms/${canonical}`, updatedRoom),
            store.setJSON(`aliases/${compactRoomKey(canonical)}`, { roomCode: canonical }),
            store.setJSON(`questions/${canonical}`, finalQuestions)
          ]);

          const results = await getRoomResults(store, canonical);
          return jsonResponse({
            ok: true,
            roomCode: canonical,
            room: updatedRoom,
            questions: finalQuestions,
            results
          });
        }

        // POST /api/rooms/:roomCode/bootstrap
        if (subRoute === 'bootstrap' && method === 'POST') {
          const requested = sanitizeRoomCode(rawRoomParam);
          if (!requested || !/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(requested)) {
            return jsonResponse({ ok: false, error: 'Format Kode Kelas tidak valid.' }, 400);
          }

          const existingCode = await resolveExistingRoomCode(store, requested);
          if (existingCode) {
            const [room, questions, results] = await Promise.all([
              getJson<RoomConfig>(store, `rooms/${existingCode}`),
              getRoomQuestions(store, existingCode),
              getRoomResults(store, existingCode)
            ]);
            if (room) {
              return jsonResponse({
                ok: true,
                bootstrapped: false,
                roomCode: existingCode,
                room,
                questions,
                results
              });
            }
          }

          const payload = await parseJsonBody(request);
          const identityPayload = payload.identity as Partial<RoomConfig['identity']> | undefined;
          const teacherName = String(payload.teacherName || identityPayload?.guru || '').trim();
          if (!teacherName) {
            return jsonResponse({ ok: false, error: 'Data ruang kelas tidak lengkap.' }, 400);
          }

          const now = Date.now();
          const schoolName = String(payload.schoolName || identityPayload?.sekolah || DEFAULT_IDENTITY.sekolah).trim();
          const identity = {
            ...JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
            ...(identityPayload || {}),
            guru: teacherName,
            sekolah: schoolName
          };
          const quizSettings = payload.quizSettings
            ? { ...DEFAULT_QUIZ_SETTINGS, ...(payload.quizSettings as Partial<RoomConfig['quizSettings']>) }
            : JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS));

          const newRoom: RoomConfig = {
            roomCode: requested,
            teacherEmail: '',
            teacherName,
            schoolName,
            identity,
            objectives: JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
            quizSettings,
            updatedAt: now
          };

          const baseQuestions = buildDefaultQuestions(requested, now);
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
          await Promise.all([
            store.setJSON(`rooms/${requested}`, newRoom),
            store.setJSON(`aliases/${compactRoomKey(requested)}`, { roomCode: requested }),
            store.setJSON(`questions/${requested}`, sortedQuestions)
          ]);

          return jsonResponse(
            {
              ok: true,
              bootstrapped: true,
              roomCode: requested,
              room: newRoom,
              questions: sortedQuestions,
              results: []
            },
            201
          );
        }

        // ==================== QUESTIONS ====================
        if (subRoute === 'questions') {
          // GET /api/rooms/:roomCode/questions
          if (!subId && method === 'GET') {
            const resolved = (await resolveExistingRoomCode(store, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
            const questions = await getRoomQuestions(store, resolved);
            return jsonResponse({ ok: true, questions });
          }

          // POST /api/rooms/:roomCode/questions/batch
          if (subId === 'batch' && method === 'POST') {
            const requested = sanitizeRoomCode(rawRoomParam);
            if (!requested) return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
            const body = await parseJsonBody(request);
            const incoming = Array.isArray(body.questions) ? (body.questions as QuizQuestion[]) : [];
            const room = await ensureRoomRecord(store, requested);
            const roomCode = room.roomCode;
            const existing = await getRoomQuestions(store, roomCode);

            const map = new Map<number, QuizQuestion>();
            for (const q of existing) map.set(Number(q.id), q);
            const now = Date.now();
            for (let i = 0; i < incoming.length; i++) {
              const q = incoming[i];
              if (!q || !q.question) continue;
              const id = Number(q.id) || now + i;
              map.set(id, { ...q, id, roomCode, createdAt: Number(q.createdAt) || now + i });
            }

            const sorted = sortQuestions(Array.from(map.values()));
            await store.setJSON(`questions/${roomCode}`, sorted);
            return jsonResponse({ ok: true, questions: sorted });
          }

          // PUT /api/rooms/:roomCode/questions
          if (!subId && method === 'PUT') {
            const requested = sanitizeRoomCode(rawRoomParam);
            if (!requested) return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
            const body = await parseJsonBody(request);
            const incoming = Array.isArray(body.questions) ? (body.questions as QuizQuestion[]) : [];
            const room = await ensureRoomRecord(store, requested);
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
            await store.setJSON(`questions/${roomCode}`, sorted);
            return jsonResponse({ ok: true, questions: sorted });
          }

          // DELETE /api/rooms/:roomCode/questions/:id
          if (subId && method === 'DELETE') {
            const roomCode = (await resolveExistingRoomCode(store, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
            const qid = Number(subId);
            const existing = await getRoomQuestions(store, roomCode);
            const filtered = sortQuestions(existing.filter((q) => Number(q.id) !== qid));
            await store.setJSON(`questions/${roomCode}`, filtered);
            return jsonResponse({ ok: true, questions: filtered });
          }
        }

        // ==================== STUDENT RESULTS ====================
        if (subRoute === 'results') {
          // GET /api/rooms/:roomCode/results
          if (!subId && method === 'GET') {
            const resolved = (await resolveExistingRoomCode(store, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
            const results = await getRoomResults(store, resolved);
            return jsonResponse({ ok: true, roomCode: resolved, results });
          }

          // POST /api/rooms/:roomCode/results (atomic per-result key -> zero race conditions!)
          if (!subId && method === 'POST') {
            const requested = sanitizeRoomCode(rawRoomParam);
            const body = await parseJsonBody(request);
            const result = body.result as QuizResultRecord | undefined;
            if (!requested || !result || !result.studentName) {
              return jsonResponse({ ok: false, error: 'Data hasil kuis tidak lengkap.' }, 400);
            }

            const room = await ensureRoomRecord(store, requested);
            const roomCode = room.roomCode;
            const id = Number(result.id) || (Date.now() * 1000 + Math.floor(Math.random() * 1000));
            const record: QuizResultRecord = {
              ...result,
              id,
              roomCode
            };

            await store.setJSON(`results/${roomCode}/${id}`, record);
            const results = await getRoomResults(store, roomCode);
            return jsonResponse({ ok: true, roomCode, result: record, results }, 201);
          }

          // DELETE /api/rooms/:roomCode/results/:id
          if (subId && method === 'DELETE') {
            const roomCode = (await resolveExistingRoomCode(store, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
            const rid = String(Number(subId) || subId);
            await store.delete(`results/${roomCode}/${rid}`).catch(() => {});
            const results = await getRoomResults(store, roomCode);
            return jsonResponse({ ok: true, results });
          }

          // DELETE /api/rooms/:roomCode/results (clear all results in room)
          if (!subId && method === 'DELETE') {
            const roomCode = (await resolveExistingRoomCode(store, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
            const keys = await listKeysByPrefix(store, `results/${roomCode}/`);
            const BATCH_SIZE = 25;
            for (let i = 0; i < keys.length; i += BATCH_SIZE) {
              await Promise.all(keys.slice(i, i + BATCH_SIZE).map((k) => store.delete(k).catch(() => {})));
            }
            return jsonResponse({ ok: true, results: [] });
          }
        }
      }

      return jsonResponse({ ok: false, error: 'Endpoint API tidak ditemukan.' }, 404);
    } catch (err) {
      console.error('[Netlify API] Unhandled error:', err);
      return jsonResponse({ ok: false, error: 'Terjadi kesalahan pada server.' }, 500);
    }
  };
}

export default createApiHandler(() => getStore({ name: STORE_NAME, consistency: 'strong' }) as unknown as BlobStoreLike);
