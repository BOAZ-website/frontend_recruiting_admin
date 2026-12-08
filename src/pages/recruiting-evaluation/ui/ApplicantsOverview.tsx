import { type ReactNode, useState } from 'react';

import { TRACK_IMAGE_BY_CODE } from '@/entities/user/model/trackImage';
import { dateTimeTextOf } from '@/shared/lib/date';
import { centerRowOnKeyboardFocus, openRowOnKey } from '@/shared/lib/rowKeyboard';
import { useLoaded } from '@/shared/lib/useLoaded';
import { FilterDropdown, type FilterDropdownOption } from '@/shared/ui/FilterDropdown';
import { SearchInput } from '@/shared/ui/SearchInput';

import {
  APPLICANT_SORT_LABELS,
  type ApplicantListQuery,
  type ApplicantSort,
  DEFAULT_APPLICANT_QUERY,
  displayValue,
  filterApplicants,
  summarizeApplicants,
  TRACK_FILTER_OPTIONS,
  TRACK_ORDER,
} from '../model/applicantList';
import {
  type ApplicantAnswerDto,
  type ApplicantEvaluationDto,
  APPLICATION_STATUS_LABELS,
  TRACK_LABELS,
  type TrackType,
} from '../model/types';
import { ApplicantDetailModal } from './ApplicantDetailModal';
import { ListLoading } from './ListLoading';
import { ValueText } from './ValueText';

interface ApplicantsOverviewProps {
  fetchApplicants: () => Promise<ApplicantEvaluationDto[]>;
  fetchAnswers: (applicantIdKey: string) => Promise<ApplicantAnswerDto[]>;
  /** 제출 완료 지원자를 개인 평가 화면에서 연다. 평가할 수 있는 부문(visibleTracks)의 지원자에만 둔다. */
  onEvaluate: (applicantId: number) => void;
  /** 평가할 수 있는 부문(visibleTracksOf). 전 부문을 볼 수 없는 계정은 목록도 이 부문만 보여 준다. 요약 지표는 서버가 준 응답 전체를 센다. */
  visibleTracks: readonly TrackType[];
  /** 전 부문 지원서를 보는 계정(차기대표진)인지. 아니면 본인 부문의 제출 완료 지원서만 보여 준다. */
  canViewAllApplicants: boolean;
  /** 요약을 본인 부문 3칸으로 줄여 보일 부문(ownSummaryTrackOf). null이면 기존 6칸이다. 표시만 가르고 집계 범위는 같다. */
  ownSummaryTrack: TrackType | null;
  /** 목록이 403으로 거절되면 부른다. true면 옮길 곳이 없어 목록을 다시 읽는다. */
  onForbidden?: () => boolean;
}

const STATUS_FILTER_OPTIONS: readonly FilterDropdownOption<ApplicantListQuery['status']>[] = [
  { value: 'ALL', label: '전체' },
  { value: 'SUBMITTED', label: APPLICATION_STATUS_LABELS.SUBMITTED },
  { value: 'DRAFT', label: APPLICATION_STATUS_LABELS.DRAFT },
];

const SORT_OPTIONS: readonly FilterDropdownOption<ApplicantSort>[] = (
  Object.keys(APPLICANT_SORT_LABELS) as ApplicantSort[]
).map((sort) => ({ value: sort, label: APPLICANT_SORT_LABELS[sort] }));

const COLUMNS = ['이름', '부문', '학교', '전공', '학기', '졸업 예정', '제출일', '상태'];
/** 열 너비의 비율. 필터·검색으로 행이 바뀌어도 열 너비가 그대로이게 표를 table-fixed로 두고 이 비율을 쓴다. */
const COLUMN_WEIGHTS: Record<string, number> = {
  이름: 10,
  부문: 9,
  학교: 16,
  전공: 16,
  학기: 7,
  '졸업 예정': 12,
  제출일: 18,
  상태: 12,
};

/**
 * 전체 지원 현황(EVL-APP). 지원서 목록과 지원서 상세를 보여 준다.
 * 요약 지표는 서버가 이 계정에 준 응답 전체로 센다(본인 부문 계정은 본인 부문만 받는다). 목록은 전 부문 계정이면 임시저장(DRAFT)을 포함한 모든 지원서를,
 * 그 밖의 계정은 본인 부문의 지원서를 제출 완료·임시저장 모두 보여 준다. 제출 상태·부문 필터는 모든 계정에 보이고,
 * 부문 필터의 선택지는 볼 수 있는 부문만 둔다. 임시저장 지원서도 상세에서 답변을 보여 주고 평가 버튼만 두지 않는다.
 */
