const OPENAI_ENDPOINT = 'https://api.openai.com/v1/chat/completions';

async function callOpenAI({ apiKey, model = 'gpt-6-luna', systemPrompt, userPrompt, jsonMode = true }) {
  const key = (apiKey || '').trim();
  if (!key) {
    throw new Error('設定画面からOpenAI APIキーを入力してください。');
  }

  const body = {
    model: (model || 'gpt-6-luna').trim(),
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt }
    ]
  };

  if (jsonMode) {
    body.response_format = { type: 'json_object' };
  }

  let res = await fetch(OPENAI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${key}`
    },
    body: JSON.stringify(body)
  });

  // Fallback: if response_format is rejected by a model, retry without it
  if (!res.ok && jsonMode && res.status === 400) {
    const cloneErr = await res.clone().text().catch(() => '');
    if (cloneErr.includes('response_format')) {
      delete body.response_format;
      res = await fetch(OPENAI_ENDPOINT, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${key}`
        },
        body: JSON.stringify(body)
      });
    }
  }

  if (!res.ok) {
    let errDetail = `HTTP ${res.status}`;
    try {
      const data = await res.json();
      if (data?.error?.message) errDetail = data.error.message;
    } catch {
      // ignore parse failure
    }
    throw new Error(`OpenAI APIエラー: ${errDetail}`);
  }

  const data = await res.json();
  const content = data?.choices?.[0]?.message?.content?.trim();
  if (!content) {
    throw new Error('AIから有効な応答が得られませんでした。');
  }

  if (jsonMode) {
    try {
      return JSON.parse(content);
    } catch {
      const stripped = content.replace(/^```json\s*/i, '').replace(/```\s*$/, '').trim();
      try {
        return JSON.parse(stripped);
      } catch {
        const match = stripped.match(/\{[\s\S]*\}/);
        if (match) return JSON.parse(match[0]);
        throw new Error('AIのJSON応答を解析できませんでした。');
      }
    }
  }
  return content;
}

export async function generateCardFields({
  term,
  language,
  type,
  existingExplanation = '',
  existingExample = '',
  apiKey,
  model = 'gpt-6-luna'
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
    : `You are an expert English lexicographer and academic writing coach.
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

  return await callOpenAI({ apiKey, model, systemPrompt, userPrompt, jsonMode: true });
}

export async function generateFreshExample({
  term,
  language,
  explanation = '',
  previousExample = '',
  apiKey,
  model = 'gpt-6-luna'
}) {
  const isJa = language === 'ja';
  const systemPrompt = isJa
    ? `あなたは日本語表現の専門家です。指定された日本語の単語・表現を使った、自然で記憶に残りやすい新しい例文を1文だけJSON形式 {"example": "..."} で返してください。既存の例文とは異なる場面設定にしてください。`
    : `You are an expert English stylist. Return strictly valid JSON {"example": "..."} containing one fresh, natural, vivid English sentence using the given word or expression in a different context from the previous example.`;

  const userPrompt = isJa
    ? `語句: ${term}\n意味: ${explanation || '文脈に合わせて自然に'}\nこれまでの例文（別の場面にする）: ${previousExample || 'なし'}`
    : `Entry: ${term}\nMeaning: ${explanation || 'use naturally in context'}\nPrevious example (use a fresh context): ${previousExample || 'none'}`;

  const res = await callOpenAI({ apiKey, model, systemPrompt, userPrompt, jsonMode: true });
  if (!res?.example) throw new Error('例文の生成に失敗しました。');
  return res.example.trim();
}

export async function testApiConnection({ apiKey, model = 'gpt-6-luna' }) {
  const res = await callOpenAI({
    apiKey,
    model,
    systemPrompt: 'Reply with JSON {"ok": true}.',
    userPrompt: 'ping',
    jsonMode: true
  });
  return Boolean(res?.ok);
}
