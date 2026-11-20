import type {
  QuizQuestion,
  QuizResultRecord,
  RoomConfig,
  TeacherAccount
} from './data/defaults';

export interface RoomBundle {
  roomCode: string;
  room: RoomConfig;
  questions: QuizQuestion[];
  results: QuizResultRecord[];
}

export interface RoomBootstrapPayload {
  teacherName: string;
  schoolName?: string;
  identity?: RoomConfig['identity'];
  quizSettings?: RoomConfig['quizSettings'];
  extraQuestions?: QuizQuestion[];
}

export interface RoomSyncPayload {
  account?: Partial<TeacherAccount> | null;
  room: RoomConfig;
  questions?: QuizQuestion[];
  replaceQuestions?: boolean;
}

export interface CloudSyncAPI {
  isOnline: () => boolean;
  normalizeRoomCode: (raw: string) => string;
  getTeacherAccount: (emailKey: string) => Promise<TeacherAccount | null>;
  createTeacherAccount: (
    emailKey: string,
    accountObj: TeacherAccount,
    initialRoomObj: RoomConfig,
    initialQuestions?: QuizQuestion[]
  ) => Promise<boolean>;
  getRoomBundle: (roomCode: string) => Promise<RoomBundle | null>;
  getRoomInfo: (roomCode: string) => Promise<RoomConfig | null>;
  getRoomQuestions: (roomCode: string) => Promise<QuizQuestion[] | null>;
  getRoomResults: (roomCode: string) => Promise<QuizResultRecord[] | null>;
  saveRoomConfig: (roomCode: string, configData: Partial<RoomConfig>) => Promise<boolean>;
  syncTeacherRoom: (roomCode: string, payload: RoomSyncPayload) => Promise<RoomBundle | null>;
  bootstrapRoom: (roomCode: string, payload: RoomBootstrapPayload) => Promise<RoomBundle | null>;
  subscribeRoom: (roomCode: string) => void;
  unsubscribeRoom: () => void;
  saveQuestionsBatch: (roomCode: string, questions: QuizQuestion[]) => Promise<boolean>;
  deleteQuestion: (roomCode: string, id: number) => Promise<boolean>;
  replaceAllQuestions: (roomCode: string, questions: QuizQuestion[]) => Promise<boolean>;
  saveResult: (roomCode: string, res: QuizResultRecord) => Promise<boolean>;
  deleteResult: (roomCode: string, id: number) => Promise<boolean>;
  clearAllResults: (roomCode: string) => Promise<boolean>;
}

declare global {
  interface Window {
    CloudSync?: CloudSyncAPI;
    onCloudReady?: (online: boolean) => void;
    onCloudRoomConfigUpdated?: (roomData: RoomConfig) => void;
    onCloudQuestionsUpdated?: (items: QuizQuestion[]) => void;
    onCloudHistoryUpdated?: (items: QuizResultRecord[]) => void;
  }
}

const API_BASE = String(
  (import.meta as { env?: Record<string, string | undefined> }).env?.VITE_API_BASE_URL || ''
)
  .trim()
  .replace(/\/+$/, '');

function apiUrl(path: string): string {
  if (!API_BASE) return path;
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

let isReady = false;
let serverSupportsSSE = true;
let activeEventSource: EventSource | null = null;
let activeRoomCode: string | null = null;
let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let visibilityHandler: (() => void) | null = null;

export function normalizeRoomCode(raw: string): string {
  return String(raw || '')
    .trim()
    .toUpperCase()
    .replace(/[\u2010-\u2015\u2212\uFE58\uFE63\uFF0D\s_]+/g, '-')
    .replace(/[^A-Z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function updateSyncBadge(status: 'online' | 'local' | 'error', text: string): void {
  const el = document.getElementById('cloud-sync-badge');
  const authEl = document.getElementById('auth-cloud-status');
  const styles: Record<string, string> = {
    online: 'bg-emerald-100 text-emerald-800 border border-emerald-200',
    local: 'bg-amber-100 text-amber-800 border border-amber-200',
    error: 'bg-rose-100 text-rose-800 border border-rose-200'
  };
  if (el) {
    el.className = `px-2.5 py-0.5 rounded-full text-[11px] font-bold ${styles[status] || styles.local}`;
    el.textContent = text;
  }
  if (authEl) {
    authEl.textContent = text;
    authEl.className = status === 'online' ? 'font-bold text-emerald-300' : 'font-bold text-amber-300';
  }
}

function markOnline(): void {
  if (!isReady) {
    isReady = true;
    updateSyncBadge('online', '☁️ Tersinkronisasi Online');
  }
}

function stopPollingFallback(): void {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (visibilityHandler) {
    document.removeEventListener('visibilitychange', visibilityHandler);
    visibilityHandler = null;
  }
}

function closeEventSourceOnly(): void {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (activeEventSource) {
    try {
      activeEventSource.close();
    } catch {
      // ignore close errors
    }
    activeEventSource = null;
  }
}

function clearRoomListeners(): void {
  closeEventSourceOnly();
  stopPollingFallback();
  if (roomBroadcastChannel) {
    try {
      roomBroadcastChannel.close();
    } catch {
      // ignore close errors
    }
    roomBroadcastChannel = null;
  }
  activeRoomCode = null;
}

async function apiFetch<T>(
  url: string,
  options?: RequestInit,
  retries = 1
): Promise<{ ok: boolean; status: number; data: T | null }> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(apiUrl(url), {
        cache: 'no-store',
        headers: {
          'Content-Type': 'application/json',
          ...(options?.headers || {})
        },
        ...options
      });

      // Retry transient 502/503/504 (e.g., cold start) once
      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }

      if (res.status > 0 && res.status < 500) {
        markOnline();
      }

      const text = await res.text();
      let parsed: T | null = null;
      if (text) {
        try {
          parsed = JSON.parse(text) as T;
        } catch {
          parsed = null;
        }
      }
      return { ok: res.ok, status: res.status, data: parsed };
    } catch {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 450));
        continue;
      }
    }
  }
  return { ok: false, status: 0, data: null };
}

