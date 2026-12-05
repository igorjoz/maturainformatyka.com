#!/usr/bin/env bash
set -euo pipefail

site_url="${1:?Pass the deployed site URL}"
version="$(node -p "require('pyodide/package.json').version")"
runtime="${site_url%/}/runtime/pyodide/$version"

check_asset() {
  local url="$runtime/$1" expected_type="$2" response status content_type media_type
  response="$(curl --silent --show-error --retry 2 --retry-delay 2 --max-time 30 \
    --output /dev/null --write-out '%{http_code} %{content_type}' "$url")"
  read -r status content_type <<< "$response"
  media_type="${content_type%%[;[:space:]]*}"
  if [[ "$status" != 200 || "${media_type,,}" != "$expected_type" ]]; then
    printf 'Pyodide asset %s returned HTTP %s, Content-Type: %s. Expected HTTP 200 and %s.\n' \
      "$url" "$status" "${content_type:-(missing)}" "$expected_type" >&2
    exit 1
  fi
  printf 'Verified %s (HTTP %s, %s).\n' "$url" "$status" "$content_type"
}

check_asset pyodide.mjs text/javascript
check_asset pyodide.asm.mjs text/javascript
check_asset pyodide.asm.wasm application/wasm