export function ApplicantsOverview({
  fetchApplicants,
  fetchAnswers,
  onEvaluate,
  visibleTracks,
  canViewAllApplicants,
  ownSummaryTrack,
  onForbidden,
}: ApplicantsOverviewProps) {
  const list = useLoaded('applicants', fetchApplicants);
  const [query, setQuery] = useState<ApplicantListQuery>(DEFAULT_APPLICANT_QUERY);
  const [detail, setDetail] = useState<ApplicantEvaluationDto | null>(null);

  // 서버는 계정 범위의 지원서만 돌려준다. 본인 부문 계정은 본인 부문(임시저장 포함), 차기대표진은 전 부문이다(V-15).
  const allApplicants = list.data ?? [];
  // 목록은 전 부문 계정이면 전부, 그 밖의 계정이면 본인 부문 지원서(제출 완료·임시저장)를 보여 준다.
  // 부문 조건은 서버 범위와 같지만, 서버 규칙이 바뀌어도 다른 부문이 섞이지 않게 화면에서도 거른다.
  const applicants = canViewAllApplicants
    ? allApplicants
    : allApplicants.filter(
        (applicant) => applicant.track !== null && visibleTracks.includes(applicant.track),
      );
  const rows = filterApplicants(applicants, query);
  // 부문 필터는 전 부문 계정이면 모든 부문을, 그 밖의 계정이면 '전체'와 볼 수 있는 부문만 고르게 한다.
  const trackFilterOptions = canViewAllApplicants
    ? TRACK_FILTER_OPTIONS
    : TRACK_FILTER_OPTIONS.filter(
        (option) => option.value === 'ALL' || visibleTracks.includes(option.value),
      );
  const isFirstLoad = list.isLoading && !list.data;

  const updateQuery = (patch: Partial<ApplicantListQuery>) =>
    setQuery((current) => ({ ...current, ...patch }));

  // 처음 읽는 중이면 요약·필터·표 머리를 먼저 그리고 표 자리에 로딩을 둔다(#79). 실패면 잠시 뒤 다시 읽는다.
  if (list.error || isFirstLoad) {
    return (
      <ListLoading
        error={list.error}
        isLoading={list.isLoading}
        onRetry={list.reload}
        onForbidden={onForbidden}
        frame={(indicator) => (
          <ApplicantsOverviewFrame
            ownSummaryTrack={ownSummaryTrack}
            toolbar={
              <ApplicantsToolbar
                inert
                query={query}
                trackFilterOptions={trackFilterOptions}
                onChange={updateQuery}
              />
            }
          >
            {indicator}
          </ApplicantsOverviewFrame>
        )}
      />
    );
  }

  return (
    <ApplicantsOverviewFrame
      ownSummaryTrack={ownSummaryTrack}
      applicants={allApplicants}
      toolbar={
        <ApplicantsToolbar
          query={query}
          trackFilterOptions={trackFilterOptions}
          onChange={updateQuery}
        />
      }
      overlay={
        detail && (
          <ApplicantDetailModal
            applicant={detail}
            fetchAnswers={fetchAnswers}
            onClose={() => setDetail(null)}
            onMissing={list.reload}
            // 평가할 수 있는 부문의 지원자에만 평가 버튼을 둔다.
            onEvaluate={
              detail.track !== null && visibleTracks.includes(detail.track) ? onEvaluate : undefined
            }
          />
        )
      }
      tbody={
        <tbody className="review-fade-in">
          {rows.map((applicant) => (
            <tr
              key={applicant.id}
              tabIndex={0}
              aria-label={`${displayValue(applicant.name)} 지원서 상세`}
              onClick={() => setDetail(applicant)}
              onKeyDown={openRowOnKey(() => setDetail(applicant))}
              onFocus={centerRowOnKeyboardFocus}
              className="cursor-pointer"
            >
              <td className="px-4 font-semibold truncate" title={applicant.name ?? undefined}>
                {displayValue(applicant.name)}
              </td>
              <td className="px-4">
                <ValueText value={applicant.track ? TRACK_LABELS[applicant.track] : '-'} />
              </td>
              <td className="px-4">
                <ValueText value={displayValue(applicant.university)} />
              </td>
              <td className="px-4">
                <ValueText value={displayValue(applicant.major)} />
              </td>
              <td className="px-4 text-right">
                <ValueText value={String(applicant.last_semester ?? '-')} />
              </td>
              <td className="px-4">
                <ValueText value={displayValue(applicant.graduation_date)} />
              </td>
              <td className="px-4 whitespace-nowrap">
                <ValueText
                  value={applicant.submitted_at ? dateTimeTextOf(applicant.submitted_at) : '-'}
                />
              </td>
              <td className="px-4">{APPLICATION_STATUS_LABELS[applicant.status]}</td>
            </tr>
          ))}
        </tbody>
      }
    >
      {rows.length === 0 && (
        <div role="status" className="flex flex-col items-center gap-3 p-8 text-sm">
          {applicants.length === 0 ? (
            <p>등록된 지원자가 없습니다.</p>
          ) : (
            <p>조건에 맞는 지원자가 없습니다.</p>
          )}
        </div>
      )}
    </ApplicantsOverviewFrame>
  );
}

