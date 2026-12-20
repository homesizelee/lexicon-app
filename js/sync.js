/**
 * LEXICON Conflict-Free 2-Way Sync Engine v3 (SCHOLIUM Dec-2026 Architecture)
 * Mac Desktop App (LEXICON.app) <-> iPhone GitHub Pages PWA
 *
 * Syncs cleanly without data loss:
 * 1. SRS mastery / review intervals / favorites (latest `lastReviewedAt` / `updatedAt` wins)
 * 2. Multiple AI-generated examples (`extraExamples[]`) merged union-style with tombstone deletes
 * 3. Excluded/archived card states (`excluded` / `excludedAt`) propagated cleanly across devices
 * 4. User-created custom cards + edited seed cards + deletion tombstones + daily stats
 * 5. Supports Google Drive Private Sync (Google Apps Script) AND GitHub Repo Sync (404 init + 409 retry)
 */

const TOMBSTONES_KEY = 'lexicon_tombstones_v1';
const LAST_SYNC_KEY = 'lexicon_last_sync_v1';

export function loadTombstones() {
  try {
    return JSON.parse(localStorage.getItem(TOMBSTONES_KEY) || '{}') || {};
  } catch {
    return {};
  }
}

export function saveTombstones(map) {
  localStorage.setItem(TOMBSTONES_KEY, JSON.stringify(map || {}));
}

export function recordTombstone(id) {
  if (!id) return;
  const map = loadTombstones();
  map[id] = Date.now();
  saveTombstones(map);
}

export function getLastSyncInfo() {
  try {
    return JSON.parse(localStorage.getItem(LAST_SYNC_KEY) || 'null');
  } catch {
    return null;
  }
}

function setLastSyncInfo(info) {
  localStorage.setItem(LAST_SYNC_KEY, JSON.stringify(info));
}

