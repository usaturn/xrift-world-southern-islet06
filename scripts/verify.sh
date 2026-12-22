#!/usr/bin/env bash
# 空白の検査・テンプレートの資産の確認・依存の導入・型チェック・成果物を消してからのビルド・xrift check を順に行う。
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

git diff --check "$(git hash-object -t tree /dev/null)" HEAD
node scripts/template-assets.mjs check
npm ci --no-audit --no-fund
npm run typecheck
node --test scripts/check-report.test.mjs
rm -rf -- dist
npm run build
# ワールドへの参照が置換されていない remoteEntry.js は、XRift で読み込めない（xrift check は検出しない）
if grep -qF '${__federation_expose_' dist/remoteEntry.js; then
  echo 'dist/remoteEntry.js: ワールドへの参照が置換されていません（vite.config.ts の build を確認）' >&2
  exit 1
fi

report="$(mktemp)"
trap 'rm -f -- "$report"' EXIT
# 種類（world / item）を書かない。書くと --build・--json が親のコマンドに取られて子に渡らない（xrift-poc #57）。
status=0
xrift check --json > "$report" || status=$?
node scripts/check-report.mjs "$report" "$status"
