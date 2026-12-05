import { TRACK_IMAGE_BY_CODE } from '@/entities/user/model/trackImage';

import { type EvaluationTab, TRACK_LABELS, type TrackType } from '../model/types';

/** 제목은 상단 메뉴 이름과 같다. */
const MAIN_TAB_TITLES: Record<EvaluationTab, string> = {
  applicants: '전체 지원 현황',
  my: '서류 평가',
};

/**
 * 서류 평가 화면 맨 위 제목 줄. 평가 화면과, 그 화면을 그리기 전 모집 공고를 읽는 동안의 로딩 화면(App)이 함께 쓴다.
 * 두 화면이 같은 제목 줄을 써야 로딩 표시가 다음 단계에서 아래로 밀리지 않는다. `.evaluation-scale` 안에 둔다.
 */
export function EvaluationHeading({
  mainTab,
  track,
}: {
  mainTab: EvaluationTab;
  track: TrackType;
}) {
  return (
    // 화면 전환은 상단 메뉴가 맡는다.
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200/80">
      <h1 className="flex items-center gap-2 text-xl font-bold tracking-tight text-slate-900">
        {/* 서류 평가는 제목 앞에 부문 캐릭터를 둔다. 전체 지원 현황은 그림 없이 제목만 둔다. */}
        {mainTab === 'my' && (
          <img
            src={TRACK_IMAGE_BY_CODE[track]}
            alt=""
            width={28}
            height={28}
            className="size-7 object-contain"
          />
        )}
        {mainTab === 'my'
          ? `${TRACK_LABELS[track]} ${MAIN_TAB_TITLES.my}`
          : MAIN_TAB_TITLES[mainTab]}
      </h1>
    </div>
  );
}
