const DB_NAME = 'lexicon_db_v1';
const STORE_NAME = 'cards';
const SETTINGS_KEY = 'lexicon_settings_v1';
const STATS_KEY = 'lexicon_stats_v1';
const SEED_VERSION_KEY = 'lexicon_seed_version';
const CURRENT_SEED_VERSION = '2026-12-04-v1';

const DEFAULT_SETTINGS = {
  provider: 'openai',
  apiKey: '',
  model: 'gpt-6-luna',
  customEndpoint: '',
  autoGenerateOnSave: true,
  showReadingOnFront: false,
  autoSpeak: false,
  useOpenAITts: true,
  openAITtsApiKey: '',
  openAITtsModel: 'gpt-4o-mini-tts',
  openAITtsVoiceJa: 'coral',
  openAITtsVoiceEn: 'sage',
  ttsRate: 0.95,
  ttsVolumeBoost: 2.2,
  fontScale: 1.08,
  ttsVoiceJa: '',
  ttsVoiceEn: '',
  syncProvider: 'google_drive',
  gasSyncUrl: '',
  gasSyncSecret: '',
  githubToken: '',
  githubRepo: 'homesizelee/lexicon-app',
  githubBranch: 'main',
  githubSyncPath: 'data/lexicon_sync_state.json',
  autoCloudSync: true,
  remoteSeedUrl: 'https://homesizelee.github.io/lexicon-app/data/seed_cards.json'
};

function openDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('language', 'language', { unique: false });
        store.createIndex('type', 'type', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function normalizeCard(raw, idx = 0) {
  const now = Date.now();
  return {
    id: raw.id || `card_${now}_${idx}_${Math.random().toString(36).slice(2, 7)}`,
    term: (raw.term || '').trim(),
    reading: (raw.reading || '').trim(),
    language: raw.language === 'en' ? 'en' : 'ja',
    type: ['word', 'expression', 'passage'].includes(raw.type) ? raw.type : 'expression',
    tags: Array.isArray(raw.tags) ? raw.tags.filter(Boolean) : [],
    explanation: (raw.explanation || '').trim(),
    example: (raw.example || '').trim(),
    exampleSource: raw.exampleSource === 'original' ? 'original' : 'generated',
    extraExamples: Array.isArray(raw.extraExamples)
      ? raw.extraExamples
          .filter((ex) => ex && (ex.example || '').trim())
          .map((ex, i) => ({
            id: ex.id || `ex_${now}_${i}_${Math.random().toString(36).slice(2, 6)}`,
            example: String(ex.example).trim(),
            createdAt: typeof ex.createdAt === 'number' ? ex.createdAt : now
          }))
      : [],
    note: (raw.note || '').trim(),
    mastery: typeof raw.mastery === 'number' ? raw.mastery : 0,
    intervalDays: typeof raw.intervalDays === 'number' ? raw.intervalDays : 0,
    easeFactor: typeof raw.easeFactor === 'number' ? raw.easeFactor : 2.5,
    reps: typeof raw.reps === 'number' ? raw.reps : 0,
    nextReviewAt: typeof raw.nextReviewAt === 'number' ? raw.nextReviewAt : 0,
    lastReviewedAt: typeof raw.lastReviewedAt === 'number' ? raw.lastReviewedAt : 0,
    favorite: Boolean(raw.favorite),
    excluded: Boolean(raw.excluded),
    excludedAt: typeof raw.excludedAt === 'number' ? raw.excludedAt : 0,
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now - idx,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : (typeof raw.createdAt === 'number' ? raw.createdAt : 0),
    userEditedAt: typeof raw.userEditedAt === 'number' ? raw.userEditedAt : 0
  };
}

export async function loadAllCards() {
  try {
    const db = await openDB();
    const cards = await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
    if (cards.length > 0) {
      return cards.map((c, i) => normalizeCard(c, i));
    }
    // Seed from bundled JSON on first launch
    return await seedDatabase();
  } catch (err) {
    console.warn('IndexedDB fallback:', err);
    const saved = localStorage.getItem('lexicon_cards_fallback');
    if (saved) {
      return JSON.parse(saved).map((c, i) => normalizeCard(c, i));
    }
    return await seedDatabase();
  }
}

export async function seedDatabase() {
  const res = await fetch(`./data/seed_cards.json?t=${Date.now()}`, { cache: 'no-store' });
  if (!res.ok) throw new Error('初期データの読み込みに失敗しました');
  const rawList = await res.json();
  const cards = rawList.map((item, idx) => normalizeCard({
    ...item,
    id: item.id || `seed_${String(idx + 1).padStart(4, '0')}`
  }, idx));
  await bulkSaveCards(cards);
  localStorage.setItem(SEED_VERSION_KEY, CURRENT_SEED_VERSION);
  return cards;
}

function cardTermKey(card) {
  const t = (card.term || '').toLowerCase().replace(/[\s・　。、！？!?「」『』()（）\[\]【】"']+/g, '');
  return `${card.language}:${t}`;
}

function mergeRemoteCards(localCards, remoteRawList) {
  const byId = new Map();
  const byTerm = new Map();
  const merged = localCards.map((c) => {
    const copy = { ...c };
    byId.set(copy.id, copy);
    byTerm.set(cardTermKey(copy), copy);
    return copy;
  });

  let addedCount = 0;
  let updatedCount = 0;
  const changedCards = [];

  remoteRawList.forEach((raw, idx) => {
    const remote = normalizeCard({
      ...raw,
      id: raw.id || `seed_${String(idx + 1).padStart(4, '0')}`
    }, idx);

    const existing = byId.get(remote.id) || byTerm.get(cardTermKey(remote));
    if (!existing) {
      merged.unshift(remote);
      byId.set(remote.id, remote);
      byTerm.set(cardTermKey(remote), remote);
      changedCards.push(remote);
      addedCount += 1;
      return;
    }

    // Never overwrite user's SRS progress; only merge newer content or fill missing fields
    const remoteNewer = (remote.updatedAt || 0) > (existing.updatedAt || 0);
    let touched = false;
    if (remoteNewer) {
      if (remote.explanation && remote.explanation !== existing.explanation) {
        existing.explanation = remote.explanation;
        touched = true;
      }
      if (remote.example && remote.example !== existing.example) {
        existing.example = remote.example;
        existing.exampleSource = remote.exampleSource;
        touched = true;
      }
      if (remote.reading && remote.reading !== existing.reading) {
        existing.reading = remote.reading;
        touched = true;
      }
      if (remote.note && remote.note !== existing.note) {
        existing.note = remote.note;
        touched = true;
      }
      if (touched) existing.updatedAt = remote.updatedAt;
    } else {
      // Fill empty local fields from remote even if timestamps are equal
      if (!existing.example && remote.example) {
        existing.example = remote.example;
        existing.exampleSource = remote.exampleSource;
        touched = true;
      }
      if (!existing.explanation && remote.explanation) {
        existing.explanation = remote.explanation;
        touched = true;
      }
      if (!existing.reading && remote.reading) {
        existing.reading = remote.reading;
        touched = true;
      }
    }

    if (touched) {
      changedCards.push(existing);
      updatedCount += 1;
    }
  });

  return { merged, addedCount, updatedCount, changedCards };
}

/**
 * Check seed_cards.json (local bundle + optional GitHub Pages URL for Mac Desktop App)
 * and automatically merge any newly added cards or updated examples into IndexedDB
 * while preserving local SRS progress, user edits, and custom cards.
 */
export async function syncFromSeed(localCards, { remoteSeedUrl = '', tombstones = {} } = {}) {
  const urls = [`./data/seed_cards.json?t=${Date.now()}`];
  // If running on Mac Desktop App (127.0.0.1), also check GitHub Pages seed for latest updates
  const isLocalHost = location.hostname === '127.0.0.1' || location.hostname === 'localhost';
  if (isLocalHost && remoteSeedUrl && remoteSeedUrl.startsWith('https://')) {
    urls.push(`${remoteSeedUrl}?t=${Date.now()}`);
  }

  let current = localCards;
  let totalAdded = 0;
  let totalUpdated = 0;

  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const remoteList = await res.json();
      if (!Array.isArray(remoteList)) continue;
      const filteredRemote = remoteList.filter((item) => !tombstones[item.id]);
      const { merged, addedCount, updatedCount, changedCards } = mergeRemoteCards(current, filteredRemote);
      if (changedCards.length > 0) {
        await bulkSaveCards(changedCards);
        current = merged;
        totalAdded += addedCount;
        totalUpdated += updatedCount;
      }
    } catch {
      // Offline or unreachable: gracefully skip
    }
  }

  return { cards: current, addedCount: totalAdded, updatedCount: totalUpdated };
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const binary = atob(b64.replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function stripProgressForSeed(card) {
  return {
    id: card.id,
    term: card.term,
    reading: card.reading,
    language: card.language,
    type: card.type,
    tags: card.tags || [],
    explanation: card.explanation,
    example: card.example,
    exampleSource: card.exampleSource || 'generated',
    note: card.note || '',
    updatedAt: card.updatedAt || card.createdAt || Date.now()
  };
}

/**
 * Optional 2-way GitHub Sync: pulls latest data/seed_cards.json from GitHub,
 * merges with local cards, and commits back so new items/examples stay synced across devices.
 */
export async function syncWithGitHub(localCards, { githubToken, githubRepo = 'homesizelee/lexicon-app', githubBranch = 'main' }) {
  const token = (githubToken || '').trim();
  const repo = (githubRepo || '').trim();
  const branch = (githubBranch || 'main').trim();
  if (!token || !repo) {
    throw new Error('GitHubリポジトリとトークンを設定してください。');
  }

  const filePath = 'data/seed_cards.json';
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${filePath}?ref=${encodeURIComponent(branch)}`;
  const headers = {
    'Authorization': `Bearer ${token}`,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };

  // 1. Fetch current remote file + SHA
  const getRes = await fetch(apiUrl, { headers, cache: 'no-store' });
  if (!getRes.ok) {
    throw new Error(`GitHub読み込みエラー (HTTP ${getRes.status})`);
  }
  const meta = await getRes.json();
  const sha = meta.sha;

  let remoteList = [];
  if (meta.content) {
    remoteList = JSON.parse(base64ToUtf8(meta.content));
  } else if (meta.download_url) {
    // Files > 1MB return download_url instead of inline content
    const rawRes = await fetch(meta.download_url, { cache: 'no-store' });
    remoteList = await rawRes.json();
  }

  // 2. Merge remote into local
  const { merged, addedCount, updatedCount, changedCards } = mergeRemoteCards(localCards, remoteList);
  if (changedCards.length > 0) {
    await bulkSaveCards(changedCards);
  }

  // 3. Push merged catalog back to GitHub if local has new/updated content compared to remote
  const exportList = merged.map(stripProgressForSeed);
  const nextJson = JSON.stringify(exportList, null, 2);
  const putRes = await fetch(`https://api.github.com/repos/${repo}/contents/${filePath}`, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: `Sync cards from LEXICON (${exportList.length} cards)`,
      content: utf8ToBase64(nextJson),
      sha,
      branch
    })
  });

  if (!putRes.ok) {
    let detail = `HTTP ${putRes.status}`;
    try {
      const errJson = await putRes.json();
      if (errJson?.message) detail = errJson.message;
    } catch {}
    throw new Error(`GitHub保存エラー: ${detail}`);
  }

  return { cards: merged, addedCount, updatedCount, totalCount: exportList.length };
}

