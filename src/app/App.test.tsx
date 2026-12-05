// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { restoreSession } from '@/entities/auth/api/authApi';
import type { AuthSession } from '@/entities/auth/model/types';
import { fetchRecruitments } from '@/entities/recruitment/api/recruitmentApi';
import {
  DRAFT_TTL_MS,
  RECOVERED_DRAFTS_KEY,
} from '@/pages/recruiting-evaluation/model/draftRecovery';
import {
  click,
  flush,
  getBySelector,
  getByText,
  keyDown,
  render,
  type Rendered,
  waitFor,
} from '@/test/dom';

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
});

describe('로그인 상태 확인 일시 장애', () => {
  const RETRY_SCREEN_TEXT = '로그인 상태를 확인하지 못했습니다.';

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.mocked(restoreSession).mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
    // 이 묶음에서 바꾼 응답을 지우고 맨 위 vi.mock의 기본 응답으로 돌린다.
    vi.mocked(restoreSession).mockReset();
    // 실패 화면이 쌓은 기록이 다음 시험에 남지 않게 한다.
    window.history.replaceState(null, '');
  });

  const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await flush();
  };

  it('잠깐 실패했다가 풀리면 다시 시도 안내 없이 자동으로 되살린다', async () => {
    restored.session = account({ adminId: 2 });
    vi.mocked(restoreSession)
      .mockResolvedValueOnce({ status: 'failed' })
      .mockResolvedValueOnce({ status: 'failed' });

    screen = await render(<App />);
    await flush();
    expect(screen.container.textContent).toContain('불러오는 중');
    expect(screen.container.textContent).not.toContain(RETRY_SCREEN_TEXT);

    await advance(1000);
    await advance(2000);

    expect(restoreSession).toHaveBeenCalledTimes(3);
    expect(screen.container.textContent).not.toContain(RETRY_SCREEN_TEXT);
    expect(fetchRecruitments).toHaveBeenCalled();
  });

  it('자동으로 세 번 더 시도해도 실패하면 다시 시도 안내를 보인다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });

    screen = await render(<App />);
    await advance(1000);
    await advance(2000);
    expect(screen.container.textContent).not.toContain(RETRY_SCREEN_TEXT);

    await advance(4000);

    expect(restoreSession).toHaveBeenCalledTimes(4);
    expect(screen.container.textContent).toContain(RETRY_SCREEN_TEXT);
  });

  // 자동 재시도(1·2·4초)를 모두 넘겨 실패 화면을 띄운다.
  const showRetryScreen = async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });
    screen = await render(<App />);
    await advance(1000);
    await advance(2000);
    await advance(4000);
  };

  it('실패 화면에 연결 확인 안내를 보인다', async () => {
    await showRetryScreen();
    getByText(document, 'p', '네트워크 연결을 확인한 뒤 다시 시도해 주세요.');
  });

  it('실패 화면에서 브라우저 뒤로 가기를 누르면 로그인 화면으로 간다', async () => {
    await showRetryScreen();
    expect(window.history.state).toEqual({ restoreFailed: true });

    window.history.replaceState(null, '');
    window.dispatchEvent(new PopStateEvent('popstate'));
    await flush();

    expect(document.body.textContent).not.toContain(RETRY_SCREEN_TEXT);
    expect(document.querySelector('input[type="password"]')).not.toBeNull();
  });

  it('다시 시도로 로그인 확인이 끝나면 실패 화면 때 쌓은 기록을 거둔다', async () => {
    await showRetryScreen();
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    vi.mocked(restoreSession).mockResolvedValueOnce({ status: 'ok', session: account({}) });
    await click(getByText(document, 'button', '다시 시도'));
    await flush();

    expect(back).toHaveBeenCalledTimes(1);
    back.mockRestore();
  });

  it('실패 화면에서 새로고침한 뒤 로그인 확인에 성공해도 뒤로 이동하지 않는다', async () => {
    window.history.replaceState({ restoreFailed: true }, '');
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {});
    vi.mocked(restoreSession).mockResolvedValueOnce({ status: 'ok', session: account({}) });
    screen = await render(<App />);
    await flush();

    expect(window.history.state).toBeNull();
    expect(back).not.toHaveBeenCalled();
    back.mockRestore();
  });

  it('"다시 시도" 뒤 로딩 표시는 role="status"이고 포커스를 받는다', async () => {
    await showRetryScreen();
    // 다시 시도 뒤 확인이 끝나지 않는 상태를 만든다.
    vi.mocked(restoreSession).mockImplementationOnce(() => new Promise(() => {}));
    await click(getByText(document, 'button', '다시 시도'));

    const status = getBySelector(document, '[role="status"]');
    expect(status.textContent).toBe('불러오는 중입니다.');
    expect(document.activeElement).toBe(status);
  });

  it('다시 시도를 누르면 자동 재시도 없이 한 번만 확인하고, 실패하면 바로 안내를 다시 보인다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });
    screen = await render(<App />);
    await advance(1000);
    await advance(2000);
    await advance(4000);
    expect(restoreSession).toHaveBeenCalledTimes(4);

    const retry = [...screen.container.querySelectorAll('button')].find(
      (button) => button.textContent === '다시 시도',
    );
    await click(retry!);
    await flush();

    expect(restoreSession).toHaveBeenCalledTimes(5);
    expect(screen.container.textContent).toContain(RETRY_SCREEN_TEXT);
    await advance(7000);
    expect(restoreSession).toHaveBeenCalledTimes(5);
  });
});

