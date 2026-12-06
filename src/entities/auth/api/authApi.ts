/**
 * 로그인·로그아웃·로그인 상태 되살리기. 비밀번호는 요청에만 쓰고 브라우저에 저장하지 않는다.
 * Access Token은 메모리(client.ts)에만 두고, 새로고침하면 Refresh Token 쿠키로 다시 받는다.
 */
import {
  adminIdOfToken,
  api,
  ApiError,
  getAccessToken,
  refreshAccessToken,
  setAccessToken,
} from '@/shared/api/client';

import type { AuthSession, LoginRequest } from '../model/types';

interface AdminAccountResponse {
  id: unknown;
  username: unknown;
  role: unknown;
  name: unknown;
  track: unknown;
  team_name: unknown;
}

/** 계정 응답이 이 화면이 아는 모양이 아닐 때(모르는 역할 등). 로그인·세션 복원이 '계정 정보를 확인할 수 없습니다.'로 알린다. */
export const INVALID_ACCOUNT_MESSAGE = '계정 정보를 확인할 수 없습니다.';

/**
 * 이 화면이 지원하는 역할. 배포된 백엔드 main은 SUPER·TEAM, dev는 MASTER(서비스운영팀장)를 더한다.
 * HOST 등 그 밖의 역할은 권한을 추측해 넓히지 않고 잘못된 계정으로 본다(의도: 서류 평가 권한이 정해지지 않은 역할이라
 * 로그인 직후 서버 로그인도 끊는다. 지원 역할은 백엔드 계약 확인 필요).
 */
const SUPPORTED_ROLES: readonly AuthSession['role'][] = ['SUPER', 'MASTER', 'TEAM'];
const KNOWN_TRACKS: readonly string[] = ['ANALYSIS', 'VISUALIZATION', 'ENGINEERING', 'ALL'];

/**
 * 계정 응답을 검사해 세션으로 바꾼다. 역할·아이디·팀이 맞지 않으면 ApiError(INVALID_ACCOUNT)를 던진다.
 * 이름이 비었으면 아이디(username)로 대신 보인다. 부문은 모르면 null.
 */
export function sessionOf(account: AdminAccountResponse | null | undefined): AuthSession {
  // 본문이 비면 client가 undefined를 돌려준다. 필드를 읽기 전에 걸러 TypeError 대신 계정 오류로 알린다.
  if (typeof account !== 'object' || account === null) {
    throw new ApiError(0, 'INVALID_ACCOUNT', INVALID_ACCOUNT_MESSAGE);
  }
  const role = SUPPORTED_ROLES.find((item) => item === account.role);
  if (
    !role ||
    typeof account.id !== 'number' ||
    typeof account.username !== 'string' ||
    typeof account.team_name !== 'string'
  ) {
    throw new ApiError(0, 'INVALID_ACCOUNT', INVALID_ACCOUNT_MESSAGE);
  }
  return {
    adminId: account.id,
    username: account.username,
    // 이름이 없는 계정이 있어도 로그인은 막지 않는다(운영 계정 값은 서비스운영팀 확인 중).
    name: typeof account.name === 'string' && account.name.trim() ? account.name : account.username,
    role,
    teamName: account.team_name,
    // 부문이 비었거나 모르는 값이면 null이다. 화면이 '부문 정보를 확인할 수 없습니다' 안내를 보인다(V-08).
    track:
      typeof account.track === 'string' && KNOWN_TRACKS.includes(account.track)
        ? (account.track as AuthSession['track'])
        : null,
  };
}

/** Access Token(JWT)의 subject(계정 id)를 읽는다. 서명 검사는 서버가 한다. */
function adminIdOf(token: string): number {
  const id = adminIdOfToken(token);
  if (id === null) throw new Error('로그인 정보를 읽지 못했습니다. 다시 로그인해 주세요.');
  return id;
}

/** 지금 토큰의 계정 정보를 읽는다. 본인 계정 조회는 TEAM 계정도 할 수 있다. */
async function fetchSession(): Promise<AuthSession> {
  const token = getAccessToken();
  if (!token) throw new Error('로그인이 필요합니다.');
  const account = await api.get<AdminAccountResponse>(`/api/v1/admin/accounts/${adminIdOf(token)}`);
  return sessionOf(account);
}

