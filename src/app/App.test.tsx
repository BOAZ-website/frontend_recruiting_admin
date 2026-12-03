// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { restoreSession } from '@/entities/auth/api/authApi';
import type { AuthSession } from '@/entities/auth/model/types';
import { fetchRecruitments } from '@/entities/recruitment/api/recruitmentApi';
import {
  DRAFT_TTL_MS,
  RECOVERED_DRAFTS_KEY,
} from '@/pages/recruiting-evaluation/model/draftRecovery';
import { getAccessToken, setAccessToken } from '@/shared/api/client';
import { click, getBySelector, getByText, render, type Rendered, waitFor } from '@/test/dom';

import App from './App';

const restored = vi.hoisted(() => ({ session: null as AuthSession | null, failed: false }));

vi.mock('@/entities/auth/api/authApi', () => ({
  INVALID_ACCOUNT_MESSAGE: '계정 정보를 확인할 수 없습니다.',
  login: vi.fn(),
  logout: vi.fn(() => Promise.resolve()),
  restoreSession: vi.fn(() =>
    Promise.resolve(
      restored.failed
        ? { status: 'failed' }
        : restored.session
          ? { status: 'ok', session: restored.session }
          : { status: 'signedOut' },
    ),
  ),
}));
vi.mock('@/entities/recruitment/api/recruitmentApi', () => ({
  fetchRecruitments: vi.fn(() => Promise.resolve([])),
}));

const account = (overrides: Partial<AuthSession>): AuthSession => ({
  adminId: 2,
  username: 'me',
  name: '나',
  role: 'TEAM',
  teamName: '엔지니어링팀',
  track: 'ENGINEERING',
  ...overrides,
});

let screen: Rendered;

beforeEach(() => {
  sessionStorage.clear();
  vi.mocked(fetchRecruitments).mockClear();
});

afterEach(() => {
  restored.failed = false;
  screen?.unmount();
});

describe('App 계정별 처리', () => {
  it('서류 평가 권한이 없는 MASTER는 공고 목록을 요청하지 않는다', async () => {
    restored.session = account({ role: 'MASTER', teamName: '서비스운영팀', track: null });

    screen = await render(<App />);

    await waitFor(() =>
      expect(screen.container.textContent).toContain('볼 수 있는 권한이 없습니다.'),
    );
    expect(fetchRecruitments).not.toHaveBeenCalled();
    expect(screen.container.textContent).toContain('권한이 필요하면 서비스운영팀에 요청해 주세요.');
  });

  it('다른 계정으로 로그인하면 앞 계정이 남긴 미저장 초안을 지운다', async () => {
    sessionStorage.setItem('boaz_recruit_screen_owner', '1');
    sessionStorage.setItem(
      RECOVERED_DRAFTS_KEY,
      JSON.stringify({
        '1:3:7': {
          draft: { decision: null, score: null, memo: '앞 계정 메모', interview_question: '' },
          savedAt: Date.now(),
        },
      }),
    );
    restored.session = account({ adminId: 2 });

    screen = await render(<App />);

    await waitFor(() => expect(fetchRecruitments).toHaveBeenCalled());
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
  });

  it('같은 계정으로 다시 로그인하면 남긴 초안을 그대로 둔다', async () => {
    const drafts = JSON.stringify({
      '2:3:7': {
        draft: { decision: null, score: null, memo: '내 메모', interview_question: '' },
        savedAt: Date.now(),
      },
    });
    sessionStorage.setItem('boaz_recruit_screen_owner', '2');
    sessionStorage.setItem(RECOVERED_DRAFTS_KEY, drafts);
    restored.session = account({ adminId: 2 });

    screen = await render(<App />);

    await waitFor(() => expect(fetchRecruitments).toHaveBeenCalled());
    expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBe(drafts);
  });

  it('로그인 화면에 들어오면 30분이 지난 미저장 초안을 저장소에서 지운다', async () => {
    sessionStorage.setItem(
      RECOVERED_DRAFTS_KEY,
      JSON.stringify({
        '2:3:7': {
          draft: { decision: null, score: null, memo: '오래된 메모', interview_question: '' },
          savedAt: Date.now() - DRAFT_TTL_MS,
        },
      }),
    );
    restored.session = null;

    screen = await render(<App />);

    await waitFor(() => expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull());
    expect(fetchRecruitments).not.toHaveBeenCalled();
  });

  it('화면이 다시 보이거나 포커스를 얻을 때도 만료 초안을 지운다', async () => {
    restored.session = null;
    screen = await render(<App />);
    await waitFor(() => expect(screen.container.textContent).not.toContain('불러오는 중'));

    for (const event of [
      () => document.dispatchEvent(new Event('visibilitychange')),
      () => window.dispatchEvent(new Event('focus')),
    ]) {
      sessionStorage.setItem(
        RECOVERED_DRAFTS_KEY,
        JSON.stringify({
          '2:3:7': {
            draft: { decision: null, score: null, memo: '오래된 메모', interview_question: '' },
            savedAt: Date.now() - DRAFT_TTL_MS,
          },
        }),
      );
      event();
      expect(sessionStorage.getItem(RECOVERED_DRAFTS_KEY)).toBeNull();
    }
  });

  it('로그인 상태를 확인하지 못하면 연결 확인 안내를 보이고, 로그인 화면으로 가며 토큰을 비운다', async () => {
    restored.failed = true;
    setAccessToken('stale-token');
    screen = await render(<App />);
    await waitFor(() => getByText(document, 'p', '네트워크 연결을 확인한 뒤 다시 시도해 주세요.'));

    await click(getByText(document, 'button', '로그인 화면으로'));
    expect(getAccessToken()).toBeNull();
    expect(document.body.textContent).not.toContain('로그인 상태를 확인하지 못했습니다.');
  });

  it('로그인 확인 "다시 시도" 뒤 "불러오는 중…"은 role="status"이고 포커스를 받는다', async () => {
    restored.failed = true;
    screen = await render(<App />);
    await waitFor(() => getByText(document, 'p', '네트워크 연결을 확인한 뒤 다시 시도해 주세요.'));
    // 다시 시도 뒤 확인이 끝나지 않는 상태를 만든다.
    vi.mocked(restoreSession).mockImplementationOnce(() => new Promise(() => {}));
    await click(getByText(document, 'button', '다시 시도'));

    const status = getBySelector(document, '[role="status"]');
    expect(status.textContent).toBe('불러오는 중…');
    expect(document.activeElement).toBe(status);
  });
});
