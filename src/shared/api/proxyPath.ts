/** 개발 서버가 운영 API로 넘겨 주는 경로. vite.config.ts와 화면(개발용 띠)이 같은 값을 쓴다. */
export const PROXY_PATH = '/api-proxy';

/**
 * VITE_API_BASE_URL이 개발 서버 프록시를 가리키는지 확인한다.
 * 브라우저가 실제로 요청할 경로로 풀어서 비교한다. 앞뒤 공백, ./api-proxy 같은 상대 경로,
 * http://localhost:5173/api-proxy 같은 같은 서버 주소도 요청은 프록시로 가므로 프록시로 본다.
 * 끝의 /는 지우고 비교하며, /api-proxy/v1 같은 하위 경로도 같은 프록시로 본다.
 * 이 파일은 vite.config.ts에서도 불러오므로 다른 모듈에 의존하지 않는다.
 */
export function isProxyApiBaseUrl(value: string | undefined): boolean {
  const trimmed = value?.trim();
  if (!trimmed) return false;
  let pathname: string;
  try {
    pathname = new URL(trimmed, 'http://localhost').pathname;
  } catch {
    return false; // URL로 풀 수 없는 값은 요청도 실패하므로 프록시로 보지 않는다
  }
  const path = pathname.replace(/\/+$/, '');
  return path === PROXY_PATH || path.startsWith(`${PROXY_PATH}/`);
}
