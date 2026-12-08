// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, type MockInstance, vi } from 'vitest';

import { logout, restoreSession } from '@/entities/auth/api/authApi';
import type { AuthSession } from '@/entities/auth/model/types';
import { fetchRecruitments } from '@/entities/recruitment/api/recruitmentApi';
import {
  DRAFT_TTL_MS,
  RECOVERED_DRAFTS_KEY,
} from '@/pages/recruiting-evaluation/model/draftRecovery';
import { click, flush, getBySelector, keyDown, render, type Rendered, waitFor } from '@/test/dom';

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
  const RESTORE_FAILED_MESSAGE = '로그인 상태를 확인하지 못했습니다. 다시 시도할까요?';
  let confirm: MockInstance<typeof window.confirm>;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame'],
    });
    vi.mocked(restoreSession).mockClear();
    confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  });

  afterEach(() => {
    vi.useRealTimers();
    // 이 묶음에서 바꾼 응답을 지우고 맨 위 vi.mock의 기본 응답으로 돌린다.
    vi.mocked(restoreSession).mockReset();
    vi.restoreAllMocks();
  });

  const advance = async (ms: number) => {
    await vi.advanceTimersByTimeAsync(ms);
    await flush();
  };
  // 창은 다음 그리기 뒤에 뜬다.
  const nextFrame = () => advance(50);

  it('잠깐 실패했다가 풀리면 확인 창 없이 자동으로 되살린다', async () => {
    restored.session = account({ adminId: 2 });
    vi.mocked(restoreSession).mockResolvedValueOnce({ status: 'failed' });

    screen = await render(<App />);
    await flush();
    expect(screen.container.textContent).toContain('불러오는 중');

    await advance(1000);
    await nextFrame();

    expect(restoreSession).toHaveBeenCalledTimes(2);
    expect(confirm).not.toHaveBeenCalled();
    expect(fetchRecruitments).toHaveBeenCalled();
  });

  it('1초 뒤 다시 확인해도 실패하면 빈 화면을 그린 뒤 확인 창으로 묻는다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });
    let textWhenAsked: string | null = null;
    confirm.mockImplementation(() => {
      textWhenAsked = screen.container.textContent;
      return false;
    });

    screen = await render(<App />);
    await advance(1000);
    await nextFrame();

    expect(restoreSession).toHaveBeenCalledTimes(2);
    expect(confirm).toHaveBeenCalledExactlyOnceWith(RESTORE_FAILED_MESSAGE);
    expect(textWhenAsked).toBe('');
  });

  it('오프라인이면 다시 확인하지 않고 바로 확인 창으로 묻는다', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });

    screen = await render(<App />);
    await nextFrame();

    expect(restoreSession).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledTimes(1);
  });

  it('확인 창에서 취소하면 로그인 화면으로 간다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });

    screen = await render(<App />);
    await advance(1000);
    await nextFrame();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(document.querySelector('input[type="password"]')).not.toBeNull();
  });

  it('계정 정보를 모르면 빈 화면을 그린 뒤 알림창으로 알리고, 확인하면 로그아웃해 로그인 화면으로 간다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'invalidAccount', adminId: 7 });
    vi.mocked(logout).mockClear();
    let textWhenAlerted: string | null = null;
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {
      textWhenAlerted = screen.container.textContent;
    });

    screen = await render(<App />);
    await nextFrame();

    expect(alert).toHaveBeenCalledExactlyOnceWith(
      '계정 정보를 확인할 수 없습니다. 다시 로그인해 주세요.',
    );
    expect(textWhenAlerted).toBe('');
    // 토큰을 비우기 전의 계정 id를 넘겨야 다른 탭에서 새로 로그인한 계정을 끊지 않는다(#64).
    expect(logout).toHaveBeenCalledExactlyOnceWith(7);
    expect(alert.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(logout).mock.invocationCallOrder[0],
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(document.querySelector('input[type="password"]')).not.toBeNull();
  });

  it('계정 정보를 모를 때 로그아웃이 실패해도 로그인 화면으로 간다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'invalidAccount', adminId: 7 });
    vi.mocked(logout).mockClear();
    vi.mocked(logout).mockRejectedValueOnce(new Error('network'));
    vi.spyOn(window, 'alert').mockImplementation(() => {});

    screen = await render(<App />);
    await nextFrame();

    expect(logout).toHaveBeenCalledTimes(1);
    expect(document.querySelector('input[type="password"]')).not.toBeNull();
  });

  it('확인 창에서 다시 시도하면 자동 재시도 없이 한 번만 확인하고, 실패하면 창을 다시 띄운다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });
    confirm.mockReturnValueOnce(true);

    screen = await render(<App />);
    await advance(1000);
    await nextFrame();
    expect(restoreSession).toHaveBeenCalledTimes(3);
    expect(confirm).toHaveBeenCalledTimes(1);

    await nextFrame();
    expect(confirm).toHaveBeenCalledTimes(2);
    await advance(2000);
    expect(restoreSession).toHaveBeenCalledTimes(3);
  });

  it('확인 창에서 다시 시도한 뒤 로딩 표시는 role="status"이고 포커스를 받는다', async () => {
    vi.mocked(restoreSession).mockResolvedValue({ status: 'failed' });
    confirm.mockReturnValueOnce(true);
    screen = await render(<App />);
    await advance(1000);
    // 다시 시도 뒤 확인이 끝나지 않는 상태를 만든다.
    vi.mocked(restoreSession).mockImplementationOnce(() => new Promise(() => {}));
    await nextFrame();

    const status = getBySelector(document, '[role="status"]');
    expect(status.textContent).toBe('불러오는 중입니다.');
    expect(document.activeElement).toBe(status);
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

describe('첫 화면 로딩 표시(#66)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('로그인 확인 중과 공고 읽는 중이 같은 문구이고, 스피너 회전 위치를 시계에 맞춰 이어져 보이게 한다', async () => {
    localStorage.setItem('boaz_recruit_sidebar_open', 'true');
    let resolveRestore: (value: Awaited<ReturnType<typeof restoreSession>>) => void = () => {};
    vi.mocked(restoreSession).mockReturnValueOnce(
      new Promise((resolve) => {
        resolveRestore = resolve;
      }),
    );
    vi.mocked(fetchRecruitments).mockReturnValueOnce(new Promise(() => {}));
    const now = vi.spyOn(Date, 'now').mockReturnValue(5_250);

    screen = await render(<App />);
    const restoring = getBySelector(document, '[role="status"]');
    expect(restoring.textContent).toBe('불러오는 중입니다.');
    expect(restoring.querySelector('svg')?.style.animationDelay).toBe('-250ms');
    // 사이드바가 생길 자리를 비워 두어 로딩 표시가 옆으로 밀리지 않는다.
    expect(
      document.querySelector('main')?.parentElement?.previousElementSibling?.className,
    ).toContain('w-60');
    // 로그인 뒤 본문 위에 생기는 머리(h-14) 자리도 비워 두어 아래로 밀리지 않는다.
    expect(document.querySelector('main')?.previousElementSibling?.className).toContain('h-14');
    // 빈 화면 대신 목록의 틀(요약·필터·표 머리)을 먼저 그리고 표 자리에 로딩을 둔다(#79). 필터는 눌리지 않는다.
    expect(restoring.closest('section[aria-label="지원자 목록"]')).not.toBeNull();
    expect(document.querySelector('section[aria-label="지원 현황 요약"] dd')?.textContent).toBe(
      '–',
    );
    expect(document.querySelector('.review-list-toolbar')?.hasAttribute('inert')).toBe(true);

    now.mockReturnValue(7_600);
    resolveRestore({ status: 'ok', session: account({ adminId: 2 }) });
    await waitFor(() => expect(document.querySelector('aside')).not.toBeNull());

    const loadingRecruitments = getBySelector(document, '[role="status"]');
    expect(loadingRecruitments.textContent).toBe('불러오는 중입니다.');
    expect(loadingRecruitments.querySelector('svg')?.style.animationDelay).toBe('-600ms');
    expect(loadingRecruitments.closest('section[aria-label="지원자 목록"]')).not.toBeNull();
  });

  it('로딩 틀의 요약·표 머리는 화면 읽기 프로그램에서 빼고 로딩 표시만 남긴다', async () => {
    vi.mocked(restoreSession).mockReturnValueOnce(new Promise(() => {}));

    screen = await render(<App />);
    expect(
      document.querySelector('section[aria-label="지원 현황 요약"]')?.getAttribute('aria-hidden'),
    ).toBe('true');
    expect(document.querySelector('.review-table-scroll')?.getAttribute('aria-hidden')).toBe(
      'true',
    );
    expect(getBySelector(document, '[role="status"]').closest('[aria-hidden]')).toBeNull();
  });

  it('개인 평가 메뉴를 보던 중이면 로그인 확인 로딩을 평가 대상 목록 틀 안에 둔다', async () => {
    sessionStorage.setItem('boaz_recruit_menu', 'ENGINEERING');
    vi.mocked(restoreSession).mockReturnValueOnce(new Promise(() => {}));

    screen = await render(<App />);
    const status = getBySelector(document, '[role="status"]');
    expect(status.closest('section[aria-label="평가 대상 목록"]')).not.toBeNull();
    expect(document.querySelector('.review-list-toolbar')?.hasAttribute('inert')).toBe(true);
  });

  it('로그인하면 요약 칸 수(본인 부문)를 기억하고, 로그인 확인 중에는 그 값으로 3칸·6칸을 고른다', async () => {
    restored.session = account({ adminId: 2 });
    screen = await render(<App />);
    await waitFor(() =>
      expect(sessionStorage.getItem('boaz_recruit_summary_track')).toBe('ENGINEERING'),
    );
    screen.unmount();

    const summaryCells = () =>
      document.querySelectorAll('section[aria-label="지원 현황 요약"] dd').length;
    vi.mocked(restoreSession).mockReturnValueOnce(new Promise(() => {}));
    screen = await render(<App />);
    expect(summaryCells()).toBe(3);
    // 계정을 아직 모르므로 이전 계정의 부문 캐릭터는 그리지 않는다.
    expect(document.querySelector('section[aria-label="지원 현황 요약"] img')).toBeNull();
    screen.unmount();

    sessionStorage.setItem('boaz_recruit_summary_track', 'bogus');
    vi.mocked(restoreSession).mockReturnValueOnce(new Promise(() => {}));
    screen = await render(<App />);
    expect(summaryCells()).toBe(6);
  });

  it('본인 부문 요약을 쓰지 않는 계정이면 기억한 요약 칸 수를 지운다', async () => {
    sessionStorage.setItem('boaz_recruit_summary_track', 'ENGINEERING');
    restored.session = account({ role: 'MASTER', teamName: '서비스운영팀', track: null });

    screen = await render(<App />);
    await waitFor(() => expect(sessionStorage.getItem('boaz_recruit_summary_track')).toBeNull());
  });

  it('사이드바를 접어 두었으면 자리를 비우지 않는다', async () => {
    localStorage.setItem('boaz_recruit_sidebar_open', 'false');
    vi.mocked(restoreSession).mockReturnValueOnce(new Promise(() => {}));

    screen = await render(<App />);
    expect(document.querySelector('main')?.parentElement?.previousElementSibling).toBeNull();
  });
});
