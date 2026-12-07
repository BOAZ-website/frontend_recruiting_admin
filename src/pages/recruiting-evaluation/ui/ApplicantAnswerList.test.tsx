// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { type Rendered, render } from '@/test/dom';

import type { ApplicantAnswerDto } from '../model/types';
import { ApplicantAnswerList } from './ApplicantAnswerList';

const answerOf = (patch: Partial<ApplicantAnswerDto>): ApplicantAnswerDto => ({
  question_id: 1,
  label: null,
  category: 'COMMON',
  type: 'TEXT',
  content: '지원 동기',
  order_num: 1,
  answer: '관심이 있습니다.',
  ...patch,
});

let screen: Rendered;
afterEach(() => screen?.unmount());

describe('#71 답변 외부 링크', () => {
  it('답변 원문과 글자 수를 유지하고 안전한 새 탭 링크로 표시한다', async () => {
    const answer = '참고 (https://example.com/a_(b)).\nhttps://example.org/?a=1&b=2#work';
    screen = await render(
      <ApplicantAnswerList answers={[answerOf({ answer, limit_length: 500 })]} />,
    );
    expect(screen.container.querySelector('.review-answer')?.textContent).toBe(answer);
    expect(screen.container.querySelector('.review-answer-length')?.textContent).toBe(
      `${answer.length} / 500자`,
    );
    const links = [...screen.container.querySelectorAll('a')];
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      'https://example.com/a_(b)',
      'https://example.org/?a=1&b=2#work',
    ]);
    for (const link of links) {
      expect(link.target).toBe('_blank');
      expect(link.rel).toBe('noopener noreferrer');
      expect(link.tabIndex).toBe(0);
    }
  });

  it('HTML 입력은 텍스트로 유지하고 표 답변의 URL은 변환하지 않는다', async () => {
    const answer = '<img src=x onerror=alert(1)> javascript:alert(1) ftp://example.com';
    screen = await render(
      <ApplicantAnswerList
        answers={[
          answerOf({ answer }),
          answerOf({ question_id: 2, type: 'TABLE', answer: { 자료: 'https://example.com' } }),
        ]}
      />,
    );
    expect(screen.container.querySelector('.review-answer')?.textContent).toBe(answer);
    expect(screen.container.querySelector('img')).toBeNull();
    expect(screen.container.querySelector('a')).toBeNull();
    expect(screen.container.querySelector('table')?.textContent).toContain('https://example.com');
  });
});

describe('#55 보조 설명과 글자 수', () => {
  it('보조 설명을 질문 아래에 두고, TEXT 답변 아래에 공백·줄바꿈을 포함한 글자 수와 제한을 보인다', async () => {
    screen = await render(
      <ApplicantAnswerList
        answers={[
          answerOf({
            description: '경험을 구체적으로 적어 주세요.',
            limit_length: 500,
            answer: 'a b\nc',
          }),
        ]}
      />,
    );
    const section = screen.container.querySelector('section');
    expect(section?.querySelector('.review-question-description')?.textContent).toBe(
      '경험을 구체적으로 적어 주세요.',
    );
    expect(section?.querySelector('.review-answer-length')?.textContent).toBe('5 / 500자');
  });

  it('보조 설명에 글자로 저장된 \\n은 줄바꿈으로 보인다(지원서 작성 화면과 같음)', async () => {
    screen = await render(
      <ApplicantAnswerList answers={[answerOf({ description: '첫 줄\\n둘째 줄 ' })]} />,
    );
    expect(screen.container.querySelector('.review-question-description')?.textContent).toBe(
      '첫 줄\n둘째 줄',
    );
  });

  it('제한이 없거나(옛 응답) 표 문항이거나 미작성이면 글자 수를 두지 않고, 빈 보조 설명도 두지 않는다', async () => {
    screen = await render(
      <ApplicantAnswerList
        answers={[
          answerOf({ question_id: 1 }),
          answerOf({ question_id: 2, description: '  ', limit_length: null }),
          answerOf({ question_id: 3, type: 'TABLE', answer: { Python: '상' }, limit_length: 500 }),
          answerOf({ question_id: 4, answer: '', limit_length: 500 }),
        ]}
      />,
    );
    expect(screen.container.querySelector('.review-answer-length')).toBeNull();
    expect(screen.container.querySelector('.review-question-description')).toBeNull();
  });
});