/** 아이디·비밀번호로 로그인한다. 틀리면 서버 문구를 담은 ApiError를 던진다. */
export async function login(request: LoginRequest): Promise<AuthSession> {
  const { access_token } = await api.post<{ access_token: string }>(
    '/api/v1/auth/admin/login',
    request,
  );
  setAccessToken(access_token);
  // 새로 로그인했으므로 앞서 실패한 로그아웃 표시는 더 이상 뜻이 없다.
  clearLogoutPending();
  try {
    return await fetchSession();
  } catch (error) {
    // 로그인 직후 계정 확인이 어떤 이유로든(계정 오류·403·5xx·연결 끊김) 실패하면 서버 로그인(쿠키)도 끊는다.
    // 화면은 로그인 전으로 돌아가는데 쿠키만 남으면 새로고침 때 다른 화면이 뜬다. 로그아웃이 실패해도 원래 오류를 보인다.
    await logout().catch(() => {});
    setAccessToken(null);
    throw error;
  }
}

/**
 * 새로고침 뒤 로그인 상태를 되살린 결과. signedOut은 쿠키가 없거나 서버가 거절한 것(로그인 화면),
 * failed는 연결 끊김·시간 초과·서버 오류처럼 로그인 여부를 확인하지 못한 것(다시 시도 안내)이다.
 * invalidAccount의 adminId는 토큰을 비우기 전에 읽은 계정 id다(모르면 null). 뒤이은 logout에 넘긴다.
 */
export type RestoreResult =
  | { status: 'ok'; session: AuthSession }
  | { status: 'signedOut' }
  | { status: 'failed' }
  | { status: 'invalidAccount'; adminId: number | null };

/** 일시 장애로 보는 실패. 서버가 거절한 4xx와 달리 다시 시도하면 될 수 있다. */
const isTemporaryFailure = (error: unknown) =>
  error instanceof ApiError &&
  (error.status === 0 || error.status === 408 || error.status === 429 || error.status >= 500);

// 로그아웃 요청이 실패했을 때 남기는 표시. 다음 시작 때 서버 로그인(쿠키)을 다시 끊는다. 탭을 닫아도 남도록 localStorage에 둔다.
// 값은 로그아웃하던 계정 id다(읽지 못하면 UNKNOWN_OWNER). 다른 탭에서 새로 로그인한 다른 계정의 세션을 끊지 않으려고 비교한다.
const LOGOUT_PENDING_KEY = 'boaz_recruit_logout_pending';
const UNKNOWN_OWNER = 'unknown';

function markLogoutPending(owner: number | null) {
  try {
    localStorage.setItem(LOGOUT_PENDING_KEY, owner === null ? UNKNOWN_OWNER : String(owner));
  } catch {
    // 저장소를 쓸 수 없으면 표시를 남기지 못할 뿐이다.
  }
}

function clearLogoutPending() {
  try {
    localStorage.removeItem(LOGOUT_PENDING_KEY);
  } catch {
    // 저장소를 쓸 수 없으면 지울 표시도 없다.
  }
}

/** 표시가 없으면 null, 있으면 표시에 적힌 계정 id(모르면 NaN). */
function logoutPendingOwner(): number | null {
  try {
    const value = localStorage.getItem(LOGOUT_PENDING_KEY);
    return value === null ? null : Number(value);
  } catch {
    return null;
  }
}

