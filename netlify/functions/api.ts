import { createClient, type SupabaseClient } from '@supabase/supabase-js';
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

const DEFAULT_EMAIL = 'lachidir@smkn5konsel.sch.id';
const DEFAULT_ROOM_CODE = 'TF-SMKN5K';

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

function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!url || !serviceKey) {
    throw new Error('SUPABASE_URL atau SUPABASE_SERVICE_ROLE_KEY belum dikonfigurasi.');
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

function throwIfDbError(error: { message: string } | null, context: string): void {
  if (error) {
    throw new Error(`[Supabase:${context}] ${error.message}`);
  }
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
    id: Number(q.id) || now + idx + 1,
    roomCode,
    createdAt: now - (DEFAULT_QUESTIONS.length - idx) * 1000
  }));
}

// ==================== MAPPERS DB <-> APP ====================
function mapAccountRow(row: Record<string, unknown>): TeacherAccount {
  return {
    email: String(row.email || ''),
    emailKey: String(row.email_key || ''),
    passwordHash: String(row.password_hash || ''),
    name: String(row.name || DEFAULT_IDENTITY.guru),
    school: String(row.school || DEFAULT_IDENTITY.sekolah),
    roomCode: String(row.room_code || DEFAULT_ROOM_CODE),
    createdAt: Number(row.created_at || Date.now())
  };
}

function mapRoomRow(row: Record<string, unknown>): RoomConfig {
  const identity =
    row.identity && typeof row.identity === 'object' && Object.keys(row.identity as object).length > 0
      ? (row.identity as RoomConfig['identity'])
      : {
          ...JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
          guru: String(row.teacher_name || DEFAULT_IDENTITY.guru),
          sekolah: String(row.school_name || DEFAULT_IDENTITY.sekolah)
        };

  const objectives =
    Array.isArray(row.objectives) && row.objectives.length > 0
      ? (row.objectives as RoomConfig['objectives'])
      : JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES));

  const quizSettings =
    row.quiz_settings && typeof row.quiz_settings === 'object' && Object.keys(row.quiz_settings as object).length > 0
      ? { ...DEFAULT_QUIZ_SETTINGS, ...(row.quiz_settings as Partial<RoomConfig['quizSettings']>) }
      : JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS));

  return {
    roomCode: String(row.room_code || ''),
    teacherEmail: String(row.teacher_email || ''),
    teacherName: String(row.teacher_name || DEFAULT_IDENTITY.guru),
    schoolName: String(row.school_name || DEFAULT_IDENTITY.sekolah),
    identity,
    objectives,
    quizSettings,
    updatedAt: Number(row.updated_at || Date.now())
  };
}

function mapQuestionRow(row: Record<string, unknown>): QuizQuestion {
  const payload = (row.payload && typeof row.payload === 'object' ? row.payload : {}) as Record<string, unknown>;
  return {
    ...payload,
    id: Number(row.id),
    roomCode: String(row.room_code || ''),
    topic: String(row.topic ?? payload.topic ?? ''),
    type: (row.type ?? payload.type ?? 'pg') as QuizQuestion['type'],
    question: String(row.question ?? payload.question ?? ''),
    createdAt: Number(row.created_at || payload.createdAt || Date.now())
  } as QuizQuestion;
}

function buildUniqueQuestionRows(roomCode: string, questions: QuizQuestion[], baseTime: number) {
  const map = new Map<number, ReturnType<typeof toSingleQuestionRow>>();
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q || !q.question) continue;
    let id = Number(q.id) || baseTime + i + 1;
    while (map.has(id)) {
      id += 1;
    }
    map.set(id, toSingleQuestionRow(roomCode, { ...q, id }, baseTime + i));
  }
  return Array.from(map.values());
}

