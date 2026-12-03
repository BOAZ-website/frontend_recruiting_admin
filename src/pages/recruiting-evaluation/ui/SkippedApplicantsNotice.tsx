// 안내에 적는 id 수. 많이 빠졌을 때 화면이 안내로 가득 차지 않게 앞 20개만 적는다.
const MAX_LISTED_IDS = 20;

interface SkippedApplicantsNoticeProps {
  ids: readonly number[];
  /** list는 목록 화면, detail은 평가 상세 화면이다. 상세에서는 id 없이 한 줄로 알린다. */
  variant: 'list' | 'detail';
}

/** 값이 이상해 뺀 지원서가 있다는 안내. 목록 화면과 평가 상세 화면이 같이 쓴다. */
export function SkippedApplicantsNotice({ ids, variant }: SkippedApplicantsNoticeProps) {
  if (ids.length === 0) return null;
  const rest = ids.length - MAX_LISTED_IDS;
  const boxClassName =
    'rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900';
  // 상세에서는 id를 나열하지 않고 한 줄로만 알려 저장 버튼을 밀어내지 않는다. 전체 id는 목록 화면에 있다.
  if (variant === 'detail') {
    return (
      <p role="alert" data-keep-color className={boxClassName}>
        목록에 없는 지원서 {ids.length}건은 이동 대상에서 뺐습니다. id는 지원자 목록에서 확인하세요.
        해결 전에는 서류 평가를 마감하지 마세요.
      </p>
    );
  }
  return (
    // 값이 이상한 지원서는 목록에서 빼고 그린다. 평가에서 조용히 빠진 채 마감되지 않게 id를 적어 알린다.
    <p role="alert" data-keep-color className={boxClassName}>
      지원서 {ids.length}건(id {ids.slice(0, MAX_LISTED_IDS).join(', ')}
      {rest > 0 ? ` 외 ${rest}건, 앞 ${MAX_LISTED_IDS}건만 표시` : ''})은 정보를 확인할 수 없어{' '}
      목록에서 뺐습니다. 서비스운영팀에 알려 주시고, 해결 전에는 서류 평가를 마감하지 마세요.
    </p>
  );
}
