/**
 * `animate-spin`(1초에 한 바퀴) 스피너를 ref로 넘기면 회전 위치를 시계에 맞춘다.
 * 첫 화면 로딩은 단계마다 다른 컴포넌트가 스피너를 새로 그리는데, 위치를 맞춰 두면 회전이 처음부터 다시 시작하지 않고 이어져 보인다(#66).
 */
export const syncSpin = (element: SVGSVGElement | null) =>
  element?.style.setProperty('animation-delay', `-${Date.now() % 1000}ms`);