function toSingleQuestionRow(roomCode: string, q: QuizQuestion, fallbackTime: number) {
  const id = Number(q.id) || fallbackTime;
  const createdAt = Number(q.createdAt) || fallbackTime;
  return {
    id,
    room_code: roomCode,
    topic: String(q.topic || ''),
    type: String(q.type || 'pg'),
    question: String(q.question || ''),
    payload: { ...q, id, roomCode, createdAt },
    created_at: createdAt
  };
}

function mapResultRow(row: Record<string, unknown>): QuizResultRecord {
  const payload = (row.payload && typeof row.payload === 'object' ? row.payload : {}) as Record<string, unknown>;
  return {
    ...payload,
    id: Number(row.id),
    roomCode: String(row.room_code || ''),
    studentName: String(row.student_name ?? payload.studentName ?? ''),
    studentClass: String(row.student_class ?? payload.studentClass ?? ''),
    score: Number(row.score ?? payload.score ?? 0),
    correctCount: Number(row.correct_count ?? payload.correctCount ?? 0),
    totalQuestions: Number(row.total_questions ?? payload.totalQuestions ?? 0)
  } as QuizResultRecord;
}

// ==================== DB HELPERS ====================
async function ensureDefaultSeeded(supabase: SupabaseClient): Promise<void> {
  const { data: existingRoom, error: roomSelErr } = await supabase
    .from('rooms')
    .select('room_code')
    .eq('room_code', DEFAULT_ROOM_CODE)
    .maybeSingle();
  throwIfDbError(roomSelErr, 'ensureDefaultSeeded.selectRoom');

  const now = Date.now();
  if (!existingRoom) {
    const emailKey = sanitizeKey(DEFAULT_EMAIL);
    const { error: accErr } = await supabase.from('teacher_accounts').upsert({
      email_key: emailKey,
      email: DEFAULT_EMAIL,
      password_hash: simplePasswordHash('123456'),
      name: DEFAULT_IDENTITY.guru,
      school: DEFAULT_IDENTITY.sekolah,
      room_code: DEFAULT_ROOM_CODE,
      created_at: now
    });
    throwIfDbError(accErr, 'ensureDefaultSeeded.upsertAccount');

    const { error: roomInsErr } = await supabase.from('rooms').upsert({
      room_code: DEFAULT_ROOM_CODE,
      teacher_email: DEFAULT_EMAIL,
      teacher_name: DEFAULT_IDENTITY.guru,
      school_name: DEFAULT_IDENTITY.sekolah,
      identity: DEFAULT_IDENTITY,
      objectives: DEFAULT_OBJECTIVES,
      quiz_settings: DEFAULT_QUIZ_SETTINGS,
      updated_at: now
    });
    throwIfDbError(roomInsErr, 'ensureDefaultSeeded.upsertRoom');
  }

  const { count, error: countErr } = await supabase
    .from('quiz_questions')
    .select('id', { count: 'exact', head: true })
    .eq('room_code', DEFAULT_ROOM_CODE);
  throwIfDbError(countErr, 'ensureDefaultSeeded.countQuestions');

  if (!count || count === 0) {
    const rows = buildUniqueQuestionRows(DEFAULT_ROOM_CODE, buildDefaultQuestions(DEFAULT_ROOM_CODE, now), now);
    const { error: qErr } = await supabase.from('quiz_questions').upsert(rows);
    throwIfDbError(qErr, 'ensureDefaultSeeded.upsertQuestions');
  }
}

async function resolveExistingRoomCode(supabase: SupabaseClient, rawInput: string): Promise<string | null> {
  const normalized = sanitizeRoomCode(rawInput);
  if (!normalized) return null;

  const compact = compactRoomKey(normalized);
  if (compact === compactRoomKey(DEFAULT_ROOM_CODE)) {
    await ensureDefaultSeeded(supabase);
    return DEFAULT_ROOM_CODE;
  }

  const { data: direct, error: directErr } = await supabase
    .from('rooms')
    .select('room_code')
    .eq('room_code', normalized)
    .maybeSingle();
  throwIfDbError(directErr, 'resolveExistingRoomCode.direct');
  if (direct?.room_code) return String(direct.room_code);

  if (!compact) return null;
  const { data: byCompact, error: compactErr } = await supabase
    .from('rooms')
    .select('room_code')
    .eq('compact_code', compact)
    .maybeSingle();
  throwIfDbError(compactErr, 'resolveExistingRoomCode.compact');

  return byCompact?.room_code ? String(byCompact.room_code) : null;
}

