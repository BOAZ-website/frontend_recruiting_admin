import {
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { LoaderCircle, Menu, User } from 'lucide-react';

import { INVALID_ACCOUNT_MESSAGE, logout, restoreSession } from '@/entities/auth/api/authApi';
import type { AuthSession } from '@/entities/auth/model/types';
import { trackImageOf } from '@/entities/user/model/trackImage';
import { fetchRecruitments, type RecruitmentDto } from '@/entities/recruitment/api/recruitmentApi';
import {
  canViewAllApplicants,
  hasEvaluationAccess,
  ownSummaryTrackOf,
  visibleTracksOf,
} from '@/pages/recruiting-evaluation/model/applicantList';
import { FORBIDDEN_MESSAGE } from '@/pages/recruiting-evaluation/model/applicantResponse';
import {
  forgetRecoveredDrafts,
  keepDraftForRelogin,
  purgeExpiredDrafts,
} from '@/pages/recruiting-evaluation/model/draftRecovery';
import { TRACK_LABELS, type TrackType } from '@/pages/recruiting-evaluation/model/types';
import { EvaluationManagePage } from '@/pages/recruiting-evaluation/ui/EvaluationManagePage';
import { EvaluationHeading } from '@/pages/recruiting-evaluation/ui/EvaluationHeading';
import { ApplicantsOverviewFrame } from '@/pages/recruiting-evaluation/ui/ApplicantsOverview';
import { FRAME_LOADING_CLASS, ListLoading } from '@/pages/recruiting-evaluation/ui/ListLoading';
import { MyEvaluationListFrame } from '@/pages/recruiting-evaluation/ui/MyEvaluationList';
import { setSessionExpiredHandler } from '@/shared/api/client';
import boazLogo from '@/shared/assets/boaz-logo.png';
import { focusOnAttach } from '@/shared/lib/focusOnAttach';
import { confirmLeave } from '@/shared/lib/leaveGuard';
import { syncSpin } from '@/shared/lib/syncSpin';
import { LoginScreen } from '@/widgets/login-modal/ui/LoginScreen';

// 사이드바를 펼쳐 둘지. 브라우저마다 기억한다.
const SIDEBAR_OPEN_KEY = 'boaz_recruit_sidebar_open';
/** 접힌 사이드바를 띄우기 전, ☰·왼쪽 가장자리에 마우스가 머물러야 하는 시간. */
const PEEK_OPEN_DELAY_MS = 300;
/** 띄운 사이드바에서 마우스가 벗어난 뒤 닫히기까지의 시간. ☰와 사이드바 사이 빈틈을 지나도 닫히지 않게 한다. */
const PEEK_CLOSE_DELAY_MS = 200;

/**
 * 처음 들어올 때 사이드바를 펴 둘 최소 화면 폭. 사이드바(240) + 목록 표(880) + 본문 여백(64)이 다 보이는 폭이다(R-06, V-07).
 * 이보다 좁으면 접힌 채 시작하고, 한 번 접거나 펴면 그 선택을 기억해 따른다.
 */
const SIDEBAR_AUTO_OPEN_MIN_WIDTH = 1184;

function readSidebarOpen(): boolean {
  try {
    const saved = localStorage.getItem(SIDEBAR_OPEN_KEY);
    if (saved !== null) return saved !== 'false';
  } catch {
    // 읽지 못하면 화면 폭으로 정한다.
  }
  return window.innerWidth >= SIDEBAR_AUTO_OPEN_MIN_WIDTH;
}

/** 상단 메뉴. 전체 지원 현황 또는 부문별 서류 평가. */
type Menu = { tab: 'applicants' } | { tab: 'my'; track: TrackType };

/** 메뉴를 구분하는 값. 부문 이름 또는 'applicants'. */
const menuKeyOf = (item: Menu): string => (item.tab === 'my' ? item.track : 'applicants');

// 새로고침해도 보던 메뉴로 돌아오게 탭마다 기억한다. 값은 부문 이름 또는 'applicants'.
const MENU_KEY = 'boaz_recruit_menu';
// 로그인 확인 중에 전체 지원 현황 요약을 몇 칸(본인 부문 3칸·6칸)으로 그릴지. 값은 ownSummaryTrackOf의 부문, 없으면 6칸이다(#79).
const SUMMARY_TRACK_KEY = 'boaz_recruit_summary_track';

/** 계정 부문이 비었거나 모르는 값일 때 본문 안내(V-08). */
const UNKNOWN_TRACK_MESSAGE =
  '계정의 부문 정보를 확인할 수 없습니다. 서비스운영팀에 문의해 주세요.';
/** 되살린 계정 정보를 이 화면이 모를 때(모르는 역할 등) 브라우저 알림창 문구. 확인을 누르면 로그인 화면으로 간다. */
const INVALID_ACCOUNT_ALERT = `${INVALID_ACCOUNT_MESSAGE} 다시 로그인해 주세요.`;
/** 로그인 확인이 실패했을 때 브라우저 확인 창 문구. 확인은 다시 시도, 취소는 로그인 화면이다. */
const RESTORE_FAILED_MESSAGE = '로그인 상태를 확인하지 못했습니다. 다시 시도할까요?';
// 배포·재시작 중 잠깐 나는 오류를 넘기려고 1초 뒤 한 번만 다시 확인한다. 브라우저가 오프라인이면 기다리지 않고 바로 묻는다.
const RESTORE_RETRY_DELAYS_MS = [1000];

// 화면 기억값을 남긴 계정 id. 다른 계정이 로그인하면 앞사람 화면 기억값을 쓰지 않고 지운다.
const SCREEN_OWNER_KEY = 'boaz_recruit_screen_owner';
// 로그아웃하면 지우는 화면 기억값. boaz_recruit_detail은 EvaluationManagePage의 DETAIL_KEY,
// boaz_recruit_answers_scroll은 ApplicantReviewDetail의 답변 스크롤 위치다.
const SCREEN_MEMORY_KEYS = [
  MENU_KEY,
  SUMMARY_TRACK_KEY,
  'boaz_recruit_detail',
  'boaz_recruit_answers_scroll',
  SCREEN_OWNER_KEY,
];

/** 다음에 같은 탭에서 로그인한 사람이 앞사람이 보던 화면으로 들어가지 않게 지운다. */
function forgetScreenMemory() {
  try {
    SCREEN_MEMORY_KEYS.forEach((key) => sessionStorage.removeItem(key));
  } catch {
    // 저장소를 쓸 수 없으면 남은 값도 없다.
  }
}

/**
 * 로그인한 계정이 화면 기억값의 주인인지 확인하고 주인으로 적는다. 다른 계정이 남긴 기억값과 미저장 초안이면 먼저 지운다.
 * 같은 계정이면 true(보던 메뉴·지원자로 돌아가도 된다).
 */
function claimScreenMemory(adminId: number): boolean {
  try {
    const owner = sessionStorage.getItem(SCREEN_OWNER_KEY);
    const isSameOwner = owner === String(adminId);
    if (!isSameOwner) {
      forgetScreenMemory();
      // 앞 계정의 평가 메모가 탭 저장소에 남아 다른 계정이 개발자 도구로 읽지 못하게 한다.
      forgetRecoveredDrafts();
    }
    sessionStorage.setItem(SCREEN_OWNER_KEY, String(adminId));
    return isSameOwner;
  } catch {
    return false;
  }
}
const TRACKS: readonly TrackType[] = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING'];

function readMenu(): Menu {
  try {
    const saved = sessionStorage.getItem(MENU_KEY);
    const track = TRACKS.find((item) => item === saved);
    if (track) return { tab: 'my', track };
  } catch {
    // 읽지 못하면 전체 지원 현황에서 시작한다.
  }
  return { tab: 'applicants' };
}

function readSummaryTrack(): TrackType | null {
  try {
    const saved = sessionStorage.getItem(SUMMARY_TRACK_KEY);
    return TRACKS.find((item) => item === saved) ?? null;
  } catch {
    return null;
  }
}

/** 목록을 읽기 전 단계(로그인 확인·공고)의 로딩 표시를 다음 단계 목록과 같은 틀 안에 둔다(#79). */
function listFrameOf(tab: Menu['tab'], ownSummaryTrack: TrackType | null, isTrackHidden = false) {
  return (indicator: ReactNode) =>
    tab === 'my' ? (
      <MyEvaluationListFrame>{indicator}</MyEvaluationListFrame>
    ) : (
      <ApplicantsOverviewFrame ownSummaryTrack={ownSummaryTrack} isTrackHidden={isTrackHidden}>
        {indicator}
      </ApplicantsOverviewFrame>
    );
}

/**
 * 평가할 공고. 공고는 한 번에 하나만 올라오고 합격자를 뽑을 때까지 그대로 두므로, 기수가 가장 큰 공고가 지금 평가할 공고다.
 * 접수가 끝나 진행 중(is_active)이 아니어도 평가는 계속하므로 진행 여부로 고르지 않는다.
 */
function defaultRecruitmentOf(recruitments: RecruitmentDto[]): RecruitmentDto | undefined {
  return [...recruitments].sort((a, b) => b.term - a.term)[0];
}

/** 사이드바 맨 위 로고. 옆에 BrandText를 둔다. */
function BrandLogo() {
  return (
    <img
      src={boazLogo}
      alt=""
      width={28}
      height={28}
      className="size-7 rounded-full border border-slate-100/80 object-contain shadow-2xs transition-colors group-hover:border-slate-300"
    />
  );
}

function BrandText() {
  return (
    <span className="text-[15px] font-semibold whitespace-nowrap text-sky-950">bigdata BOAZ</span>
  );
}

/** 서류 평가 전용 관리자 화면. 로그인 → 모집 공고 선택 → 전체 지원 현황·부문별 서류 평가. */
export default function App() {
  // undefined: 새로고침 뒤 로그인 상태를 되살리는 중, null: 로그인 전.
  const [session, setSession] = useState<AuthSession | null | undefined>(undefined);
  // 새로고침 뒤 로그인 상태를 확인하지 못했는지(연결 끊김·서버 오류). 브라우저 확인 창으로 다시 시도할지 묻는다.
  const [isRestoreFailed, setIsRestoreFailed] = useState(false);
  // 되살린 계정 정보가 이 화면이 아는 모양이 아니면(모르는 역할 등) 안내 화면을 보인다. null이면 정상이다.
  // adminId는 토큰을 비우기 전에 읽은 계정 id다(모르면 null). 로그아웃이 다른 탭에서 새로 로그인한 계정을 끊지 않게 넘긴다(#64).
  const [invalidAccount, setInvalidAccount] = useState<{ adminId: number | null } | null>(null);
  // 확인 창에서 다시 시도를 고를 때마다 올려 로그인 상태 확인을 다시 한다.
  const [restoreAttempt, setRestoreAttempt] = useState(0);
  const [recruitments, setRecruitments] = useState<RecruitmentDto[] | null>(null);
  const [recruitmentError, setRecruitmentError] = useState<string | null>(null);
  const [recruitmentId, setRecruitmentId] = useState<number | null>(null);
  const [savedMenu, setMenu] = useState<Menu>(readMenu);
  // 메뉴를 누를 때마다 올린다. 화면이 지원자 상세를 닫고 목록으로 돌아간다.
  const [listRequest, setListRequest] = useState(0);
  // 목록이 403으로 거절된 메뉴. 계정마다 따로 두어 다른 계정으로 로그인하면 쓰지 않는다. 메뉴를 직접 누르면 비운다.
  const [deniedMenus, setDeniedMenus] = useState<{ adminId: number | null; keys: string[] }>({
    adminId: null,
    keys: [],
  });
  const [isSidebarOpen, setIsSidebarOpen] = useState(readSidebarOpen);
  // 사이드바를 접었을 때 왼쪽 위 ☰나 왼쪽 가장자리에 마우스를 올리면 사이드바를 본문 위에 띄워 보여 준다(노션처럼).
  // 마우스가 잠깐 빈틈을 지나도 닫히지 않게 조금 늦게 닫는다.
  const [isPeeking, setIsPeeking] = useState(false);
  const peekTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showPeek = () => {
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    // 이미 떠 있으면(띄운 사이드바 안으로 들어온 경우) 닫힘만 취소하고, 아니면 잠깐 머문 뒤에 띄운다.
    // 마우스가 ☰나 왼쪽 가장자리를 스치기만 해서는 열리지 않는다.
    if (isPeeking) return;
    peekTimerRef.current = setTimeout(() => setIsPeeking(true), PEEK_OPEN_DELAY_MS);
  };
  const hidePeek = () => {
    if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    peekTimerRef.current = setTimeout(() => setIsPeeking(false), PEEK_CLOSE_DELAY_MS);
  };
  useEffect(
    () => () => {
      if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
    },
    [],
  );

  const sidebarRef = useRef<HTMLElement>(null);
  const openSidebarButtonRef = useRef<HTMLButtonElement>(null);
  const closeSidebarButtonRef = useRef<HTMLButtonElement>(null);
  // 접거나 편 뒤 포커스를 맞은편 버튼으로 옮길지. 접으면 열기 버튼(☰), 펴면 접기 버튼(로고)으로 옮겨 Enter를 이어 눌러도
  // 계속 접고 편다. ☰는 접힌 뒤에만 그려지고 펼 때 사라지므로, 그린 다음 옮긴다.
  const shouldMoveToggleFocusRef = useRef(false);
  // 접은 직후 포커스를 ☰로 옮길 때는 사이드바를 띄우지 않는다(접자마자 다시 떠오르지 않게).
  const isMovingToggleFocusRef = useRef(false);
  useEffect(() => {
    if (!shouldMoveToggleFocusRef.current) return;
    shouldMoveToggleFocusRef.current = false;
    isMovingToggleFocusRef.current = true;
    (isSidebarOpen ? closeSidebarButtonRef : openSidebarButtonRef).current?.focus();
    isMovingToggleFocusRef.current = false;
  }, [isSidebarOpen]);

  // 로그아웃은 머리(화면 오른쪽 위)에 있어 코드 순서로는 Tab 맨 끝이다. 사이드바 여닫기 버튼(로고·☰) 다음에 바로 오도록
  // Tab을 이어 준다. 여닫기 → 로그아웃 → 첫 메뉴 순서이고, Shift+Tab은 거꾸로다.
  const logoutButtonRef = useRef<HTMLButtonElement>(null);
  const peekSidebarRef = useRef<HTMLDivElement>(null);
  // 여닫기에서 Tab으로 로그아웃에 왔는지. 이때만 로그아웃의 Tab·Shift+Tab을 사이드바 쪽으로 잇는다.
  // 본문 끝에서 Tab으로 로그아웃에 오면 브라우저 기본 순서를 그대로 둔다.
  const isLogoutAfterToggleRef = useRef(false);
  // 접힌 상태에서 로그아웃 다음 Tab은 띄우는 사이드바의 첫 메뉴로 간다. 사이드바가 그려진 뒤 옮긴다.
  const shouldFocusPeekMenuRef = useRef(false);
  useEffect(() => {
    if (!isPeeking || !shouldFocusPeekMenuRef.current) return;
    shouldFocusPeekMenuRef.current = false;
    peekSidebarRef.current?.querySelector<HTMLElement>('nav button')?.focus();
  }, [isPeeking]);
  const focusLogoutAfterToggle = () => {
    isLogoutAfterToggleRef.current = true;
    logoutButtonRef.current?.focus();
  };
  const handleToggleKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || event.shiftKey) return;
    event.preventDefault();
    focusLogoutAfterToggle();
  };
  const handleLogoutKeyDown = (event: ReactKeyboardEvent) => {
    if (event.key !== 'Tab' || !isLogoutAfterToggleRef.current) return;
    if (event.shiftKey) {
      event.preventDefault();
      (isSidebarOpen ? closeSidebarButtonRef : openSidebarButtonRef).current?.focus();
      return;
    }
    if (isSidebarOpen) {
      const firstMenu = sidebarRef.current?.querySelector<HTMLElement>('nav button');
      // 메뉴가 없는 계정(MASTER)은 브라우저 기본 순서에 맡긴다.
      if (!firstMenu) return;
      event.preventDefault();
      firstMenu.focus();
      return;
    }
    event.preventDefault();
    shouldFocusPeekMenuRef.current = true;
    setIsPeeking(true);
  };

  const toggleSidebar = () => {
    // 포커스가 남은 채 사이드바를 숨기면(aria-hidden) 화면 읽기 프로그램이 숨긴 요소를 가리키고 브라우저가 경고한다.
    // 접기 전에 포커스를 빼 두고, 접힌 뒤 열기 버튼으로 옮긴다(R-16).
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && sidebarRef.current?.contains(focused)) {
      focused.blur();
      shouldMoveToggleFocusRef.current = true;
    } else if (focused === openSidebarButtonRef.current) {
      shouldMoveToggleFocusRef.current = true;
    }
    setIsPeeking(false);
    setIsSidebarOpen((current) => {
      try {
        localStorage.setItem(SIDEBAR_OPEN_KEY, String(!current));
      } catch {
        // 저장하지 못해도 지금 화면에서는 접고 편다.
      }
      return !current;
    });
  };

  // 관리자 콘솔과 같은 Ctrl+\(macOS는 Cmd+\) 단축키로 사이드바를 접고 편다.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key === '\\') {
        event.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  useEffect(() => {
    let isCancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    const tryRestore = (retryIndex: number) => {
      void restoreSession().then((restored) => {
        if (isCancelled) return;
        if (restored.status === 'failed') {
          // 인터넷이 끊긴 것이 확실하면(오프라인) 다시 확인해도 같으므로 바로 창으로 묻는다.
          const delay = navigator.onLine ? RESTORE_RETRY_DELAYS_MS[retryIndex] : undefined;
          if (delay === undefined) setIsRestoreFailed(true);
          else retryTimer = setTimeout(() => tryRestore(retryIndex + 1), delay);
          return;
        }
        if (restored.status === 'invalidAccount') {
          setInvalidAccount({ adminId: restored.adminId });
          return;
        }
        if (restored.status === 'ok' && !claimScreenMemory(restored.session.adminId)) {
          setMenu({ tab: 'applicants' });
        }
        setSession(restored.status === 'ok' ? restored.session : null);
      });
    };
    // 확인 창의 다시 시도(restoreAttempt > 0)는 사용자가 이미 기다린 뒤라 자동 재시도 없이 한 번만 확인한다.
    tryRestore(restoreAttempt === 0 ? 0 : RESTORE_RETRY_DELAYS_MS.length);
    return () => {
      isCancelled = true;
      clearTimeout(retryTimer);
    };
  }, [restoreAttempt]);

  // 되살린 계정 정보를 이 화면이 모르면 빈 화면을 그린 뒤 알림창으로 알리고, 확인을 누르면 로그아웃해 로그인 화면으로 간다.
  // 창은 화면을 멈추므로 다음 그리기 뒤로 미룬다(아래 로그인 확인 실패 창과 같다).
  // 서버의 로그인(쿠키)을 끝내야 새로고침 때 같은 안내로 돌아오지 않는다. 로그아웃이 실패해도 로그인 화면은 보인다.
  useEffect(() => {
    if (!invalidAccount) return;
    let timer: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        window.alert(INVALID_ACCOUNT_ALERT);
        void logout(invalidAccount.adminId)
          .catch(() => {})
          .finally(() => {
            forgetScreenMemory();
            forgetRecoveredDrafts();
            setInvalidAccount(null);
            setSession(null);
          });
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [invalidAccount]);

  // 창은 화면을 멈추므로, 바로 띄우면 직전의 로딩 표시가 창 뒤에 남는다. 다음 그리기 뒤로 미뤄 빈 화면이 그려진 다음에 띄운다.
  // 연결이 끊겼을 수 있어 취소해도 서버 로그아웃은 부르지 않는다. 크롬이 창을 막으면 confirm이 바로 false라 로그인 화면으로 간다.
  useEffect(() => {
    if (!isRestoreFailed) return;
    let timer: number | undefined;
    const frame = window.requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        setIsRestoreFailed(false);
        if (window.confirm(RESTORE_FAILED_MESSAGE)) setRestoreAttempt((attempt) => attempt + 1);
        else setSession(null);
      }, 0);
    });
    return () => {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(timer);
    };
  }, [isRestoreFailed]);

  useEffect(() => {
    // 앱 시작(세션 확인 전)과 로그인 화면에 들어올 때 30분이 지난 미저장 초안을 지운다.
    if (session === undefined || session === null) purgeExpiredDrafts();
  }, [session]);

  useEffect(() => {
    // 탭을 열어 둔 채 타이머가 늦게 도는 경우(절전 등)를 위해, 화면이 다시 보이거나 포커스를 얻을 때도 만료 초안을 지운다.
    const purge = () => {
      if (document.visibilityState === 'visible') purgeExpiredDrafts();
    };
    document.addEventListener('visibilitychange', purge);
    window.addEventListener('focus', purge);
    return () => {
      document.removeEventListener('visibilitychange', purge);
      window.removeEventListener('focus', purge);
    };
  }, []);

  useEffect(() => {
    // 토큰 재발급까지 거절되면(로그인이 정말 끝남) 로그인 화면으로 돌아간다.
    // 같은 계정으로 다시 로그인하면 이어서 쓸 수 있게 미저장 초안과 보던 화면은 남긴다(계정 id로 구분한다).
    setSessionExpiredHandler(() => {
      const kept = keepDraftForRelogin();
      const expiredMessage = '로그인이 만료되었습니다. 다시 로그인해 주세요.';
      window.alert(
        kept === 'kept'
          ? `${expiredMessage}\n저장하지 않은 평가는 30분 동안 이 탭에 남아 같은 계정으로 다시 로그인하면 이어서 쓸 수 있습니다. 공용 PC라면 탭을 닫아 주세요.`
          : kept === 'failed'
            ? `${expiredMessage}\n저장하지 않은 평가는 이 탭에 남기지 못했습니다. 다시 로그인한 뒤 새로 입력해 주세요.`
            : expiredMessage,
      );
      setSession(null);
    });
    return () => setSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    // 서류 평가 권한이 없는 계정(MASTER)은 403이 날 공고 목록도 부르지 않는다.
    if (!session || !hasEvaluationAccess(session)) return;
    let isCancelled = false;
    fetchRecruitments()
      .then((items) => {
        if (isCancelled) return;
        setRecruitments(items);
        setRecruitmentId(defaultRecruitmentOf(items)?.recruitment_id ?? null);
      })
      .catch((error: unknown) => {
        if (!isCancelled)
          setRecruitmentError(
            error instanceof Error ? error.message : '모집 공고를 불러오지 못했습니다.',
          );
      });
    return () => {
      isCancelled = true;
    };
  }, [session]);

  useEffect(() => {
    try {
      sessionStorage.setItem(MENU_KEY, savedMenu.tab === 'my' ? savedMenu.track : 'applicants');
    } catch {
      // 저장하지 못하면 새로고침 때 전체 지원 현황에서 시작한다.
    }
  }, [savedMenu]);

  useEffect(() => {
    if (!session) return;
    try {
      const track = ownSummaryTrackOf(session);
      if (track) sessionStorage.setItem(SUMMARY_TRACK_KEY, track);
      else sessionStorage.removeItem(SUMMARY_TRACK_KEY);
    } catch {
      // 저장하지 못하면 로그인 확인 중 요약은 6칸으로 그린다.
    }
  }, [session]);

  const handleLoginSuccess = (next: AuthSession) => {
    setRecruitments(null);
    setRecruitmentError(null);
    setDeniedMenus({ adminId: null, keys: [] });
    // 같은 계정이 다시 로그인했으면(로그인 만료 뒤) 보던 메뉴로 돌아가고, 다른 계정이면 전체 지원 현황에서 시작한다.
    setMenu(claimScreenMemory(next.adminId) ? readMenu() : { tab: 'applicants' });
    setSession(next);
  };

  const moveTo = (next: Menu) => {
    const go = () => {
      // 메뉴를 직접 누르면 권한이 바뀌었을 수 있으니 거절 기록을 비우고 다시 읽는다.
      setDeniedMenus({ adminId: null, keys: [] });
      setMenu(next);
      setListRequest((value) => value + 1);
    };
    if (confirmLeave(go)) go();
  };

  const handleLogout = () => {
    const go = () => {
      logout()
        .then(() => {
          forgetScreenMemory();
          forgetRecoveredDrafts();
          setSession(null);
        })
        .catch(() =>
          window.alert(
            '로그아웃하지 못했습니다. 잠시 후 다시 시도해 주세요.\n이 상태로 새로고침하거나 새 탭을 열면 로그아웃을 다시 시도하므로, 저장하지 않은 평가가 있으면 먼저 저장해 주세요.',
          ),
        );
    };
    if (confirmLeave(go)) go();
  };

  if (invalidAccount) {
    // 브라우저 알림창이 뜨는 동안은 빈 화면이다(위 effect).
    return <main className="h-full" />;
  }
  if (isRestoreFailed) {
    // 브라우저 확인 창이 뜨는 동안은 빈 화면이다(위 effect).
    return <main className="h-full" />;
  }
  if (session === undefined) {
    return (
      // 로그인을 확인한 뒤의 화면(사이드바·머리·본문 여백·제목 줄)과 같은 자리에 로딩 표시를 두어, 다음 단계로 넘어가도
      // 로딩 표시가 옆이나 아래로 밀리지 않고 하나로 이어져 보이게 한다(#66). 사이드바·머리는 같은 바탕·테두리로 내용 없이 그리고,
      // 제목 줄은 자리만 비워 둔다.
      <div className="flex h-full bg-[#f8fafc]">
        {isSidebarOpen && (
          <div className="w-60 shrink-0 border-r border-slate-200/40 bg-white shadow-[0_0_15px_rgba(0,0,0,0.02)]" />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="h-14 shrink-0 border-b border-slate-200/80 bg-white" />
          <main className="flex-1 overflow-y-auto px-8 py-7 [scrollbar-gutter:stable]">
            <div className="evaluation-page evaluation-scale space-y-6">
              {/* 로그인 전이라 계정의 부문을 몰라, 기억해 둔 메뉴와 'ANALYSIS'로 자리만 잡는다. 보이지 않게 그리며, 제목 줄 높이는
                값과 무관하게 같아 로그인 뒤 실제 제목과 달라도 화면이 움직이지 않는다. */}
              <div aria-hidden="true" className="invisible">
                <EvaluationHeading
                  mainTab={savedMenu.tab}
                  track={savedMenu.tab === 'my' ? savedMenu.track : 'ANALYSIS'}
                />
              </div>
              {/* 확인 창에서 다시 시도한 뒤에는 포커스가 body에 있으므로, 이 표시로 옮겨 화면 읽기 프로그램이 상태를 읽게 한다.
                지원자 목록 로딩(ListLoading)과 같은 모양·틀이다. 일시 장애 자동 재시도 동안에도 이 화면이 보인다. */}
              {/* 로그인 전에는 이 계정의 부문을 모르므로, 기억해 둔 칸 수만 쓰고 부문 캐릭터는 그리지 않는다. */}
              {listFrameOf(
                savedMenu.tab,
                readSummaryTrack(),
                true,
              )(
                <div
                  role="status"
                  tabIndex={-1}
                  key={restoreAttempt}
                  ref={restoreAttempt > 0 ? focusOnAttach : undefined}
                  className={FRAME_LOADING_CLASS}
                >
                  <LoaderCircle
                    ref={syncSpin}
                    size={28}
                    className="animate-spin text-slate-400"
                    aria-hidden="true"
                  />
                  <p className="text-sm text-slate-500">불러오는 중입니다.</p>
                </div>,
              )}
            </div>
          </main>
        </div>
      </div>
    );
  }
  if (session === null) return <LoginScreen onLoginSuccess={handleLoginSuccess} />;

  const tracks = visibleTracksOf(session);
  // 부문이 비었거나 모르는 값이라 볼 수 있는 부문·지원서가 없는 계정. 전 부문을 보는 계정은 그대로 둔다.
  const hasUnknownTrack =
    session.track === null && tracks.length === 0 && !canViewAllApplicants(session);
  // 기억해 둔 부문을 이 계정이 볼 수 없으면(다른 계정으로 로그인 등) 전체 지원 현황을 보인다.
  const menu: Menu =
    savedMenu.tab === 'my' && !tracks.includes(savedMenu.track) ? { tab: 'applicants' } : savedMenu;
  const isActive = (item: Menu) =>
    item.tab === menu.tab &&
    (item.tab !== 'my' || (menu.tab === 'my' && item.track === menu.track));
  // 관리자 콘솔 사이드바의 "서류 평가 관리" 메뉴와 같은 묶음과 이름이다.
  // 본인 부문만 보는 계정은 지원 현황 메뉴 이름만 부문에 맞춘다(C-01). 메뉴 식별자·이동·기억은 그대로다.
  const ownSummaryTrack = ownSummaryTrackOf(session);
  // 서류 평가 권한이 없는 계정(MASTER)은 열 메뉴가 없다.
  const menuGroups: { title: string; menus: { item: Menu; label: string }[] }[] =
    !hasEvaluationAccess(session)
      ? []
      : [
          {
            title: '평가 현황',
            menus: [
              {
                item: { tab: 'applicants' },
                label: ownSummaryTrack
                  ? `${TRACK_LABELS[ownSummaryTrack]} 지원 현황`
                  : '전체 지원 현황',
              },
            ],
          },
          {
            title: '서류 평가',
            menus: tracks.map((track) => ({
              item: { tab: 'my', track },
              label: TRACK_LABELS[track],
            })),
          },
        ];

  const menuItems = menuGroups.flatMap((group) => group.menus.map(({ item }) => item));
  const deniedMenuKeys = deniedMenus.adminId === session.adminId ? deniedMenus.keys : [];
  // 목록이 403으로 거절되면 알림창으로 알리고, 아직 거절되지 않은 첫 메뉴로 옮긴다. 옮기는 동안 이어지는 거절은 알리지 않는다.
  // 옮길 메뉴가 없으면(권한이 전혀 없는 계정은 발급하지 않아 거의 없다) 알림창의 확인을 누를 때마다 지금 메뉴를 다시 읽는다.
  // 권한이 생기면 그대로 열리고, 아직 없으면 알림창이 다시 뜬다.
  // true를 돌려주면 옮길 메뉴가 없다는 뜻이라 목록이 지금 메뉴를 다시 읽는다.
  const handleForbidden = (): boolean => {
    const key = menuKeyOf(menu);
    const keys = deniedMenuKeys.includes(key) ? deniedMenuKeys : [...deniedMenuKeys, key];
    const next = menuItems.find((item) => !keys.includes(menuKeyOf(item)));
    if (deniedMenuKeys.length === 0 || !next) window.alert(FORBIDDEN_MESSAGE);
    setDeniedMenus({ adminId: session.adminId, keys });
    if (!next) return true;
    setMenu(next);
    setListRequest((value) => value + 1);
    return false;
  };

  const myTrackImage = trackImageOf(session.track);
  // 사이드바 메뉴. 붙어 있는 사이드바와 접었을 때 띄우는 사이드바가 함께 쓴다.
  const renderMenuNav = (onNavigate?: () => void) => (
    <nav
      aria-label="서류 평가 메뉴"
      className="flex-1 space-y-2 overflow-y-auto px-3 py-3"
      onKeyDown={(event) => {
        // 첫 메뉴에서 Shift+Tab은 여닫기 버튼이 아니라 그 사이의 로그아웃으로 간다.
        if (event.key !== 'Tab' || !event.shiftKey) return;
        if (event.target !== event.currentTarget.querySelector('button')) return;
        event.preventDefault();
        focusLogoutAfterToggle();
      }}
    >
      {menuGroups.map((group) => (
        <div key={group.title} className="space-y-0.5">
          <p className="px-2 pt-1 pb-0.5 text-[12px] font-semibold tracking-tight text-slate-500">
            {group.title}
          </p>
          <div className="space-y-0.5 pl-3">
            {group.menus.map(({ item, label }) => (
              <button
                key={label}
                type="button"
                aria-current={isActive(item) ? 'page' : undefined}
                onClick={() => {
                  onNavigate?.();
                  moveTo(item);
                }}
                // 현재 메뉴는 배경과 함께 왼쪽 표시선을 둔다(V-12). aria-current로 화면 읽기 프로그램에도 알린다.
                className={`relative flex w-full cursor-pointer items-center rounded-lg px-2.5 py-2 text-left text-[14px] transition-all focus-visible:bg-slate-100/70 focus-visible:ring-1 focus-visible:ring-slate-400 ${
                  isActive(item)
                    ? 'bg-slate-100 font-semibold text-slate-900 before:absolute before:top-1.5 before:bottom-1.5 before:left-0 before:w-[3px] before:rounded-full before:bg-slate-700'
                    : 'font-medium text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
                }`}
              >
                <span className="truncate">{label}</span>
              </button>
            ))}
          </div>
        </div>
      ))}
    </nav>
  );

  // 바깥 배경(bg-[#f8fafc])·사이드바 폭(w-60)·머리 높이(h-14)·본문 여백(px-8 py-7)은 로그인 확인 중 화면(위 `session === undefined` 분기)과
  // 크기·여백을 맞춘 값이다. 바꾸면 그쪽도 함께 바꾼다(#66).
  return (
    <div className="flex h-full bg-[#f8fafc]">
      {/* 사이드바는 접어도 그려 두고 폭만 0으로 줄인다. 폭이 부드럽게 바뀌어 본문(표 등)도 함께 천천히 늘고 준다.
          접혀 있을 때는 inert로 키보드 이동·화면 읽기에서 뺀다. */}
      <aside
        ref={sidebarRef}
        inert={!isSidebarOpen}
        aria-hidden={!isSidebarOpen}
        className={`h-full shrink-0 overflow-hidden bg-white shadow-[0_0_15px_rgba(0,0,0,0.02)] transition-[width] duration-200 ease-out select-none motion-reduce:transition-none ${
          isSidebarOpen ? 'w-60 border-r border-slate-200/40' : 'w-0'
        }`}
      >
        {/* 폭이 줄 때 안의 내용도 왼쪽으로 밀려 나가며 흐려진다. 잘려 나가지 않고 미끄러져 닫히는 것처럼 보인다. */}
        <div
          className={`flex h-full w-60 flex-col transition-[translate,opacity] duration-200 ease-out motion-reduce:transition-none ${
            isSidebarOpen ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0'
          }`}
        >
          <div className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-100 px-4">
            {/* 로고와 이름. 누르면 접힌다(Ctrl/Cmd+\ 와 같다). */}
            <button
              ref={closeSidebarButtonRef}
              type="button"
              onClick={toggleSidebar}
              onKeyDown={handleToggleKeyDown}
              aria-label="사이드바 접기"
              // 사이드바의 Tab 위치는 연한 배경과 1px 선(ring)으로 보인다. 전역 규칙이 outline을 지워 ring을 쓴다.
              className="group flex cursor-pointer rounded-md focus-visible:bg-slate-100/70 focus-visible:ring-1 focus-visible:ring-slate-400"
            >
              <span className="flex items-center gap-2">
                <BrandLogo />
                <BrandText />
              </span>
            </button>
          </div>
          {renderMenuNav()}
        </div>
      </aside>
      {!isSidebarOpen && (
        // ☰와 띄우는 사이드바를 본문보다 앞에 두어, 접힌 상태에서도 Tab이 ☰ → 사이드바 메뉴 → 본문 순서로 간다.
        // 키보드로 ☰에 오면 사이드바를 띄우고, 포커스가 ☰와 사이드바 밖으로 나가면 다시 넣는다.
        <div
          className="contents"
          onFocus={(event) => {
            if (isMovingToggleFocusRef.current || !event.target.matches(':focus-visible')) return;
            if (peekTimerRef.current) clearTimeout(peekTimerRef.current);
            setIsPeeking(true);
          }}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setIsPeeking(false);
          }}
        >
          {/* 접혔을 때의 ☰. 머리 왼쪽(사이드바 로고 자리)에 고정해 그린다. 마우스를 올리면 사이드바가 떠서 나오고, 누르면 다시 고정된다. */}
          <div
            className="fixed top-3.5 left-4 z-50"
            onMouseEnter={showPeek}
            onMouseLeave={hidePeek}
          >
            <button
              ref={openSidebarButtonRef}
              type="button"
              onClick={toggleSidebar}
              onKeyDown={handleToggleKeyDown}
              aria-label="사이드바 열기"
              className="flex cursor-pointer rounded-md p-1 text-slate-600 hover:bg-slate-100 hover:text-slate-900 focus-visible:bg-slate-100/70"
            >
              <Menu size={20} aria-hidden="true" />
            </button>
          </div>
          {/* 왼쪽 가장자리 좁은 띠. 마우스를 대면 사이드바가 떠서 나온다. */}
          <div
            aria-hidden="true"
            className="fixed top-14 bottom-0 left-0 z-30 w-3"
            onMouseEnter={showPeek}
            onMouseLeave={hidePeek}
          />
          {/* 접었을 때 띄우는 사이드바. 본문을 밀지 않고 위에 겹쳐 미끄러져 나오고, 마우스가 벗어나면 다시 들어간다. */}
          <div
            ref={peekSidebarRef}
            inert={!isPeeking}
            aria-hidden={!isPeeking}
            onMouseEnter={showPeek}
            onMouseLeave={hidePeek}
            className={`fixed top-16 bottom-4 left-2 z-40 flex w-60 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-[0_12px_32px_-12px_rgba(15,23,42,0.25)] transition-[translate,opacity] duration-200 ease-out select-none motion-reduce:transition-none ${
              isPeeking ? 'translate-x-0 opacity-100' : '-translate-x-[calc(100%+16px)] opacity-0'
            }`}
          >
            {renderMenuNav(() => setIsPeeking(false))}
          </div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <main className="flex-1 overflow-y-auto px-8 py-7 [scrollbar-gutter:stable]">
          {!hasEvaluationAccess(session) ? (
            // 서류 평가 권한이 없는 계정(MASTER)은 403이 날 요청을 보내지 않고 목록 403과 같은 문구만 보인다.
            <p role="alert" className="text-sm text-slate-700">
              {FORBIDDEN_MESSAGE}
            </p>
          ) : hasUnknownTrack ? (
            // 부문을 모르는 계정은 메뉴가 비어 빈 화면이 되므로 이유를 본문에 알린다(V-08). 알려진 부문·ALL은 그대로다.
            <p role="alert" className="text-sm text-slate-700">
              {UNKNOWN_TRACK_MESSAGE}
            </p>
          ) : recruitmentError ? (
            <p role="alert" className="text-sm text-red-600">
              {recruitmentError}
            </p>
          ) : recruitments === null ? (
            // 다음 단계(지원자 목록)와 같은 제목 줄과 로딩 표시를 써서, 스피너가 끊기거나 제목 높이만큼 내려가지 않게 한다.
            <div className="evaluation-page evaluation-scale space-y-6">
              <EvaluationHeading
                mainTab={menu.tab}
                track={menu.tab === 'my' ? menu.track : (tracks[0] ?? 'ANALYSIS')}
              />
              <ListLoading
                error={null}
                isLoading
                onRetry={() => {}}
                frame={listFrameOf(menu.tab, ownSummaryTrack)}
              />
            </div>
          ) : recruitmentId === null ? (
            <p className="text-sm text-slate-500">등록된 모집 공고가 없습니다.</p>
          ) : (
            <EvaluationManagePage
              // 공고를 바꾸면 화면 상태(선택한 지원자, 입력 중인 평가)를 버리고 새로 그린다.
              key={recruitmentId}
              recruitmentId={recruitmentId}
              account={session}
              initialTab={menu.tab}
              track={menu.tab === 'my' ? menu.track : (tracks[0] ?? 'ANALYSIS')}
              onOpenTrack={(track) => {
                setMenu({ tab: 'my', track });
              }}
              listRequest={listRequest}
              onForbidden={handleForbidden}
            />
          )}
        </main>
        {/* 머리는 화면 맨 위에 그리지만(order-first) 코드는 본문 뒤에 둔다. 사이드바 메뉴 다음 Tab이 바로 본문(필터·검색·표)으로
            가게 하려는 것이다. 로그아웃은 여닫기 버튼(로고·☰) 다음 Tab으로도 온다(handleToggleKeyDown). */}
        <header
          // 접혔을 때 왼쪽 여백을 사이드바 머리(px-4)와 같게 두어 ☰가 사이드바 로고와 같은 자리에 온다.
          className={`order-first flex h-14 shrink-0 items-center justify-between gap-4 border-b border-slate-200/80 bg-white pr-6 ${isSidebarOpen ? 'pl-6' : 'pl-4'}`}
        >
          {/* 왼쪽은 비워 둔다. 사이드바가 열려 있으면 로고·이름이 사이드바 맨 위에 있고, 접혀 있으면 ☰를 이 자리에 고정해 그린다(위). */}
          <div className="flex min-w-0 items-center gap-2.5" />
          <div className="flex shrink-0 items-center gap-1.5">
            {/* 이름 앞에 본인 부문 캐릭터를 둔다. 부문이 없으면(전부문) 사람 아이콘. */}
            <span
              className="flex items-center gap-2 text-[18px] font-bold text-slate-900"
              title={session.teamName}
            >
              {myTrackImage ? (
                <img
                  src={myTrackImage}
                  alt=""
                  width={26}
                  height={26}
                  className="size-[26px] rounded-full border border-slate-100/80 bg-white object-contain p-[2px] shadow-2xs"
                />
              ) : (
                <User size={18} className="text-slate-700" aria-hidden="true" />
              )}
              {session.name}
            </span>
            <button
              ref={logoutButtonRef}
              type="button"
              onClick={handleLogout}
              onKeyDown={handleLogoutKeyDown}
              onBlur={() => {
                isLogoutAfterToggleRef.current = false;
              }}
              // 사이드바 메뉴처럼 Tab 위치를 연한 배경과 1px 선(ring)으로 보인다. 전역 규칙이 outline을 지워 ring을 쓴다.
              className="cursor-pointer rounded-sm px-1 text-[13px] text-slate-600 transition-colors hover:text-slate-900 focus-visible:bg-slate-100/70 focus-visible:ring-1 focus-visible:ring-slate-400"
            >
              로그아웃
            </button>
          </div>
        </header>
      </div>
    </div>
  );
}
