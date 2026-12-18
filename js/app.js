import {
  loadAllCards,
  saveCard,
  deleteCardById,
  replaceAllCards,
  seedDatabase,
  applyReviewRating,
  loadSettings,
  saveSettings,
  loadStats,
  saveStats,
  recordReviewStat,
  normalizeCard,
  syncFromSeed
} from './storage.js';

import {
  isSyncConfigured,
  runCloudSync,
  recordTombstone,
  loadTombstones,
  getLastSyncInfo
} from './sync.js';

import {
  generateCardFields,
  generateFreshExample,
  testApiConnection
} from './ai.js';

// ================= State =================
const state = {
  cards: [],
  deck: [],
  currentIndex: 0,
  isFlipped: false,
  activeTab: 'study',
  studyFilter: {
    lang: 'all',
    type: 'all',
    queue: 'smart'
  },
  libFilter: {
    query: '',
    lang: 'all',
    type: 'all',
    status: 'all'
  },
  libVisibleCount: 60,
  settings: loadSettings(),
  stats: loadStats(),
  formLang: 'ja',
  formType: 'word',
  formLangTouched: false
};

// ================= DOM Refs =================
const $ = (id) => document.getElementById(id);

const els = {
  headerCounter: $('headerCounter'),
  btnHeaderSync: $('btnHeaderSync'),
  btnShuffle: $('btnShuffle'),
  btnOpenAdd: $('btnOpenAdd'),

  // Views
  viewStudy: $('viewStudy'),
  viewLibrary: $('viewLibrary'),
  viewSettings: $('viewSettings'),

  // Study
  queueModeSelect: $('queueModeSelect'),
  studyProgressBar: $('studyProgressBar'),
  emptyDeckState: $('emptyDeckState'),
  emptyTitle: $('emptyTitle'),
  emptyDesc: $('emptyDesc'),
  btnResetStudyFilter: $('btnResetStudyFilter'),
  flashcard: $('flashcard'),
  frontLangBadge: $('frontLangBadge'),
  frontTypeBadge: $('frontTypeBadge'),
  frontMasteryDot: $('frontMasteryDot'),
  btnFrontSpeak: $('btnFrontSpeak'),
  btnFrontFav: $('btnFrontFav'),
  frontTerm: $('frontTerm'),
  frontReadingWrap: $('frontReadingWrap'),
  btnRevealReading: $('btnRevealReading'),
  frontReading: $('frontReading'),
  frontTags: $('frontTags'),

  backTerm: $('backTerm'),
  backReading: $('backReading'),
  btnBackSpeak: $('btnBackSpeak'),
  btnBackEdit: $('btnBackEdit'),
  btnBackFav: $('btnBackFav'),
  backExplainLabel: $('backExplainLabel'),
  backExplanation: $('backExplanation'),
  backExampleLabel: $('backExampleLabel'),
  backExampleSource: $('backExampleSource'),
  btnSpeakExample: $('btnSpeakExample'),
  btnRegenExample: $('btnRegenExample'),
  backExample: $('backExample'),
  backNoteBlock: $('backNoteBlock'),
  backNote: $('backNote'),

  studyControls: $('studyControls'),
  preFlipControls: $('preFlipControls'),
  postFlipControls: $('postFlipControls'),
  btnPrevCard: $('btnPrevCard'),
  btnFlipCard: $('btnFlipCard'),
  btnNextCard: $('btnNextCard'),

  // Library
  librarySearch: $('librarySearch'),
  btnClearSearch: $('btnClearSearch'),
  libraryCountLabel: $('libraryCountLabel'),
  btnStudyFiltered: $('btnStudyFiltered'),
  libraryList: $('libraryList'),
  btnLoadMore: $('btnLoadMore'),

  // Settings
  statTotal: $('statTotal'),
  statMastered: $('statMastered'),
  statToday: $('statToday'),
  breakdownRows: $('breakdownRows'),
  inputApiKey: $('inputApiKey'),
  btnToggleKeyVis: $('btnToggleKeyVis'),
  inputModel: $('inputModel'),
  btnSaveApi: $('btnSaveApi'),
  btnTestApi: $('btnTestApi'),
  apiTestResult: $('apiTestResult'),
  syncPanelGas: $('syncPanelGas'),
  syncPanelGh: $('syncPanelGh'),
  inputGasUrl: $('inputGasUrl'),
  inputGasSecret: $('inputGasSecret'),
  btnToggleGasVis: $('btnToggleGasVis'),
  btnCopyGasCode: $('btnCopyGasCode'),
  inputGhRepo: $('inputGhRepo'),
  inputGhToken: $('inputGhToken'),
  btnToggleGhVis: $('btnToggleGhVis'),
  toggleAutoCloudSync: $('toggleAutoCloudSync'),
  btnSaveSync: $('btnSaveSync'),
  btnSyncNow: $('btnSyncNow'),
  cloudSyncResult: $('cloudSyncResult'),
  toggleAutoGen: $('toggleAutoGen'),
  toggleShowReading: $('toggleShowReading'),
  toggleAutoSpeak: $('toggleAutoSpeak'),
  btnExportJson: $('btnExportJson'),
  inputImportJson: $('inputImportJson'),
  btnResetSeed: $('btnResetSeed'),

  // Modal
  cardModalBackdrop: $('cardModalBackdrop'),
  modalTitle: $('modalTitle'),
  btnCloseModal: $('btnCloseModal'),
  cardForm: $('cardForm'),
  fieldId: $('fieldId'),
  fieldTerm: $('fieldTerm'),
  btnAiAutofill: $('btnAiAutofill'),
  btnAiAutofillLabel: $('btnAiAutofillLabel'),
  labelReading: $('labelReading'),
  fieldReading: $('fieldReading'),
  labelExplanation: $('labelExplanation'),
  fieldExplanation: $('fieldExplanation'),
  labelExample: $('labelExample'),
  fieldExample: $('fieldExample'),
  fieldTags: $('fieldTags'),
  fieldNote: $('fieldNote'),
  btnDeleteCard: $('btnDeleteCard'),
  btnSaveCard: $('btnSaveCard'),

  toast: $('toast')
};

// ================= Helpers =================
let toastTimer = null;
function showToast(msg, duration = 2600) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    els.toast.classList.add('hidden');
  }, duration);
}

const TYPE_LABELS = {
  word: '単語',
  expression: '表現',
  passage: '例文'
};

