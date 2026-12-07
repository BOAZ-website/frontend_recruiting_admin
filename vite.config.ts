import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv, type Plugin } from 'vite';

import { PROXY_PATH, isProxyApiBaseUrl } from './src/shared/api/proxyPath.ts';

const REFRESH_COOKIE = 'admin_refresh_token';
// 프록시를 켜도 되는 개발 서버 주소. 지정하지 않으면(undefined) Vite가 localhost에만 연다.
const LOOPBACK_HOSTS: readonly (string | boolean | undefined)[] = [
  undefined,
  'localhost',
  '127.0.0.1',
  '::1',
];

/**
 * 프록시가 켜진 개발 서버가 같은 네트워크에 열리면(--host) 다른 기기가 운영 API에 닿는다. 그럴 때는 서버를 시작하지 않는다.
 * --host 플래그는 config 함수에서 보이지 않아, 서버 설정이 정해진 뒤(configureServer)에 확인한다.
 */
const loopbackOnlyProxy = (): Plugin => ({
  name: 'boaz:loopback-only-proxy',
  configureServer(server) {
    const { host } = server.config.server;
    if (!LOOPBACK_HOSTS.includes(host)) {
      throw new Error(
        `[vite] 운영 API 프록시(${PROXY_PATH})가 켜진 개발 서버는 localhost에서만 띄웁니다(지금 host: ${String(host)}). --host 없이 다시 시작하세요.`,
      );
    }
  },
});

// 개발 서버에서만 운영 API를 같은 출처(/api-proxy)로 넘긴다. 운영 CORS·SameSite=Strict 쿠키를 피하기 위함이다.
// preview는 server.proxy를 물려받으므로 dev 서버(serve, preview 아님)일 때만 켠다.
export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = env.DEV_PROXY_TARGET;
  const isDevServer = command === 'serve' && !isPreview;
  // 화면은 /api-proxy(또는 /api-proxy/v1 같은 하위 경로)를 부르는데 프록시가 꺼져 있으면 index.html이 돌아와 원인을 찾기 어렵다.
  const apiBaseUrl = env.VITE_API_BASE_URL;
  const isProxyBase = isProxyApiBaseUrl(apiBaseUrl);
  // 이 값은 개발 서버에만 통한다. 이 값으로 빌드하면 배포 화면의 로그인·API가 모두 깨지므로 빌드를 멈춘다.
  if (command === 'build' && isProxyBase) {
    throw new Error(
      `[vite] VITE_API_BASE_URL=${apiBaseUrl}로는 빌드하지 않습니다. 개발용 값이 읽혔는지(--mode development, .env 파일) 확인하세요.`,
    );
  }
  if (isDevServer && isProxyBase && !proxyTarget) {
    console.warn(
      `[vite] VITE_API_BASE_URL=${apiBaseUrl}인데 DEV_PROXY_TARGET이 없어 프록시를 켜지 않았습니다. .env.development.local을 확인하고 개발 서버를 다시 시작하세요.`,
    );
  }
  const isProxyOn = isDevServer && Boolean(proxyTarget);
  return {
    plugins: [react(), tailwindcss(), ...(isProxyOn ? [loopbackOnlyProxy()] : [])],
    // 화면의 "운영 데이터에 연결됨" 띠가 실제로 프록시가 켜졌을 때만 뜨게 알려 주는 내부 상수다(.env에 쓰는 값이 아님).
    // 빌드·preview에서는 항상 false다.
    define: { __BOAZ_DEV_PROXY_ON__: JSON.stringify(isProxyOn) },
    server: isProxyOn
      ? {
          proxy: {
            // /api-proxyfoo 같은 경로는 걸리지 않게 경로 끝까지 맞춘다.
            [`^${PROXY_PATH}(/|$)`]: {
              target: proxyTarget,
              changeOrigin: true,
              // localhost의 다른 포트도 같은 사이트라 SameSite=Strict 쿠키가 붙는다. 이 앱 화면에서 보낸 요청만 넘긴다
              // (false면 Vite가 404로 끝낸다). Sec-Fetch-Site가 없는 요청(curl 등)은 브라우저 쿠키가 없어 그대로 둔다.
              bypass: (req) => {
                const site = req.headers['sec-fetch-site'];
                return site === undefined || site === 'same-origin' ? undefined : false;
              },
              // 정확히 /api-proxy로 온 요청은 빈 경로가 되지 않게 /로 넘긴다.
              rewrite: (requestPath) => requestPath.slice(PROXY_PATH.length) || '/',
              // 쿠키는 포트로 나뉘지 않는다. Domain을 지워 localhost에 저장하되, Path를 /api-proxy로 좁혀
              // 같은 컴퓨터의 다른 localhost 서버에는 운영 재발급 토큰이 가지 않게 한다.
              // cookiePathRewrite는 응답 쿠키에 Path 속성이 있을 때만 바뀐다(지금 운영 쿠키는 Path=/). 운영이 Path를 빼면 다시 확인한다.
              cookieDomainRewrite: '',
              cookiePathRewrite: PROXY_PATH,
              configure: (proxy) => {
                proxy.on('proxyReq', (proxyReq) => {
                  // 브라우저가 붙인 Origin(localhost)을 넘기면 운영 CORS가 403으로 거절한다.
                  proxyReq.removeHeader('origin');
                  // 다른 localhost 앱의 쿠키가 운영 서버로 가지 않게 재발급 쿠키만 넘긴다.
                  const cookie = String(proxyReq.getHeader('cookie') ?? '')
                    .split(';')
                    .map((part) => part.trim())
                    .filter((part) => part.startsWith(`${REFRESH_COOKIE}=`))
                    .join('; ');
                  if (cookie) proxyReq.setHeader('cookie', cookie);
                  else proxyReq.removeHeader('cookie');
                });
              },
            },
          },
        }
      : undefined,
    resolve: {
      alias: {
        '@': path.resolve(__dirname, './src'),
        '@/app': path.resolve(__dirname, './src/app'),
        '@/pages': path.resolve(__dirname, './src/pages'),
        '@/widgets': path.resolve(__dirname, './src/widgets'),
        '@/entities': path.resolve(__dirname, './src/entities'),
        '@/features': path.resolve(__dirname, './src/features'),
        '@/shared': path.resolve(__dirname, './src/shared'),
      },
    },
  };
});
