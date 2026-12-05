const DB_NAME = 'lexicon_db_v1';
const STORE_NAME = 'cards';
const SETTINGS_KEY = 'lexicon_settings_v1';
const STATS_KEY = 'lexicon_stats_v1';
const SEED_VERSION_KEY = 'lexicon_seed_version';
const CURRENT_SEED_VERSION = '2026-12-04-v1';

const DEFAULT_SETTINGS = {
  apiKey: '',
  model: 'gpt-6-luna',
  autoGenerateOnSave: true,
  showReadingOnFront: false,
  autoSpeak: false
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
    note: (raw.note || '').trim(),
    mastery: typeof raw.mastery === 'number' ? raw.mastery : 0,
    intervalDays: typeof raw.intervalDays === 'number' ? raw.intervalDays : 0,
    easeFactor: typeof raw.easeFactor === 'number' ? raw.easeFactor : 2.5,
    reps: typeof raw.reps === 'number' ? raw.reps : 0,
    nextReviewAt: typeof raw.nextReviewAt === 'number' ? raw.nextReviewAt : 0,
    lastReviewedAt: typeof raw.lastReviewedAt === 'number' ? raw.lastReviewedAt : 0,
    favorite: Boolean(raw.favorite),
    createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : now - idx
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
  const res = await fetch('./data/seed_cards.json');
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
