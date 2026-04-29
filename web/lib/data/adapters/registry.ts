/**
 * 자산군 어댑터 레지스트리.
 *
 * 사용처는 `getAdapter(id)` 또는 `listAdapters()`로 접근.
 * 새 자산군 추가 시 본 파일에만 등록 — 나머지 코드는 변경 불필요.
 */

import "server-only";
import type { AdapterId, DataAdapter } from "./types";
import { KOREA_EQUITY } from "./korea-equity";
import { US_EQUITY } from "./us-equity";
import { FX } from "./fx";

const REGISTRY: Record<AdapterId, DataAdapter> = {
  "korea-equity": KOREA_EQUITY,
  "us-equity": US_EQUITY,
  fx: FX,
};

export function getAdapter(id: AdapterId): DataAdapter {
  return REGISTRY[id];
}

export function listAdapters(): DataAdapter[] {
  return [KOREA_EQUITY, US_EQUITY, FX];
}

export const DEFAULT_ADAPTER_ID: AdapterId = "korea-equity";
