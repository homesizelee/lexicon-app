# LEXICON v4.0 — 日英フラッシュカード Studio（iPhone PWA ＋ macOS ネイティブアプリ）

日本語・英語の高度語彙・表現・名文（**計3,000件**）をダークグレイ基調で学習できるフラッシュカードアプリです。  
**SCHOLIUM.app** と同等の音声エンジン・マルチプロバイダーAPI・複数例文追加・除外機能・Google Drive 複合同期を搭載し、iPhone（GitHub Pages PWA）と macOS デスクトップアプリ（`LEXICON.app`）間でシームレスに連動します。

## 収録コーパス（計3,000件）
- **日本語：1,836件**  
  非母語話者が長年在住しても見落としやすい生きた慣用句・故事成語・四字熟語・和語動詞・擬態語・粋な言い回し（100%日本語解説）
- **英語：1,164件**  
  Richard Taruskin *The Oxford History of Western Music*（全5巻）および音楽学・人文学・批評理論のC2+高度語彙・精密動詞・修辞語・学術批評表現（100%英語解説）

## v4.0 主な機能
- **言語タブ記憶**：起動時に前回使っていた `日本語` または `English` タブへ自動固定（`すべて` タブも維持）
- **毎回ランダム出題**：次のカードへ進むたび（スワイプ／`→`／習得度評価）にランダムで未出題カードを抽出し、`←` で閲覧履歴をさかのぼり可能
- **OpenAI Neural TTS 音声エンジン（`js/audio.js`）**：`gpt-4o-mini-tts`（標準）＋日英独立ボイス＋速度調整＋IndexedDB ArrayBuffer 永続キャッシュ
- **マルチプロバイダーAI（`js/ai.js`）**：OpenAI（`gpt-6-luna` 標準）／Google Gemini／カスタム互換エンドポイント＋**複数例文追加（`✦ 別例文を追加`）**
- **除外機能（アーカイブ）**：すでに使いこなしている語句をワンタップ除外＆一覧「除外済」から復元可能
- **Mac ⇄ iPhone クラウド自動同期（`js/sync.js`）**：Google Drive（Apps Script）・GitHub リポジトリ同期・GitHub Pages 最新コーパス自動取り込み

## macOS デスクトップアプリ
- コンパイル済み：`build/LEXICON.app`（固定ポート `18950`・既存設定やAPIキーを引き継いだまま上書き更新可能）
- 再ビルド：`./desktop/build_mac_app.sh`

## iPhone（GitHub Pages PWA）
- 公開URL：https://homesizelee.github.io/lexicon-app/
