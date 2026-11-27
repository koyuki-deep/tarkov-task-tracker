# Tarkov Task Tracker (GitHub Pages Edition)

Escape from Tarkov 向けのタスク管理＆マップ位置表示ツールです。  
GitHub Pages にそのまま公開でき、任意で GitHub Actions によるタスクデータ自動更新にも対応しています。

## GitHub Pages 公開手順

1. GitHub で新しい **Public リポジトリ**（例：`tarkov-task-tracker`）を作成します。
2. このフォルダの中身一式（`index.html`, `scripts/`, `data/`, `.github/`, `README.md`）をリポジトリにアップロード（または `git push`）します。
3. リポジトリの **Settings → Pages** を開きます。
4. **Build and deployment → Source** を `Deploy from a branch`、**Branch** を `main` / `/ (root)` にして **Save** を押します。
5. 1〜2分待つと `https://<あなたのGitHubユーザー名>.github.io/<リポジトリ名>/` で公開されます。

## 静的JSONの自動更新（任意）

リポジトリの **Actions → Update Tarkov Tasks JSON → Run workflow** を実行すると、`data/tasks-*.json` が自動生成・コミットされ、次回以降は API へ毎回アクセスせずリポジトリ内の静的 JSON から爆速表示されます（毎日 JST 4:00 にも自動更新されます）。

## クレジット・ライセンス

- ゲーム・タスクデータ: [tarkov.dev](https://tarkov.dev) (`json.tarkov.dev`)
- マップ SVG: [the-hideout/tarkov-dev-svg-maps](https://github.com/the-hideout/tarkov-dev-svg-maps)（CC BY-NC-SA 4.0 — 非商用利用のみ、チート・レーダー用途禁止）
- Escape from Tarkov は Battlestate Games の商標です。本ツールは非公式のファンプロジェクトです。
