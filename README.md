# LEXICON v3.0 — 日英フラッシュカード Studio（iPhone PWA ＋ macOS ネイティブアプリ）

日本語・英語の高度語彙・表現・名文（**計2,500件**）をダークグレイ基調で学習できるフラッシュカードアプリです。  
**SCHOLIUM.app** と同等の音声エンジン・マルチプロバイダーAPI・複数例文追加・除外機能・Google Drive 複合同期を搭載し、iPhone（GitHub Pages PWA）と macOS デスクトップアプリ（`LEXICON.app`）間でシームレスに連動します。

## 収録コーパス（計2,500件・比率維持）
- **日本語：1,686件**（単語 976 ／ 表現 651 ／ 例文 59）  
  非母語話者が長年在住しても見落としやすい生きた慣用句・故事成語・四字熟語・和語動詞・擬態語・粋な言い回し（100%日本語解説）
- **英語：814件**（単語 626 ／ 表現 151 ／ 例文 37）  
  Richard Taruskin *The Oxford History of Western Music* および音楽学・人文学のC2+高度語彙・精密動詞・修辞語・学術批評表現（100%英語解説）

## v3.0 主な機能（SCHOLIUM.app 準拠）
- **OpenAI Neural TTS 音声エンジン（`js/audio.js`）**：`gpt-4o-mini-tts`（標準）／`tts-1`／`tts-1-hd` 対応、日英独立ボイス選択、速度調整（`0.6x`〜`1.4x`）、端末内 IndexedDB ArrayBuffer 永続キャッシュ（2回目以降はオフライン＆無料再生）＋ブラウザ標準音声フォールバック
- **マルチプロバイダーAI（`js/ai.js`）**：OpenAI（`gpt-6-luna` 標準）／Google Gemini（`gemini-2.5-flash` 等）／カスタム互換エンドポイント対応
- **複数例文追加生成**：元の例文を保持したまま `✦ 別例文を追加` で文脈の異なる新しい例文を何件でも蓄積・個別に音声再生＆削除可能（クラウド同期対応）
- **除外機能（アーカイブ）**：すでに日常で使いこなしている語句をカード画面からワンタップ除外。一覧の「除外済」タブからいつでも学習に復元可能（クラウド同期対応）
- **Mac ⇄ iPhone クラウド自動同期（`js/sync.js`）**：Google Drive（`cloud/google_drive_sync.gs`）・GitHub リポジトリ同期・GitHub Pages 最新コーパス自動取り込みの複合連動

## macOS デスクトップアプリ
- コンパイル済み：`build/LEXICON.app`（固定ポート `18950` で `SCHOLIUM.app` の `18940` と同時起動可能）
- 再ビルド：`./desktop/build_mac_app.sh`
- ショートカット：`Cmd+S`（クラウド同期）、`Cmd+R`（再読み込み）、`Space`（フリップ）、`←/→`（前後）、`1/2/3`（習得評価）

## iPhone（GitHub Pages PWA）
- 公開URL：https://homesizelee.github.io/lexicon-app/
