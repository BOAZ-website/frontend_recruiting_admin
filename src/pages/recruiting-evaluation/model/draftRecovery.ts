/**
 * 로그인이 만료돼 화면이 닫힐 때 저장하지 않은 평가 초안을 남겼다가, 같은 탭에서 같은 계정으로 다시 로그인하면 되살린다.
 *   · 세션이 정말 끝났을 때만 남긴다. 새로고침·평소 이동에서는 남기지 않아 기존 이탈 확인 흐름이 그대로다.
 *   · 계정 id·공고 id·지원서 id가 모두 같을 때만 꺼낸다. 다른 계정에는 보이지도 보내지도 않는다.
 *   · 꺼내면 저장소에서 지운다. 서버에는 자동으로 저장하지 않고, 사용자가 저장 버튼을 눌러야 저장한다.
 *   · 탭 저장소(sessionStorage)라 탭을 닫으면 사라진다. 비밀번호·토큰은 담지 않는다.
 *   · 남긴 지 DRAFT_TTL_MS(30분)가 지나면 버린다. 공용 PC에서 다음 사람이 오래 남은 메모를 읽지 않게 하기 위해서다.
 */
import type { MyEvaluationDraft } from './myEvaluationForm';
import { SELECTABLE_DECISIONS } from './types';

export const RECOVERED_DRAFTS_KEY = 'boaz_recruit_drafts';
/** 로그인 만료 뒤 초안을 남겨 두는 시간. */
export const DRAFT_TTL_MS = 30 * 60_000;

interface KeptDraft {
  draft: MyEvaluationDraft;
  /** 남긴 시각(밀리초). */
  savedAt: number;
}

export interface DraftSnapshot {
  adminId: number;
  recruitmentId: number;
  applicantId: number;
  draft: MyEvaluationDraft;
}

const keyOf = ({ adminId, recruitmentId, applicantId }: Omit<DraftSnapshot, 'draft'>) =>
  `${adminId}:${recruitmentId}:${applicantId}`;

/** 남긴 초안 목록. 30분이 지난 것과 남긴 시각이 지금보다 미래인 것(시계가 되돌려졌거나 값이 깨진 것)은 빼고 돌려준다. */
function readAll(now = Date.now()): Record<string, KeptDraft> {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(RECOVERED_DRAFTS_KEY) ?? '{}');
    if (!value || typeof value !== 'object') return {};
    return Object.fromEntries(
      Object.entries(value as Record<string, Partial<KeptDraft>>).filter(
        (entry): entry is [string, KeptDraft] =>
          typeof entry[1]?.savedAt === 'number' &&
          entry[1].savedAt <= now &&
          now - entry[1].savedAt < DRAFT_TTL_MS,
      ),
    );
  } catch {
    return {};
  }
}

/** 저장소에 쓴다. 쓰지 못하면 false를 돌려준다. */
function writeAll(drafts: Record<string, KeptDraft>): boolean {
  try {
    if (Object.keys(drafts).length) {
      sessionStorage.setItem(RECOVERED_DRAFTS_KEY, JSON.stringify(drafts));
    } else {
      sessionStorage.removeItem(RECOVERED_DRAFTS_KEY);
    }
    return true;
  } catch {
    // 저장소를 쓸 수 없으면 되살리지 못할 뿐이다.
    return false;
  }
}

// 남은 초안 중 가장 이른 만료 시각에 다시 정리하는 타이머. 정리할 때마다 지우고 새로 건다.
let purgeTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * 30분이 지난 초안을 저장소에서 지우고, 남은 초안의 가장 이른 만료 시각에 다시 부르도록 타이머를 건다.
 * 읽을 때만 거르면 로그인 화면에 탭을 둔 채로는 원문이 계속 남으므로, 앱 시작·로그인 화면 진입·초안을 남길 때 부른다.
 * 새로고침하면 타이머가 사라지지만 앱 시작 때 다시 불러 걸린다.
 */
export function purgeExpiredDrafts(now = Date.now()): void {
  const drafts = readAll(now);
  writeAll(drafts);
  if (purgeTimer !== null) clearTimeout(purgeTimer);
  purgeTimer = null;
  const savedTimes = Object.values(drafts).map((kept) => kept.savedAt);
  if (!savedTimes.length) return;
  const delay = Math.max(0, Math.min(...savedTimes) + DRAFT_TTL_MS - now);
  purgeTimer = setTimeout(() => purgeExpiredDrafts(), delay);
}

const isDraft = (value: unknown): value is MyEvaluationDraft => {
  const draft = value as Partial<MyEvaluationDraft> | null;
  return (
    typeof draft === 'object' &&
    draft !== null &&
    // 고를 수 있는 판정(PASS·HOLD·FAIL)이나 미선택만 되살린다. 그 밖의 값은 화면에서 고를 수 없는데 그대로 전송된다.
    (draft.decision === null ||
      (draft.decision !== undefined && SELECTABLE_DECISIONS.includes(draft.decision))) &&
    (draft.score === null || typeof draft.score === 'number') &&
    typeof draft.memo === 'string' &&
    typeof draft.interview_question === 'string'
  );
};

// 지금 열린 평가 화면의 미저장 초안을 돌려주는 함수. 평가 화면이 등록하고, 세션이 끝날 때 App이 부른다.
let snapshotOf: (() => DraftSnapshot | null) | null = null;

/** 미저장 초안을 돌려주는 함수를 등록한다. 돌려준 함수를 부르면 등록을 푼다. */
export function registerDraftSnapshot(provider: () => DraftSnapshot | null): () => void {
  snapshotOf = provider;
  return () => {
    if (snapshotOf === provider) snapshotOf = null;
  };
}

/**
 * 세션이 끝날 때 부른다. 열린 화면에 미저장 초안이 있어 저장소에 남겼으면 'kept'(화면이 공용 PC 안내를 붙인다),
 * 남기지 못했으면 'failed', 남길 초안이 없으면 'none'을 돌려준다.
 */
export function keepDraftForRelogin(now = Date.now()): 'kept' | 'failed' | 'none' {
  const snapshot = snapshotOf?.();
  if (!snapshot) return 'none';
  const isKept = writeAll({
    ...readAll(now),
    [keyOf(snapshot)]: { draft: snapshot.draft, savedAt: now },
  });
  purgeExpiredDrafts(now);
  return isKept ? 'kept' : 'failed';
}

/** 같은 계정·공고·지원서의 남긴 초안을 꺼낸다(꺼내면 지운다). 없으면 null. */
export function takeRecoveredDraft(
  target: Omit<DraftSnapshot, 'draft'>,
  now = Date.now(),
): MyEvaluationDraft | null {
  // 읽으면서 30분이 지난 초안은 빠지므로, 다시 쓰면 저장소에서도 지워진다.
  const drafts = readAll(now);
  const kept = drafts[keyOf(target)];
  delete drafts[keyOf(target)];
  writeAll(drafts);
  return kept && isDraft(kept.draft) ? kept.draft : null;
}

/** 정상 로그아웃 때 남긴 초안을 모두 지운다. */
export function forgetRecoveredDrafts(): void {
  writeAll({});
}