/** 새로고침 뒤 Refresh Token 쿠키로 로그인 상태를 되살린다. 일시 장애는 로그아웃과 구분한다. */
export async function restoreSession(): Promise<RestoreResult> {
  const refreshed = await refreshAccessToken();
  if (refreshed === 'failed') return { status: 'failed' };
  if (refreshed === 'rejected') {
    // 쿠키가 이미 끝났으므로 로그아웃된 것이다. 남은 표시도 지운다.
    clearLogoutPending();
    return { status: 'signedOut' };
  }
  // 지난 로그아웃이 서버에 닿지 않았으면 되살리지 않고 로그아웃을 다시 시도한다.
  // 다시 실패해도 로그인 화면으로 보내고(토큰은 비운다) 표시는 남긴다. 새로 로그인하면 login()이 지운다.
  const pendingOwner = logoutPendingOwner();
  if (pendingOwner !== null) {
    const token = getAccessToken();
    const adminId = token ? adminIdOfToken(token) : null;
    if (Number.isInteger(pendingOwner) && adminId !== null && adminId !== pendingOwner) {
      // 표시를 남긴 계정이 아니라 다른 탭에서 새로 로그인한 계정이므로 끊지 않고 평소대로 되살린다.
      clearLogoutPending();
    } else {
      try {
        await logout();
      } catch {
        setAccessToken(null);
      }
      return { status: 'signedOut' };
    }
  }
  try {
    return { status: 'ok', session: await fetchSession() };
  } catch (error) {
    // 토큰을 비우면 계정 id를 다시 읽을 수 없으므로 먼저 읽어 둔다(#64).
    const adminId = currentAdminId();
    setAccessToken(null);
    if (error instanceof ApiError && error.code === 'INVALID_ACCOUNT')
      return { status: 'invalidAccount', adminId };
    // 일시 장애(연결 끊김·시간 초과·서버 오류)만 다시 시도할지 묻는 확인 창을 띄운다(App). 서버가 거절한 4xx와 코드 오류 등 그 밖의 오류는
    // 로그아웃으로 본다. 응답 본문을 읽다 연결이 끊긴 경우는 client가 NETWORK_ERROR로 바꿔 던지므로 TypeError는 코드 오류다.
    return isTemporaryFailure(error) ? { status: 'failed' } : { status: 'signedOut' };
  }
}

/**
 * 로그아웃한다. 서버가 Refresh Token과 쿠키를 지워야 끝난 것이므로, 서버 요청이 실패하면 오류를 던지고 토큰도 그대로 둔다.
 * (쿠키는 HttpOnly라 브라우저 코드로 지울 수 없다. 실패한 채 화면만 바꾸면 새로고침 때 다시 로그인된다.)
 * 실패하면 표시를 남겨 다음 시작 때(restoreSession) 로그아웃을 다시 시도한다.
 *
 * previousAdminId: 토큰을 이미 비운 뒤 부를 때 로그아웃하던 계정 id(restoreSession의 invalidAccount 결과).
 * 생략하거나 null이면 지금 토큰의 계정 id를 쓴다. 토큰도 없으면 계정을 모르는 것이라 재발급된 계정과 비교하지 않는다.
 */
export async function logout(options?: { previousAdminId?: number | null }): Promise<void> {
  const owner = options?.previousAdminId ?? currentAdminId();
  try {
    await postLogout(owner);
  } catch (error) {
    // 계정을 몰랐어도 401 재발급으로 토큰을 받았으면 그 계정이 끊으려던 계정이다.
    markLogoutPending(owner ?? currentAdminId());
    throw error;
  }
  clearLogoutPending();
  setAccessToken(null);
}

/**
 * 서버 로그아웃 요청. 서버는 Access Token이 만료되면 로그아웃을 처리하지 않고 401을 주므로(Refresh Token이 남음),
 * 401이면 쿠키로 재발급한 뒤 한 번 더 보낸다. client.ts의 공통 401 처리는 재발급 거절 때 '로그인 만료' 안내를 띄우므로
 * 로그아웃은 그쪽을 타지 않고(NO_RETRY_PATHS) 여기서 처리한다.
 */
async function postLogout(previousAdminId: number | null): Promise<void> {
  try {
    await api.post('/api/v1/auth/admin/logout');
    return;
  } catch (error) {
    if (!(error instanceof ApiError && error.status === 401)) throw error;
    const refreshed = await refreshAccessToken();
    // Refresh Token 쿠키도 끝났으면 서버 쪽은 이미 로그아웃된 상태다.
    if (refreshed === 'rejected') return;
    // 연결 끊김·서버 오류는 확인하지 못한 것이므로 실패로 남겨 다음 시작 때 다시 시도한다.
    if (refreshed === 'failed') throw error;
    // 쿠키는 브라우저 전체에 하나라, 다른 탭에서 다른 계정으로 로그인했으면 그 계정 쿠키다. 이 탭 계정 쿠키는 이미
    // 바뀌어 없으므로 그 계정을 끊지 않고 이 탭만 로그아웃한다.
    const refreshedAdminId = currentAdminId();
    if (previousAdminId !== null && refreshedAdminId !== previousAdminId) return;
  }
  await api.post('/api/v1/auth/admin/logout');
}

function currentAdminId(): number | null {
  const token = getAccessToken();
  return token ? adminIdOfToken(token) : null;
}