/** 지원서를 읽는 동안 요약 숫자 자리에 두는 표시. 숫자보다 연하고(slate-300) 가늘게(extralight) 보인다. */
const PENDING_COUNT = '–';

/** 요약 칸. 지원서를 아직 읽지 않았으면(null) 숫자 자리에 PENDING_COUNT를 둔다. */
function statsOf(
  ownSummaryTrack: TrackType | null,
  applicants: readonly ApplicantEvaluationDto[] | null,
): [string, string, string?][] {
  // 요약 통계는 서버가 준 응답 전체(임시저장, 부문이 비어 있는 임시저장 포함)로 센다. 본인 부문 계정에게는 본인 부문 수다.
  const summary = applicants && summarizeApplicants(applicants);
  const text = (count: number | undefined) => (count === undefined ? PENDING_COUNT : `${count}명`);
  // 부원 등록 요약과 같은 모양. 부문 칸은 임시저장을 포함한 그 부문 지원자 전체를 센다.
  // 본인 부문 계정은 첫 칸에 부문 캐릭터를 붙인 3칸만 보인다(C-01). 숫자는 같은 응답 전체로 센다.
  return ownSummaryTrack
    ? [
        ['지원자 수', text(summary?.total), TRACK_IMAGE_BY_CODE[ownSummaryTrack]],
        ['제출 완료', text(summary?.submitted)],
        ['임시저장', text(summary?.draft)],
      ]
    : [
        ['지원자 수', text(summary?.total)],
        ['제출 완료', text(summary?.submitted)],
        ['임시저장', text(summary?.draft)],
        ...TRACK_ORDER.map((track): [string, string, string] => [
          TRACK_LABELS[track],
          text(applicants?.filter((applicant) => applicant.track === track).length),
          TRACK_IMAGE_BY_CODE[track],
        ]),
      ];
}

interface ApplicantsToolbarProps {
  query: ApplicantListQuery;
  trackFilterOptions: readonly FilterDropdownOption<ApplicantListQuery['track']>[];
  onChange: (patch: Partial<ApplicantListQuery>) => void;
  /** 읽는 동안의 틀에서는 눌러도 아무 일이 없으니 키보드·화면 읽기에서 뺀다. */
  inert?: boolean;
}

function ApplicantsToolbar({ query, trackFilterOptions, onChange, inert }: ApplicantsToolbarProps) {
  return (
    <div
      inert={inert}
      className="review-list-toolbar flex flex-wrap items-center justify-end gap-3 pb-3"
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <FilterDropdown
          ariaLabel="제출 상태 필터"
          title="전체"
          value={query.status}
          options={STATUS_FILTER_OPTIONS}
          onChange={(status) => onChange({ status })}
        />
        <FilterDropdown
          ariaLabel="부문 필터"
          title="부문"
          value={query.track}
          options={trackFilterOptions}
          onChange={(track) => onChange({ track })}
        />
        <FilterDropdown
          ariaLabel="정렬"
          title={APPLICANT_SORT_LABELS.SUBMITTED_DESC}
          value={query.sort}
          options={SORT_OPTIONS}
          onChange={(sort) => onChange({ sort })}
        />
        <div className="review-search-group">
          <SearchInput
            ariaLabel="지원자 검색"
            placeholder="이름, 이메일, 학교, 전공"
            value={query.search}
            onChange={(search) => onChange({ search })}
          />
        </div>
      </div>
    </div>
  );
}

interface ApplicantsOverviewFrameProps {
  ownSummaryTrack: TrackType | null;
  /** 로그인 확인 중처럼 계정을 아직 모를 때, 본인 부문 캐릭터 자리를 비워 둔다. */
  isTrackHidden?: boolean;
  /** 요약을 셀 지원서. 없으면 아직 읽는 중이라 숫자 자리에 '–'를 둔다. */
  applicants?: readonly ApplicantEvaluationDto[];
  /** 필터·검색 줄. 없으면 기본값으로 그린 눌리지 않는 줄을 둔다. */
  toolbar?: ReactNode;
  /** 표 본문(tbody). 없으면 머리만 그린다. */
  tbody?: ReactNode;
  /** 표 아래, 같은 상자 안에 둘 내용(빈 목록 안내, 로딩 표시). */
  children?: ReactNode;
  /** 틀 맨 끝에 둘 상세 창. */
  overlay?: ReactNode;
}

