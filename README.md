# LEXICON — 日英フラッシュカード Studio（iPhone PWA ＋ macOS ネイティブアプリ）

日本語・英語の語彙・表現・名文（**計2,000件**）をダークグレイ基調の統一デザインで暗記・学習できるアプリです。  
**GitHub Pages（iPhone PWA）＋ macOS アプリ（`LEXICON.app`）＋ Google Drive（Google Apps Script）** の複合構成で、外出先のiPhoneと自宅のMacデスクトップ間で学習履歴・追加カード・AI生成例文を自動同期できます。

## 収録コーパス（計2,000件）
- **日本語**：非母語話者が長年在住しても見落としやすい生きた慣用句・口語・擬態語・身体慣用句・粋な言い回し（日本語解説100%）
- **英語**：人文学・音楽学（Richard Taruskin *The Oxford History of Western Music* 等の批評・音楽学レジスター）の高度語彙・動詞・学術表現・ラテン語／ドイツ語／フランス語由来語（英語解説100%）

## 主な機能
- **フラッシュカード学習＆間隔反復（SRS）**：言語 × 種類（単語／表現／例文）× 復習優先モードで絞り込み、3段階評価（`まだ` / `あやふや` / `覚えた`）
- **AI自動生成（GPT-6 Luna）**：新規追加時の自動補完・既存カードの「✦ 別の例文」生成（デフォルト `temperature` 対応）
- **Mac ⇄ iPhone クラウド自動同期**：
  - **Google Drive（Google Apps Script・推奨・非公開）**：`cloud/google_drive_sync.gs` を貼り付けてデプロイするだけで、個人のGoogleドライブ（`LEXICON_Sync/lexicon_sync_state.json`）経由で自動双方向同期
  - **GitHub Pages 自動コーパス更新**：Mac版・iPhone版ともに起動時に最新の `data/seed_cards.json` を自動取り込み（学習履歴は保持）
  - **GitHub リポジトリ同期**：代替バックエンドとして利用可能

## macOS デスクトップアプリの起動・再ビルド
- ビルド済みアプリ：`build/LEXICON.app`（`Applications` フォルダにコピーしてDockに登録できます）
- 再ビルドコマンド：
  ```bash
  ./desktop/build_mac_app.sh
  ```
- ショートカット：`Cmd+S`（今すぐクラウド同期）、`Cmd+R`（再読み込み）、`Space`（カードをめくる）、`←/→`（前後移動）、`1/2/3`（習得度評価）

## iPhone（GitHub Pages PWA）
- 公開URL：https://homesizelee.github.io/lexicon-app/
- Safari で開き、**共有（□↑）→「ホーム画面に追加」** で全画面ネイティブ風に利用できます（オフライン対応）。