let roomBroadcastChannel: BroadcastChannel | null = null;

function notifyTabsRoomResults(roomCode: string): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('tf_math_room_sync');
      ch.postMessage({ type: 'results_updated', roomCode: normalizeRoomCode(roomCode), ts: Date.now() });
      ch.close();
    }
  } catch {
    // ignore unsupported BroadcastChannel
  }
}

async function pullRoomSnapshot(roomCode: string): Promise<void> {
  if (!activeRoomCode || activeRoomCode !== roomCode) return;
  const bundle = await CloudSync.getRoomBundle(roomCode);
  if (!bundle || activeRoomCode !== roomCode) return;
  if (bundle.room && typeof window.onCloudRoomConfigUpdated === 'function') {
    window.onCloudRoomConfigUpdated(bundle.room);
  }
  if (Array.isArray(bundle.questions) && typeof window.onCloudQuestionsUpdated === 'function') {
    window.onCloudQuestionsUpdated(bundle.questions);
  }
  if (Array.isArray(bundle.results) && typeof window.onCloudHistoryUpdated === 'function') {
    window.onCloudHistoryUpdated(bundle.results);
  }
}

function getAdaptivePollIntervalMs(): number {
  const evalPage = document.getElementById('page-evaluasi');
  const isViewingEvaluasi = Boolean(evalPage && evalPage.classList.contains('active'));
  if (!serverSupportsSSE) {
    return isViewingEvaluasi ? 4000 : 10000;
  }
  return isViewingEvaluasi ? 6000 : 12000;
}

function scheduleNextPoll(roomCode: string): void {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (!activeRoomCode || activeRoomCode !== roomCode) return;

  pollTimer = setTimeout(async () => {
    pollTimer = null;
    if (!activeRoomCode || activeRoomCode !== roomCode) return;
    if (document.visibilityState !== 'hidden') {
      try {
        await pullRoomSnapshot(roomCode);
      } catch {
        // ignore transient poll failures
      }
    }
    scheduleNextPoll(roomCode);
  }, getAdaptivePollIntervalMs());
}

function startPollingFallback(roomCode: string): void {
  if (visibilityHandler) {
    document.removeEventListener('visibilitychange', visibilityHandler);
    visibilityHandler = null;
  }
  visibilityHandler = () => {
    if (document.visibilityState === 'visible' && activeRoomCode === roomCode) {
      pullRoomSnapshot(roomCode).catch(() => {});
    }
  };
  document.addEventListener('visibilitychange', visibilityHandler);
  if (!pollTimer) {
    scheduleNextPoll(roomCode);
  }
}

function attachCrossTabListener(roomCode: string): void {
  if (roomBroadcastChannel) {
    try {
      roomBroadcastChannel.close();
    } catch {
      // ignore
    }
    roomBroadcastChannel = null;
  }
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('tf_math_room_sync');
      ch.onmessage = (ev: MessageEvent) => {
        const msg = ev.data as { type?: string; roomCode?: string } | null;
        if (!msg || !activeRoomCode) return;
        if (msg.type === 'results_updated' && normalizeRoomCode(msg.roomCode || '') === normalizeRoomCode(activeRoomCode)) {
          pullRoomSnapshot(activeRoomCode).catch(() => {});
        }
      };
      roomBroadcastChannel = ch;
    }
  } catch {
    // ignore
  }
}

