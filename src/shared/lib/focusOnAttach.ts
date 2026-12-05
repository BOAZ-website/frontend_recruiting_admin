/** ref로 넘기면 요소가 화면에 붙을 때 한 번 포커스를 준다(autoFocus는 입력 요소에서만 동작한다). */
export const focusOnAttach = (element: HTMLElement | null) => element?.focus();