export async function saveCard(card) {
  const clean = normalizeCard(card);
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(clean);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const all = JSON.parse(localStorage.getItem('lexicon_cards_fallback') || '[]');
    const idx = all.findIndex((c) => c.id === clean.id);
    if (idx >= 0) all[idx] = clean;
    else all.unshift(clean);
    localStorage.setItem('lexicon_cards_fallback', JSON.stringify(all));
  }
  return clean;
}

export async function bulkSaveCards(cards) {
  const cleaned = cards.map((c, i) => normalizeCard(c, i));
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const c of cleaned) store.put(c);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem('lexicon_cards_fallback', JSON.stringify(cleaned));
  }
  return cleaned;
}

export async function replaceAllCards(cards) {
  const cleaned = cards.map((c, i) => normalizeCard(c, i));
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      for (const c of cleaned) store.put(c);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    localStorage.setItem('lexicon_cards_fallback', JSON.stringify(cleaned));
  }
  return cleaned;
}

export async function deleteCardById(id) {
  try {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const all = JSON.parse(localStorage.getItem('lexicon_cards_fallback') || '[]');
    localStorage.setItem('lexicon_cards_fallback', JSON.stringify(all.filter((c) => c.id !== id)));
  }
}

/**
 * Lightweight SM-2 inspired spaced repetition scheduler
 * rating: 'again' | 'hard' | 'good'
 */