describe('V-13 빈 답변 표시', () => {
  it('표만 저장돼 있으면 선택 상태를 유지하고 서술형 답변 없음 안내를 한 번 표시한다', async () => {
    screen = await render(
      <ApplicantAnswerList
        answers={[
          answerOf({
            type: 'TABLE',
            answer: { 토요일: ['오후'] },
            table_layout: { rows: ['토요일'], columns: ['오전', '오후'], multiple: true },
          }),
        ]}
      />,
    );
    expect(screen.container.querySelectorAll('[data-checked="true"]')).toHaveLength(1);
    expect(screen.container.querySelectorAll('.review-answers-empty')).toHaveLength(1);
    expect(screen.container.querySelector('table')?.nextElementSibling).toBeNull();
    expect(screen.container.lastElementChild?.textContent).toBe('제출된 답변이 없습니다.');
    expect(screen.container.querySelectorAll('section')).toHaveLength(1);
  });

  it.each(['', ' \n ', null])(
    '빈 서술형 답변 %j는 미작성으로 표시하고 전체 안내를 중복 표시하지 않는다',
    async (answer) => {
      screen = await render(<ApplicantAnswerList answers={[answerOf({ answer })]} />);
      expect(screen.container.querySelector('h2')?.textContent).toBe('지원 동기');
      expect(screen.container.querySelector('.review-answer-unwritten')?.textContent).toBe(
        '미작성',
      );
      expect(screen.container.querySelector('.review-answers-empty')).toBeNull();
    },
  );

  it('작성된 답변과 미작성 답변이 섞여 있어도 질문별 상태와 글자 수를 유지한다', async () => {
    screen = await render(
      <ApplicantAnswerList
        answers={[answerOf({ limit_length: 500 }), answerOf({ question_id: 2, answer: '' })]}
      />,
    );
    expect(screen.container.querySelectorAll('section')).toHaveLength(2);
    expect(screen.container.querySelectorAll('.review-answer-unwritten')).toHaveLength(1);
    expect(screen.container.textContent).toContain('관심이 있습니다.');
    expect(screen.container.querySelector('.review-answer-length')?.textContent).toBe('9 / 500자');
    expect(screen.container.querySelector('.review-answers-empty')).toBeNull();
  });

  it('빈 문항은 제목을 유지하고 답변 영역에 미작성 안내를 표시한다', async () => {
    screen = await render(
      <ApplicantAnswerList
        answers={[
          answerOf({ question_id: 1 }),
          answerOf({ question_id: 2, content: '협업 경험', answer: '' }),
          answerOf({ question_id: 3, content: '경험 표', type: 'TABLE', answer: null }),
        ]}
      />,
    );
    const sections = [...screen.container.querySelectorAll('section')];
    expect(sections.map((section) => section.querySelector('h2')?.textContent)).toEqual([
      '지원 동기',
      '협업 경험',
      '경험 표',
    ]);
    expect(sections[1].querySelector('.review-answer-unwritten')?.textContent).toBe('미작성');
    expect(sections[2].querySelector('.review-answer-unwritten')?.textContent).toBe('미작성');
    expect(screen.container.textContent).not.toContain('-');
  });

  it('표 배치 정보가 없을 때 칸 값이 객체여도 화면이 깨지지 않고 글자로 보인다', async () => {
    const odd = { Python: { level: 3 } } as unknown as ApplicantAnswerDto['answer'];
    screen = await render(
      <ApplicantAnswerList
        answers={[answerOf({ type: 'TABLE', content: '경험 표', answer: odd })]}
      />,
    );
    expect(screen.container.querySelector('table')?.textContent).toContain('{"level":3}');
  });

  it('답변 목록 자체가 없으면 기존 안내를 한 번만 보인다', async () => {
    screen = await render(<ApplicantAnswerList answers={[]} />);
    expect(screen.container.textContent).toBe('제출된 답변이 없습니다.');
  });
});
