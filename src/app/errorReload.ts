/**
 * 처리하지 못한 화면 오류 뒤의 자동 새로고침 규칙(main.tsx의 GlobalErrorBoundary가 쓴다).
 *
 * 오류가 날 때마다 시각을 세션 저장소에 남기고, ERROR_RELOAD_WINDOW_MS 안에 ERROR_RELOAD_LIMIT번까지만 새로고침한다.
 * 그보다 많이 나면 새로고침을 멈추고 안내 화면을 그리게 한다. 늦게(새로고침 몇 초 뒤) 나는 오류도 같은 상한에 걸린다.
 * 새로고침할 때는 이 앱이 쓰는 저장값(boaz_recruit_*)만 지운다. 저장값 때문에 난 오류가 새로고침 뒤 다시 나지 않게 하기 위해서다.
 * 같은 출처의 다른 앱(관리자 콘솔 등) 저장값은 지우지 않는다.
 */

import { RECOVERED_DRAFTS_KEY } from '@/pages/recruiting-evaluation/model/draftRecovery';

/**
 * 오류 새로고침에도 남기는 키: 로그인 만료 뒤 되살릴 미저장 초안과 그 주인 계정 id(App.tsx의 SCREEN_OWNER_KEY).
 * 지우면 입력한 평가가 사라진다. 초안은 되살릴 때 모양을 검사하므로(draftRecovery.ts) 남겨도 같은 오류를 다시 내지 않는다.
 */
const KEPT_ON_RELOAD: readonly string[] = [RECOVERED_DRAFTS_KEY, 'boaz_recruit_screen_owner'];

/** 최근 오류 새로고침 시각 목록(JSON 배열, 밀리초)을 담는 세션 저장소 키. */
export const ERROR_RELOAD_KEY = 'boaz_error_reloads';
export const ERROR_RELOAD_WINDOW_MS = 60_000;
export const ERROR_RELOAD_LIMIT = 2;

/**
 * 지울 저장값: 이 앱이 쓰는 boaz_recruit_로 시작하는 키만이다. 같은 출처에 관리자 콘솔(frontend_admin) 등이 함께 올라가면
 * 저장소를 같이 쓰므로, 다른 앱의 boaz_* 키(로그인 표시, 아이디, 문구 템플릿 등)는 남긴다.
 */
export const isScreenRestoreKey = (key: string): boolean =>
  key.startsWith('boaz_recruit_') && !KEPT_ON_RELOAD.includes(key);

/** 시각 목록에 지금을 더하고, 시간 창 밖의 시각은 뺀다. */
export const nextReloadTimes = (times: readonly number[], now: number): number[] => [
  ...times.filter((time) => now - time < ERROR_RELOAD_WINDOW_MS),
  now,
];

const readTimes = (storage: Storage): number[] => {
  try {
    const parsed: unknown = JSON.parse(storage.getItem(ERROR_RELOAD_KEY) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((time) => typeof time === 'number') : [];
  } catch {
    return [];
  }
};

/**
 * 오류 한 번을 기록하고 새로고침해도 되는지 돌려준다. 되면 화면 복원용 저장값을 지운다.
 * 저장소를 쓸 수 없으면 횟수를 셀 수 없으므로 새로고침하지 않는다(무한 새로고침을 막는다).
 */
export function recordErrorReload(now = Date.now()): boolean {
  try {
    const times = nextReloadTimes(readTimes(sessionStorage), now);
    sessionStorage.setItem(ERROR_RELOAD_KEY, JSON.stringify(times));
    if (times.length > ERROR_RELOAD_LIMIT) return false;
    Object.keys(localStorage)
      .filter(isScreenRestoreKey)
      .forEach((key) => localStorage.removeItem(key));
    // 보던 메뉴·지원자(boaz_recruit_*)는 세션 저장소에 있다. 오류 횟수 기록은 남겨야 상한이 지켜진다.
    Object.keys(sessionStorage)
      .filter((key) => key !== ERROR_RELOAD_KEY && isScreenRestoreKey(key))
      .forEach((key) => sessionStorage.removeItem(key));
    return true;
  } catch {
    return false;
  }
}