function speakText(text, lang) {
  if (!text || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang === 'en' ? 'en-US' : 'ja-JP';
    u.rate = lang === 'en' ? 0.96 : 1.0;
    window.speechSynthesis.speak(u);
  } catch (e) {
    console.warn('TTS error', e);
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ================= Deck Building =================
function buildStudyDeck({ preserveCardId = null, customList = null } = {}) {
  const now = Date.now();
  let list = customList ? [...customList] : state.cards.filter((c) => {
    if (state.studyFilter.lang !== 'all' && c.language !== state.studyFilter.lang) return false;
    if (state.studyFilter.type !== 'all' && c.type !== state.studyFilter.type) return false;
    if (state.studyFilter.queue === 'unmastered' && c.mastery === 2) return false;
    if (state.studyFilter.queue === 'favorites' && !c.favorite) return false;
    return true;
  });

  if (!customList && state.studyFilter.queue === 'smart') {
    // Prioritize: due review cards -> never studied -> learning -> mastered (by oldest review)
    list.sort((a, b) => {
      const aDue = a.nextReviewAt > 0 && a.nextReviewAt <= now ? 0 : (a.reps === 0 ? 1 : (a.mastery < 2 ? 2 : 3));
      const bDue = b.nextReviewAt > 0 && b.nextReviewAt <= now ? 0 : (b.reps === 0 ? 1 : (b.mastery < 2 ? 2 : 3));
      if (aDue !== bDue) return aDue - bDue;
      return (a.lastReviewedAt || 0) - (b.lastReviewedAt || 0);
    });
  }

  state.deck = list;
  if (preserveCardId) {
    const found = state.deck.findIndex((c) => c.id === preserveCardId);
    state.currentIndex = found >= 0 ? found : 0;
  } else {
    state.currentIndex = 0;
  }
  state.isFlipped = false;
  renderCurrentCard();
}

function getCurrentCard() {
  return state.deck[state.currentIndex] || null;
}

// ================= Study Rendering =================
function renderCurrentCard() {
  const total = state.deck.length;
  const card = getCurrentCard();

  if (state.activeTab === 'study') {
    els.headerCounter.textContent = total > 0 ? `${state.currentIndex + 1} / ${total}` : '0 / 0';
  }

  const pct = total > 0 ? ((state.currentIndex + 1) / total) * 100 : 0;
  els.studyProgressBar.style.width = `${pct}%`;

  if (!card) {
    els.flashcard.classList.add('hidden');
    els.studyControls.classList.add('hidden');
    els.emptyDeckState.classList.remove('hidden');
    return;
  }

  els.emptyDeckState.classList.add('hidden');
  els.flashcard.classList.remove('hidden');
  els.studyControls.classList.remove('hidden');

  // Flip state
  els.flashcard.classList.toggle('is-flipped', state.isFlipped);
  els.preFlipControls.classList.toggle('hidden', state.isFlipped);
  els.postFlipControls.classList.toggle('hidden', !state.isFlipped);

  // Badges
  const isJa = card.language === 'ja';
  els.frontLangBadge.textContent = isJa ? '日本語' : 'English';
  els.frontLangBadge.className = `badge ${isJa ? 'badge-ja' : 'badge-en'}`;
  els.frontTypeBadge.textContent = TYPE_LABELS[card.type] || '表現';
  els.frontMasteryDot.className = `mastery-dot m-${card.mastery || 0}`;

  // Favorites
  els.btnFrontFav.classList.toggle('fav-active', Boolean(card.favorite));
  els.btnBackFav.classList.toggle('fav-active', Boolean(card.favorite));

  // Front Term dynamic sizing
  const termLen = card.term.length;
  els.frontTerm.textContent = card.term;
  els.frontTerm.className = 'front-term';
  if (termLen > 48) els.frontTerm.classList.add('size-sm');
  else if (termLen > 18) els.frontTerm.classList.add('size-md');

  // Reading on front
  if (card.reading) {
    els.frontReadingWrap.classList.remove('hidden');
    els.frontReading.textContent = card.reading;
    if (state.settings.showReadingOnFront) {
      els.btnRevealReading.classList.add('hidden');
      els.frontReading.classList.remove('hidden');
    } else {
      els.btnRevealReading.classList.remove('hidden');
      els.btnRevealReading.textContent = isJa ? '読みを表示' : '品詞を表示';
      els.frontReading.classList.add('hidden');
    }
  } else {
    els.frontReadingWrap.classList.add('hidden');
  }

  // Tags
  els.frontTags.innerHTML = (card.tags || [])
    .slice(0, 3)
    .map((t) => `<span class="tag-pill">${escapeHtml(t)}</span>`)
    .join('');

  // Back Face
  els.backTerm.textContent = card.term;
  els.backReading.textContent = card.reading || '';
  els.backReading.classList.toggle('hidden', !card.reading);

  els.backExplainLabel.textContent = isJa ? '解説' : 'Definition';
  els.backExplanation.textContent = card.explanation || (isJa ? '（解説未登録）' : '(No definition yet)');

  els.backExampleLabel.textContent = isJa ? '例文' : 'Example';
  els.backExampleSource.textContent = card.exampleSource === 'original'
    ? (isJa ? '収録例文' : 'Original')
    : (isJa ? '生成例文' : 'Generated');
  els.backExampleSource.classList.toggle('is-original', card.exampleSource === 'original');
  els.backExample.textContent = card.example || (isJa ? '（例文未登録）' : '(No example yet)');

  if (card.note) {
    els.backNoteBlock.classList.remove('hidden');
    els.backNote.textContent = card.note;
  } else {
    els.backNoteBlock.classList.add('hidden');
  }

  // Scroll back content to top
  const backScroll = els.flashcard.querySelector('.card-back-scroll');
  if (backScroll) backScroll.scrollTop = 0;
}

function flipCard(forceState = null) {
  if (!getCurrentCard()) return;
  state.isFlipped = forceState !== null ? forceState : !state.isFlipped;
  renderCurrentCard();
  if (state.isFlipped && state.settings.autoSpeak) {
    const c = getCurrentCard();
    if (c) speakText(c.term, c.language);
  }
}

function stepCard(delta) {
  const total = state.deck.length;
  if (total <= 1) {
    state.isFlipped = false;
    renderCurrentCard();
    return;
  }
  state.currentIndex = (state.currentIndex + delta + total) % total;
  state.isFlipped = false;
  renderCurrentCard();
}

async function rateCurrentCard(rating) {
  const card = getCurrentCard();
  if (!card) return;
  const updated = applyReviewRating(card, rating);
  await saveCard(updated);

  // Update in state.cards and state.deck
  const idx = state.cards.findIndex((c) => c.id === updated.id);
  if (idx >= 0) state.cards[idx] = updated;
  state.deck[state.currentIndex] = updated;

  state.stats = recordReviewStat();
  scheduleCloudAutoSync();

  // If user selected 'again', re-insert a few cards later in current deck
  if (rating === 'again' && state.deck.length > 2) {
    const [removed] = state.deck.splice(state.currentIndex, 1);
    const insertAt = Math.min(state.currentIndex + 3, state.deck.length);
    state.deck.splice(insertAt, 0, removed);
    if (state.currentIndex >= state.deck.length) state.currentIndex = 0;
    state.isFlipped = false;
    renderCurrentCard();
    return;
  }

  stepCard(1);
}

async function toggleFavoriteCurrent() {
  const card = getCurrentCard();
  if (!card) return;
  const updated = { ...card, favorite: !card.favorite, updatedAt: Date.now() };
  await saveCard(updated);
  const idx = state.cards.findIndex((c) => c.id === updated.id);
  if (idx >= 0) state.cards[idx] = updated;
  state.deck[state.currentIndex] = updated;
  renderCurrentCard();
  showToast(updated.favorite ? 'お気に入りに追加しました' : 'お気に入りを解除しました', 1600);
  scheduleCloudAutoSync();
}

async function regenerateExampleForCurrent() {
  const card = getCurrentCard();
  if (!card) return;
  if (!state.settings.apiKey) {
    showToast('設定画面でOpenAI APIキーを設定してください');
    switchTab('settings');
    return;
  }
  const btn = els.btnRegenExample;
  const origHtml = btn.innerHTML;
  btn.disabled = true;
  btn.textContent = '生成中…';
  try {
    const newExample = await generateFreshExample({
      term: card.term,
      language: card.language,
      explanation: card.explanation,
      previousExample: card.example,
      apiKey: state.settings.apiKey,
      model: state.settings.model
    });
    const now = Date.now();
    const updated = {
      ...card,
      example: newExample,
      exampleSource: 'generated',
      updatedAt: now,
      userEditedAt: now
    };
    await saveCard(updated);
    const idx = state.cards.findIndex((c) => c.id === updated.id);
    if (idx >= 0) state.cards[idx] = updated;
    state.deck[state.currentIndex] = updated;
    renderCurrentCard();
    showToast('新しい例文を生成しました');
    scheduleCloudAutoSync();
  } catch (err) {
    showToast(err.message || '例文の生成に失敗しました', 3400);
  } finally {
    btn.disabled = false;
    btn.innerHTML = origHtml;
  }
}

// ================= Library View =================
function getFilteredLibraryCards() {
  const q = state.libFilter.query.trim().toLowerCase();
  return state.cards.filter((c) => {
    if (state.libFilter.lang !== 'all' && c.language !== state.libFilter.lang) return false;
    if (state.libFilter.type !== 'all' && c.type !== state.libFilter.type) return false;
    if (state.libFilter.status === 'fav' && !c.favorite) return false;
    if (state.libFilter.status === 'unmastered' && c.mastery === 2) return false;
    if (state.libFilter.status === 'mastered' && c.mastery !== 2) return false;
    if (q) {
      const hay = `${c.term} ${c.reading} ${c.explanation} ${c.example} ${(c.tags || []).join(' ')} ${c.note}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function renderLibrary() {
  const filtered = getFilteredLibraryCards();
  els.libraryCountLabel.textContent = `${filtered.length}件`;
  if (state.activeTab === 'library') {
    els.headerCounter.textContent = `${filtered.length}件`;
  }

  const slice = filtered.slice(0, state.libVisibleCount);
  if (slice.length === 0) {
    els.libraryList.innerHTML = `<div class="empty-state"><div class="empty-icon">⌕</div><h2>一致するカードがありません</h2><p>検索キーワードやフィルター条件を変更してみてください。</p></div>`;
    els.btnLoadMore.classList.add('hidden');
    return;
  }

  els.libraryList.innerHTML = slice
    .map((c) => {
      const isJa = c.language === 'ja';
      const star = c.favorite ? '<span style="color:var(--star);font-size:12px;">★</span>' : '';
      return `
        <button class="lib-item" data-card-id="${escapeHtml(c.id)}" type="button">
          <div class="lib-item-top">
            <div class="lib-item-title">
              ${escapeHtml(c.term)}${c.reading ? `<span class="lib-item-reading">${escapeHtml(c.reading)}</span>` : ''}
            </div>
            <div class="lib-item-badges">
              ${star}
              <span class="badge ${isJa ? 'badge-ja' : 'badge-en'}">${isJa ? 'JP' : 'EN'}</span>
              <span class="badge badge-type">${TYPE_LABELS[c.type] || '表現'}</span>
              <span class="mastery-dot m-${c.mastery || 0}"></span>
            </div>
          </div>
          <div class="lib-item-desc">${escapeHtml(c.explanation || c.example)}</div>
        </button>
      `;
    })
    .join('');

  if (filtered.length > state.libVisibleCount) {
    els.btnLoadMore.classList.remove('hidden');
    els.btnLoadMore.textContent = `さらに表示（残り ${filtered.length - state.libVisibleCount}件）`;
  } else {
    els.btnLoadMore.classList.add('hidden');
  }
}

// ================= Settings & Stats View =================
function renderSettings() {
  const total = state.cards.length;
  const mastered = state.cards.filter((c) => c.mastery === 2).length;
  const jaCards = state.cards.filter((c) => c.language === 'ja');
  const enCards = state.cards.filter((c) => c.language === 'en');
  const words = state.cards.filter((c) => c.type === 'word').length;
  const exprs = state.cards.filter((c) => c.type === 'expression').length;
  const passages = state.cards.filter((c) => c.type === 'passage').length;

  els.statTotal.textContent = total;
  els.statMastered.textContent = mastered;
  els.statToday.textContent = state.stats.todayCount || 0;
  if (state.activeTab === 'settings') {
    els.headerCounter.textContent = `連続 ${state.stats.streak || 0}日`;
  }

  const rows = [
    { label: '日本語', count: jaCards.length, color: 'var(--ja-color)' },
    { label: 'English', count: enCards.length, color: 'var(--en-color)' },
    { label: '単語', count: words, color: '#9ba3b0' },
    { label: '表現・フレーズ', count: exprs, color: '#8299b5' },
    { label: '例文・名文', count: passages, color: '#80be99' }
  ];

  els.breakdownRows.innerHTML = rows
    .map((r) => {
      const pct = total > 0 ? Math.round((r.count / total) * 100) : 0;
      return `
        <div class="breakdown-row">
          <div class="breakdown-meta">
            <span>${r.label}</span>
            <span>${r.count}件 (${pct}%)</span>
          </div>
          <div class="breakdown-bar">
            <div class="breakdown-fill" style="width:${pct}%;background:${r.color};"></div>
          </div>
        </div>
      `;
    })
    .join('');

  els.inputApiKey.value = state.settings.apiKey || '';
  els.inputModel.value = state.settings.model || 'gpt-6-luna';
  els.inputGasUrl.value = state.settings.gasSyncUrl || '';
  els.inputGasSecret.value = state.settings.gasSyncSecret || '';
  els.inputGhRepo.value = state.settings.githubRepo || 'homesizelee/lexicon-app';
  els.inputGhToken.value = state.settings.githubToken || '';
  els.toggleAutoCloudSync.checked = Boolean(state.settings.autoCloudSync);
  updateSyncProviderUI(state.settings.syncProvider || 'google_drive');
  const lastSync = getLastSyncInfo();
  if (lastSync && els.cloudSyncResult && els.cloudSyncResult.classList.contains('hidden')) {
    const d = new Date(lastSync.at);
    const providerName = lastSync.provider === 'google_drive' ? 'Google Drive' : 'GitHub';
    els.cloudSyncResult.className = 'status-hint ok';
    els.cloudSyncResult.textContent = `最終同期 (${providerName}): ${d.toLocaleString('ja-JP')}`;
    els.cloudSyncResult.classList.remove('hidden');
  }
  els.toggleAutoGen.checked = Boolean(state.settings.autoGenerateOnSave);
  els.toggleShowReading.checked = Boolean(state.settings.showReadingOnFront);
  els.toggleAutoSpeak.checked = Boolean(state.settings.autoSpeak);
}

// ================= Navigation =================
function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.tab-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  els.viewStudy.classList.toggle('active', tab === 'study');
  els.viewLibrary.classList.toggle('active', tab === 'library');
  els.viewSettings.classList.toggle('active', tab === 'settings');
  els.btnShuffle.classList.toggle('hidden', tab !== 'study');

  if (tab === 'study') renderCurrentCard();
  if (tab === 'library') renderLibrary();
  if (tab === 'settings') renderSettings();
}

// ================= Modal (Add / Edit) =================
function setFormLang(lang) {
  state.formLang = lang;
  document.querySelectorAll('[data-form-lang]').forEach((b) => {
    b.classList.toggle('active', b.dataset.formLang === lang);
  });
  const isJa = lang === 'ja';
  els.labelReading.textContent = isJa ? '読み（ひらがな）' : '品詞・ラベル（例：adj. / idiom）';
  els.fieldReading.placeholder = isJa ? '例：にそくさんもん' : 'e.g., adj. / idiom / slang';
  els.labelExplanation.textContent = isJa ? '解説（日本語）' : 'Explanation (English)';
  els.fieldExplanation.placeholder = isJa
    ? '日本語で意味・ニュアンスを入力（空欄でAI補完可）'
    : 'Enter explanation in English (leave blank for AI auto-fill)';
  els.labelExample.textContent = isJa ? '例文（日本語）' : 'Example Sentence (English)';
  els.fieldExample.placeholder = isJa
    ? '空欄のまま保存すると、API設定済みなら自動で例文を生成します'
    : 'Leave blank to auto-generate an example on save';
}

function setFormType(type) {
  state.formType = type;
  document.querySelectorAll('[data-form-type]').forEach((b) => {
    b.classList.toggle('active', b.dataset.formType === type);
  });
}

function openCardModal(card = null) {
  state.formLangTouched = Boolean(card);
  if (card) {
    els.modalTitle.textContent = 'カードを編集';
    els.fieldId.value = card.id;
    els.fieldTerm.value = card.term;
    els.fieldReading.value = card.reading || '';
    els.fieldExplanation.value = card.explanation || '';
    els.fieldExample.value = card.example || '';
    els.fieldTags.value = (card.tags || []).join(', ');
    els.fieldNote.value = card.note || '';
    setFormLang(card.language || 'ja');
    setFormType(card.type || 'expression');
    els.btnDeleteCard.classList.remove('hidden');
  } else {
    els.modalTitle.textContent = '新しいカードを追加';
    els.fieldId.value = '';
    els.fieldTerm.value = '';
    els.fieldReading.value = '';
    els.fieldExplanation.value = '';
    els.fieldExample.value = '';
    els.fieldTags.value = '';
    els.fieldNote.value = '';
    const defaultLang = state.studyFilter.lang === 'en' ? 'en' : 'ja';
    const defaultType = state.studyFilter.type !== 'all' ? state.studyFilter.type : 'word';
    setFormLang(defaultLang);
    setFormType(defaultType);
    els.btnDeleteCard.classList.add('hidden');
  }
  els.cardModalBackdrop.classList.remove('hidden');
  setTimeout(() => els.fieldTerm.focus(), 80);
}

function closeCardModal() {
  els.cardModalBackdrop.classList.add('hidden');
}

async function runModalAiAutofill() {
  const term = els.fieldTerm.value.trim();
  if (!term) {
    showToast('まず単語や表現を入力してください');
    els.fieldTerm.focus();
    return;
  }
  if (!state.settings.apiKey) {
    showToast('設定画面でOpenAI APIキーを入力してください');
    closeCardModal();
    switchTab('settings');
    return;
  }
  els.btnAiAutofill.disabled = true;
  els.btnAiAutofillLabel.textContent = `${state.settings.model || 'gpt-6-luna'} で生成中…`;
  try {
    const res = await generateCardFields({
      term,
      language: state.formLang,
      type: state.formType,
      existingExplanation: els.fieldExplanation.value.trim(),
      existingExample: els.fieldExample.value.trim(),
      apiKey: state.settings.apiKey,
      model: state.settings.model
    });
    if (res.reading !== undefined && !els.fieldReading.value.trim()) {
      els.fieldReading.value = res.reading || '';
    }
    if (res.explanation) els.fieldExplanation.value = res.explanation;
    if (res.example) els.fieldExample.value = res.example;
    if (res.type && ['word', 'expression', 'passage'].includes(res.type)) {
      setFormType(res.type);
    }
    if (Array.isArray(res.tags) && res.tags.length && !els.fieldTags.value.trim()) {
      els.fieldTags.value = res.tags.join(', ');
    }
    showToast('解説と例文を自動生成しました');
  } catch (err) {
    showToast(err.message || 'AI生成に失敗しました', 3600);
  } finally {
    els.btnAiAutofill.disabled = false;
    els.btnAiAutofillLabel.textContent = `${state.settings.model || 'gpt-6-luna'} で解説・例文を自動生成`;
  }
}

async function handleSaveCardForm(e) {
  e.preventDefault();
  const term = els.fieldTerm.value.trim();
  if (!term) return;

  const existingId = els.fieldId.value;
  const existing = existingId ? state.cards.find((c) => c.id === existingId) : null;

  let reading = els.fieldReading.value.trim();
  let explanation = els.fieldExplanation.value.trim();
  let example = els.fieldExample.value.trim();
  let tags = els.fieldTags.value
    .split(/[,、]/)
    .map((s) => s.trim())
    .filter(Boolean);
  let exampleSource = existing ? existing.exampleSource : 'original';

  // Auto-generate missing explanation or example on save if enabled & API key present
  const missingImportant = !example || !explanation;
  if (missingImportant && state.settings.autoGenerateOnSave && state.settings.apiKey) {
    els.btnSaveCard.disabled = true;
    els.btnSaveCard.textContent = 'AI補完して保存中…';
    try {
      const generated = await generateCardFields({
        term,
        language: state.formLang,
        type: state.formType,
        existingExplanation: explanation,
        existingExample: example,
        apiKey: state.settings.apiKey,
        model: state.settings.model
      });
      if (!reading && generated.reading) reading = generated.reading;
      if (!explanation && generated.explanation) explanation = generated.explanation;
      if (!example && generated.example) {
        example = generated.example;
        exampleSource = 'generated';
      }
      if (!tags.length && Array.isArray(generated.tags)) tags = generated.tags;
    } catch (err) {
      showToast(`AI補完をスキップして保存します: ${err.message}`, 3200);
    } finally {
      els.btnSaveCard.disabled = false;
      els.btnSaveCard.textContent = '保存する';
    }
  } else if (!existing && !example) {
    exampleSource = 'generated';
  }

  const now = Date.now();
  const cardData = normalizeCard({
    ...(existing || {}),
    id: existing ? existing.id : undefined,
    term,
    reading,
    language: state.formLang,
    type: state.formType,
    tags,
    explanation,
    example,
    exampleSource,
    note: els.fieldNote.value.trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now,
    userEditedAt: now
  });

  await saveCard(cardData);
  if (existing) {
    const idx = state.cards.findIndex((c) => c.id === cardData.id);
    if (idx >= 0) state.cards[idx] = cardData;
    const dIdx = state.deck.findIndex((c) => c.id === cardData.id);
    if (dIdx >= 0) state.deck[dIdx] = cardData;
    showToast('カードを更新しました');
  } else {
    state.cards.unshift(cardData);
    // Ensure active Study filters don't hide the newly added card
    if (state.studyFilter.lang !== 'all' && state.studyFilter.lang !== cardData.language) {
      state.studyFilter.lang = 'all';
      document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b.dataset.lang === 'all'));
    }
    if (state.studyFilter.type !== 'all' && state.studyFilter.type !== cardData.type) {
      state.studyFilter.type = 'all';
      document.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('active', b.dataset.type === 'all'));
    }
    if (state.studyFilter.queue === 'favorites') {
      state.studyFilter.queue = 'smart';
      els.queueModeSelect.value = 'smart';
    }
    buildStudyDeck({ preserveCardId: cardData.id });
    showToast('新しいカードを追加しました');
  }

  closeCardModal();
  if (state.activeTab === 'study') renderCurrentCard();
  if (state.activeTab === 'library') renderLibrary();
  if (state.activeTab === 'settings') renderSettings();
  scheduleCloudAutoSync();
}

async function handleDeleteCurrentModalCard() {
  const id = els.fieldId.value;
  if (!id) return;
  if (!confirm('このカードを削除しますか？')) return;
  await deleteCardById(id);
  recordTombstone(id);
  state.cards = state.cards.filter((c) => c.id !== id);
  state.deck = state.deck.filter((c) => c.id !== id);
  if (state.currentIndex >= state.deck.length) {
    state.currentIndex = Math.max(0, state.deck.length - 1);
  }
  state.isFlipped = false;
  closeCardModal();
  showToast('カードを削除しました');
  if (state.activeTab === 'study') renderCurrentCard();
  if (state.activeTab === 'library') renderLibrary();
  if (state.activeTab === 'settings') renderSettings();
  scheduleCloudAutoSync();
}

// ================= Composite Cloud Auto Sync (Google Drive GAS / GitHub) =================
let cloudSyncTimer = null;
let cloudSyncInFlight = false;
let lastAutoPullAt = 0;

function updateSyncProviderUI(provider) {
  document.querySelectorAll('[data-sync-provider]').forEach((b) => {
    b.classList.toggle('active', b.dataset.syncProvider === provider);
  });
  els.syncPanelGas.classList.toggle('hidden', provider !== 'google_drive');
  els.syncPanelGh.classList.toggle('hidden', provider !== 'github');
}

function scheduleCloudAutoSync() {
  if (!state.settings.autoCloudSync || !isSyncConfigured(state.settings)) return;
  clearTimeout(cloudSyncTimer);
  cloudSyncTimer = setTimeout(() => {
    triggerCloudSync({ silent: true });
  }, 1600);
}

async function triggerCloudSync({ silent = false } = {}) {
  if (cloudSyncInFlight) return;
  if (!isSyncConfigured(state.settings)) {
    if (!silent) {
      showToast('設定画面で Google Drive または GitHub の同期設定を入力してください');
      switchTab('settings');
    }
    return;
  }
  cloudSyncInFlight = true;
  els.btnHeaderSync?.classList.add('syncing');
  els.btnHeaderSync?.classList.remove('sync-ok');

  if (!silent && els.cloudSyncResult) {
    els.cloudSyncResult.className = 'status-hint';
    const label = state.settings.syncProvider === 'google_drive' ? 'Google Drive' : 'GitHub';
    els.cloudSyncResult.textContent = `${label} と同期中…`;
    els.cloudSyncResult.classList.remove('hidden');
  }

  try {
    const { nextState, info } = await runCloudSync(
      { cards: state.cards, stats: state.stats },
      state.settings
    );
    state.cards = nextState.cards;
    state.stats = saveStats(nextState.stats);
    await replaceAllCards(state.cards);

    const curId = getCurrentCard()?.id || null;
    buildStudyDeck({ preserveCardId: curId });
    if (state.activeTab === 'library') renderLibrary();
    if (state.activeTab === 'settings') renderSettings();

    const providerName = info.provider === 'google_drive' ? 'Google Drive' : 'GitHub';
    const timeStr = new Date(info.at).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });
    const diffStr = (info.addedItems || info.updatedItems)
      ? `（新規${info.addedItems}・更新${info.updatedItems}）`
      : '';
    const msg = `${providerName} 同期完了 ${timeStr}${diffStr}`;

    els.btnHeaderSync?.classList.add('sync-ok');
    if (els.cloudSyncResult) {
      els.cloudSyncResult.className = 'status-hint ok';
      els.cloudSyncResult.textContent = msg;
      els.cloudSyncResult.classList.remove('hidden');
    }
    if (!silent) {
      showToast(msg, 2400);
    } else if (info.addedItems > 0 || info.updatedItems > 0) {
      showToast(`${providerName} から反映しました${diffStr}`, 2200);
    }
  } catch (err) {
    if (els.cloudSyncResult) {
      els.cloudSyncResult.className = 'status-hint err';
      els.cloudSyncResult.textContent = err.message || '同期に失敗しました';
      els.cloudSyncResult.classList.remove('hidden');
    }
    if (!silent) {
      showToast(err.message || 'クラウド同期に失敗しました', 3400);
    }
  } finally {
    cloudSyncInFlight = false;
    els.btnHeaderSync?.classList.remove('syncing');
  }
}

window.lexiconTriggerSync = () => triggerCloudSync({ silent: false });

// ================= Touch Swipe & Flip Gestures =================
function setupCardGestures() {
  let startX = 0;
  let startY = 0;
  let dx = 0;
  let dy = 0;
  let tracking = false;
  let swiped = false;

  els.flashcard.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    if (e.target.closest('button')) return;
    startX = e.touches[0].clientX;
    startY = e.touches[0].clientY;
    dx = 0;
    dy = 0;
    tracking = true;
    swiped = false;
  }, { passive: true });

  els.flashcard.addEventListener('touchmove', (e) => {
    if (!tracking) return;
    dx = e.touches[0].clientX - startX;
    dy = e.touches[0].clientY - startY;
    if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      swiped = true;
      els.flashcard.classList.add('swiping');
      const rot = dx * 0.035;
      els.flashcard.style.transform = `translateX(${dx * 0.72}px) rotate(${rot}deg)`;
      els.flashcard.style.opacity = `${Math.max(0.55, 1 - Math.abs(dx) / 420)}`;
    }
  }, { passive: true });

  els.flashcard.addEventListener('touchend', () => {
    if (!tracking) return;
    tracking = false;
    els.flashcard.classList.remove('swiping');
    els.flashcard.style.transform = '';
    els.flashcard.style.opacity = '';
    if (swiped && Math.abs(dx) > 72) {
      stepCard(dx < 0 ? 1 : -1);
    }
  });

  els.flashcard.addEventListener('click', (e) => {
    if (swiped) {
      swiped = false;
      return;
    }
    if (e.target.closest('button')) return;
    // Allow text selection on back without accidental flip
    const sel = window.getSelection();
    if (sel && sel.toString().length > 0) return;
    flipCard();
  });
}

// ================= Event Binding =================
function bindEvents() {
  // Tabs
  document.querySelectorAll('.tab-item').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });

  // Header
  els.btnHeaderSync.addEventListener('click', () => triggerCloudSync({ silent: false }));
  els.btnOpenAdd.addEventListener('click', () => openCardModal(null));
  els.btnShuffle.addEventListener('click', () => {
    if (state.deck.length <= 1) return;
    state.deck = shuffleArray(state.deck);
    state.currentIndex = 0;
    state.isFlipped = false;
    renderCurrentCard();
    showToast('カードをシャッフルしました', 1500);
  });

  // Study Filters
  document.querySelectorAll('[data-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studyFilter.lang = btn.dataset.lang;
      document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b === btn));
      buildStudyDeck();
    });
  });

  document.querySelectorAll('[data-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.studyFilter.type = btn.dataset.type;
      document.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('active', b === btn));
      buildStudyDeck();
    });
  });

  els.queueModeSelect.addEventListener('change', () => {
    state.studyFilter.queue = els.queueModeSelect.value;
    buildStudyDeck();
  });

  els.btnResetStudyFilter.addEventListener('click', () => {
    state.studyFilter = { lang: 'all', type: 'all', queue: 'all' };
    document.querySelectorAll('[data-lang]').forEach((b) => b.classList.toggle('active', b.dataset.lang === 'all'));
    document.querySelectorAll('[data-type]').forEach((b) => b.classList.toggle('active', b.dataset.type === 'all'));
    els.queueModeSelect.value = 'all';
    buildStudyDeck();
  });

  // Card Controls
  setupCardGestures();
  els.btnFlipCard.addEventListener('click', () => flipCard(true));
  els.btnPrevCard.addEventListener('click', () => stepCard(-1));
  els.btnNextCard.addEventListener('click', () => stepCard(1));

  document.querySelectorAll('[data-rate]').forEach((btn) => {
    btn.addEventListener('click', () => rateCurrentCard(btn.dataset.rate));
  });

  els.btnRevealReading.addEventListener('click', (e) => {
    e.stopPropagation();
    els.btnRevealReading.classList.add('hidden');
    els.frontReading.classList.remove('hidden');
  });

  els.btnFrontFav.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFavoriteCurrent();
  });
  els.btnBackFav.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleFavoriteCurrent();
  });

  els.btnFrontSpeak.addEventListener('click', (e) => {
    e.stopPropagation();
    const c = getCurrentCard();
    if (c) speakText(c.term, c.language);
  });
  els.btnBackSpeak.addEventListener('click', (e) => {
    e.stopPropagation();
    const c = getCurrentCard();
    if (c) speakText(c.term, c.language);
  });
  els.btnSpeakExample.addEventListener('click', (e) => {
    e.stopPropagation();
    const c = getCurrentCard();
    if (c) speakText(c.example, c.language);
  });

  els.btnBackEdit.addEventListener('click', (e) => {
    e.stopPropagation();
    const c = getCurrentCard();
    if (c) openCardModal(c);
  });

  els.btnRegenExample.addEventListener('click', (e) => {
    e.stopPropagation();
    regenerateExampleForCurrent();
  });

  // Library Search & Filters
  els.librarySearch.addEventListener('input', () => {
    state.libFilter.query = els.librarySearch.value;
    els.btnClearSearch.classList.toggle('hidden', !state.libFilter.query);
    state.libVisibleCount = 60;
    renderLibrary();
  });

  els.btnClearSearch.addEventListener('click', () => {
    els.librarySearch.value = '';
    state.libFilter.query = '';
    els.btnClearSearch.classList.add('hidden');
    renderLibrary();
  });

  document.querySelectorAll('[data-lib-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.libFilter.lang = btn.dataset.libLang;
      document.querySelectorAll('[data-lib-lang]').forEach((b) => b.classList.toggle('active', b === btn));
      state.libVisibleCount = 60;
      renderLibrary();
    });
  });

  document.querySelectorAll('[data-lib-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.libFilter.type = btn.dataset.libType;
      document.querySelectorAll('[data-lib-type]').forEach((b) => b.classList.toggle('active', b === btn));
      state.libVisibleCount = 60;
      renderLibrary();
    });
  });

  document.querySelectorAll('[data-lib-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.dataset.libStatus;
      state.libFilter.status = state.libFilter.status === target ? 'all' : target;
      document.querySelectorAll('[data-lib-status]').forEach((b) => {
        b.classList.toggle('active', b.dataset.libStatus === state.libFilter.status);
      });
      state.libVisibleCount = 60;
      renderLibrary();
    });
  });

  els.libraryList.addEventListener('click', (e) => {
    const item = e.target.closest('.lib-item');
    if (!item) return;
    const card = state.cards.find((c) => c.id === item.dataset.cardId);
    if (!card) return;
    // Open directly in Study view focused on this card!
    const filtered = getFilteredLibraryCards();
    buildStudyDeck({ customList: filtered, preserveCardId: card.id });
    switchTab('study');
  });

  els.btnLoadMore.addEventListener('click', () => {
    state.libVisibleCount += 80;
    renderLibrary();
  });

  els.btnStudyFiltered.addEventListener('click', () => {
    const filtered = getFilteredLibraryCards();
    if (!filtered.length) {
      showToast('学習できるカードがありません');
      return;
    }
    buildStudyDeck({ customList: filtered });
    switchTab('study');
    showToast(`${filtered.length}件のカードで学習を開始しました`, 1800);
  });

  // Modal Form
  document.querySelectorAll('[data-form-lang]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.formLangTouched = true;
      setFormLang(btn.dataset.formLang);
    });
  });
  document.querySelectorAll('[data-form-type]').forEach((btn) => {
    btn.addEventListener('click', () => setFormType(btn.dataset.formType));
  });

  // Auto-detect JA vs EN as user types a new card term
  els.fieldTerm.addEventListener('input', () => {
    if (state.formLangTouched) return;
    const val = els.fieldTerm.value.trim();
    if (!val) return;
    const hasJapanese = /[\u3040-\u30ff\u4e00-\u9faf]/.test(val);
    setFormLang(hasJapanese ? 'ja' : 'en');
  });

  els.btnAiAutofill.addEventListener('click', runModalAiAutofill);
  els.cardForm.addEventListener('submit', handleSaveCardForm);
  els.btnDeleteCard.addEventListener('click', handleDeleteCurrentModalCard);
  els.btnCloseModal.addEventListener('click', closeCardModal);
  els.cardModalBackdrop.addEventListener('click', (e) => {
    if (e.target === els.cardModalBackdrop) closeCardModal();
  });

  // Settings
  els.btnToggleKeyVis.addEventListener('click', () => {
    const isPw = els.inputApiKey.type === 'password';
    els.inputApiKey.type = isPw ? 'text' : 'password';
    els.btnToggleKeyVis.textContent = isPw ? '隠す' : '表示';
  });

  els.btnSaveApi.addEventListener('click', () => {
    state.settings = saveSettings({
      apiKey: els.inputApiKey.value.trim(),
      model: els.inputModel.value.trim() || 'gpt-6-luna'
    });
    els.btnAiAutofillLabel.textContent = `${state.settings.model} で解説・例文を自動生成`;
    showToast('API設定を端末内に保存しました');
  });

  els.btnTestApi.addEventListener('click', async () => {
    const apiKey = els.inputApiKey.value.trim();
    const model = els.inputModel.value.trim() || 'gpt-6-luna';
    els.apiTestResult.className = 'status-hint';
    els.apiTestResult.textContent = `${model} への接続を確認中…`;
    els.apiTestResult.classList.remove('hidden');
    try {
      await testApiConnection({ apiKey, model });
      state.settings = saveSettings({ apiKey, model });
      els.apiTestResult.className = 'status-hint ok';
      els.apiTestResult.textContent = `接続成功（モデル: ${model}）`;
    } catch (err) {
      els.apiTestResult.className = 'status-hint err';
      els.apiTestResult.textContent = err.message || '接続に失敗しました';
    }
  });

  els.toggleAutoGen.addEventListener('change', () => {
    state.settings = saveSettings({ autoGenerateOnSave: els.toggleAutoGen.checked });
  });
  els.toggleShowReading.addEventListener('change', () => {
    state.settings = saveSettings({ showReadingOnFront: els.toggleShowReading.checked });
  });
  els.toggleAutoSpeak.addEventListener('change', () => {
    state.settings = saveSettings({ autoSpeak: els.toggleAutoSpeak.checked });
  });

  // Cloud Sync Settings (Google Drive GAS / GitHub)
  document.querySelectorAll('[data-sync-provider]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const provider = btn.dataset.syncProvider;
      state.settings = saveSettings({ syncProvider: provider });
      updateSyncProviderUI(provider);
    });
  });

  els.btnToggleGasVis.addEventListener('click', () => {
    const isPw = els.inputGasSecret.type === 'password';
    els.inputGasSecret.type = isPw ? 'text' : 'password';
    els.btnToggleGasVis.textContent = isPw ? '隠す' : '表示';
  });

  els.btnToggleGhVis.addEventListener('click', () => {
    const isPw = els.inputGhToken.type === 'password';
    els.inputGhToken.type = isPw ? 'text' : 'password';
    els.btnToggleGhVis.textContent = isPw ? '隠す' : '表示';
  });

  els.btnCopyGasCode.addEventListener('click', async () => {
    try {
      const res = await fetch('./cloud/google_drive_sync.gs');
      if (!res.ok) throw new Error('取得失敗');
      const code = await res.text();
      await navigator.clipboard.writeText(code);
      showToast('Google Apps Script コードをコピーしました！', 2800);
    } catch {
      showToast('コピーに失敗しました（cloud/google_drive_sync.gs を開いてコピーしてください）', 3400);
    }
  });

  els.toggleAutoCloudSync.addEventListener('change', () => {
    state.settings = saveSettings({ autoCloudSync: els.toggleAutoCloudSync.checked });
  });

  const collectAndSaveSyncSettings = () => {
    const activeProviderBtn = document.querySelector('[data-sync-provider].active');
    const syncProvider = activeProviderBtn ? activeProviderBtn.dataset.syncProvider : (state.settings.syncProvider || 'google_drive');
    state.settings = saveSettings({
      syncProvider,
      gasSyncUrl: els.inputGasUrl.value.trim(),
      gasSyncSecret: els.inputGasSecret.value.trim(),
      githubRepo: els.inputGhRepo.value.trim() || 'homesizelee/lexicon-app',
      githubToken: els.inputGhToken.value.trim(),
      autoCloudSync: els.toggleAutoCloudSync.checked
    });
  };

  els.btnSaveSync.addEventListener('click', () => {
    collectAndSaveSyncSettings();
    showToast('クラウド同期設定を端末内に保存しました');
  });

  els.btnSyncNow.addEventListener('click', () => {
    collectAndSaveSyncSettings();
    triggerCloudSync({ silent: false });
  });

  // Auto-sync when returning to the app on iPhone or Mac (throttled to 15s)
  const handleResumeSync = () => {
    if (document.visibilityState === 'hidden') return;
    if (!state.settings.autoCloudSync || !isSyncConfigured(state.settings)) return;
    const now = Date.now();
    if (now - lastAutoPullAt < 15000) return;
    lastAutoPullAt = now;
    triggerCloudSync({ silent: true });
  };
  document.addEventListener('visibilitychange', handleResumeSync);
  window.addEventListener('focus', handleResumeSync);

  // Export / Import / Reset
  els.btnExportJson.addEventListener('click', () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      version: 1,
      cards: state.cards
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lexicon-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('バックアップを書き出しました');
  });

  els.inputImportJson.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const imported = Array.isArray(parsed) ? parsed : parsed.cards;
      if (!Array.isArray(imported) || !imported.length) {
        throw new Error('有効なカードデータが見つかりません');
      }
      state.cards = await replaceAllCards(imported);
      buildStudyDeck();
      renderSettings();
      showToast(`${state.cards.length}件のカードを復元しました`);
    } catch (err) {
      showToast(`インポート失敗: ${err.message}`, 3200);
    } finally {
      e.target.value = '';
    }
  });

  els.btnResetSeed.addEventListener('click', async () => {
    if (!confirm('学習履歴と追加したカードをリセットし、初期データに戻しますか？')) return;
    try {
      const res = await fetch('./data/seed_cards.json');
      const raw = await res.json();
      state.cards = await replaceAllCards(raw.map((item, idx) => ({
        ...item,
        id: item.id || `seed_${String(idx + 1).padStart(4, '0')}`
      })));
      buildStudyDeck();
      renderSettings();
      showToast('初期データにリセットしました');
    } catch {
      showToast('リセットに失敗しました');
    }
  });

  // Desktop keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (!els.cardModalBackdrop.classList.contains('hidden')) {
      if (e.key === 'Escape') closeCardModal();
      return;
    }
    if (state.activeTab !== 'study') return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      flipCard();
    } else if (e.key === 'ArrowRight') {
      stepCard(1);
    } else if (e.key === 'ArrowLeft') {
      stepCard(-1);
    } else if (state.isFlipped && e.key === '1') {
      rateCurrentCard('again');
    } else if (state.isFlipped && e.key === '2') {
      rateCurrentCard('hard');
    } else if (state.isFlipped && e.key === '3') {
      rateCurrentCard('good');
    }
  });
}

// ================= Init =================
async function init() {
  bindEvents();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  try {
    state.cards = await loadAllCards();
    buildStudyDeck();
    renderSettings();

    // 1. Auto-pull any newly added cards or updated examples from GitHub Pages / local seed_cards.json
    const synced = await syncFromSeed(state.cards, {
      remoteSeedUrl: state.settings.remoteSeedUrl,
      tombstones: loadTombstones()
    });
    if (synced.addedCount > 0 || synced.updatedCount > 0) {
      const curId = getCurrentCard()?.id || null;
      state.cards = synced.cards;
      buildStudyDeck({ preserveCardId: curId });
      if (state.activeTab === 'library') renderLibrary();
      if (state.activeTab === 'settings') renderSettings();
      const parts = [];
      if (synced.addedCount > 0) parts.push(`新規 ${synced.addedCount}件`);
      if (synced.updatedCount > 0) parts.push(`更新 ${synced.updatedCount}件`);
      showToast(`最新コーパスを自動反映しました（${parts.join('・')}）`, 3000);
    }

    // 2. Auto-sync personal progress & user cards via Google Drive (GAS) or GitHub
    if (state.settings.autoCloudSync && isSyncConfigured(state.settings)) {
      lastAutoPullAt = Date.now();
      triggerCloudSync({ silent: true });
    }
  } catch (err) {
    console.error(err);
    showToast('データの読み込みに失敗しました', 4000);
  }
}

init();
