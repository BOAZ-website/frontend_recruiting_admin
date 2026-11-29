import path from 'path';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const PROXY_PATH = '/api-proxy';
const REFRESH_COOKIE = 'admin_refresh_token';

// 개발 서버에서만 운영 API를 같은 출처(/api-proxy)로 넘긴다. 운영 CORS·SameSite=Strict 쿠키를 피하기 위함이다.
// preview는 server.proxy를 물려받으므로 dev 서버(serve, preview 아님)일 때만 켠다.
export default defineConfig(({ command, mode, isPreview }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = env.DEV_PROXY_TARGET;
  const isDevServer = command === 'serve' && !isPreview;
  // 화면은 /api-proxy를 부르는데 프록시가 꺼져 있으면 /api-proxy/...에 index.html이 돌아와 원인을 찾기 어렵다.
  // client.ts의 apiBaseUrl()처럼 끝의 /를 지우고 비교한다(/api-proxy/도 같은 주소로 부른다).
  const apiBaseUrl = env.VITE_API_BASE_URL?.replace(/\/+$/, '');
  if (isDevServer && apiBaseUrl === PROXY_PATH && !proxyTarget) {
    console.warn(
      `[vite] VITE_API_BASE_URL=${PROXY_PATH}인데 DEV_PROXY_TARGET이 없어 프록시를 켜지 않았습니다. .env.development.local을 확인하고 개발 서버를 다시 시작하세요.`,
    );
  }
  return {
    plugins: [react(), tailwindcss()],
    server:
      isDevServer && proxyTarget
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
                rewrite: (requestPath) => requestPath.slice(PROXY_PATH.length),
                // 쿠키는 포트로 나뉘지 않는다. Domain을 지워 localhost에 저장하되, Path를 /api-proxy로 좁혀
                // 같은 컴퓨터의 다른 localhost 서버에는 운영 재발급 토큰이 가지 않게 한다.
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
