#!/usr/bin/env bash
# Skills.md 패키지 zip 빌드 — 평가 제출용.
#
# 사용:
#   ./build-zip.sh          # skills/skills.zip 생성
#
# 포함:
#   Skills.md (인덱스)
#   01-analysis-rules.md
#   02-metric-definitions.md
#   03-viz-selection.md
#   04-insight-triggers.md
#   05-report-flow.md
#
# 미포함 (별도 산출물):
#   build-zip.sh (본 스크립트)
#   skills.zip (산출물 자체)

set -euo pipefail

cd "$(dirname "$0")"

OUT=skills.zip
FILES=(
  Skills.md
  01-analysis-rules.md
  02-metric-definitions.md
  03-viz-selection.md
  04-insight-triggers.md
  05-report-flow.md
)

# 누락 검사.
for f in "${FILES[@]}"; do
  if [ ! -f "$f" ]; then
    echo "ERROR: $f 누락" >&2
    exit 1
  fi
done

rm -f "$OUT"
zip -q "$OUT" "${FILES[@]}"

echo "생성 완료: $OUT"
ls -la "$OUT"
unzip -l "$OUT"
