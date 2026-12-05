// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  DRAFT_TTL_MS,
  forgetRecoveredDrafts,
  purgeExpiredDrafts,
  keepDraftForRelogin,
  RECOVERED_DRAFTS_KEY,
  registerDraftSnapshot,
  takeRecoveredDraft,
} from './draftRecovery';

const draft = { decision: 'PASS' as const, score: 7, memo: '쓰던 의견', interview_question: '' };
const target = { adminId: 7, recruitmentId: 3, applicantId: 11 };

beforeEach(() => sessionStorage.clear());
afterEach(() => {
  // 가짜 타이머로 건 정리 타이머와 저장소의 초안이 다음 시험으로 새지 않게 한다(clearAllTimers는 가짜 타이머만 지운다).
  vi.clearAllTimers();
  forgetRecoveredDrafts();
  vi.useRealTimers();
});

describe('로그인 만료 뒤 초안 복구', () => {
  it('세션이 끝날 때 열린 화면의 미저장 초안만 남기고, 같은 계정·공고·지원서에서 한 번 꺼낸다', () => {
    const unregister = registerDraftSnapshot(() => ({ ...target, draft }));
    keepDraftForRelogin();
    unregister();

    expect(takeRecoveredDraft({ ...target, adminId: 8 })).toBeNull();
    expect(takeRecoveredDraft({ ...target, recruitmentId: 4 })).toBeNull();
    expect(takeRecoveredDraft(target)).toEqual(draft);
    // 꺼내면 지운다.
    expect(takeRecoveredDraft(target)).toBeNull();
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
  });

  it('미저장 초안이 없으면 아무것도 남기지 않는다', () => {
    const unregister = registerDraftSnapshot(() => null);
    expect(keepDraftForRelogin()).toBe('none');
    unregister();
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
  });

  it('정상 로그아웃 때 모두 지운다', () => {
    const unregister = registerDraftSnapshot(() => ({ ...target, draft }));
    keepDraftForRelogin();
    unregister();
    forgetRecoveredDrafts();
    expect(takeRecoveredDraft(target)).toBeNull();
  });

  it('모양이 깨진 값은 쓰지 않는다', () => {
    sessionStorage.setItem(
      RECOVERED_DRAFTS_KEY,
      JSON.stringify({ '7:3:11': { draft: { memo: 1 }, savedAt: Date.now() } }),
    );
    expect(takeRecoveredDraft(target)).toBeNull();
  });

  it('고를 수 없는 판정(PENDING·모르는 값)이 든 초안은 쓰지 않는다', () => {
    for (const decision of ['PENDING', 'FOO']) {
      sessionStorage.setItem(
        RECOVERED_DRAFTS_KEY,
        JSON.stringify({ '7:3:11': { draft: { ...draft, decision }, savedAt: Date.now() } }),
      );
      expect(takeRecoveredDraft(target)).toBeNull();
    }
  });

  it('남긴 지 30분이 지난 초안은 쓰지 않고 저장소에서도 지운다', () => {
    const unregister = registerDraftSnapshot(() => ({ ...target, draft }));
    expect(keepDraftForRelogin(1_000)).toBe('kept');
    unregister();

    expect(takeRecoveredDraft(target, 1_000 + DRAFT_TTL_MS)).toBeNull();
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
  });

  it('30분 안이면 되살린다', () => {
    const unregister = registerDraftSnapshot(() => ({ ...target, draft }));
    keepDraftForRelogin(1_000);
    unregister();
    expect(takeRecoveredDraft(target, 1_000 + DRAFT_TTL_MS - 1)).toEqual(draft);
  });

  it('남긴 뒤 30분이 지나면 화면이 읽지 않아도(로그인 화면에 둔 채) 저장소에서 지워진다', () => {
    vi.useFakeTimers();
    const unregister = registerDraftSnapshot(() => ({ ...target, draft }));
    keepDraftForRelogin();
    unregister();
    vi.advanceTimersByTime(DRAFT_TTL_MS - 1);
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
  });

  it('새로고침 뒤 앱 시작 때 정리하면 지난 초안은 지우고, 남은 초안은 만료 시각에 지운다', () => {
    vi.useFakeTimers();
    const now = Date.now();
    sessionStorage.setItem(
      RECOVERED_DRAFTS_KEY,
      JSON.stringify({
        '7:3:11': { draft, savedAt: now - DRAFT_TTL_MS },
        '7:3:12': { draft, savedAt: now - DRAFT_TTL_MS + 1_000 },
      }),
    );
    purgeExpiredDrafts();
    expect(Object.keys(JSON.parse(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)!))).toEqual([
      '7:3:12',
    ]);
    vi.advanceTimersByTime(1_000);
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
  });

  it('저장소에 쓰지 못하면 keepDraftForRelogin이 failed를 돌려준다', () => {
    const unregister = registerDraftSnapshot(() => ({ ...target, draft }));
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota', 'QuotaExceededError');
    });
    try {
      expect(keepDraftForRelogin()).toBe('failed');
    } finally {
      setItem.mockRestore();
      unregister();
    }
  });

  it('남긴 시각이 지금보다 미래인 초안은 쓰지 않고 정리 때 지운다', () => {
    sessionStorage.setItem(
      RECOVERED_DRAFTS_KEY,
      JSON.stringify({ '7:3:11': { draft, savedAt: 10_000 } }),
    );
    expect(takeRecoveredDraft(target, 9_999)).toBeNull();

    sessionStorage.setItem(
      RECOVERED_DRAFTS_KEY,
      JSON.stringify({ '7:3:11': { draft, savedAt: 10_000 } }),
    );
    purgeExpiredDrafts(9_999);
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
  });
});
