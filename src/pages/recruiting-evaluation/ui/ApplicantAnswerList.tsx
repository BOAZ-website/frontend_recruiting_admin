import { useId } from 'react';

import { isAnswerEmpty } from '../model/applicantList';
import { splitAnswerLinks } from '../model/answerLinks';
import type { ApplicantAnswerDto, TableLayout } from '../model/types';

interface ApplicantAnswerListProps {
  answers: ApplicantAnswerDto[];
}

type TableAnswer = Record<string, string | string[] | null>;

/**
 * 표 답변 한 칸의 글. 여러 개 고르는 문항이면 고른 항목을 한 줄에 하나씩 둔다(칸은 줄바꿈을 그대로 보인다).
 * 쉼표로 이으면 쉼표가 든 항목과 여러 항목을 구별할 수 없다.
 */
function tableCellText(value: string | string[] | null): string {
  if (Array.isArray(value)) return value.length ? value.join('\n') : '-';
  if (value === null || value === undefined) return '-';
  // 서버가 저장한 JSON 그대로라 모르는 모양(객체·숫자)일 수 있다. 그대로 넘기면 React가 그리지 못해 글자로 바꾼다.
  return typeof value === 'string' ? value : JSON.stringify(value);
}

/**
 * TEXT 답변의 '쓴 글자 수 / 제한' 문구. 지원서 작성 화면과 같이 문자열 length(공백·줄바꿈 포함)로 센다.
 * 답이 글이 아니거나 제한이 없으면(TABLE, 옛 문항) null이다. 응답 값은 서버 계약일 뿐이라 모양을 확인한다.
 */
function answerLengthText(answer: ApplicantAnswerDto): string | null {
  const limit: unknown = answer.limit_length;
  if (answer.type !== 'TEXT' || typeof answer.answer !== 'string') return null;
  if (typeof limit !== 'number' || !Number.isInteger(limit) || limit <= 0) return null;
  return `${answer.answer.length.toLocaleString('ko-KR')} / ${limit.toLocaleString('ko-KR')}자`;
}

/**
 * 문항 보조 설명. 운영 데이터에 줄바꿈이 '\n' 두 글자로 저장돼 있어 지원서 작성 화면(frontend descriptionOf)과 같이
 * 실제 줄바꿈으로 바꾼다. 글이 아니거나 비면 null이다.
 */
function descriptionOf(answer: ApplicantAnswerDto): string | null {
  const description: unknown = answer.description;
  if (typeof description !== 'string') return null;
  return description.replace(/\\n/g, '\n').trim() || null;
}

const isChosen = (value: string | string[] | null | undefined, column: string): boolean =>
  Array.isArray(value) ? value.includes(column) : value === column;

/**
 * 지원자가 본 모양 그대로의 표(줄 × 칸). 칸마다 지원서 입력처럼 라디오 버튼(여러 개 고르는 문항은 체크박스)을 두고
 * 고른 칸만 채운다.
 * 문항 목록에 없는 줄 이름이 답에 있으면(문항이 바뀐 경우) 버리지 않고 아래에 덧붙인다.
 */
function AnswerGrid({ layout, answer }: { layout: TableLayout; answer: TableAnswer }) {
  const rows = [...layout.rows, ...Object.keys(answer).filter((row) => !layout.rows.includes(row))];
  return (
    <div className="review-answer-grid-scroll">
      <table className="review-answer-table review-answer-grid">
        <thead>
          <tr>
            <td />
            {layout.columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row}>
              <th scope="row">{row}</th>
              {layout.columns.map((column) => (
                <td key={column}>
                  <span
                    className={`review-choice-mark ${layout.multiple ? 'is-checkbox' : ''}`}
                    data-checked={isChosen(answer[row], column)}
                    aria-hidden="true"
                  />
                  {isChosen(answer[row], column) && <span className="sr-only">선택</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * 지원서 문항과 답변. 서버가 준 순서(order_num 오름차순)대로 그린다. label은 위의 작은 보조 글씨, content는 질문 제목이다.
 * TEXT는 줄바꿈을 살린 문단, TABLE은 지원자가 본 표 그대로(줄 × 칸, 고른 칸에 체크) 그린다.
 * 표의 줄·칸 목록을 얻지 못했으면 줄 이름·답 두 칸 표로 그린다. 개인 평가 화면과 지원서 상세 창이 함께 쓴다.
 */
export function ApplicantAnswerList({ answers }: ApplicantAnswerListProps) {
  const baseId = useId();
  const hasTextQuestion = answers.some((answer) => answer.type === 'TEXT');
  return (
    <>
      {answers.map((answer) => (
        // 키보드로 문항을 하나씩 옮겨 가며 읽을 수 있게 문항 영역을 Tab 순서에 넣고, 문항 제목을 이름으로 읽힌다.
        <section
          className="review-question"
          key={answer.question_id}
          tabIndex={0}
          aria-labelledby={`${baseId}-q${answer.question_id}`}
        >
          <div className="review-question-title">
            {answer.label && <span>{answer.label}</span>}
            <h2 id={`${baseId}-q${answer.question_id}`}>{answer.content}</h2>
            {descriptionOf(answer) && (
              <p className="review-question-description">{descriptionOf(answer)}</p>
            )}
          </div>
          {isAnswerEmpty(answer.answer) ? (
            <p className="review-answer review-answer-unwritten">미작성</p>
          ) : answer.type === 'TABLE' && answer.answer && typeof answer.answer === 'object' ? (
            answer.table_layout ? (
              <AnswerGrid layout={answer.table_layout} answer={answer.answer} />
            ) : (
              <table className="review-answer-table">
                <tbody>
                  {Object.entries(answer.answer).map(([key, value]) => (
                    <tr key={key}>
                      <th scope="row">{key}</th>
                      <td>{tableCellText(value)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )
          ) : (
            <>
              <p className="review-answer">
                {answer.type === 'TEXT' && typeof answer.answer === 'string'
                  ? splitAnswerLinks(answer.answer).map((part, index) =>
                      part.href ? (
                        <a
                          key={index}
                          className="review-answer-link"
                          href={part.href}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {part.text}
                        </a>
                      ) : (
                        part.text
                      ),
                    )
                  : String(answer.answer ?? '')}
              </p>
              {answerLengthText(answer) && (
                <p className="review-answer-length">{answerLengthText(answer)}</p>
              )}
            </>
          )}
        </section>
      ))}
      {!hasTextQuestion && (
        <p className="review-answer review-answers-empty">제출된 답변이 없습니다.</p>
      )}
    </>
  );
}