async function ensureRoomRecord(supabase: SupabaseClient, rawRoomCode: string): Promise<RoomConfig> {
  const existingCode = await resolveExistingRoomCode(supabase, rawRoomCode);
  const canonical = existingCode || sanitizeRoomCode(rawRoomCode);

  const { data: roomRow, error: selErr } = await supabase
    .from('rooms')
    .select('*')
    .eq('room_code', canonical)
    .maybeSingle();
  throwIfDbError(selErr, 'ensureRoomRecord.select');

  const now = Date.now();
  let room: RoomConfig;

  if (!roomRow) {
    const newRow = {
      room_code: canonical,
      teacher_email: '',
      teacher_name: DEFAULT_IDENTITY.guru,
      school_name: DEFAULT_IDENTITY.sekolah,
      identity: DEFAULT_IDENTITY,
      objectives: DEFAULT_OBJECTIVES,
      quiz_settings: DEFAULT_QUIZ_SETTINGS,
      updated_at: now
    };
    const { error: insErr } = await supabase.from('rooms').insert(newRow);
    throwIfDbError(insErr, 'ensureRoomRecord.insert');
    room = mapRoomRow(newRow);
  } else {
    room = mapRoomRow(roomRow);
  }

  const { count, error: countErr } = await supabase
    .from('quiz_questions')
    .select('id', { count: 'exact', head: true })
    .eq('room_code', canonical);
  throwIfDbError(countErr, 'ensureRoomRecord.countQuestions');

  if (!count || count === 0) {
    const rows = buildUniqueQuestionRows(canonical, buildDefaultQuestions(canonical, now), now);
    const { error: qErr } = await supabase.from('quiz_questions').upsert(rows);
    throwIfDbError(qErr, 'ensureRoomRecord.upsertQuestions');
  }

  return room;
}

async function getRoomQuestions(supabase: SupabaseClient, roomCode: string): Promise<QuizQuestion[]> {
  const { data, error } = await supabase
    .from('quiz_questions')
    .select('*')
    .eq('room_code', roomCode)
    .order('created_at', { ascending: false });
  throwIfDbError(error, 'getRoomQuestions');

  if (!Array.isArray(data)) return [];
  return sortQuestions(data.map((r) => mapQuestionRow(r)));
}

async function getRoomResults(supabase: SupabaseClient, roomCode: string): Promise<QuizResultRecord[]> {
  const { data, error } = await supabase
    .from('quiz_results')
    .select('*')
    .eq('room_code', roomCode)
    .order('id', { ascending: false });
  throwIfDbError(error, 'getRoomResults');

  if (!Array.isArray(data)) return [];
  return sortResults(data.map((r) => mapResultRow(r)));
}