describe('사이드바 여닫기 다음 Tab은 로그아웃', () => {
  const button = (label: string) =>
    getBySelector<HTMLButtonElement>(document, `button[aria-label="${label}"]`);
  const logoutButton = () =>
    [...document.querySelectorAll('button')].find((item) => item.textContent === '로그아웃')!;

  async function expectToggleLogoutMenuCycle(
    toggle: HTMLButtonElement,
    firstMenu: () => Element | null,
  ) {
    toggle.focus();
    expect((await keyDown(toggle, 'Tab')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(logoutButton());

    await keyDown(logoutButton(), 'Tab');
    await waitFor(() => expect(document.activeElement).toBe(firstMenu()));

    await keyDown(document.activeElement!, 'Tab', { shiftKey: true });
    expect(document.activeElement).toBe(logoutButton());

    await keyDown(logoutButton(), 'Tab', { shiftKey: true });
    expect(document.activeElement).toBe(toggle);
  }

  it('접혀 있으면 ☰ → 로그아웃 → 띄운 사이드바 첫 메뉴 순서이고, Shift+Tab은 거꾸로다', async () => {
    restored.session = account({});
    screen = await render(<App />);
    await waitFor(() => expect(logoutButton()).toBeTruthy());

    // jsdom 화면 폭(1024px)은 사이드바를 자동으로 펴는 폭보다 좁아 접힌 채로 시작한다.
    await expectToggleLogoutMenuCycle(button('사이드바 열기'), () =>
      document.querySelector('[aria-hidden="false"] nav button'),
    );
  });

  it('펼쳐 있으면 로고 → 로그아웃 → 사이드바 첫 메뉴 순서이고, Shift+Tab은 거꾸로다', async () => {
    restored.session = account({});
    screen = await render(<App />);
    await waitFor(() => expect(logoutButton()).toBeTruthy());
    await click(button('사이드바 열기'));

    await expectToggleLogoutMenuCycle(button('사이드바 접기'), () =>
      document.querySelector('aside nav button'),
    );
  });

  it('본문 끝에서 Tab으로 온 로그아웃은 기본 순서를 그대로 둔다', async () => {
    restored.session = account({});
    screen = await render(<App />);
    await waitFor(() => expect(logoutButton()).toBeTruthy());

    logoutButton().focus();
    expect((await keyDown(logoutButton(), 'Tab')).defaultPrevented).toBe(false);
    expect((await keyDown(logoutButton(), 'Tab', { shiftKey: true })).defaultPrevented).toBe(false);
  });
});
