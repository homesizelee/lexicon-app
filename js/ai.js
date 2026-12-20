/**
 * LEXICON Multi-Provider AI Pipeline (SCHOLIUM API Architecture)
 * - Supports OpenAI (`gpt-6-luna` default), Google Gemini (`gemini-2.5-flash` / `gemini-2.5-pro`),
 *   and Custom OpenAI-compatible Endpoints.
 * - Automatic HTTP 400 retry fallback for `response_format`, `temperature`, and `system` -> `developer`.
 * - Supports card field auto-fill AND multi-example generation (`generateExtraExample`)
 *   that appends fresh, non-repeating examples while keeping existing examples intact.
 */

function parseJsonResponse(content) {
  if (typeof content === 'object' && content !== null) return content;
  const raw = String(content || '').trim();
  try {
    return JSON.parse(raw);
  } catch {
    const stripped = raw.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
    try {
      return JSON.parse(stripped);
    } catch {
      const match = stripped.match(/\{[\s\S]*\}/);
      if (match) return JSON.parse(match[0]);
      throw new Error('AIから返されたJSONを解析できませんでした。モデル設定を確認してください。');
    }
  }
}

async function callLLM({ settings, systemPrompt, userPrompt, jsonMode = true }) {
  const key = (settings?.apiKey || '').trim();
  if (!key) {
    throw new Error('設定画面で API キーを入力してください。');
  }

  const provider = settings?.provider || 'openai';

  if (provider === 'gemini') {
    const model = (settings.model || 'gemini-2.5-flash').trim();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
    const body = {
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      ...(jsonMode ? { generationConfig: { responseMimeType: 'application/json' } } : {})
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      let msg = `HTTP ${res.status}`;
      try {
        const errData = await res.json();
        if (errData?.error?.message) msg = errData.error.message;
      } catch {}
      throw new Error(`Gemini APIエラー: ${msg}`);
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim();
    if (!text) throw new Error('Gemini APIから有効な応答が得られませんでした。');
    return jsonMode ? parseJsonResponse(text) : text;
  }

  // OpenAI or Custom OpenAI-compatible Endpoint
  const endpoint =
    provider === 'custom' && settings.customEndpoint
      ? settings.customEndpoint.trim()
      : 'https://api.openai.com/v1/chat/completions';
  const model = (settings.model || 'gpt-6-luna').trim();

  const body = {
    model,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };
  if (jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${key}`
  };

  let res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!res.ok && res.status === 400) {
    const errText = await res.clone().text().catch(() => '');
    let retried = false;
    if (jsonMode && errText.includes('response_format')) {
      delete body.response_format;
      retried = true;
    }
    if (errText.includes('temperature') && 'temperature' in body) {
      delete body.temperature;
      retried = true;
    }
    if (errText.includes('system') && body.messages?.[0]?.role === 'system') {
      body.messages[0].role = 'developer';
      retried = true;
    }
    if (retried) {
      res = await fetch(endpoint, { method: 'POST', headers, body: JSON.stringify(body) });
    }
  }

  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const errData = await res.json();
      if (errData?.error?.message) msg = errData.error.message;
    } catch {}
    throw new Error(`APIエラー: ${msg}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) throw new Error('APIから有効な応答が得られませんでした。');
  return jsonMode ? parseJsonResponse(content) : content;
}

export async function testApiConnection(settings) {
  const res = await callLLM({
    settings,
    systemPrompt: 'Return strictly JSON {"ok": true, "message": "connected"}.',
    userPrompt: 'ping',
    jsonMode: true
  });
  return Boolean(res?.ok);
}

export async function generateCardFields({
  term,
  language,
  type,
  existingExplanation = '',
  existingExample = '',
  settings
}) {
  const isJa = language === 'ja';
  const systemPrompt = isJa
    ? `あなたは優れた日本語辞書編集者であり語学教師です。
ユーザーが学習する日本語の単語・表現・例文について、必ず日本語のみで解説と自然な例文をJSON形式で返してください。
出力JSONスキーマ:
{
  "reading": "漢字の読み仮名（ひらがな。すべてひらがな・カタカナの場合は空文字）",
  "type": "word | expression | passage のいずれか（単一の語ならword、慣用句・フレーズ・言い回しならexpression、文や名言ならpassage）",
  "tags": ["現代語", "慣用句", "俗語・口語", "文語・硬め", "四字熟語", "擬音・擬態", "名言・引用", "ことわざ" から1〜2個],
  "explanation": "簡潔で正確な日本語の解説（1〜2文、英語や中国語は混ぜない）",
  "example": "その語句を使った自然で生き生きとした日本語の例文（1文）"
}`
    : `You are an expert English lexicographer and humanities/musicology writing coach.
Provide a clear, idiomatic English-only explanation and a natural, vivid English example sentence for the learner's entry. Return strictly valid JSON.
Output JSON schema:
{
  "reading": "concise part of speech or register label (e.g. 'adj.', 'v.', 'n.', 'idiom', 'phrase', 'slang')",
  "type": "word | expression | passage",
  "tags": [1 or 2 tags from: "Academic", "Idiom", "Slang", "Formal", "Literary", "Journalism", "Expression"],
  "explanation": "Clear, precise definition and nuance STRICTLY in natural English (1-2 concise sentences, NO Japanese).",
  "example": "A natural, memorable, complete English example sentence using the entry."
}`;

  const userPrompt = isJa
    ? `対象: ${term}
指定タイプ: ${type || '自動判定'}
既存の解説（あれば尊重・改善）: ${existingExplanation || 'なし'}
既存の例文（あれば尊重・空なら新規作成）: ${existingExample || 'なし'}`
    : `Target entry: ${term}
Suggested type: ${type || 'auto'}
Existing explanation (if any): ${existingExplanation || 'none'}
Existing example (if any): ${existingExample || 'none'}`;

  return await callLLM({ settings, systemPrompt, userPrompt, jsonMode: true });
}

/**
 * Generates an additional non-repeating example sentence (preserving base + all extraExamples[])
 */
export async function generateExtraExample({ settings, card }) {
  const isJa = card.language === 'ja';
  const prevList = [card.example, ...(card.extraExamples || []).map((e) => e.example)].filter(Boolean);
  const prevText = prevList.length ? prevList.map((s, i) => `${i + 1}. ${s}`).join('\n') : 'none';

  const systemPrompt = isJa
    ? `あなたは日本語表現の専門家です。指定された日本語の単語・表現を使った、自然で記憶に残りやすい新しい例文を1文だけJSON形式 {"example": "..."} で返してください。既存の例文とはまったく異なる場面設定・文脈にしてください。英語や中国語は混ぜないでください。`
    : `You are an expert English humanities & musicology stylist (in the register of Richard Taruskin and top scholarly criticism). Return strictly valid JSON {"example": "..."} containing one fresh, vivid, idiomatic English sentence using the given word or expression in a distinctly different context from all existing examples. NO Japanese.`;

  const userPrompt = isJa
    ? `語句: ${card.term}${card.reading ? `（${card.reading}）` : ''}\n意味: ${card.explanation || '文脈に合わせて自然に'}\n既存の例文（これらと重複しない新しい場面にすること）:\n${prevText}`
    : `Entry: ${card.term}${card.reading ? ` (${card.reading})` : ''}\nMeaning: ${card.explanation || 'use naturally in context'}\nExisting examples to avoid repeating (write a distinctly new context/sentence):\n${prevText}`;

  const res = await callLLM({ settings, systemPrompt, userPrompt, jsonMode: true });
  if (!res?.example) throw new Error('例文の生成に失敗しました。');
  return String(res.example).trim();
}