async function replaceRoomQuestionsSafely(
  supabase: SupabaseClient,
  roomCode: string,
  questions: QuizQuestion[],
  baseTime: number
): Promise<void> {
  const rows = buildUniqueQuestionRows(roomCode, questions, baseTime);
  if (rows.length === 0) {
    const { error } = await supabase.from('quiz_questions').delete().eq('room_code', roomCode);
    throwIfDbError(error, 'replaceRoomQuestionsSafely.deleteAll');
    return;
  }

  const { error: upsertErr } = await supabase.from('quiz_questions').upsert(rows);
  throwIfDbError(upsertErr, 'replaceRoomQuestionsSafely.upsert');

  const keepIds = rows.map((r) => r.id);
  const { error: cleanupErr } = await supabase
    .from('quiz_questions')
    .delete()
    .eq('room_code', roomCode)
    .not('id', 'in', `(${keepIds.join(',')})`);
  throwIfDbError(cleanupErr, 'replaceRoomQuestionsSafely.cleanup');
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

export default async function handleRequest(request: Request, _context?: Context): Promise<Response> {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: JSON_HEADERS });
  }

  const segments = extractApiSegments(request.url);
  const method = request.method.toUpperCase();

  if (segments.length === 1 && segments[0] === 'health' && method === 'GET') {
    return jsonResponse({
      ok: true,
      status: 'online',
      runtime: 'netlify',
      supportsSSE: false,
      storage: 'supabase',
      timestamp: Date.now()
    });
  }

  let supabase: SupabaseClient;
  try {
    supabase = getSupabaseAdmin();
  } catch (err) {
    console.error('[Supabase API] Init failed:', err);
    return jsonResponse({ ok: false, error: 'Konfigurasi database Supabase belum siap.' }, 500);
  }

  try {
    // ==================== ACCOUNTS ====================
    if (segments[0] === 'accounts' && segments.length === 2 && method === 'GET') {
      const emailKey = sanitizeKey(segments[1]);
      if (emailKey === sanitizeKey(DEFAULT_EMAIL)) {
        await ensureDefaultSeeded(supabase);
      }
      const { data, error } = await supabase
        .from('teacher_accounts')
        .select('*')
        .eq('email_key', emailKey)
        .maybeSingle();
      throwIfDbError(error, 'GET /accounts/:emailKey');

      if (!data) {
        return jsonResponse({ ok: false, error: 'Akun tidak ditemukan' }, 404);
      }
      return jsonResponse({ ok: true, account: mapAccountRow(data) });
    }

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
        await ensureDefaultSeeded(supabase);
      }

      const { data: existingAcc, error: checkErr } = await supabase
        .from('teacher_accounts')
        .select('*')
        .eq('email_key', emailKey)
        .maybeSingle();
      throwIfDbError(checkErr, 'POST /accounts checkExisting');

      if (existingAcc) {
        const mapped = mapAccountRow(existingAcc);
        await ensureRoomRecord(supabase, mapped.roomCode);
        return jsonResponse({ ok: false, error: 'Email ini sudah terdaftar.', account: mapped }, 409);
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

      const seedQuestions: QuizQuestion[] =
        Array.isArray(initialQuestions) && initialQuestions.length > 0
          ? initialQuestions.map((q, idx) => ({
              ...q,
              roomCode,
              createdAt: Number(q.createdAt) || now - (initialQuestions.length - idx) * 1000
            }))
          : buildDefaultQuestions(roomCode, now);

      const { error: accInsErr } = await supabase.from('teacher_accounts').insert({
        email_key: normalizedAccount.emailKey,
        email: normalizedAccount.email,
        password_hash: normalizedAccount.passwordHash,
        name: normalizedAccount.name,
        school: normalizedAccount.school,
        room_code: normalizedAccount.roomCode,
        created_at: normalizedAccount.createdAt
      });
      throwIfDbError(accInsErr, 'POST /accounts insertAccount');

      const { error: roomUpsErr } = await supabase.from('rooms').upsert({
        room_code: normalizedRoom.roomCode,
        teacher_email: normalizedRoom.teacherEmail,
        teacher_name: normalizedRoom.teacherName,
        school_name: normalizedRoom.schoolName,
        identity: normalizedRoom.identity,
        objectives: normalizedRoom.objectives,
        quiz_settings: normalizedRoom.quizSettings,
        updated_at: normalizedRoom.updatedAt
      });
      throwIfDbError(roomUpsErr, 'POST /accounts upsertRoom');

      const questionRows = buildUniqueQuestionRows(roomCode, seedQuestions, now);
      const { error: qUpsErr } = await supabase.from('quiz_questions').upsert(questionRows);
      throwIfDbError(qUpsErr, 'POST /accounts upsertQuestions');

      return jsonResponse({ ok: true, account: normalizedAccount, room: normalizedRoom }, 201);
    }

    // ==================== ROOMS ====================
    if (segments[0] === 'rooms' && segments.length >= 2) {
      const rawRoomParam = segments[1];
      const subRoute = segments[2] || '';
      const subId = segments[3] || '';

      if (subRoute === 'events' && method === 'GET') {
        return new Response(null, { status: 204, headers: JSON_HEADERS });
      }

      if (!subRoute && method === 'GET') {
        const resolved = await resolveExistingRoomCode(supabase, rawRoomParam);
        if (!resolved) {
          return jsonResponse({ ok: false, error: 'Kode Kelas tidak ditemukan.' }, 404);
        }
        const [{ data: roomRow, error: roomErr }, questions, results] = await Promise.all([
          supabase.from('rooms').select('*').eq('room_code', resolved).maybeSingle(),
          getRoomQuestions(supabase, resolved),
          getRoomResults(supabase, resolved)
        ]);
        throwIfDbError(roomErr, 'GET /rooms/:roomCode');
        if (!roomRow) {
          return jsonResponse({ ok: false, error: 'Kode Kelas tidak ditemukan.' }, 404);
        }
        return jsonResponse({
          ok: true,
          roomCode: resolved,
          room: mapRoomRow(roomRow),
          questions,
          results
        });
      }

      if (!subRoute && method === 'PUT') {
        const requested = sanitizeRoomCode(rawRoomParam);
        if (!requested) {
          return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
        }
        const canonical = (await resolveExistingRoomCode(supabase, requested)) || requested;
        const { data: existingRow, error: selErr } = await supabase
          .from('rooms')
          .select('*')
          .eq('room_code', canonical)
          .maybeSingle();
        throwIfDbError(selErr, 'PUT /rooms/:roomCode select');
        const existing = existingRow ? mapRoomRow(existingRow) : null;
        const payload = (await parseJsonBody(request)) as Partial<RoomConfig>;

        const updated: RoomConfig = {
          roomCode: canonical,
          teacherEmail: payload.teacherEmail ?? existing?.teacherEmail ?? '',
          teacherName:
            payload.teacherName ?? payload.identity?.guru ?? existing?.teacherName ?? DEFAULT_IDENTITY.guru,
          schoolName:
            payload.schoolName ?? payload.identity?.sekolah ?? existing?.schoolName ?? DEFAULT_IDENTITY.sekolah,
          identity: payload.identity ?? existing?.identity ?? JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
          objectives: Array.isArray(payload.objectives)
            ? payload.objectives
            : existing?.objectives ?? JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
          quizSettings: payload.quizSettings
            ? { ...DEFAULT_QUIZ_SETTINGS, ...payload.quizSettings }
            : existing?.quizSettings ?? JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS)),
          updatedAt: Date.now()
        };

        const { error: upsErr } = await supabase.from('rooms').upsert({
          room_code: updated.roomCode,
          teacher_email: updated.teacherEmail,
          teacher_name: updated.teacherName,
          school_name: updated.schoolName,
          identity: updated.identity,
          objectives: updated.objectives,
          quiz_settings: updated.quizSettings,
          updated_at: updated.updatedAt
        });
        throwIfDbError(upsErr, 'PUT /rooms/:roomCode upsert');

        await ensureRoomRecord(supabase, canonical);
        return jsonResponse({ ok: true, room: updated });
      }

      if (subRoute === 'sync' && method === 'POST') {
        const requested = sanitizeRoomCode(rawRoomParam);
        if (!requested) {
          return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
        }
        const canonical = (await resolveExistingRoomCode(supabase, requested)) || requested;
        const body = await parseJsonBody(request);
        const account = body.account as Partial<TeacherAccount> | undefined;
        const room = body.room as Partial<RoomConfig> | undefined;
        const incomingQuestions = body.questions as QuizQuestion[] | undefined;
        const replaceQuestions = Boolean(body.replaceQuestions);
        const now = Date.now();

        if (account && account.email && account.passwordHash) {
          const emailKey = sanitizeKey(String(account.emailKey || account.email));
          const { data: existingAccRow, error: accSelErr } = await supabase
            .from('teacher_accounts')
            .select('*')
            .eq('email_key', emailKey)
            .maybeSingle();
          throwIfDbError(accSelErr, 'POST /sync selectAccount');

          if (!existingAccRow || existingAccRow.password_hash === String(account.passwordHash)) {
            const { error: accUpsErr } = await supabase.from('teacher_accounts').upsert({
              email_key: emailKey,
              email: String(account.email).trim().toLowerCase(),
              password_hash: String(account.passwordHash),
              name: String(account.name || existingAccRow?.name || DEFAULT_IDENTITY.guru).trim(),
              school: String(account.school || existingAccRow?.school || DEFAULT_IDENTITY.sekolah).trim(),
              room_code: canonical,
              created_at: Number(account.createdAt || existingAccRow?.created_at) || now
            });
            throwIfDbError(accUpsErr, 'POST /sync upsertAccount');
          }
        }

        const { data: existingRoomRow, error: roomSelErr } = await supabase
          .from('rooms')
          .select('*')
          .eq('room_code', canonical)
          .maybeSingle();
        throwIfDbError(roomSelErr, 'POST /sync selectRoom');
        const existingRoom = existingRoomRow ? mapRoomRow(existingRoomRow) : null;

        const updatedRoom: RoomConfig = {
          roomCode: canonical,
          teacherEmail: room?.teacherEmail ?? account?.email ?? existingRoom?.teacherEmail ?? '',
          teacherName:
            room?.teacherName ??
            room?.identity?.guru ??
            account?.name ??
            existingRoom?.teacherName ??
            DEFAULT_IDENTITY.guru,
          schoolName:
            room?.schoolName ??
            room?.identity?.sekolah ??
            account?.school ??
            existingRoom?.schoolName ??
            DEFAULT_IDENTITY.sekolah,
          identity:
            room?.identity ??
            existingRoom?.identity ?? {
              ...JSON.parse(JSON.stringify(DEFAULT_IDENTITY)),
              guru: account?.name || DEFAULT_IDENTITY.guru,
              sekolah: account?.school || DEFAULT_IDENTITY.sekolah
            },
          objectives: Array.isArray(room?.objectives)
            ? room.objectives
            : existingRoom?.objectives ?? JSON.parse(JSON.stringify(DEFAULT_OBJECTIVES)),
          quizSettings: room?.quizSettings
            ? { ...DEFAULT_QUIZ_SETTINGS, ...room.quizSettings }
            : existingRoom?.quizSettings ?? JSON.parse(JSON.stringify(DEFAULT_QUIZ_SETTINGS)),
          updatedAt: now
        };

        const { error: roomUpsErr } = await supabase.from('rooms').upsert({
          room_code: updatedRoom.roomCode,
          teacher_email: updatedRoom.teacherEmail,
          teacher_name: updatedRoom.teacherName,
          school_name: updatedRoom.schoolName,
          identity: updatedRoom.identity,
          objectives: updatedRoom.objectives,
          quiz_settings: updatedRoom.quizSettings,
          updated_at: updatedRoom.updatedAt
        });
        throwIfDbError(roomUpsErr, 'POST /sync upsertRoom');

        const existingQuestions = await getRoomQuestions(supabase, canonical);
        let finalQuestions = existingQuestions;

        if (Array.isArray(incomingQuestions) && incomingQuestions.length > 0) {
          if (replaceQuestions || existingQuestions.length === 0) {
            await replaceRoomQuestionsSafely(supabase, canonical, incomingQuestions, now);
            finalQuestions = await getRoomQuestions(supabase, canonical);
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
            const merged = sortQuestions(Array.from(map.values()));
            const rows = buildUniqueQuestionRows(canonical, merged, now);
            const { error: qUpsErr } = await supabase.from('quiz_questions').upsert(rows);
            throwIfDbError(qUpsErr, 'POST /sync upsertMergedQuestions');
            finalQuestions = await getRoomQuestions(supabase, canonical);
          }
        } else if (existingQuestions.length === 0) {
          const defaults = buildDefaultQuestions(canonical, now);
          const rows = buildUniqueQuestionRows(canonical, defaults, now);
          const { error: qUpsErr } = await supabase.from('quiz_questions').upsert(rows);
          throwIfDbError(qUpsErr, 'POST /sync upsertDefaultQuestions');
          finalQuestions = await getRoomQuestions(supabase, canonical);
        }

        const results = await getRoomResults(supabase, canonical);
        return jsonResponse({
          ok: true,
          roomCode: canonical,
          room: updatedRoom,
          questions: finalQuestions,
          results
        });
      }

      if (subRoute === 'bootstrap' && method === 'POST') {
        const requested = sanitizeRoomCode(rawRoomParam);
        if (!requested || !/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(requested)) {
          return jsonResponse({ ok: false, error: 'Format Kode Kelas tidak valid.' }, 400);
        }

        const existingCode = await resolveExistingRoomCode(supabase, requested);
        if (existingCode) {
          const [{ data: roomRow, error: roomErr }, questions, results] = await Promise.all([
            supabase.from('rooms').select('*').eq('room_code', existingCode).maybeSingle(),
            getRoomQuestions(supabase, existingCode),
            getRoomResults(supabase, existingCode)
          ]);
          throwIfDbError(roomErr, 'POST /bootstrap selectExisting');
          if (roomRow) {
            return jsonResponse({
              ok: true,
              bootstrapped: false,
              roomCode: existingCode,
              room: mapRoomRow(roomRow),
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

        const { error: roomInsErr } = await supabase.from('rooms').insert({
          room_code: requested,
          teacher_email: '',
          teacher_name: teacherName,
          school_name: schoolName,
          identity,
          objectives: newRoom.objectives,
          quiz_settings: quizSettings,
          updated_at: now
        });
        throwIfDbError(roomInsErr, 'POST /bootstrap insertRoom');

        const baseQuestions = buildDefaultQuestions(requested, now);
        const extra = Array.isArray(payload.extraQuestions) ? (payload.extraQuestions as QuizQuestion[]) : [];
        const combined = [...baseQuestions, ...extra.filter((q) => q && q.question && q.topic && q.type)];
        const rows = buildUniqueQuestionRows(requested, combined, now);

        const { error: qUpsErr } = await supabase.from('quiz_questions').upsert(rows);
        throwIfDbError(qUpsErr, 'POST /bootstrap upsertQuestions');

        const sortedQuestions = await getRoomQuestions(supabase, requested);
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
        if (!subId && method === 'GET') {
          const resolved = (await resolveExistingRoomCode(supabase, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
          const questions = await getRoomQuestions(supabase, resolved);
          return jsonResponse({ ok: true, questions });
        }

        if (subId === 'batch' && method === 'POST') {
          const requested = sanitizeRoomCode(rawRoomParam);
          if (!requested) return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
          const body = await parseJsonBody(request);
          const incoming = Array.isArray(body.questions) ? (body.questions as QuizQuestion[]) : [];
          const room = await ensureRoomRecord(supabase, requested);
          const roomCode = room.roomCode;
          const now = Date.now();

          const rows = buildUniqueQuestionRows(roomCode, incoming, now);
          if (rows.length > 0) {
            const { error: upsErr } = await supabase.from('quiz_questions').upsert(rows);
            throwIfDbError(upsErr, 'POST /questions/batch upsert');
          }
          const sorted = await getRoomQuestions(supabase, roomCode);
          return jsonResponse({ ok: true, questions: sorted });
        }

        if (!subId && method === 'PUT') {
          const requested = sanitizeRoomCode(rawRoomParam);
          if (!requested) return jsonResponse({ ok: false, error: 'Kode Kelas tidak valid.' }, 400);
          const body = await parseJsonBody(request);
          const incoming = Array.isArray(body.questions) ? (body.questions as QuizQuestion[]) : [];
          const room = await ensureRoomRecord(supabase, requested);
          const roomCode = room.roomCode;
          const now = Date.now();

          await replaceRoomQuestionsSafely(supabase, roomCode, incoming, now);
          const sorted = await getRoomQuestions(supabase, roomCode);
          return jsonResponse({ ok: true, questions: sorted });
        }

        if (subId && method === 'DELETE') {
          const roomCode = (await resolveExistingRoomCode(supabase, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
          const qid = Number(subId);
          const { error: delErr } = await supabase
            .from('quiz_questions')
            .delete()
            .eq('room_code', roomCode)
            .eq('id', qid);
          throwIfDbError(delErr, 'DELETE /questions/:id');
          const filtered = await getRoomQuestions(supabase, roomCode);
          return jsonResponse({ ok: true, questions: filtered });
        }
      }

      // ==================== STUDENT RESULTS ====================
      if (subRoute === 'results') {
        if (!subId && method === 'GET') {
          const resolved = (await resolveExistingRoomCode(supabase, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
          const results = await getRoomResults(supabase, resolved);
          return jsonResponse({ ok: true, roomCode: resolved, results });
        }

        if (!subId && method === 'POST') {
          const requested = sanitizeRoomCode(rawRoomParam);
          const body = await parseJsonBody(request);
          const result = body.result as QuizResultRecord | undefined;
          if (!requested || !result || !result.studentName) {
            return jsonResponse({ ok: false, error: 'Data hasil kuis tidak lengkap.' }, 400);
          }

          const room = await ensureRoomRecord(supabase, requested);
          const roomCode = room.roomCode;
          const id = Number(result.id) || Date.now() * 1000 + Math.floor(Math.random() * 1000);
          const record: QuizResultRecord = {
            ...result,
            id,
            roomCode
          };

          const { error: upsErr } = await supabase.from('quiz_results').upsert({
            id,
            room_code: roomCode,
            student_name: String(record.studentName || ''),
            student_class: String((record as Record<string, unknown>).studentClass || ''),
            score: Number((record as Record<string, unknown>).score || 0),
            correct_count: Number((record as Record<string, unknown>).correctCount || 0),
            total_questions: Number((record as Record<string, unknown>).totalQuestions || 0),
            payload: record,
            submitted_at: Date.now()
          });
          throwIfDbError(upsErr, 'POST /results upsert');

          const results = await getRoomResults(supabase, roomCode);
          return jsonResponse({ ok: true, roomCode, result: record, results }, 201);
        }

        if (subId && method === 'DELETE') {
          const roomCode = (await resolveExistingRoomCode(supabase, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
          const rid = Number(subId);
          const { error: delErr } = await supabase
            .from('quiz_results')
            .delete()
            .eq('room_code', roomCode)
            .eq('id', rid);
          throwIfDbError(delErr, 'DELETE /results/:id');
          const results = await getRoomResults(supabase, roomCode);
          return jsonResponse({ ok: true, results });
        }

        if (!subId && method === 'DELETE') {
          const roomCode = (await resolveExistingRoomCode(supabase, rawRoomParam)) || sanitizeRoomCode(rawRoomParam);
          const { error: delAllErr } = await supabase.from('quiz_results').delete().eq('room_code', roomCode);
          throwIfDbError(delAllErr, 'DELETE /results');
          return jsonResponse({ ok: true, results: [] });
        }
      }
    }

    return jsonResponse({ ok: false, error: 'Endpoint API tidak ditemukan.' }, 404);
  } catch (err) {
    console.error('[Supabase API] Unhandled error:', err);
    return jsonResponse(
      { ok: false, error: err instanceof Error ? err.message : 'Terjadi kesalahan pada server.' },
      500
    );
  }
}