function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToUtf8(b64) {
  const binary = atob(String(b64 || '').replace(/\s/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

function isSeedCard(card) {
  return String(card.id || '').startsWith('seed_');
}

function mergeExtraExamples(localList, remoteList, tombstones, baseExample = '') {
  const byKey = new Map();
  const normBase = (baseExample || '').trim().toLowerCase();
  const addList = (arr) => {
    for (const ex of arr || []) {
      if (!ex || !(ex.example || '').trim()) continue;
      const id = ex.id || `ex_${ex.createdAt || 0}_${(ex.example || '').slice(0, 20)}`;
      const delAt = tombstones?.[id] || 0;
      const cAt = ex.createdAt || 0;
      if (delAt > cAt) continue;
      const normText = ex.example.trim().toLowerCase();
      if (normBase && normText === normBase) continue;
      if (!byKey.has(normText)) {
        byKey.set(normText, {
          id,
          example: ex.example.trim(),
          createdAt: cAt || Date.now()
        });
      }
    }
  };
  addList(localList);
  addList(remoteList);
  return Array.from(byKey.values()).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

function mergeExcludedFields(a, b) {
  const aAt = a.excludedAt || 0;
  const bAt = b.excludedAt || 0;
  if (bAt > aAt) {
    return { excluded: Boolean(b.excluded), excludedAt: bAt };
  }
  if (aAt > bAt) {
    return { excluded: Boolean(a.excluded), excludedAt: aAt };
  }
  return { excluded: Boolean(a.excluded || b.excluded), excludedAt: Math.max(aAt, bAt) };
}

function mergeSrsFields(a, b) {
  const aTime = a.lastReviewedAt || 0;
  const bTime = b.lastReviewedAt || 0;
  const winner = bTime > aTime ? b : aTime > bTime ? a : (b.reps || 0) > (a.reps || 0) ? b : a;
  const newerMeta = (b.updatedAt || 0) > (a.updatedAt || 0) ? b : a;
  const excl = mergeExcludedFields(a, b);
  return {
    mastery: winner.mastery || 0,
    intervalDays: winner.intervalDays || 0,
    easeFactor: winner.easeFactor || 2.5,
    reps: winner.reps || 0,
    nextReviewAt: winner.nextReviewAt || 0,
    lastReviewedAt: winner.lastReviewedAt || 0,
    favorite: newerMeta.favorite !== undefined ? Boolean(newerMeta.favorite) : Boolean(a.favorite || b.favorite),
    excluded: excl.excluded,
    excludedAt: excl.excludedAt,
    updatedAt: Math.max(a.updatedAt || 0, b.updatedAt || 0, aTime, bTime, excl.excludedAt)
  };
}

export function buildLocalSyncSnapshot({ cards, stats }) {
  const cardProgress = {};
  const userCards = [];

  for (const c of cards || []) {
    if (!isSeedCard(c)) {
      userCards.push(c);
    } else if (
      (c.reps || 0) > 0 ||
      (c.mastery || 0) > 0 ||
      c.favorite ||
      c.excluded ||
      (c.excludedAt || 0) > 0 ||
      (c.lastReviewedAt || 0) > 0 ||
      (c.userEditedAt || 0) > 0 ||
      (Array.isArray(c.extraExamples) && c.extraExamples.length > 0)
    ) {
      const entry = {
        mastery: c.mastery || 0,
        intervalDays: c.intervalDays || 0,
        easeFactor: c.easeFactor || 2.5,
        reps: c.reps || 0,
        nextReviewAt: c.nextReviewAt || 0,
        lastReviewedAt: c.lastReviewedAt || 0,
        favorite: Boolean(c.favorite),
        excluded: Boolean(c.excluded),
        excludedAt: c.excludedAt || 0,
        extraExamples: Array.isArray(c.extraExamples) ? c.extraExamples : [],
        updatedAt: c.updatedAt || c.lastReviewedAt || Date.now()
      };
      if (c.userEditedAt) {
        entry.userEditedAt = c.userEditedAt;
        entry.term = c.term;
        entry.reading = c.reading;
        entry.explanation = c.explanation;
        entry.example = c.example;
        entry.exampleSource = c.exampleSource;
        entry.tags = c.tags || [];
        entry.note = c.note || '';
      }
      cardProgress[c.id] = entry;
    }
  }

  return {
    schemaVersion: 2,
    updatedAt: Date.now(),
    cardProgress,
    userCards,
    tombstones: loadTombstones(),
    stats: stats || {}
  };
}

export function mergeSyncIntoLocalState(localState, remoteSnap) {
  const r = remoteSnap || {};
  const mergedTombstones = { ...loadTombstones() };
  for (const [id, ts] of Object.entries(r.tombstones || {})) {
    mergedTombstones[id] = Math.max(mergedTombstones[id] || 0, Number(ts) || 0);
  }
  saveTombstones(mergedTombstones);

  let addedItems = 0;
  let updatedItems = 0;

  // 1. Merge seed cards
  const localSeed = (localState.cards || []).filter((c) => isSeedCard(c));
  const mergedSeed = [];
  for (const c of localSeed) {
    const delAt = mergedTombstones[c.id] || 0;
    const modAt = Math.max(c.userEditedAt || 0, c.updatedAt || 0);
    if (delAt > modAt) continue;

    const rp = r.cardProgress?.[c.id];
    if (!rp) {
      mergedSeed.push(c);
      continue;
    }

    const srs = mergeSrsFields(c, rp);
    const rEdit = rp.userEditedAt || 0;
    const lEdit = c.userEditedAt || 0;
    const useRemoteEdit = rEdit > lEdit;

    const baseEx = useRemoteEdit && rp.example ? rp.example : c.example;
    const mergedExtras = mergeExtraExamples(c.extraExamples, rp.extraExamples, mergedTombstones, baseEx);
    const extrasChanged =
      mergedExtras.length !== (c.extraExamples || []).length ||
      mergedExtras.some((ex, i) => ex.id !== (c.extraExamples || [])[i]?.id);

    if (
      (rp.lastReviewedAt || 0) > (c.lastReviewedAt || 0) ||
      useRemoteEdit ||
      extrasChanged ||
      srs.excluded !== Boolean(c.excluded)
    ) {
      updatedItems += 1;
    }

    mergedSeed.push({
      ...c,
      ...srs,
      extraExamples: mergedExtras,
      ...(useRemoteEdit
        ? {
            userEditedAt: rEdit,
            term: rp.term || c.term,
            reading: rp.reading !== undefined ? rp.reading : c.reading,
            explanation: rp.explanation || c.explanation,
            example: rp.example || c.example,
            exampleSource: rp.exampleSource || c.exampleSource,
            tags: Array.isArray(rp.tags) ? rp.tags : c.tags,
            note: rp.note !== undefined ? rp.note : c.note
          }
        : {})
    });
  }

  // 2. Merge user-created cards
  const userMap = new Map();
  for (const c of (localState.cards || []).filter((x) => !isSeedCard(x))) {
    const delAt = mergedTombstones[c.id] || 0;
    const modAt = Math.max(c.updatedAt || 0, c.createdAt || 0);
    if (delAt > modAt) continue;
    userMap.set(c.id, { ...c });
  }

  for (const rc of r.userCards || []) {
    const delAt = mergedTombstones[rc.id] || 0;
    const rMod = Math.max(rc.updatedAt || 0, rc.createdAt || 0);
    if (delAt > rMod) continue;

    const existing = userMap.get(rc.id);
    if (!existing) {
      userMap.set(rc.id, {
        ...rc,
        extraExamples: mergeExtraExamples([], rc.extraExamples, mergedTombstones, rc.example)
      });
      addedItems += 1;
    } else {
      const lMod = Math.max(existing.updatedAt || 0, existing.createdAt || 0);
      const base = rMod > lMod ? { ...existing, ...rc } : { ...rc, ...existing };
      Object.assign(base, mergeSrsFields(existing, rc));
      base.extraExamples = mergeExtraExamples(existing.extraExamples, rc.extraExamples, mergedTombstones, base.example);
      base.updatedAt = Math.max(lMod, rMod);
      userMap.set(rc.id, base);
      if (rMod > lMod || (rc.lastReviewedAt || 0) > (existing.lastReviewedAt || 0)) {
        updatedItems += 1;
      }
    }
  }

  const mergedUserCards = Array.from(userMap.values()).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));

  // 3. Merge daily stats
  const ls = localState.stats || {};
  const rs = r.stats || {};
  const latestDate = [ls.todayDate || '', rs.todayDate || ''].sort().pop() || '';
  const mergedStats = {
    todayDate: latestDate,
    lastActiveDate: [ls.lastActiveDate || '', rs.lastActiveDate || ''].sort().pop() || '',
    streak: Math.max(ls.streak || 0, rs.streak || 0),
    todayCount:
      latestDate && ls.todayDate === latestDate && rs.todayDate === latestDate
        ? Math.max(ls.todayCount || 0, rs.todayCount || 0)
        : ls.todayDate === latestDate
          ? ls.todayCount || 0
          : rs.todayCount || 0,
    totalReviews: Math.max(ls.totalReviews || 0, rs.totalReviews || 0)
  };

  return {
    nextState: {
      cards: [...mergedUserCards, ...mergedSeed],
      stats: mergedStats
    },
    summary: { addedItems, updatedItems }
  };
}

function countSnapshotExtras(snap) {
  if (!snap) return 0;
  let total = 0;
  for (const cp of Object.values(snap.cardProgress || {})) {
    if (Array.isArray(cp?.extraExamples)) total += cp.extraExamples.length;
  }
  for (const uc of snap.userCards || []) {
    if (Array.isArray(uc?.extraExamples)) total += uc.extraExamples.length;
  }
  return total;
}

function countSnapshotExcluded(snap) {
  if (!snap) return 0;
  let total = 0;
  for (const cp of Object.values(snap.cardProgress || {})) {
    if (cp?.excluded) total += 1;
  }
  for (const uc of snap.userCards || []) {
    if (uc?.excluded) total += 1;
  }
  return total;
}

/* ================= Backend 1: Google Drive (Apps Script Web App) ================= */
async function callGoogleDriveBridge(url, bodyObj) {
  const cleanUrl = (url || '').trim();
  if (!cleanUrl.startsWith('https://script.google.com/')) {
    throw new Error('Google Apps Script の WebアプリURL（https://script.google.com/...）を入力してください。');
  }
  const res = await fetch(cleanUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(bodyObj),
    redirect: 'follow'
  });
  if (!res.ok) {
    throw new Error(`Google Drive同期エラー (HTTP ${res.status})`);
  }
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('Google Apps Script から無効な応答が返りました。デプロイ権限（「全員」アクセス）とURLを確認してください。');
  }
  if (!data.ok) {
    throw new Error(`Google Drive同期エラー: ${data.error || '不明なエラー'}`);
  }
  return data;
}

