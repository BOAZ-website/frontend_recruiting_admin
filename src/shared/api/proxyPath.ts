/** 개발 서버가 운영 API로 넘겨 주는 경로. vite.config.ts와 화면(개발용 띠)이 같은 값을 쓴다. */
export const PROXY_PATH = '/api-proxy';

/**
 * VITE_API_BASE_URL이 개발 서버 프록시를 가리키는지 확인한다.
 * client.ts의 apiBaseUrl()처럼 끝의 /를 지우고 비교하며, /api-proxy/v1 같은 하위 경로도 같은 프록시로 본다.
 * 이 파일은 vite.config.ts에서도 불러오므로 다른 모듈에 의존하지 않는다.
 */
export function isProxyApiBaseUrl(value: string | undefined): boolean {
  const base = value?.replace(/\/+$/, '');
  return base !== undefined && (base === PROXY_PATH || base.startsWith(`${PROXY_PATH}/`));
}