function openRoomStream(roomCode: string): void {
  const normalized = normalizeRoomCode(roomCode);
  clearRoomListeners();
  if (!normalized) return;
  activeRoomCode = normalized;

  // Keep cross-tab listener & adaptive visible-tab sync active for both Express & Netlify serverless
  attachCrossTabListener(normalized);
  startPollingFallback(normalized);

  // Skip persistent SSE stream on serverless hosts (e.g., Netlify Functions) where SSE is unsupported
  if (!serverSupportsSSE) {
    return;
  }

  try {
    const es = new EventSource(apiUrl(`/api/rooms/${encodeURIComponent(normalized)}/events`));
    activeEventSource = es;

    es.onopen = () => {
      isReady = true;
      updateSyncBadge('online', '☁️ Tersinkronisasi Online');
    };

    es.addEventListener('room_config', (ev: MessageEvent) => {
      try {
        const roomData = JSON.parse(ev.data) as RoomConfig;
        if (typeof window.onCloudRoomConfigUpdated === 'function') {
          window.onCloudRoomConfigUpdated(roomData);
        }
      } catch {
        // ignore malformed event
      }
    });

    es.addEventListener('questions', (ev: MessageEvent) => {
      try {
        const items = JSON.parse(ev.data) as QuizQuestion[];
        if (Array.isArray(items) && typeof window.onCloudQuestionsUpdated === 'function') {
          window.onCloudQuestionsUpdated(items);
        }
      } catch {
        // ignore malformed event
      }
    });

    es.addEventListener('results', (ev: MessageEvent) => {
      try {
        const items = JSON.parse(ev.data) as QuizResultRecord[];
        if (Array.isArray(items) && typeof window.onCloudHistoryUpdated === 'function') {
          window.onCloudHistoryUpdated(items);
        }
      } catch {
        // ignore malformed event
      }
    });

    es.onerror = () => {
      if (activeEventSource !== es) return;
      try {
        es.close();
      } catch {
        // ignore
      }
      activeEventSource = null;
      const targetCode = activeRoomCode;
      if (targetCode) {
        startPollingFallback(targetCode);
        if (serverSupportsSSE) {
          reconnectTimer = setTimeout(() => {
            if (activeRoomCode === targetCode && serverSupportsSSE) {
              openRoomStream(targetCode);
            }
          }, 5000);
        }
      }
    };
  } catch {
    startPollingFallback(normalized);
  }
}

