#!/usr/bin/env bash
# Dacon — 헬스체크 cron
#
# 5분마다 실행. ollama=down 또는 next_status!=200이면 한 줄 로그 + systemctl restart 시도.
# bamtol.dev 외부 노출도 점검 (cloudflared 터널 헬스).
#
# 호출:
#   */5 * * * * /home/thk0304/finance_project/dacon_주식바이브코딩/web/scripts/healthcheck.sh

set -uo pipefail

LOG_DIR="/home/thk0304/finance_project/dacon_주식바이브코딩/web/.logs"
LOG_FILE="${LOG_DIR}/healthcheck.log"
mkdir -p "${LOG_DIR}"

ts() { date -Iseconds; }
log() { echo "$(ts) [$1] $2" >> "${LOG_FILE}"; }

# 1) 로컬 next 헬스
LOCAL=$(curl -s --max-time 4 http://127.0.0.1:3002/api/health || true)
if [[ -z "${LOCAL}" ]]; then
  log "ERR" "next_local_down — restarting dacon-web.service"
  systemctl --user restart dacon-web.service
  exit 1
fi

# Ollama 상태 추출
OLLAMA=$(echo "${LOCAL}" | grep -oE '"ollama":"(up|down)"' | head -1 | cut -d'"' -f4)
if [[ "${OLLAMA}" != "up" ]]; then
  log "WARN" "ollama_down — A9 합성 fallback 모드. (사용자 개입 필요)"
fi

# 2) 외부(cloudflared) 헬스
EXT_CODE=$(curl -s --max-time 8 -o /dev/null -w '%{http_code}' https://bamtol.dev/ || echo "000")
if [[ "${EXT_CODE}" != "200" ]]; then
  log "ERR" "bamtol_unreachable code=${EXT_CODE} — restarting dacon-tunnel.service"
  systemctl --user restart dacon-tunnel.service
  exit 1
fi

log "OK" "next=up ollama=${OLLAMA} ext=${EXT_CODE}"
exit 0
