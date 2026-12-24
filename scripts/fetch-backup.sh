#!/usr/bin/env bash
# 本部PC用: backup Worker から緊急パケットを取り、変わっていたら手元に版を残す。
# Cloudflare やアプリが落ちたときに頼れるのは、この手元の控えだけ(R2 も同じアカウントにある)。
#
#   $DEST/latest/              いちばん新しい版。障害時はここの emergency.html を開いて印刷する
#   $DEST/history/<生成時刻>/  これまでの版(新しい方から $KEEP 個)
#
# 1分ごとの自動実行 (macOS): scripts/fetch-backup.plist を ~/Library/LaunchAgents/ にコピーして
#   launchctl load ~/Library/LaunchAgents/jp.loveall.fetch-backup.plist
# Linux なら cron: * * * * * /path/to/fetch-backup.sh
# 変わっていなければ manifest.json に 304 が返るだけなので、頻繁に動かしてよい。
set -euo pipefail

# 環境変数で上書きできる
BASE_URL="${BACKUP_BASE_URL:-https://todai-league-backup.qwg2pfmvzk.workers.dev}"
TOKEN="${BACKUP_DOWNLOAD_TOKEN:-REPLACE_WITH_LONG_RANDOM_TOKEN}"
DEST="${BACKUP_DEST:-$HOME/tournament-backup}"
KEEP="${BACKUP_KEEP:-200}"

mkdir -p "$DEST/history"
etag_file="$DEST/.manifest.etag"
incoming=$(mktemp -d "$DEST/.incoming.XXXXXX")
trap 'rm -rf "$incoming"' EXIT

fetch() {
	curl -fsS --max-time 60 "$BASE_URL/$1?token=$TOKEN" -o "$incoming/$1"
}

# 前回と同じなら 304(本文なし)。macOS の bash 3.2 では空の配列を set -u で展開できないので分ける
if [ -s "$etag_file" ]; then
	status=$(curl -sS --max-time 30 -D "$incoming/.headers" -o "$incoming/manifest.json" \
		-w '%{http_code}' -H "If-None-Match: $(cat "$etag_file")" \
		"$BASE_URL/manifest.json?token=$TOKEN")
else
	status=$(curl -sS --max-time 30 -D "$incoming/.headers" -o "$incoming/manifest.json" \
		-w '%{http_code}' "$BASE_URL/manifest.json?token=$TOKEN")
fi

if [ "$status" = "304" ]; then
	exit 0
fi
if [ "$status" != "200" ]; then
	echo "$(date '+%F %T') manifest.json: HTTP $status" >&2
	exit 1
fi

generated_at=$(sed -n 's/.*"generatedAt": *"\([^"]*\)".*/\1/p' "$incoming/manifest.json" | head -1)
if [ -z "$generated_at" ]; then
	echo "$(date '+%F %T') manifest.json has no generatedAt" >&2
	exit 1
fi
stamp=$(printf '%s' "$generated_at" | tr ':' '-')

# 印刷に使う HTML と、復旧に使う state.json は必須。ほかは取れなくても続ける
fetch emergency.html
fetch state.json
for file in emergency.md scores.csv event-log.ndjson; do
	fetch "$file" || echo "$(date '+%F %T') $file: not fetched" >&2
done
if grep -q '"pdfGenerated": *true' "$incoming/manifest.json"; then
	fetch emergency.pdf || echo "$(date '+%F %T') emergency.pdf: not fetched" >&2
fi

etag=$(sed -n 's/^[Ee][Tt][Aa][Gg]: *//p' "$incoming/.headers" | tr -d '\r' | head -1)
rm -f "$incoming/.headers"

# 版として残し、latest を差し替える
target="$DEST/history/$stamp"
if [ ! -d "$target" ]; then
	mv "$incoming" "$target"
	mkdir -p "$incoming"
fi
rm -rf "$DEST/.latest.new"
cp -R "$target" "$DEST/.latest.new"
rm -rf "$DEST/latest"
mv "$DEST/.latest.new" "$DEST/latest"
[ -n "$etag" ] && printf '%s' "$etag" > "$etag_file"

# 古い版を消す(名前は生成時刻なので、文字列の順が時刻の順)
ls -1 "$DEST/history" | sort -r | tail -n +$((KEEP + 1)) | while read -r old; do
	rm -rf "${DEST:?}/history/$old"
done

echo "$(date '+%F %T') saved $generated_at to $DEST/latest"
