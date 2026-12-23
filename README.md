# LEXICON v5.0 — 日英フラッシュカード Studio（iPhone / iPad PWA ＋ macOS ネイティブアプリ）

日本語・英語の高度語彙・表現・名文（**計3,300件**）をダークグレイ基調で学習できるフラッシュカードアプリです。  
**SCHOLIUM.app** と同等の音声エンジン・マルチプロバイダーAPI・複数例文追加・除外機能・Google Drive 複合同期を搭載し、iPhone / iPad（GitHub Pages PWA）と macOS デスクトップアプリ（`LEXICON.app`）間でシームレスに連動します。

## 収録コーパス（計3,300件）
- **日本語：1,936件**（v5.0で +100件）  
  日本語検定1・2級水準の難語・誤用されやすい語・敬語・四字熟語・故事成語・和語表現・粋な言い回し（100%日本語解説）
- **英語：1,364件**（v5.0で +200件）  
  Richard Taruskin *The Oxford History of Western Music*（全5巻）および音楽学・人文学・批評理論のC2+高度語彙・精密動詞・修辞語・学術批評表現（100%英語解説）

## v5.0 主な機能・改善点
- **文字サイズ調整＆iPad最適化**：ヘッダーの `A-` / `A+` ボタンおよび設定画面のスライダー・5段階プリセット（85%〜160%）で iPad・iPhone でも読みやすく即座に拡大縮小可能
- **OpenAI Neural TTS 音量ブースト**：Web Audio API の `GainNode` ＋音割れ防止リミッターにより、デフォルト **2.2x**（1.0x〜3.5x で調整可能）のクリアな大音量で再生
- **解説閲覧中の意図しない表面戻りを解消**：バックグラウンド同期時にカードを裏返さずインプレース更新し、裏面スクロール・タップ誤反応を防止（表面へ戻る専用ボタン「表面」を追加）
- **言語タブ記憶＆毎回ランダム出題**：前回使っていた `日本語` / `English` タブを記憶し、次カード移動時は未出題カードからランダム抽出
- **マルチプロバイダーAI（`js/ai.js`）**：OpenAI（`gpt-6-luna` 標準）／Google Gemini／カスタム互換エンドポイント＋**複数例文追加（`✦ 別例文を追加`）**
- **除外機能（アーカイブ）**：すでに使いこなしている語句をワンタップ除外＆一覧「除外済」から復元可能
- **Mac ⇄ iPhone / iPad クラウド自動同期（`js/sync.js`）**：Google Drive（Apps Script）・GitHub リポジトリ同期・GitHub Pages 最新コーパス自動取り込み

## macOS デスクトップアプリ
- コンパイル済み：`build/LEXICON.app`（v5.0.0・固定ポート `18950`・既存設定やAPIキーを引き継いだまま上書き更新可能）
- 再ビルド：`./desktop/build_mac_app.sh`

## iPhone / iPad（GitHub Pages PWA）
- 公開URL：https://homesizelee.github.io/lexicon-app/