export function applyReviewRating(card, rating) {
  const now = Date.now();
  const DAY = 24 * 60 * 60 * 1000;
  let { intervalDays, easeFactor, reps, mastery } = card;

  if (rating === 'again') {
    reps = 0;
    intervalDays = 0;
    easeFactor = Math.max(1.3, easeFactor - 0.2);
    mastery = 1; // Learning / Needs review
    return {
      ...card,
      reps,
      intervalDays,
      easeFactor,
      mastery,
      lastReviewedAt: now,
      nextReviewAt: now + 10 * 60 * 1000 // Review again in 10 minutes
    };
  }

  if (rating === 'hard') {
    reps = Math.max(1, reps);
    intervalDays = intervalDays < 1 ? 1 : Math.max(1, Math.round(intervalDays * 1.2));
    easeFactor = Math.max(1.3, easeFactor - 0.08);
    mastery = 1;
    return {
      ...card,
      reps,
      intervalDays,
      easeFactor,
      mastery,
      lastReviewedAt: now,
      nextReviewAt: now + intervalDays * DAY
    };
  }

  // 'good' -> 覚えた
  reps += 1;
  if (reps === 1) intervalDays = 3;
  else if (reps === 2) intervalDays = 7;
  else intervalDays = Math.round(intervalDays * easeFactor);
  easeFactor = Math.min(2.8, easeFactor + 0.08);
  mastery = 2;
  return {
    ...card,
    reps,
    intervalDays,
    easeFactor,
    mastery,
    lastReviewedAt: now,
    nextReviewAt: now + intervalDays * DAY
  };
}

export function loadSettings() {
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
    return { ...DEFAULT_SETTINGS, ...raw };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(partial) {
  const next = { ...loadSettings(), ...partial };
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(next));
  return next;
}

function getTodayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function loadStats() {
  const today = getTodayStr();
  try {
    const raw = JSON.parse(localStorage.getItem(STATS_KEY) || '{}');
    const isToday = raw.todayDate === today;
    return {
      todayDate: today,
      todayCount: isToday ? (raw.todayCount || 0) : 0,
      streak: raw.streak || 0,
      lastActiveDate: raw.lastActiveDate || '',
      totalReviews: raw.totalReviews || 0
    };
  } catch {
    return { todayDate: today, todayCount: 0, streak: 0, lastActiveDate: '', totalReviews: 0 };
  }
}

export function saveStats(stats) {
  localStorage.setItem(STATS_KEY, JSON.stringify(stats || {}));
  return stats;
}

export function recordReviewStat() {
  const today = getTodayStr();
  const stats = loadStats();
  if (stats.lastActiveDate !== today) {
    // Check if yesterday
    const y = new Date();
    y.setDate(y.getDate() - 1);
    const yesterday = `${y.getFullYear()}-${String(y.getMonth() + 1).padStart(2, '0')}-${String(y.getDate()).padStart(2, '0')}`;
    stats.streak = stats.lastActiveDate === yesterday ? stats.streak + 1 : 1;
    stats.lastActiveDate = today;
  }
  stats.todayDate = today;
  stats.todayCount += 1;
  stats.totalReviews += 1;
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  return stats;
}