/**
 * 전체 지원 현황의 틀(요약·필터·표 머리). 목록 화면과 읽는 동안의 화면(ListLoading·App 첫 화면)이 함께 써서
 * 다 읽으면 같은 모양의 틀로 바뀌어 요약·필터·표 머리 위치가 그대로이고 표 자리만 채워진다(#79).
 * 읽는 동안의 틀(숫자·표 본문 없음)은 화면 읽기 프로그램에서 빼고 로딩 표시만 읽게 한다.
 */
export function ApplicantsOverviewFrame({
  ownSummaryTrack,
  isTrackHidden,
  applicants,
  toolbar,
  tbody,
  children,
  overlay,
}: ApplicantsOverviewFrameProps) {
  // 계정과 상관없이 열은 늘 같다(본인 부문 계정도 부문·상태 열을 본다).
  const totalWeight = COLUMNS.reduce((sum, label) => sum + COLUMN_WEIGHTS[label], 0);
  return (
    // 요약 칸 배치는 화면 폭이 아니라 이 영역의 폭(@container)을 따른다. 사이드바를 펴면 영역이 좁아지기 때문이다(R-06).
    <div className="@container space-y-4">
      {/* 좁으면 2열, 조금 넓으면 3열, 넓으면 기존처럼 6칸 한 줄이다. 숫자·라벨은 그대로다.
          본인 부문 3칸은 빈 자리가 남지 않게 좁은 폭에서도 3열이다. */}
      <section
        aria-hidden={!applicants || undefined}
        aria-label="지원 현황 요약"
        className={`mb-12 grid gap-y-4 rounded-md border border-slate-200 bg-white px-8 py-7 @4xl:px-0 @4xl:grid-flow-col @4xl:grid-cols-none @4xl:auto-cols-[minmax(0,1fr)] @4xl:items-center ${
          ownSummaryTrack ? 'grid-cols-3' : 'grid-cols-2 @lg:grid-cols-3'
        }`}
      >
        <dl className="contents">
          {statsOf(ownSummaryTrack, applicants ?? null).map(([label, count, image], index) => (
            <div
              key={label}
              className={`px-2 text-center ${index > 0 ? '@4xl:border-l @4xl:border-slate-200' : ''}`}
            >
              <dt className="flex items-center justify-center gap-1.5 text-sm leading-5 text-slate-500">
                {/* 계정을 모를 때는 본인 부문 캐릭터(3칸 요약의 첫 칸에만 있음) 대신 같은 크기의 빈 자리를 둔다. */}
                {image &&
                  (isTrackHidden && ownSummaryTrack ? (
                    <span aria-hidden="true" className="size-5" />
                  ) : (
                    <img
                      src={image}
                      alt=""
                      width={20}
                      height={20}
                      className="size-5 object-contain"
                    />
                  ))}
                {label}
              </dt>
              <dd
                // 평가 화면은 글자색을 한 색으로 덮어쓰므로(review-design.css) '–'만 빼서 연한 색을 지킨다.
                data-keep-color={count === PENDING_COUNT || undefined}
                className={`mt-2 text-3xl leading-9 ${
                  count === PENDING_COUNT
                    ? 'font-extralight text-slate-300'
                    : 'review-fade-in font-semibold text-slate-900'
                }`}
              >
                {count}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-label="지원자 목록">
        {toolbar ?? (
          <ApplicantsToolbar
            inert
            query={DEFAULT_APPLICANT_QUERY}
            trackFilterOptions={TRACK_FILTER_OPTIONS}
            onChange={() => {}}
          />
        )}

        <div className="flex min-h-64 flex-col rounded-md border border-slate-200 bg-white">
          <div className="review-table-scroll" aria-hidden={!tbody || undefined}>
            <table className="review-list-table w-full min-w-[880px] table-fixed text-xs">
              <colgroup>
                {COLUMNS.map((label) => (
                  <col
                    key={label}
                    style={{ width: `${(COLUMN_WEIGHTS[label] / totalWeight) * 100}%` }}
                  />
                ))}
              </colgroup>
              <thead>
                <tr>
                  {COLUMNS.map((label) => (
                    <th key={label} scope="col" className="px-4 py-3 text-left">
                      {label}
                    </th>
                  ))}
                </tr>
              </thead>
              {tbody}
            </table>
          </div>
          {children}
        </div>
      </section>
      {overlay}
    </div>
  );
}