export const CloudSync: CloudSyncAPI = {
  isOnline: () => isReady,
  normalizeRoomCode,

  async getTeacherAccount(emailKey: string): Promise<TeacherAccount | null> {
    if (!emailKey) return null;
    const res = await apiFetch<{ ok: boolean; account?: TeacherAccount }>(
      `/api/accounts/${encodeURIComponent(emailKey)}`
    );
    return res.ok && res.data?.account ? res.data.account : null;
  },

  async createTeacherAccount(
    emailKey: string,
    accountObj: TeacherAccount,
    initialRoomObj: RoomConfig,
    initialQuestions?: QuizQuestion[]
  ): Promise<boolean> {
    const res = await apiFetch<{ ok: boolean; error?: string }>('/api/accounts', {
      method: 'POST',
      body: JSON.stringify({
        emailKey,
        account: accountObj,
        initialRoom: initialRoomObj,
        initialQuestions
      })
    });
    if (res.ok || res.status === 409) {
      return true;
    }
    return false;
  },

  async getRoomBundle(roomCode: string): Promise<RoomBundle | null> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return null;
    const res = await apiFetch<{
      ok: boolean;
      roomCode?: string;
      room?: RoomConfig;
      questions?: QuizQuestion[];
      results?: QuizResultRecord[];
    }>(`/api/rooms/${encodeURIComponent(normalized)}`);
    if (!res.ok || !res.data?.room) return null;
    return {
      roomCode: res.data.roomCode || res.data.room.roomCode || normalized,
      room: res.data.room,
      questions: Array.isArray(res.data.questions) ? res.data.questions : [],
      results: Array.isArray(res.data.results) ? res.data.results : []
    };
  },

  async getRoomInfo(roomCode: string): Promise<RoomConfig | null> {
    const bundle = await this.getRoomBundle(roomCode);
    return bundle ? bundle.room : null;
  },

  async getRoomQuestions(roomCode: string): Promise<QuizQuestion[] | null> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return null;
    const res = await apiFetch<{ ok: boolean; questions?: QuizQuestion[] }>(
      `/api/rooms/${encodeURIComponent(normalized)}/questions`
    );
    return res.ok && Array.isArray(res.data?.questions) ? res.data.questions : null;
  },

  async getRoomResults(roomCode: string): Promise<QuizResultRecord[] | null> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return null;
    const res = await apiFetch<{ ok: boolean; results?: QuizResultRecord[] }>(
      `/api/rooms/${encodeURIComponent(normalized)}/results`
    );
    return res.ok && Array.isArray(res.data?.results) ? res.data.results : null;
  },

  async saveRoomConfig(roomCode: string, configData: Partial<RoomConfig>): Promise<boolean> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(normalized)}`, {
      method: 'PUT',
      body: JSON.stringify({ ...configData, roomCode: normalized, updatedAt: Date.now() })
    });
    return res.ok;
  },

  async syncTeacherRoom(roomCode: string, payload: RoomSyncPayload): Promise<RoomBundle | null> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return null;
    const res = await apiFetch<{
      ok: boolean;
      roomCode?: string;
      room?: RoomConfig;
      questions?: QuizQuestion[];
      results?: QuizResultRecord[];
    }>(`/api/rooms/${encodeURIComponent(normalized)}/sync`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok || !res.data?.room) return null;
    return {
      roomCode: res.data.roomCode || res.data.room.roomCode || normalized,
      room: res.data.room,
      questions: Array.isArray(res.data.questions) ? res.data.questions : [],
      results: Array.isArray(res.data.results) ? res.data.results : []
    };
  },

  async bootstrapRoom(roomCode: string, payload: RoomBootstrapPayload): Promise<RoomBundle | null> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return null;
    const res = await apiFetch<{
      ok: boolean;
      roomCode?: string;
      room?: RoomConfig;
      questions?: QuizQuestion[];
      results?: QuizResultRecord[];
    }>(`/api/rooms/${encodeURIComponent(normalized)}/bootstrap`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
    if (!res.ok || !res.data?.room) return null;
    return {
      roomCode: res.data.roomCode || res.data.room.roomCode || normalized,
      room: res.data.room,
      questions: Array.isArray(res.data.questions) ? res.data.questions : [],
      results: Array.isArray(res.data.results) ? res.data.results : []
    };
  },

  subscribeRoom(roomCode: string): void {
    openRoomStream(roomCode);
  },

  unsubscribeRoom(): void {
    clearRoomListeners();
  },

  async saveQuestionsBatch(roomCode: string, questions: QuizQuestion[]): Promise<boolean> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(normalized)}/questions/batch`, {
      method: 'POST',
      body: JSON.stringify({ questions })
    });
    return res.ok;
  },

  async deleteQuestion(roomCode: string, id: number): Promise<boolean> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(normalized)}/questions/${encodeURIComponent(String(id))}`, {
      method: 'DELETE'
    });
    return res.ok;
  },

  async replaceAllQuestions(roomCode: string, questions: QuizQuestion[]): Promise<boolean> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(normalized)}/questions`, {
      method: 'PUT',
      body: JSON.stringify({ questions })
    });
    return res.ok;
  },

  async saveResult(roomCode: string, resObj: QuizResultRecord): Promise<boolean> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    const body = JSON.stringify({ result: resObj });
    const res = await apiFetch(
      `/api/rooms/${encodeURIComponent(normalized)}/results`,
      {
        method: 'POST',
        body,
        keepalive: body.length < 55000
      },
      2
    );
    if (res.ok) {
      notifyTabsRoomResults(normalized);
    }
    return res.ok;
  },

  async deleteResult(roomCode: string, id: number): Promise<boolean> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(normalized)}/results/${encodeURIComponent(String(id))}`, {
      method: 'DELETE'
    });
    if (res.ok) {
      notifyTabsRoomResults(normalized);
    }
    return res.ok;
  },

  async clearAllResults(roomCode: string): Promise<boolean> {
    const normalized = normalizeRoomCode(roomCode);
    if (!normalized) return false;
    const res = await apiFetch(`/api/rooms/${encodeURIComponent(normalized)}/results`, {
      method: 'DELETE'
    });
    if (res.ok) {
      notifyTabsRoomResults(normalized);
    }
    return res.ok;
  }
};

export async function initCloudSync(): Promise<boolean> {
  window.CloudSync = CloudSync;
  const res = await apiFetch<{ ok: boolean; runtime?: string; supportsSSE?: boolean }>('/api/health', undefined, 2);
  if (res.ok && res.data?.ok) {
    if (typeof res.data.supportsSSE === 'boolean') {
      serverSupportsSSE = res.data.supportsSSE;
      if (!serverSupportsSSE) {
        closeEventSourceOnly();
        if (activeRoomCode) {
          scheduleNextPoll(activeRoomCode);
        }
      }
    }
    isReady = true;
    updateSyncBadge('online', '☁️ Tersinkronisasi Online');
    if (typeof window.onCloudReady === 'function') {
      window.onCloudReady(true);
    }
    return true;
  }
  isReady = false;
  updateSyncBadge('local', '💾 Mode Sesi Mandiri');
  if (typeof window.onCloudReady === 'function') {
    window.onCloudReady(false);
  }
  return false;
}