async function syncViaGoogleDrive(localState, settings) {
  const url = settings.gasSyncUrl;
  const secret = (settings.gasSyncSecret || '').trim();
  if (!url) throw new Error('Google Drive 同期URLが未設定です。');

  const pulled = await callGoogleDriveBridge(url, { action: 'pull', secret });
  const remoteSnap = pulled.data || null;
  const remoteExtraExamplesCount = countSnapshotExtras(remoteSnap);

  const { nextState, summary } = mergeSyncIntoLocalState(localState, remoteSnap);

  const mergedSnap = buildLocalSyncSnapshot(nextState);
  await callGoogleDriveBridge(url, { action: 'push', secret, data: mergedSnap });

  const info = {
    provider: 'google_drive',
    at: Date.now(),
    ...summary,
    remoteExtraExamplesCount,
    extraExamplesCount: countSnapshotExtras(mergedSnap),
    excludedCount: countSnapshotExcluded(mergedSnap)
  };
  setLastSyncInfo(info);
  return { nextState, info };
}

/* ================= Backend 2: GitHub Repo Sync (404 init + 409 retry) ================= */
async function syncViaGitHub(localState, settings, attempt = 1) {
  const token = (settings.githubToken || '').trim();
  const repo = (settings.githubRepo || 'homesizelee/lexicon-app').trim();
  const branch = (settings.githubBranch || 'main').trim();
  const filePath = (settings.githubSyncPath || 'data/lexicon_sync_state.json').trim();

  if (!token || !repo) {
    throw new Error('GitHub リポジトリとトークンを設定してください。');
  }

  const headers = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28'
  };
  const apiUrl = `https://api.github.com/repos/${repo}/contents/${filePath}`;

  let sha = null;
  let remoteSnap = null;
  const getRes = await fetch(`${apiUrl}?ref=${encodeURIComponent(branch)}&t=${Date.now()}`, {
    headers,
    cache: 'no-store'
  });

  if (getRes.ok) {
    const meta = await getRes.json();
    sha = meta.sha;
    if (meta.content) {
      remoteSnap = JSON.parse(base64ToUtf8(meta.content));
    } else if (meta.download_url) {
      const rawRes = await fetch(meta.download_url, { cache: 'no-store' });
      if (rawRes.ok) remoteSnap = await rawRes.json();
    }
  } else if (getRes.status !== 404) {
    let msg = `HTTP ${getRes.status}`;
    try {
      const j = await getRes.json();
      if (j?.message) msg = j.message;
    } catch {}
    throw new Error(`GitHub読み込みエラー: ${msg}`);
  }

  const { nextState, summary } = mergeSyncIntoLocalState(localState, remoteSnap);
  const mergedSnap = buildLocalSyncSnapshot(nextState);
  const payload = {
    message: `Sync LEXICON state (${new Date().toISOString()})`,
    content: utf8ToBase64(JSON.stringify(mergedSnap, null, 2)),
    branch,
    ...(sha ? { sha } : {})
  };

  const putRes = await fetch(apiUrl, {
    method: 'PUT',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  if (putRes.status === 409 && attempt < 3) {
    return await syncViaGitHub(nextState, settings, attempt + 1);
  }

  if (!putRes.ok) {
    let msg = `HTTP ${putRes.status}`;
    try {
      const j = await putRes.json();
      if (j?.message) msg = j.message;
    } catch {}
    throw new Error(`GitHub保存エラー: ${msg}`);
  }

  const info = {
    provider: 'github',
    at: Date.now(),
    ...summary,
    remoteExtraExamplesCount: countSnapshotExtras(remoteSnap),
    extraExamplesCount: countSnapshotExtras(mergedSnap),
    excludedCount: countSnapshotExcluded(mergedSnap)
  };
  setLastSyncInfo(info);
  return { nextState, info };
}

/* ================= Unified Public API ================= */
export function isSyncConfigured(settings) {
  if (!settings) return false;
  if (settings.syncProvider === 'google_drive') {
    return Boolean((settings.gasSyncUrl || '').trim());
  }
  if (settings.syncProvider === 'github') {
    return Boolean((settings.githubToken || '').trim() && (settings.githubRepo || '').trim());
  }
  return false;
}

export async function runCloudSync(localState, settings) {
  if (settings.syncProvider === 'google_drive') {
    return await syncViaGoogleDrive(localState, settings);
  }
  if (settings.syncProvider === 'github') {
    return await syncViaGitHub(localState, settings);
  }
  throw new Error('同期方法（Google Drive または GitHub）を設定画面で選択してください。');
}
