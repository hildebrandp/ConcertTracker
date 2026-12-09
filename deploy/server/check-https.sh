#!/usr/bin/env bash
set -euo pipefail

domain="${1:-}"
if [[ ! "$domain" =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*\.[a-zA-Z0-9]+$ || "$domain" == *..* ]]; then
    printf 'Usage: %s <public-hostname>\n' "$0" >&2
    exit 2
fi
domain="$(printf '%s' "$domain" | tr '[:upper:]' '[:lower:]')"

tmp_dir="$(mktemp -d)"
trap 'rm -rf "$tmp_dir"' EXIT
headers="$tmp_dir/headers"

check_status() {
    local expected="$1"
    shift
    local actual
    actual="$(curl --silent --show-error --max-time 20 --dump-header "$headers" \
        --output /dev/null --write-out '%{http_code}' "$@")"
    if [[ "$actual" != "$expected" ]]; then
        printf 'Expected HTTP %s, received %s for %s\n' "$expected" "$actual" "${*: -1}" >&2
        exit 1
    fi
}

check_header() {
    if ! grep -qiE "$1" "$headers"; then
        printf 'Missing expected header matching %s\n' "$1" >&2
        exit 1
    fi
}

check_status 308 "http://$domain/"
redirect="$(awk 'tolower($1) == "location:" {sub(/\r$/, "", $2); print $2}' "$headers")"
if [[ "$redirect" != "https://$domain/" ]]; then
    printf 'Expected the HTTP redirect to point to https://%s/\n' "$domain" >&2
    exit 1
fi
check_status 200 "https://$domain/"
check_header '^Strict-Transport-Security: max-age=[1-9][0-9]*'
check_header "^Content-Security-Policy: .*frame-ancestors 'none'"
check_header '^X-Content-Type-Options: nosniff'
check_header '^X-Frame-Options: DENY'
check_header '^Referrer-Policy: no-referrer'
check_header '^Permissions-Policy:'
check_status 401 "https://$domain/api/auth/me"
check_header '^Cache-Control: no-store'
check_status 401 "https://$domain/api/concertEvents"
check_status 404 "https://$domain/docs"
check_status 404 "https://$domain/docs/"
printf 'Validated HTTPS, HTTP redirect, response headers, authentication gates and disabled Swagger for %s.\n' "$domain"
