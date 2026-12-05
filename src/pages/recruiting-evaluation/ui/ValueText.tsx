/** 값 글자. 비어 있어 '-'로 보일 때는 회색으로 둬 채워진 값과 구분하고, 화면 읽기 프로그램에는 "정보 없음"으로 읽어 준다(review-design.css). */
export function ValueText({ value }: { value: string }) {
  return value === '-' ? (
    <span className="review-empty-value">
      <span aria-hidden="true">-</span>
      <span className="sr-only">정보 없음</span>
    </span>
  ) : (
    <>{value}</>
  );
}
