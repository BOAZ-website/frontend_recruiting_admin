/**
 * 개발 서버가 운영 API로 연결된 상태임을 알리는 얇은 띠. main.tsx가 개발 서버에서 프록시 주소일 때만 그린다.
 * 화면을 덮지 않고 레이아웃을 밀어내며, 배경·글자색 대비는 4.5:1 이상(amber-300 / amber-950)이다.
 */
export function ProxyBanner() {
  return (
    <div className="flex min-h-7 shrink-0 flex-wrap items-center justify-center gap-x-2 bg-amber-300 px-4 py-1 text-center text-xs font-semibold text-amber-950">
      <span>운영 데이터에 연결됨</span>
      <span className="font-normal">평가 저장·최종 판정은 누르지 않습니다</span>
    </div>
  );
}
