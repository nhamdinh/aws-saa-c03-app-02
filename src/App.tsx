import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Copy,
  CircleHelp,
  Clock3,
  Layers3,
  Maximize,
  Moon,
  RotateCcw,
  Send,
  Settings2,
  Shuffle,
  Sun,
  Trophy,
  X,
} from 'lucide-react';
import type { ExamFile, PracticeSettings, Question, Session } from './types';

type CertificationConfig = {
  id: string;
  title: string;
  description: string;
  exams: { id: string; path: string }[];
};

type LoadedExam = { certificationId: string; file: ExamFile };
type SessionContext = {
  certificationId: string;
  examId: string;
};

// Add future certifications/exams here. Each JSON file represents one complete exam.
const CERTIFICATIONS: CertificationConfig[] = [
  // {
  //   id: 'aws-saa-c03',
  //   title: 'AWS Certified Solutions Architect – Associate',
  //   description: 'Luyện thi SAA-C03 · 65 câu hỏi · Phân tích đáp án và nhận diện bẫy',
  //   exams: [
  //     {
  //       id: 'aws-saa-exam-01',
  //       path: '/data/aws-saa-exam-01-v1.2.formatted-explanation.enriched.json',
  //     },
  //     {
  //       id: 'aws-saa-exam-02',
  //       path: '/data/aws-saa-exam-02.pattern-keyword-reviewed-v2.enriched.json',
  //     },
  //     {
  //       id: 'aws-saa-exam-03',
  //       path: '/data/aws-saa-exam-03.pattern-keyword-reviewed-v2.enriched.json',
  //     },
  //     {
  //       id: 'aws-saa-exam-04',
  //       path: '/data/aws-saa-exam-04.pattern-keyword-reviewed-v2.enriched.json',
  //     },
  //     {
  //       id: 'aws-saa-exam-05',
  //       path: '/data/aws-saa-exam-05.pattern-keyword-reviewed-v2.enriched.json',
  //     },
  //     {
  //       id: 'aws-saa-exam-06',
  //       path: '/data/aws-saa-exam-06.pattern-keyword-reviewed-v2.enriched.json',
  //     },
  //   ],
  // },
  {
    id: 'databricks-certified-data-engineer-professional',
    title: 'Databricks Certified Data Engineer Professional',
    description:
      'Luyện thi Databricks Certified Data Engineer Professional · Phân tích đáp án và nhận diện bẫy',
    exams: [
      {
        id: 'PENDING-EXAMID-BATCH01-DRAFT',
        path: '/data/BATCH01_PENDING-EXAMID.q001-060.enriched.DRAFTv2.json',
      },
      {
        id: 'databricks-de-prof-pdf-2',
        path: '/data/databricks-de-prof-pdf-2.q061-120.enriched.json',
      },
      {
        id: 'PENDING-EXAMID-BATCH03-DRAFT',
        path: '/data/BATCH03_PENDING-EXAMID.q121-180.enriched.DRAFTv2.json',
      },
    ],
  },
  // {
  //   id: 'claude-certified-developer-professional',
  //   title: 'Claude Certified Developer Professional',
  //   description: 'Luyện thi SAA-C03 · 65 câu hỏi · Phân tích đáp án và nhận diện bẫy',
  //   exams: [
  //     {
  //       id: 'claude-developer-professional-exam-01-v1.2-restored-recognition-keywords',
  //       path: '/data/claude-certified-developer-professional-exam-01-v1.0.2-pattern-keyword-enhanced.json',
  //     },
  //   ],
  // },
];

const SESSION_KEY = 'certlab-practice-session-v2';
const SESSION_CONTEXT_KEY = 'certlab-practice-session-context-v2';
const SETTINGS_KEY = 'certlab-practice-settings-v2';
const DEFAULT_SETTINGS: PracticeSettings = {
  shuffleQuestions: true,
  autoSubmit: true,
  examMode: false,
};

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${hours > 0 ? `${String(hours).padStart(2, '0')}:` : ''}${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}
`;
}

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function sameAnswers(selected: string[], correct: string[]): boolean {
  return (
    selected.length > 0 &&
    correct.length > 0 &&
    selected.length === correct.length &&
    selected.every((answer) => correct.includes(answer))
  );
}

function getWrongQuestions(session: Session): { question: Question; globalIndex: number }[] {
  return session.questions.flatMap((question, index) => {
    const selected = session.answers[question.id] ?? [];
    if (selected.length === 0 || sameAnswers(selected, question.correctAnswers)) return [];
    return [{ question, globalIndex: session.globalIndexes[index] ?? index }];
  });
}

type PatternEvidence = {
  optionMatches: number;
  correctOptionMatches: number;
  incorrectOptionMatches: number;
  questionMatches: number;
  correctQuestions: number;
  incorrectQuestions: number;
  domains?: Record<string, number>;
};
type PatternDiagnostics = {
  precisionForClassification?: number;
  incorrectShare?: number;
  correctOptionCoverage?: number;
  incorrectOptionCoverage?: number;
  liftVsBaseline?: number;
  sampleSize?: number;
  warning?: string;
  interpretation?: string;
};
type AnswerPattern = {
  id: string;
  label: string;
  value: string;
  matchType: 'phrase';
  classification: 'red_flag' | 'positive';
  rationale?: string;
  confidence?: string;
  familyId?: string;
  evidence?: PatternEvidence;
  diagnostics?: PatternDiagnostics;
  evidenceTier?: string;
  observedInBothClasses?: boolean;
};
type PatternFamily = {
  id: string;
  label: string;
  classification: 'red_flag' | 'positive';
  matcherIds: string[];
  rationale?: string;
  correctOptionFrequency?: number;
  aggregateEvidence?: PatternEvidence;
  diagnostics?: PatternDiagnostics;
  observedInBothClasses?: boolean;
};
type PatternAnalytics = {
  version?: string;
  summary?: {
    questionCount?: number;
    optionCount?: number;
    correctOptionCount?: number;
    incorrectOptionCount?: number;
    patternMatcherCount?: number;
    patternFamilyCount?: number;
  };
  patterns: AnswerPattern[];
  patternFamilies?: PatternFamily[];
  methodology?: { limitations?: string | string[]; interpretation?: string };
  semanticAnalysis?: {
    conceptFrequencies?: { pattern: string; label: string; correctOptionFrequency: number }[];
  };
  lexicalDiscoveryReport?: {
    keyword: string;
    correctOptionFrequency: number;
    incorrectOptionFrequency: number;
    precision: number;
    evidenceTier?: string;
  }[];
};

type StudyGuideData = {
  category?: string;
  questionSays?: string;
  pick?: string[];
  whySelectedOptionsAreWrong?: { optionId: string; reason: string }[];
  correctAnswerClues?: { optionId: string; clue: string; matchedQuestionKeywords?: string[] }[];
  generalTips?: string[];
};

type RecognitionEvidence = {
  keyword: string;
  correctOptionFrequency: number;
  incorrectOptionFrequency: number;
  precision: number;
  liftVsBaseline: number;
  evidenceTier: 'strong' | 'moderate' | 'low';
  interpretation?: string;
};
type AnswerRecognition = {
  semanticPatterns?: string[];
  lexicalPatterns?: string[];
  recognitionKeywords?: string[];
  keywordEvidence?: RecognitionEvidence[];
  recognitionQuality?: 'strong' | 'moderate' | 'low';
};

type AnalyticsOption = Question['options'][number] & {
  pattern?: string[];
  answerRecognition?: AnswerRecognition;
};
type QuestionAnswerRelation = {
  questionSignal?: string;
  correctAnswerSignal?: string;
  uniqueDifferentiator?: string;
  whyThisLinkIsSpecific?: string;
  distractorContrast?: string;
  evidenceSource?: string[];
  confidence?: 'strong' | 'medium' | 'low' | string;
};
type StudySummaryQuestion = Question & {
  'tóm tắt đề'?: string;
  'tóm tắt đáp án đúng'?: string;
  'Tips and tricks'?: string;
};

type QuestionContentBlock = {
  type: 'text' | 'code' | 'sql' | 'terminal' | 'output' | 'image';
  content?: string;
  language?: string;
  showLineNumbers?: boolean;
  src?: string;
  alt?: string;
};
type ContentBlockQuestion = Question & { contentBlocks?: QuestionContentBlock[] };

/** Render ordered question content blocks, with a legacy Markdown-fence fallback. */
function QuestionPrompt({ question }: { question: Question }) {
  const extended = question as ContentBlockQuestion;
  const blocks: QuestionContentBlock[] = Array.isArray(extended.contentBlocks)
    ? extended.contentBlocks
    : splitLegacyCodeFences(question.question);

  return (
    <div className="question-prompt">
      {blocks.map((block, index) => {
        const key = `${block.type}-${index}`;
        if (
          block.type === 'code' ||
          block.type === 'sql' ||
          block.type === 'terminal' ||
          block.type === 'output'
        ) {
          return <CodeBlock key={key} block={block} />;
        }
        if (block.type === 'image' && block.src) {
          return (
            <img
              key={key}
              className="question-content-image"
              src={block.src}
              alt={block.alt ?? 'Question illustration'}
            />
          );
        }
        return (
          <p className="question-prompt-text" key={key}>
            {block.content ?? ''}
          </p>
        );
      })}
    </div>
  );
}

function splitLegacyCodeFences(value: string): QuestionContentBlock[] {
  const blocks: QuestionContentBlock[] = [];
  const fence = /```([\w+-]*)\n([\s\S]*?)```/g;
  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = fence.exec(value)) !== null) {
    if (match.index > cursor) {
      const text = value.slice(cursor, match.index).trim();
      if (text) blocks.push({ type: 'text', content: text });
    }
    blocks.push({
      type: 'code',
      language: match[1] || 'text',
      content: match[2].replace(/\n$/, ''),
      showLineNumbers: true,
    });
    cursor = fence.lastIndex;
  }
  const remainder = value.slice(cursor).trim();
  if (remainder) blocks.push({ type: 'text', content: remainder });
  return blocks.length ? blocks : [{ type: 'text', content: value }];
}

function CodeBlock({ block }: { block: QuestionContentBlock }) {
  const language =
    block.language ||
    (block.type === 'sql'
      ? 'sql'
      : block.type === 'terminal'
        ? 'bash'
        : block.type === 'output'
          ? 'output'
          : 'text');
  const lines = (block.content ?? '').split('\n');
  const copyCode = () => {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(block.content ?? '');
    }
  };

  return (
    <section className="question-code-block" aria-label={`${language} code block`}>
      <header className="question-code-header">
        <span className="question-code-language">{language}</span>
        <button
          type="button"
          className="question-code-copy"
          onClick={copyCode}
          aria-label="Copy code"
          title="Copy code"
        >
          <Copy size={14} /> <span>Copy</span>
        </button>
      </header>
      <pre className="question-code-pre">
        <code>
          {lines.map((line, index) => (
            <span className="question-code-line" key={index}>
              {block.showLineNumbers && (
                <span className="question-code-line-number" aria-hidden="true">
                  {index + 1}
                </span>
              )}
              <span>{line || ' '}</span>
            </span>
          ))}
        </code>
      </pre>
    </section>
  );
}
type AnalyticsQuestion = Question & {
  metadata?: { domain?: string; difficulty?: string; tags?: string[] };
  studyGuide?: StudyGuideData | null;
  questionAnswerRelations?: QuestionAnswerRelation[];
};
type AnalyticsExamFile = ExamFile & {
  answerPatternAnalytics?: PatternAnalytics & {
    questionAnswerRecognition?: {
      questionId?: string;
      recognition?: {
        optionId?: string;
        pattern?: string[];
        semanticPatterns?: string[];
        lexicalPatterns?: string[];
        recognitionKeywords?: string[];
        recognitionQuality?: 'strong' | 'moderate' | 'low' | string;
      }[];
    }[];
  };
};

/**
 * Normalize legacy analytics.questionAnswerRecognition into option-level cues.
 * Exam 01 stores recognition centrally; Exam 02 additionally stores it on options.
 * Existing option-level values always win, so the newer Exam 02 annotations remain intact.
 */
function normalizeExamRecognition(file: AnalyticsExamFile): AnalyticsExamFile {
  const rows = file.answerPatternAnalytics?.questionAnswerRecognition;
  if (!Array.isArray(rows) || rows.length === 0) return file;

  const recognitionByQuestion = new Map(
    rows.map((row) => [row.questionId, row.recognition ?? []] as const),
  );

  return {
    ...file,
    questions: file.questions.map((question) => {
      const rowsForQuestion = recognitionByQuestion.get(question.id) ?? [];
      if (rowsForQuestion.length === 0) return question;

      return {
        ...question,
        options: question.options.map((baseOption) => {
          const option = baseOption as AnalyticsOption;
          const row = rowsForQuestion.find(
            (item) => item.optionId?.toUpperCase() === option.id.toUpperCase(),
          );
          if (!row) return baseOption;

          const existing = option.answerRecognition;
          const semanticPatterns = existing?.semanticPatterns?.length
            ? existing.semanticPatterns
            : (row.semanticPatterns ?? []);
          const lexicalPatterns = existing?.lexicalPatterns?.length
            ? existing.lexicalPatterns
            : (row.lexicalPatterns ?? []);
          const recognitionKeywords = existing?.recognitionKeywords?.length
            ? existing.recognitionKeywords
            : (row.recognitionKeywords ?? []);

          return {
            ...option,
            pattern: option.pattern?.length ? option.pattern : (row.pattern ?? []),
            answerRecognition: {
              ...existing,
              semanticPatterns,
              lexicalPatterns,
              recognitionKeywords,
              recognitionQuality: existing?.recognitionQuality ?? row.recognitionQuality ?? 'low',
            },
          };
        }),
      };
    }),
  };
}

function HighlightedOptionText({
  text,
  patternIds = [],
  patterns = [],
  keywordPhrases = [],
  semanticPhrases = [],
}: {
  text: string;
  patternIds?: string[];
  patterns?: AnswerPattern[];
  keywordPhrases?: string[];
  semanticPhrases?: string[];
}) {
  const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const definitions = patterns.filter((p) => patternIds.includes(p.id));
  const patternMatches = definitions.flatMap((p) => {
    const escaped = escapeRegExp(p.value).replace(/\s+/g, '\\s+');
    const regex = new RegExp(`(?<![A-Za-z0-9_])${escaped}(?![A-Za-z0-9_])`, 'gi');
    return [...text.matchAll(regex)].map((m) => ({
      start: m.index ?? 0,
      end: (m.index ?? 0) + m[0].length,
      classification: p.classification,
      id: p.id,
      kind: 'pattern' as const,
    }));
  });
  const semanticMatches = semanticPhrases.flatMap((phrase, index) => {
    const normalizedPhrase = phrase.trim();
    if (!normalizedPhrase) return [];
    const tokens = normalizedPhrase.split(/\s+/);
    const phrasePattern = tokens.map(escapeRegExp).join('[\\s\\p{P}]+');
    const regex = new RegExp(`(?<![\\p{L}\\p{N}_])${phrasePattern}(?![\\p{L}\\p{N}_])`, 'giu');
    return [...text.matchAll(regex)].map((match) => ({
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
      classification: 'positive' as const,
      id: `semantic-${index}`,
      kind: 'semantic' as const,
    }));
  });
  const keywordMatches = keywordPhrases.flatMap((phrase, index) => {
    const normalizedPhrase = phrase.trim();

    if (!normalizedPhrase) return [];

    // Cho phép các từ được ngăn cách bởi khoảng trắng hoặc dấu câu.
    const tokens = normalizedPhrase.split(/\s+/);
    const escapedTokens = tokens.map(escapeRegExp);

    const phrasePattern = escapedTokens.join('[\\s\\p{P}]+');

    const regex = new RegExp(`(?<![\\p{L}\\p{N}_])${phrasePattern}(?![\\p{L}\\p{N}_])`, 'giu');

    return [...text.matchAll(regex)].map((match) => ({
      start: match.index ?? 0,
      end: (match.index ?? 0) + match[0].length,
      classification: 'positive' as const,
      id: `keyword-${index}`,
      kind: 'keyword' as const,
    }));
  });
  const matches = [...patternMatches, ...semanticMatches, ...keywordMatches].sort(
    (a, b) =>
      a.start - b.start ||
      b.end - a.end ||
      (a.kind === 'semantic' ? -1 : a.kind === 'keyword' ? -1 : 1),
  );

  if (!matches.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.start < cursor) return;
    if (match.start > cursor) parts.push(text.slice(cursor, match.start));
    const className =
      match.kind === 'semantic'
        ? 'semantic-pattern-highlight'
        : match.kind === 'keyword'
          ? 'recognition-keyword-highlight'
          : match.classification === 'positive'
            ? 'pattern-positive'
            : 'pattern-red';
    const title =
      match.kind === 'semantic'
        ? 'Semantic pattern – dấu hiệu ngữ nghĩa của đáp án đúng'
        : match.kind === 'keyword'
          ? 'Keyword / cụm từ nhận diện đáp án đúng'
          : match.classification === 'positive'
            ? 'Pattern thường gặp ở đáp án đúng'
            : 'Pattern thường gặp ở đáp án sai';
    parts.push(
      <mark key={`${match.id}-${index}`} className={className} title={title}>
        {text.slice(match.start, match.end)}
      </mark>,
    );
    cursor = match.end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

function formatPercent(value?: number): string {
  return typeof value === 'number' ? `${(value * 100).toFixed(1)}%` : '—';
}

function PatternEvidenceDetails({ pattern }: { pattern: AnswerPattern }) {
  const evidence = pattern.evidence;
  const diagnostics = pattern.diagnostics;
  if (!evidence) return null;
  const lowEvidence =
    (evidence.optionMatches ?? 0) < 5 ||
    pattern.evidenceTier === 'low' ||
    pattern.confidence === 'low';
  const mixedEvidence =
    (evidence.correctOptionMatches ?? 0) > 0 && (evidence.incorrectOptionMatches ?? 0) > 0;
  return (
    <div className="pattern-evidence-details">
      <div className="pattern-evidence-metrics">
        <span>
          Xuất hiện: <b>{evidence.optionMatches}</b>
        </span>
        <span>
          Đúng: <b>{evidence.correctOptionMatches}</b>
        </span>
        <span>
          Sai: <b>{evidence.incorrectOptionMatches}</b>
        </span>
        <span>
          Precision: <b>{formatPercent(diagnostics?.precisionForClassification)}</b>
        </span>
        {typeof diagnostics?.liftVsBaseline === 'number' && (
          <span>
            Lift: <b>{diagnostics.liftVsBaseline.toFixed(2)}×</b>
          </span>
        )}
      </div>
      {lowEvidence && (
        <div className="pattern-evidence-warning">
          ⚠ Bằng chứng còn ít. Không nên dùng Pattern này để loại đáp án độc lập.
        </div>
      )}
      {mixedEvidence && (
        <div className="pattern-evidence-warning">
          ⚠ Pattern xuất hiện ở cả đáp án đúng và sai; cần đọc ngữ cảnh.
        </div>
      )}
      {diagnostics?.warning && <div className="pattern-evidence-note">{diagnostics.warning}</div>}
    </div>
  );
}

function PatternEvidenceList({
  option,
  patterns,
}: {
  option: AnalyticsOption;
  patterns: AnswerPattern[];
}) {
  const matched = patterns.filter((pattern) => option.pattern?.includes(pattern.id));
  if (!matched.length) return null;
  return (
    <div className="option-pattern-evidence" aria-label="Bằng chứng Pattern">
      {matched.map((pattern) => (
        <details
          className={`pattern-evidence-card ${pattern.classification === 'positive' ? 'is-positive' : 'is-red'}`}
          key={pattern.id}
        >
          <summary>
            <span>
              {pattern.classification === 'positive' ? 'Positive' : 'Red Flag'} · {pattern.label}
            </span>
            <small>{pattern.evidence?.optionMatches ?? 0} lần</small>
          </summary>
          <PatternEvidenceDetails pattern={pattern} />
        </details>
      ))}
    </div>
  );
}

function OptionPatternSignals({
  option,
  questionText = '',
  analytics,
}: {
  option: AnalyticsOption;
  questionText?: string;
  analytics?: PatternAnalytics;
}) {
  const ids = option.pattern ?? [];
  const labels = new Map((analytics?.patternFamilies ?? []).map((item) => [item.id, item.label]));
  const concepts = new Map(
    (analytics?.semanticAnalysis?.conceptFrequencies ?? []).map((item) => [
      item.pattern,
      item.label,
    ]),
  );
  const explicitSemantic = option.answerRecognition?.semanticPatterns ?? [];
  const candidates = explicitSemantic.length
    ? [...new Set(explicitSemantic)]
    : [...new Set(ids)].map((id) => labels.get(id) ?? concepts.get(id) ?? id.replace(/_/g, ' '));

  // Semantic patterns are concept labels, not necessarily literal phrases in the stem.
  // Do not discard a valid concept merely because its label is absent verbatim.
  const signals = candidates.map((signal) => ({ text: signal }));
  if (!signals.length) return null;
  return (
    <span className="option-pattern-signals" aria-label="Semantic pattern từ đáp án và đề bài">
      <b>Semantic pattern:</b>
      <span className="option-pattern-chips">
        {signals.map(({ text }) => (
          <span
            className="from-answer"
            key={text}
            style={{
              backgroundColor: 'var(--mark-keyword-bg)',
              color: 'var(--mark-keyword-text)',
              fontSize: '14px',
            }}
          >
            {text}
          </span>
        ))}
      </span>
    </span>
  );
}

function AnswerRecognitionDetails({ option }: { option: AnalyticsOption }) {
  const recognition = option.answerRecognition;
  const keywords = recognition?.recognitionKeywords ?? [];
  const semanticPatterns = recognition?.semanticPatterns ?? [];
  const lexicalPatterns = recognition?.lexicalPatterns ?? [];
  const evidence = recognition?.keywordEvidence ?? [];
  if (!keywords.length && !semanticPatterns.length && !lexicalPatterns.length) return null;

  const quality = recognition?.recognitionQuality ?? 'low';
  const qualityLabel =
    quality === 'strong'
      ? 'Bằng chứng tương đối tốt'
      : quality === 'moderate'
        ? 'Bằng chứng trung bình'
        : 'Gợi ý ngữ cảnh – độ tin cậy thấp';
  return (
    <div className="answer-recognition" aria-label="Keyword và pattern nhận diện đáp án đúng">
      <strong>Keyword / cụm từ nhận diện</strong>
      <span className={`recognition-quality quality-${quality}`}>{qualityLabel}</span>
      {keywords.length > 0 ? (
        <div className="recognition-keywords">
          {keywords.map((keyword, index) => (
            <mark key={`${keyword}-${index}`}>{keyword}</mark>
          ))}
        </div>
      ) : (
        <span className="study-guide-muted">Không có keyword riêng.</span>
      )}
      {semanticPatterns.length > 0 && (
        <div className="recognition-pattern-line">
          <b>Semantic:</b> {semanticPatterns.join(' · ')}
        </div>
      )}
      {lexicalPatterns.length > 0 && (
        <div className="recognition-pattern-line">
          <b>Lexical:</b> {lexicalPatterns.join(' · ')}
        </div>
      )}
      {evidence.length > 0 && (
        <details className="recognition-evidence">
          <summary>Xem bằng chứng tần suất đúng / sai</summary>
          {evidence.map((item) => (
            <div key={item.keyword} className="recognition-evidence-row">
              <b>{item.keyword}</b>
              <span>
                Đúng: {item.correctOptionFrequency} · Sai: {item.incorrectOptionFrequency} ·
                Precision: {(item.precision * 100).toFixed(1)}%
              </span>
              <small>{item.interpretation ?? 'Chỉ là thống kê trong bộ đề hiện tại.'}</small>
            </div>
          ))}
        </details>
      )}
      {quality === 'low' && (
        <small className="recognition-warning">
          Không dùng riêng các cụm này để chọn đáp án. Hãy đối chiếu yêu cầu của câu hỏi và toàn bộ
          ngữ cảnh.
        </small>
      )}
    </div>
  );
}

function QuestionAnswerRelations({ relations }: { relations?: QuestionAnswerRelation[] }) {
  const usable = (relations ?? []).slice(0, 2);
  if (!usable.length) return null;
  return (
    <section className="qa-relations" aria-label="Liên hệ đặc hiệu giữa câu hỏi và đáp án">
      <div className="qa-relations-heading">
        <div>
          <span className="qa-eyebrow">QUESTION → ANSWER</span>
          <h3>Điểm nhận diện đặc hiệu của câu này</h3>
        </div>
        <span className="qa-count">Tối đa 2 liên hệ</span>
      </div>
      {usable.map((relation, index) => {
        const low = relation.confidence === 'low';
        return (
          <article
            className={`qa-relation-card ${low ? 'is-low-confidence' : ''}`}
            key={`${index}-${relation.uniqueDifferentiator}`}
          >
            <div className="qa-relation-topline">
              <strong>Liên hệ {index + 1}</strong>
              <span className={`qa-confidence confidence-${relation.confidence ?? 'unknown'}`}>
                {low
                  ? 'Cần kiểm tra'
                  : relation.confidence === 'strong'
                    ? 'Độ tin cậy cao'
                    : relation.confidence === 'medium'
                      ? 'Độ tin cậy vừa'
                      : 'Chưa đánh giá'}
              </span>
            </div>
            <div className="qa-signal-grid">
              <div className="qa-signal question-signal">
                <span>ĐỀ BÀI ĐANG YÊU CẦU</span>
                <p>{relation.questionSignal || 'Chưa trích xuất được tín hiệu cụ thể.'}</p>
              </div>
              <div className="qa-arrow" aria-hidden="true">
                →
              </div>
              <div className="qa-signal answer-signal">
                <span>ĐẶC ĐIỂM CỦA ĐÁP ÁN ĐÚNG</span>
                <p>{relation.correctAnswerSignal || 'Chưa trích xuất được đặc điểm cụ thể.'}</p>
              </div>
            </div>
            {relation.uniqueDifferentiator && (
              <p className="qa-differentiator">{relation.uniqueDifferentiator}</p>
            )}
            {relation.whyThisLinkIsSpecific && (
              <p className="qa-why">
                <b>Vì sao khớp:</b> {relation.whyThisLinkIsSpecific}
              </p>
            )}
            {relation.distractorContrast && (
              <details className="qa-distractor">
                <summary>Đối chiếu với đáp án nhiễu</summary>
                <p>{relation.distractorContrast}</p>
              </details>
            )}
            {low && (
              <p className="qa-quality-note">
                Tín hiệu tự động trích xuất chưa đủ đặc hiệu. Hãy ưu tiên đọc phần giải thích và so
                sánh toàn bộ phương án, không dùng riêng liên hệ này để chọn đáp án.
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}

function CorrectAnswerHint({
  question,
  patterns,
  analytics,
}: {
  question: AnalyticsQuestion;
  patterns: AnswerPattern[];
  analytics?: PatternAnalytics;
}) {
  const optionById = new Map(
    question.options.map((option) => [
      String(option.id).trim().toUpperCase(),
      option as AnalyticsOption,
    ]),
  );
  const correctIds = (question.correctAnswers ?? []).map((id) => String(id).trim().toUpperCase());

  return (
    <section className="correct-answer-hint" aria-label="Đáp án đúng – Pattern hints">
      <div className="correct-answer-hint-title">ĐÁP ÁN ĐÚNG · HIỂN THỊ KHI PATTERN HINTS ON</div>
      {correctIds.length === 0 && (
        <p className="correct-answer-hint-empty">JSON chưa có correctAnswers cho câu hỏi này.</p>
      )}
      {correctIds.map((id) => {
        const option = optionById.get(id);
        if (!option) {
          return (
            <p className="correct-answer-hint-empty" key={id}>
              Không tìm thấy phương án {id} trong options.
            </p>
          );
        }

        return (
          <div className="correct-answer-hint-option" key={id}>
            <strong className="correct-answer-hint-letter">{id}</strong>
            <div className="correct-answer-hint-content">
              {/* <div className="correct-answer-hint-text">
                <HighlightedOptionText
                  text={option.text}
                  patternIds={option.pattern}
                  patterns={patterns}
                  keywordPhrases={option.answerRecognition?.recognitionKeywords ?? []}
                  semanticPhrases={option.answerRecognition?.semanticPatterns ?? []}
                />
              </div> */}
              <OptionPatternSignals
                option={option}
                questionText={question.question}
                analytics={analytics}
              />
            </div>
          </div>
        );
      })}
    </section>
  );
}

function StudyGuidePanel({
  question,
  selectedAnswers,
  patterns,
  analytics,
}: {
  question: AnalyticsQuestion;
  selectedAnswers: string[];
  patterns: AnswerPattern[];
  analytics?: PatternAnalytics;
}) {
  const guide = question.studyGuide;
  const optionById = new Map<string, AnalyticsOption>(
    question.options.map((o) => [o.id, o as AnalyticsOption]),
  );
  const wrongSelected = selectedAnswers.filter((id) => !question.correctAnswers.includes(id));
  const panelStyle: CSSProperties = {
    marginTop: 24,
    paddingTop: 22,
    borderTop: '1px solid var(--guide-border, #30384a)',
    color: 'var(--guide-text, #e8edf7)',
  };
  const headingStyle: CSSProperties = {
    margin: '0 0 12px',
    color: 'var(--guide-muted, #a8b5ca)',
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: '0.09em',
    textTransform: 'uppercase',
  };
  const cardStyle: CSSProperties = {
    padding: '15px 16px',
    border: '1px solid var(--guide-border, #30384a)',
    borderRadius: 10,
    background: 'var(--guide-card, #101522)',
    marginBottom: 18,
  };
  return (
    <section className="study-guide" style={panelStyle}>
      <QuestionAnswerRelations relations={question.questionAnswerRelations} />
      <h3 style={headingStyle}>Pattern Analytics của bộ đề</h3>
      {analytics?.summary && (
        <div className="pattern-corpus-summary">
          <div>
            <b>{analytics.summary.questionCount ?? '—'}</b>
            <span>Câu hỏi</span>
          </div>
          <div>
            <b>{analytics.summary.patternFamilyCount ?? analytics.patternFamilies?.length ?? 0}</b>
            <span>Semantic families</span>
          </div>
          <div>
            <b>{analytics.summary.correctOptionCount ?? '—'}</b>
            <span>Phương án đúng</span>
          </div>
          <div>
            <b>{analytics.summary.optionCount ?? '—'}</b>
            <span>Tổng phương án</span>
          </div>
        </div>
      )}
      {!!analytics?.patternFamilies?.length && (
        <div className="pattern-family-list">
          <b>Nhóm chủ đề xuất hiện nhiều trong đáp án đúng</b>
          <div className="pattern-family-chips">
            {[...analytics.patternFamilies]
              .sort((a, b) => (b.correctOptionFrequency ?? 0) - (a.correctOptionFrequency ?? 0))
              .slice(0, 12)
              .map((family) => (
                <span key={family.id}>
                  {family.label}
                  <small>{family.correctOptionFrequency}</small>
                </span>
              ))}
          </div>
        </div>
      )}
      <p className="pattern-corpus-disclaimer">
        Số liệu mô tả mối liên hệ trong bộ đề này, không phải xác suất chắc chắn. Đáp án đúng vẫn
        được xác định bằng answer key.
      </p>
      {analytics?.methodology?.limitations ? (
        <details className="pattern-limitations">
          <summary>Giới hạn của Pattern Analytics</summary>
          {Array.isArray(analytics.methodology.limitations) ? (
            <ul>
              {analytics.methodology.limitations.slice(0, 5).map((item, i) => (
                <li key={i}>{item}</li>
              ))}
            </ul>
          ) : (
            <p>{analytics.methodology.limitations}</p>
          )}
        </details>
      ) : null}
      <h3 style={headingStyle}>Mẹo cho câu này</h3>
      <div style={cardStyle}>
        <strong style={{ color: 'var(--tone-blue)', display: 'block', marginBottom: 12 }}>
          {guide?.category ?? question.metadata?.domain ?? 'Study guide'}
        </strong>
        {guide?.questionSays && (
          <div className="study-guide-line">
            <span>QUESTION SAYS</span>
            <p>{guide.questionSays}</p>
          </div>
        )}
        {!!guide?.pick?.length && (
          <div className="study-guide-line">
            <span>PICK</span>
            <p>
              {guide.pick.map((item, i) => (
                <mark key={i}>{item}</mark>
              ))}
            </p>
          </div>
        )}
        {!guide?.questionSays && !guide?.pick?.length && (
          <p className="study-guide-empty">
            Nội dung “Question says / Pick” chưa được cung cấp cho câu này.
          </p>
        )}
      </div>
      {wrongSelected.length > 0 && (
        <>
          <h3 style={headingStyle}>Vì sao phương án bạn chọn sai</h3>
          {wrongSelected.map((id) => {
            const option = optionById.get(id);
            const explanation = guide?.whySelectedOptionsAreWrong?.find((x) => x.optionId === id);
            return (
              <div
                key={id}
                style={{
                  borderLeft: '4px solid var(--tone-red)',
                  padding: '8px 12px',
                  margin: '8px 0',
                  lineHeight: 1.65,
                }}
              >
                <strong style={{ color: 'var(--tone-red)' }}>{id} </strong>
                {option && (
                  <>
                    <HighlightedOptionText
                      text={option.text}
                      patternIds={option.pattern}
                      patterns={patterns}
                    />
                    <OptionPatternSignals
                      option={option}
                      questionText={question.question}
                      analytics={analytics}
                    />
                    <PatternEvidenceList option={option} patterns={patterns} />
                  </>
                )}
                {explanation?.reason && <p>{explanation.reason}</p>}
              </div>
            );
          })}
        </>
      )}
      {!!guide?.generalTips?.length && (
        <>
          <h3 style={headingStyle}>Mẹo chung</h3>
          <ul>
            {guide.generalTips.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function App() {
  const [loadedExams, setLoadedExams] = useState<LoadedExam[]>([]);
  const [loadError, setLoadError] = useState('');
  const [settings, setSettings] = useState<PracticeSettings>(() =>
    loadStored(SETTINGS_KEY, DEFAULT_SETTINGS),
  );
  const [session, setSession] = useState<Session | null>(null);
  const [savedSession, setSavedSession] = useState<Session | null>(() =>
    loadStored<Session | null>(SESSION_KEY, null),
  );
  const [sessionContext, setSessionContext] = useState<SessionContext | null>(() =>
    loadStored<SessionContext | null>(SESSION_CONTEXT_KEY, null),
  );
  // This build intentionally exposes only AWS SAA-C03.
  // Ignore stale selections from previously enabled certifications in localStorage.
  const [selectedCertificationId, setSelectedCertificationId] = useState(CERTIFICATIONS[0].id);
  const [selectedExamId, setSelectedExamId] = useState(CERTIFICATIONS[0].exams[0].id);
  const [remaining, setRemaining] = useState(0);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  // Independent learning preference: disable all pattern cues for unbiased self-practice.
  const [showPatterns, setShowPatterns] = useState<boolean>(() =>
    loadStored('certlab-show-patterns-v2', true),
  );
  // Show the per-question study summary from enriched exam JSON.
  const [showStudySummary, setShowStudySummary] = useState<boolean>(() =>
    loadStored('certlab-show-study-summary-v1', false),
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    try {
      localStorage.setItem('certlab-show-patterns-v2', JSON.stringify(showPatterns));
    } catch {
      /* storage may be unavailable */
    }
  }, [showPatterns]);

  useEffect(() => {
    try {
      localStorage.setItem('certlab-show-study-summary-v1', JSON.stringify(showStudySummary));
    } catch {
      /* storage may be unavailable */
    }
  }, [showStudySummary]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      CERTIFICATIONS.flatMap((certification) =>
        certification.exams.map(async (exam) => {
          const response = await fetch(exam.path);
          if (!response.ok) throw new Error(`Không thể tải dữ liệu ${exam.path}`);
          const rawFile = (await response.json()) as AnalyticsExamFile;
          const file = normalizeExamRecognition(rawFile);
          // if (
          //   !Array.isArray(file.questions) ||
          //   file.questions.length < 60 ||
          //   file.questions.length > 200
          // ) {
          //   throw new Error(
          //     `${file.title}: mỗi đề phải có từ 60 đến 200 câu hỏi (hiện có ${file.questions?.length ?? 0}).`,
          //   );
          // }
          if (file.certificationId !== certification.id) {
            throw new Error(
              `certificationId trong ${exam.path} không khớp cấu hình ${certification.id}.`,
            );
          }

          // Missing recognition cues should be visible for QA, but must not prevent an exam loading.
          const uncoveredCorrectOptions = file.questions.flatMap((question) =>
            question.correctAnswers.flatMap((answerId) => {
              const option = question.options.find((item) => item.id === answerId) as
                AnalyticsOption | undefined;
              const recognition = option?.answerRecognition;
              const hasCue = Boolean(
                (option?.pattern?.length ?? 0) > 0 ||
                (recognition?.semanticPatterns?.length ?? 0) > 0 ||
                (recognition?.lexicalPatterns?.length ?? 0) > 0 ||
                (recognition?.recognitionKeywords?.length ?? 0) > 0,
              );
              return hasCue ? [] : [`${question.id}:${answerId}`];
            }),
          );
          if (uncoveredCorrectOptions.length > 0) {
            console.warn(
              `${file.title}: ${uncoveredCorrectOptions.length} đáp án đúng chưa có pattern/keyword. Ví dụ: ${uncoveredCorrectOptions.slice(0, 10).join(', ')}`,
            );
          }

          const recognitionRows = file.answerPatternAnalytics?.questionAnswerRecognition;
          if (Array.isArray(recognitionRows) && recognitionRows.length > 0) {
            const recognizedQuestionIds = new Set(
              recognitionRows.map((row) => row.questionId).filter(Boolean),
            );
            if (
              recognizedQuestionIds.size > 0 &&
              recognizedQuestionIds.size !== file.questions.length
            ) {
              console.warn(
                `${file.title}: questionAnswerRecognition có ${recognizedQuestionIds.size}/${file.questions.length} câu.`,
              );
            }
          }

          return { certificationId: certification.id, file };
        }),
      ),
    )
      .then((files) => {
        if (!cancelled) {
          setLoadedExams(files);
          const initialCert =
            CERTIFICATIONS.find((item) => item.id === selectedCertificationId) ?? CERTIFICATIONS[0];
          const examExists = files.some(
            (item) => item.certificationId === initialCert.id && item.file.id === selectedExamId,
          );
          if (!examExists)
            setSelectedExamId(
              files.find((item) => item.certificationId === initialCert.id)?.file.id ?? '',
            );
        }
      })
      .catch((error: unknown) => {
        if (!cancelled)
          setLoadError(error instanceof Error ? error.message : 'Không thể tải dữ liệu đề thi.');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }, [settings]);
  useEffect(() => {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      if (sessionContext) localStorage.setItem(SESSION_CONTEXT_KEY, JSON.stringify(sessionContext));
      setSavedSession(session);
    }
  }, [session, sessionContext]);

  const selectedCertification =
    CERTIFICATIONS.find((item) => item.id === selectedCertificationId) ?? CERTIFICATIONS[0];
  const availableExams = loadedExams.filter(
    (item) => item.certificationId === selectedCertificationId,
  );
  const selectedExam =
    availableExams.find((item) => item.file.id === selectedExamId)?.file ?? availableExams[0]?.file;
  const activeCertification = sessionContext
    ? (CERTIFICATIONS.find((item) => item.id === sessionContext.certificationId) ??
      selectedCertification)
    : selectedCertification;
  const activeExam = sessionContext
    ? loadedExams.find(
        (item) =>
          item.certificationId === sessionContext.certificationId &&
          item.file.id === sessionContext.examId,
      )?.file
    : selectedExam;

  const submitSession = useCallback((current: Session) => {
    setSession({ ...current, submitted: true });
    setShowSubmitDialog(false);
  }, []);

  useEffect(() => {
    // if (!session || session.submitted) return;
    // const tick = () => {
    //   const elapsed = Math.floor((Date.now() - session.startedAt) / 1000);
    //   const nextRemaining = Math.max(0, session.durationSeconds - elapsed);
    //   setRemaining(nextRemaining);
    //   if (nextRemaining === 0 && session.settings.autoSubmit) submitSession(session);
    // };
    // tick();
    // const timer = window.setInterval(tick, 1000);
    // return () => window.clearInterval(timer);
  }, [session, submitSession]);

  const startSession = (exam: ExamFile, certificationId: string, existing?: Session) => {
    const context = { certificationId, examId: exam.id };
    setSelectedCertificationId(certificationId);
    setSelectedExamId(exam.id);
    setSessionContext(context);
    if (existing) {
      setSession(existing);
      setRemaining(
        Math.max(
          0,
          existing.durationSeconds - Math.floor((Date.now() - existing.startedAt) / 1000),
        ),
      );
      return;
    }

    const questions = exam.questions;
    const indexed = questions.map((question, index) => ({ question, globalIndex: index }));
    const ordered = settings.shuffleQuestions ? shuffle(indexed) : indexed;
    const durationSeconds = (exam.settings?.durationMinutes ?? 130) * 60;
    setSession({
      setNumber: 1,
      questions: ordered.map((item) => item.question),
      globalIndexes: ordered.map((item) => item.globalIndex),
      answers: {},
      optionOrders: Object.fromEntries(
        ordered.map(({ question }) => [
          question.id,
          settings.examMode
            ? shuffle(question.options).map((option) => option.id)
            : question.options.map((option) => option.id),
        ]),
      ),
      confirmed: [],
      currentIndex: 0,
      startedAt: Date.now(),
      durationSeconds,
      settings: { ...settings },
      submitted: false,
    });
    setRemaining(durationSeconds);
  };

  const updateSession = (updater: (current: Session) => Session) => {
    setSession((current) => (current ? updater(current) : current));
  };

  const activeQuestion = session?.questions[session.currentIndex];
  const activeAnswer = activeQuestion ? (session?.answers[activeQuestion.id] ?? []) : [];
  const isConfirmed = Boolean(activeQuestion && session?.confirmed.includes(activeQuestion.id));
  const answeredCount = session
    ? Object.values(session.answers).filter((answers) => answers.length > 0).length
    : 0;
  const correctCount = session
    ? session.questions.filter((question) =>
        sameAnswers(session.answers[question.id] ?? [], question.correctAnswers),
      ).length
    : 0;
  const scorePercent = session?.questions.length
    ? Math.round((correctCount / session.questions.length) * 100)
    : 0;
  const isDark = darkMode;

  const chooseOption = (optionId: string) => {
    if (
      !activeQuestion ||
      !session ||
      session.submitted ||
      (session.settings.examMode && isConfirmed)
    )
      return;
    updateSession((current) => {
      const existing = current.answers[activeQuestion.id] ?? [];
      let next: string[];
      if (activeQuestion.type === 'multi-select') {
        next = existing.includes(optionId)
          ? existing.filter((id) => id !== optionId)
          : [...existing, optionId];
      } else {
        next = [optionId];
      }
      return { ...current, answers: { ...current.answers, [activeQuestion.id]: next } };
    });
  };

  const confirmAnswer = () => {
    if (!activeQuestion || !session || activeAnswer.length === 0) return;
    updateSession((current) => ({
      ...current,
      confirmed: current.confirmed.includes(activeQuestion.id)
        ? current.confirmed
        : [...current.confirmed, activeQuestion.id],
    }));
  };

  const goToQuestion = (index: number) =>
    updateSession((current) => ({
      ...current,
      currentIndex: Math.max(0, Math.min(index, current.questions.length - 1)),
    }));
  const nextQuestion = () => {
    if (!session) return;
    if (session.currentIndex < session.questions.length - 1) goToQuestion(session.currentIndex + 1);
    else setShowSubmitDialog(true);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Enter') return;
      if (isConfirmed) {
        event.preventDefault();
        nextQuestion();
      } else if (activeAnswer.length > 0) {
        event.preventDefault();
        confirmAnswer();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeAnswer, isConfirmed, session]);

  const beginExam = (exam: ExamFile) => {
    const inProgress = (session && !session.submitted) || (savedSession && !savedSession.submitted);
    if (
      inProgress &&
      !window.confirm(
        'Bài thi hiện tại chưa nộp. Bắt đầu đề mới sẽ thay thế tiến độ đang làm. Bạn có muốn tiếp tục?',
      )
    )
      return;
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_CONTEXT_KEY);
    setSavedSession(null);
    setSession(null);
    window.setTimeout(() => startSession(exam, selectedCertificationId), 0);
  };

  const exitToHome = () => {
    if (
      session &&
      !session.submitted &&
      !window.confirm(
        'Tiến độ sẽ được lưu để bạn có thể tiếp tục sau. Quay về trang chọn chứng chỉ?',
      )
    )
      return;
    if (session?.submitted) {
      localStorage.removeItem(SESSION_KEY);
      localStorage.removeItem(SESSION_CONTEXT_KEY);
      setSavedSession(null);
      setSessionContext(null);
    } else if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
      setSavedSession(session);
    }
    setSession(null);
  };

  const clearSessionAndReturnHome = () => {
    localStorage.removeItem(SESSION_KEY);
    localStorage.removeItem(SESSION_CONTEXT_KEY);
    setSavedSession(null);
    setSessionContext(null);
    setSession(null);
  };

  const retryWrongQuestions = () => {
    if (!session?.submitted || !sessionContext) return;
    const wrongItems = getWrongQuestions(session);
    if (wrongItems.length === 0) return;
    const ordered = session.settings.shuffleQuestions ? shuffle(wrongItems) : wrongItems;
    const durationSeconds = Math.max(30 * 60, Math.ceil(ordered.length * 2.0 * 60));
    const retrySession: Session = {
      ...session,
      questions: ordered.map((item) => item.question),
      globalIndexes: ordered.map((item) => item.globalIndex),
      answers: {},
      optionOrders: Object.fromEntries(
        ordered.map(({ question }) => [
          question.id,
          session.settings.examMode
            ? shuffle(question.options).map((option) => option.id)
            : question.options.map((option) => option.id),
        ]),
      ),
      confirmed: [],
      currentIndex: 0,
      startedAt: Date.now(),
      durationSeconds,
      submitted: false,
    };
    setSession(retrySession);
    setRemaining(durationSeconds);
    setShowSubmitDialog(false);
    setSidebarOpen(true);
  };

  if (loadError) {
    return (
      <main className="load-state">
        <div className="load-card">
          <CircleHelp size={34} />
          <h1>Không tải được bộ câu hỏi</h1>
          <p>{loadError}</p>
          <p>Hãy chạy ứng dụng qua Vite, không mở trực tiếp file HTML.</p>
        </div>
      </main>
    );
  }
  if (loadedExams.length === 0) {
    return (
      <main className="load-state">
        <div className="load-card">
          <div className="loader" />
          <h1>Đang tải bộ câu hỏi...</h1>
          <p>
            Đang chuẩn bị {CERTIFICATIONS.reduce((count, item) => count + item.exams.length, 0)}{' '}
            file JSON.
          </p>
        </div>
      </main>
    );
  }

  if (!session) {
    const resumeCertification = sessionContext
      ? CERTIFICATIONS.find((item) => item.id === sessionContext.certificationId)
      : undefined;
    const resumeExam = sessionContext
      ? loadedExams.find(
          (item) =>
            item.certificationId === sessionContext.certificationId &&
            item.file.id === sessionContext.examId,
        )?.file
      : undefined;
    return (
      <main className={`app-shell home-shell ${isDark ? 'dark' : ''}`}>
        <header className="home-header">
          <div className="eyebrow">
            <Layers3 size={15} /> PRACTICE EXAMS
          </div>
          <div className="header-row">
            <div>
              <h1>CERTLAB Practice Center</h1>
              <p className="subtitle">Chọn chứng chỉ và đề thi để bắt đầu luyện tập.</p>
            </div>
            <button
              className="icon-button theme-button"
              aria-label="Đổi giao diện"
              onClick={() => setDarkMode(!darkMode)}
            >
              {isDark ? <Sun /> : <Moon />}
            </button>
          </div>
        </header>

        {savedSession && !savedSession.submitted && resumeExam && resumeCertification && (
          <section className="resume-banner">
            <div className="resume-icon">
              <CircleHelp size={22} />
            </div>
            <div className="resume-copy">
              <strong>Bạn có bài thi chưa hoàn thành — {resumeCertification.title}</strong>
              <span>
                {resumeExam.title} ·{' '}
                {Object.values(savedSession.answers).filter((answers) => answers.length > 0).length}
                /{savedSession.questions.length} câu đã trả lời
              </span>
            </div>
            <button
              className="primary-button"
              onClick={() => startSession(resumeExam, resumeCertification.id, savedSession)}
            >
              <ArrowRight size={18} /> Tiếp tục
            </button>
          </section>
        )}

        <section className="panel">
          <div className="panel-heading">
            <div className="section-icon">
              <Layers3 size={21} />
            </div>
            <div>
              <h2>1. Chọn chứng chỉ</h2>
              <p>{CERTIFICATIONS.length} chứng chỉ hiện có · Có thể mở rộng bằng cấu hình</p>
            </div>
          </div>
          <div className="set-grid">
            {CERTIFICATIONS.map((certification) => (
              <button
                key={certification.id}
                className={`set-card ${selectedCertificationId === certification.id ? 'selected' : ''}`}
                onClick={() => {
                  setSelectedCertificationId(certification.id);
                  const firstExam = loadedExams.find(
                    (item) => item.certificationId === certification.id,
                  )?.file;
                  setSelectedExamId(firstExam?.id ?? certification.exams[0]?.id ?? '');
                }}
              >
                <strong>{certification.title}</strong>
                <span>{certification.description}</span>
              </button>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-heading">
            <div className="section-icon">
              <Layers3 size={21} />
            </div>
            <div>
              <h2>2. Chọn đề thi</h2>
              <p>{availableExams.length} đề thuộc chứng chỉ đã chọn · Mỗi đề gồm 60–200 câu hỏi</p>
            </div>
          </div>
          <div className="set-grid">
            {availableExams.map(({ file }) => (
              <button
                key={file.id}
                className={`set-card ${selectedExam?.id === file.id ? 'selected' : ''}`}
                onClick={() => setSelectedExamId(file.id)}
              >
                <strong>{file.title}</strong>
                <span>
                  {file.questions.length} câu hỏi · {file.settings?.durationMinutes ?? 130} phút
                </span>
              </button>
            ))}
            {availableExams.length === 0 && <p>Chưa có đề thi cho chứng chỉ này.</p>}
          </div>
          <div className="selected-set-footer">
            <span>
              Đã chọn: <strong>{selectedExam?.title ?? 'Chưa có đề thi'}</strong>
              {selectedExam ? ` · ${selectedExam.questions.length} câu hỏi` : ''}
            </span>
            <button
              className="primary-button"
              disabled={!selectedExam}
              onClick={() => selectedExam && beginExam(selectedExam)}
            >
              <ArrowRight size={18} /> Bắt đầu đề thi
            </button>
          </div>
        </section>

        <section className="panel settings-panel">
          <div className="panel-heading">
            <div className="section-icon">
              <Settings2 size={21} />
            </div>
            <div>
              <h2>3. Tùy chọn bài thi</h2>
              <p>Điều chỉnh cách luyện tập trước khi bắt đầu</p>
            </div>
          </div>
          <div className="settings-grid">
            <SettingCard
              icon={<Shuffle size={21} />}
              title="Shuffle Questions"
              description="Randomise question order every session"
              active={settings.shuffleQuestions}
              onToggle={() =>
                setSettings((current) => ({
                  ...current,
                  shuffleQuestions: !current.shuffleQuestions,
                }))
              }
              color="blue"
            />
            <SettingCard
              icon={<Send size={21} />}
              title="Auto-Submit"
              description="Submit automatically when time runs out"
              active={settings.autoSubmit}
              onToggle={() =>
                setSettings((current) => ({ ...current, autoSubmit: !current.autoSubmit }))
              }
              color="coral"
            />
            <SettingCard
              icon={<Layers3 size={21} />}
              title="Pattern Hints"
              description={
                showPatterns
                  ? 'Show Positive and Red Flag highlights with evidence'
                  : 'Hide all Pattern highlights and analytics for independent practice'
              }
              active={showPatterns}
              onToggle={() => setShowPatterns((current) => !current)}
              color="blue"
            />
            <SettingCard
              icon={<CircleHelp size={21} />}
              title="Exam Mode"
              description="Hide answers until you submit, and shuffle answer order"
              active={settings.examMode}
              onToggle={() =>
                setSettings((current) => ({ ...current, examMode: !current.examMode }))
              }
              color="purple"
            />
          </div>
        </section>
        <footer className="home-footer">
          CERTLAB · Dữ liệu câu hỏi được lưu cục bộ trên trình duyệt của bạn.
        </footer>
      </main>
    );
  }

  if (session.submitted) {
    const wrongItems = getWrongQuestions(session);
    const skippedCount = session.questions.filter(
      (question) => (session.answers[question.id] ?? []).length === 0,
    ).length;
    const reviewItems = session.questions.map((question, index) => ({
      question,
      index,
      selected: session.answers[question.id] ?? [],
      correct: sameAnswers(session.answers[question.id] ?? [], question.correctAnswers),
    }));
    return (
      <main className={`app-shell results-shell ${isDark ? 'dark' : ''}`}>
        <header className="results-header">
          <div className="brand-mark">
            CERT<span>LAB</span>
          </div>
          <button className="secondary-button" onClick={clearSessionAndReturnHome}>
            <ArrowLeft size={17} /> Về trang chủ
          </button>
        </header>
        <section className="results-card">
          <div className="trophy-icon">
            <Trophy size={32} />
          </div>
          <p className="result-kicker">{activeExam?.title ?? 'EXAM'} COMPLETED</p>
          <h1>
            {scorePercent >= (activeExam?.settings?.passingScorePercent ?? 72)
              ? 'Làm tốt lắm!'
              : 'Hãy tiếp tục luyện tập!'}
          </h1>
          <p className="result-subtitle">{activeCertification.title}</p>
          <div className="score-ring" style={{ '--score': `${scorePercent}%` } as CSSProperties}>
            <div>
              <strong>{scorePercent}%</strong>
              <span>Điểm số</span>
            </div>
          </div>
          <div className="result-stats">
            <div>
              <strong>{correctCount}</strong>
              <span>Đúng</span>
            </div>
            <div>
              <strong>{wrongItems.length}</strong>
              <span>Sai</span>
            </div>
            <div>
              <strong>{skippedCount}</strong>
              <span>Bỏ qua</span>
            </div>
          </div>
          <div className="result-actions">
            <button
              className="secondary-button"
              disabled={wrongItems.length === 0}
              onClick={retryWrongQuestions}
            >
              <RotateCcw size={17} /> Làm lại câu sai ({wrongItems.length})
            </button>
            <button className="primary-button" onClick={() => activeExam && beginExam(activeExam)}>
              <RotateCcw size={17} /> Làm lại đề này
            </button>
            <button className="secondary-button" onClick={clearSessionAndReturnHome}>
              Chọn đề khác
            </button>
          </div>
        </section>
        <section className="panel review-panel">
          <div className="panel-heading">
            <div className="section-icon">
              <CheckCircle2 size={21} />
            </div>
            <div>
              <h2>Review câu trả lời</h2>
              <p>Tổng hợp đáp án đã chọn và trạng thái đúng/sai của từng câu.</p>
            </div>
          </div>
          <div className="review-list">
            {reviewItems.map(({ question, index, selected, correct }) => (
              <div
                className={`review-row ${correct ? 'is-correct' : selected.length === 0 ? 'is-skipped' : 'is-wrong'}`}
                key={question.id}
              >
                <span className="review-status">
                  {correct ? <Check size={16} /> : selected.length === 0 ? '–' : <X size={16} />}
                </span>
                <span className="review-text">
                  <strong>Câu {index + 1}</strong>
                  <span>{question.question}</span>
                </span>
                <span className="review-answer">
                  {selected.length ? selected.join(', ') : 'Chưa trả lời'}
                </span>
              </div>
            ))}
          </div>
        </section>
      </main>
    );
  }

  if (!activeQuestion) return null;
  const correct = sameAnswers(activeAnswer, activeQuestion.correctAnswers);
  const revealAnswer = !session.settings.examMode && isConfirmed;
  const questionStatus = (question: Question) => {
    if (session.confirmed.includes(question.id) && !session.settings.examMode)
      return sameAnswers(session.answers[question.id] ?? [], question.correctAnswers)
        ? 'correct'
        : 'wrong';
    return (session.answers[question.id] ?? []).length > 0 ? 'answered' : 'empty';
  };
  const optionOrder = session.optionOrders?.[activeQuestion.id];
  const visibleOptions = optionOrder
    ? [...activeQuestion.options].sort(
        (a, b) => optionOrder.indexOf(a.id) - optionOrder.indexOf(b.id),
      )
    : activeQuestion.options;

  return (
    <main className={`app-shell exam-shell ${isDark ? 'dark' : ''}`}>
      <style>{`
        /* Color tokens: every text/background pair below is defined once per mode. */
        .app-shell.exam-shell { color-scheme:light; --guide-text:#1f2937; --guide-muted:#4b5b73; --guide-card:#f6f8fc; --guide-border:#cbd5e3; --border-color:#cbd5e3; --surface-secondary:#f3f6fb; --exam-surface:#ffffff; --option-surface:#ffffff; --option-selected:#e3edff; --option-correct:#ddf5e8; --option-wrong:#fde5e3; --tone-blue:#1d4ed8; --tone-green:#0b6140; --tone-amber:#744700; --tone-orange:#8a3b05; --tone-red:#a61b12; --mark-pattern-bg:#fde68a; --mark-pattern-text:#422006; --mark-keyword-bg:#cfe8ff; --mark-keyword-text:#0b3b66; --mark-red-bg:#fdd5d2; --mark-red-text:#7f1d1d; }
        .app-shell.exam-shell.dark { color-scheme:dark; --guide-text:#e8edf7; --guide-muted:#b4c0d4; --guide-card:#101522; --guide-border:#3a465c; --border-color:#3a465c; --surface-secondary:#1e2738; --exam-surface:#171e2c; --option-surface:#1c2535; --option-selected:#1f3763; --option-correct:#143d2e; --option-wrong:#4a2024; --tone-blue:#8fbcff; --tone-green:#6ee0ab; --tone-amber:#f0cf6a; --tone-orange:#f4b274; --tone-red:#ff9a94; --mark-pattern-bg:#5a4a0c; --mark-pattern-text:#ffe98a; --mark-keyword-bg:#123f5e; --mark-keyword-text:#a9e0ff; --mark-red-bg:#5c2023; --mark-red-text:#ffc2be; }
        .exam-shell .question-card { background:var(--exam-surface); color:var(--guide-text); }
        .exam-shell .question-meta { color:var(--guide-muted); }
        .exam-shell .options-list .option-row { background:var(--option-surface); border-color:var(--guide-border); color:var(--guide-text); opacity:1; }
        .exam-shell .options-list .option-row.selected { background:var(--option-selected); border-color:var(--tone-blue); }
        .exam-shell .options-list .option-row.option-correct { background:var(--option-correct); border-color:var(--tone-green); }
        .exam-shell .options-list .option-row.option-wrong { background:var(--option-wrong); border-color:var(--tone-red); }
        .exam-shell .options-list .option-row .option-text { color:inherit; }
        .exam-shell .answer-feedback { color:var(--guide-text); }
        .exam-shell .answer-feedback.feedback-correct { background:var(--option-correct); }
        .exam-shell .answer-feedback.feedback-wrong { background:var(--option-wrong); }
        .exam-shell .answer-feedback .answer-explanation { background:var(--exam-surface); }
        .exam-shell .answer-feedback > span > mark { background:var(--mark-pattern-bg); color:var(--mark-pattern-text); }
        .exam-shell .multi-hint { color:var(--guide-muted); }
        .question-prompt { display:grid; gap:12px; min-width:0; margin:12px 0 18px; }
        .question-prompt-text { margin:0; white-space:pre-wrap; overflow-wrap:anywhere; font-size:15px; line-height:1.75; color:var(--guide-text,#202938); }
        .question-code-block { min-width:0; overflow:hidden; border:1px solid #344155; border-radius:11px; background:#111827; color:#e5e7eb; box-shadow:0 5px 18px rgba(0,0,0,.12); }
        .question-code-header { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:9px 13px; border-bottom:1px solid #303b4d; background:#172235; }
        .question-code-language { color:#a9c7f5; font:700 11px/1.4 ui-monospace,SFMono-Regular,Consolas,monospace; text-transform:uppercase; letter-spacing:.06em; }
        .question-code-copy { display:inline-flex; align-items:center; gap:6px; border:1px solid #43516a; border-radius:6px; padding:5px 8px; background:#202d41; color:#dce6f5; font-size:11px; cursor:pointer; }
        .question-code-copy:hover { background:#2a3a53; }
        .question-code-pre { margin:0; padding:13px 0; overflow-x:auto; tab-size:4; font:12.5px/1.7 ui-monospace,SFMono-Regular,Consolas,monospace; }
        .question-code-pre code { display:block; min-width:max-content; }
        .question-code-line { display:grid; grid-template-columns:auto 1fr; min-height:1.7em; padding:0 15px; white-space:pre; }
        .question-code-line-number { width:28px; padding-right:12px; color:#94a3b8; text-align:right; user-select:none; }
        .question-content-image { display:block; max-width:100%; height:auto; border:1px solid var(--border-color,#d7dce2); border-radius:9px; }
        .answer-explanation-content .question-prompt { margin:0; gap:9px; }
        .answer-explanation-content .question-prompt-text { color:var(--guide-text,#e8edf7); font-size:13px; }
        .study-guide-line { display:grid; grid-template-columns: 150px minmax(0,1fr); gap:12px; margin:8px 0; align-items:start; }
        .study-guide-line > span { color:var(--guide-muted); font:700 12px/1.5 ui-monospace,monospace; letter-spacing:.06em; }
        .study-guide-line p { margin:0; line-height:1.65; overflow-wrap:anywhere; }
        .study-guide mark { background:var(--mark-pattern-bg); color:var(--mark-pattern-text); padding:1px 4px; border-radius:3px; }
        .study-guide-empty,.study-guide-muted { color:var(--guide-muted); font-size:.92em; }
        .study-guide-empty { margin:0; }
        .study-guide p { line-height:1.65; }
        .practice-mode-indicator { display:inline-flex; align-items:center; margin-left:8px; padding:3px 8px; border-radius:999px; font-size:11px; font-weight:700; }
        .practice-mode-indicator.with-patterns { color:var(--tone-amber); background:rgba(230,200,79,.12); border:1px solid rgba(230,200,79,.35); }
        .practice-mode-indicator.without-patterns { color:var(--tone-green); background:rgba(65,180,125,.12); border:1px solid rgba(65,180,125,.35); }
        .pattern-red { background:var(--mark-red-bg); color:var(--mark-red-text); outline:1px solid rgba(255,75,75,.45); border-radius:3px; padding:0 2px; font-weight:800; }
        .pattern-positive { background:var(--mark-pattern-bg); color:var(--mark-pattern-text); outline:1px solid rgba(255,220,65,.55); border-radius:3px; padding:0 2px; font-weight:800; }
        .recognition-keyword-highlight { background:var(--mark-keyword-bg); color:var(--mark-keyword-text); outline:1px solid rgba(75,190,255,.65); border-radius:3px; padding:0 3px; font-weight:900; text-decoration:underline; text-decoration-thickness:1px; text-underline-offset:2px; }
        .semantic-pattern-highlight { background:var(--mark-pattern-bg); color:var(--mark-pattern-text); outline:1px solid rgba(255,215,55,.78); border-radius:3px; padding:0 3px; font-weight:900; box-decoration-break:clone; -webkit-box-decoration-break:clone; }
        .pattern-stat-pill { display:inline-flex; flex-wrap:wrap; gap:7px; align-items:center; border:1px solid #a64f4b; color:var(--tone-red); background:rgba(130,35,35,.12); border-radius:8px; padding:5px 10px; margin:6px 6px 2px 0; font:600 12px/1.5 ui-monospace,monospace; }
        .pattern-stat-pill span { opacity:.9; }
        .pattern-stat-exception { border-color:#b58b29; color:var(--tone-amber); background:rgba(181,139,41,.08); }

        .option-pattern-evidence { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
        .pattern-evidence-card { flex:1 1 240px; min-width:220px; max-width:100%; border:1px solid var(--guide-border,#39445a); border-radius:8px; padding:6px 9px; background:rgba(120,130,150,.06); font-size:11px; }
        .pattern-evidence-card.is-positive { border-left:3px solid #d7b93e; }
        .pattern-evidence-card.is-red { border-left:3px solid #df6868; }
        .pattern-evidence-card summary { cursor:pointer; display:flex; justify-content:space-between; gap:8px; font-weight:700; }
        .pattern-evidence-card summary small { color:var(--guide-muted); white-space:nowrap; }
        .pattern-evidence-metrics { display:flex; flex-wrap:wrap; gap:6px 12px; margin-top:8px; color:var(--guide-muted,#a8b5ca); }
        .pattern-evidence-metrics b { color:var(--guide-text,#e8edf7); }
        .pattern-evidence-warning { margin-top:7px; color:var(--tone-amber); line-height:1.45; }
        .pattern-evidence-note { margin-top:5px; color:var(--guide-muted); }
        .pattern-corpus-summary { display:grid; grid-template-columns:repeat(auto-fit,minmax(125px,1fr)); gap:8px; margin-bottom:10px; }
        .pattern-corpus-summary div { display:flex; flex-direction:column; gap:2px; padding:10px; border:1px solid var(--guide-border,#30384a); border-radius:9px; background:var(--guide-card,#101522); }
        .pattern-corpus-summary b { font-size:18px; }
        .pattern-corpus-summary span,.pattern-corpus-disclaimer { font-size:11px; color:var(--guide-muted,#a8b5ca); }
        .pattern-corpus-disclaimer { line-height:1.5; margin:0 0 12px; }
        .pattern-limitations { margin:8px 0 18px; font-size:12px; color:var(--guide-muted,#a8b5ca); }
        .pattern-limitations summary { cursor:pointer; font-weight:700; }
        .pattern-limitations li { margin:5px 0; }
        .option-pattern-signals { display:flex; flex-wrap:wrap; align-items:flex-start; gap:7px; margin:10px 0 8px; font-size:12px; color:var(--guide-muted,#a8b5ca); width:100%; }
        .correct-answer-hint { margin:18px 0 8px; padding:14px 16px; border:1px solid rgba(85,214,154,.42); border-left:4px solid #55d69a; border-radius:10px; background:rgba(55,170,115,.075); }
        .correct-answer-hint-title { margin-bottom:10px; color:var(--tone-green); font-size:12px; font-weight:900; letter-spacing:.08em; }
        .correct-answer-hint-empty { margin:6px 0 0; color:var(--tone-orange); font-size:12px; }
        .answer-explanation { display:block; flex-basis:100%; margin-top:12px; padding:12px 14px; border:1px solid rgba(99,155,225,.32); border-left:3px solid #6da8ed; border-radius:9px; background:rgba(75,130,205,.08); white-space:normal; }
        .answer-explanation-title { display:block; margin-bottom:6px; color:var(--tone-blue); font-size:11px; font-weight:900; letter-spacing:.08em; }
        .answer-explanation p { margin:0; color:var(--guide-text,#e8edf7); font-size:13px; line-height:1.7; white-space:pre-wrap; overflow-wrap:anywhere; }

        .correct-answer-hint-option { display:grid; grid-template-columns:28px minmax(0,1fr); gap:10px; align-items:start; }
        .correct-answer-hint-option + .correct-answer-hint-option { margin-top:12px; padding-top:12px; border-top:1px solid rgba(85,214,154,.2); }
        .correct-answer-hint-letter { color:var(--tone-green); font-size:14px; }
        .correct-answer-hint-content { min-width:0; }
        .correct-answer-hint-text { line-height:1.65; overflow-wrap:anywhere; }
        .correct-answer-hint .option-pattern-signals { margin:9px 0 0; }

        .option-pattern-signals > b { font-size:11px; letter-spacing:.04em; text-transform:uppercase; }
        .option-pattern-chips,.pattern-family-chips { display:flex; flex-wrap:wrap; gap:6px; }
        .option-pattern-chips span { display:inline-flex; padding:4px 8px; border:1px solid rgba(91,160,255,.38); border-radius:999px; background:rgba(68,139,255,.12); color:var(--guide-text,#dce9ff); font-size:11px; font-weight:700; }
        .option-pattern-chips span.from-question { border-style:dashed; border-color:rgba(230,190,75,.55); background:rgba(230,190,75,.10); color:var(--tone-amber); }
        .pattern-family-list { margin:14px 0 18px; padding:13px; border:1px solid var(--guide-border,#30384a); border-radius:10px; background:var(--guide-card,#101522); }
        .pattern-family-list > b { display:block; margin-bottom:10px; font-size:12px; }
        .pattern-family-chips span { display:inline-flex; align-items:center; gap:7px; padding:5px 8px; border-radius:7px; background:rgba(120,140,170,.13); font-size:11px; }
        .pattern-family-chips small { color:var(--guide-muted); font-variant-numeric:tabular-nums; }
        .pattern-limitations p { margin:8px 0; line-height:1.6; }
        .recognition-quality { display:inline-block; margin:6px 0; padding:3px 7px; border-radius:6px; font-size:11px; font-weight:700; }
        .quality-strong { color:var(--tone-green); background:rgba(50,155,112,.12); }
        .quality-moderate { color:var(--tone-amber); background:rgba(181,139,41,.12); }
        .quality-low { color:var(--tone-orange); background:rgba(210,120,45,.12); }
        .recognition-evidence { margin-top:8px; font-size:11px; }
        .recognition-evidence summary { cursor:pointer; font-weight:700; }
        .recognition-evidence-row { display:grid; gap:3px; padding:7px 0; border-bottom:1px solid var(--guide-border,#30384a); }
        .recognition-evidence-row span,.recognition-evidence-row small,.recognition-warning { color:var(--guide-muted,#a8b5ca); }
        .recognition-warning { display:block; margin-top:7px; line-height:1.5; }
        .answer-recognition { margin-top:10px; padding:10px 12px; border:1px solid rgba(85,214,154,.35); border-radius:8px; background:rgba(55,170,115,.07); font-size:12px; }
        .answer-recognition > strong { display:block; margin-bottom:7px; color:var(--tone-green); }
        .recognition-keywords { display:flex; flex-wrap:wrap; gap:6px; }
        .recognition-keywords mark { padding:3px 7px; border-radius:5px; background:rgba(85,214,154,.18); color:var(--guide-text,#e8edf7); font-weight:700; overflow-wrap:anywhere; }
        .recognition-pattern-line { margin-top:7px; color:var(--guide-muted,#a8b5ca); line-height:1.5; overflow-wrap:anywhere; }
        .recognition-pattern-line b { color:var(--guide-text,#e8edf7); }

        .pattern-stat-positive { border-color:#329b70; color:var(--tone-green); background:rgba(50,155,112,.10); }
        .red-flag-list { padding-left:22px; }
        .red-flag-list li { margin:12px 0; line-height:1.7; }
        .qa-relations { margin:18px 0 24px; padding:16px; border:1px solid var(--guide-border,#354158); border-radius:14px; background:linear-gradient(145deg,rgba(64,116,190,.10),rgba(64,116,190,.025)); }
        .qa-relations-heading { display:flex; justify-content:space-between; align-items:center; gap:12px; margin-bottom:12px; }
        .qa-eyebrow { color:var(--tone-blue); font:800 10px/1.4 ui-monospace,monospace; letter-spacing:.13em; }
        .qa-relations-heading h3 { margin:3px 0 0; font-size:16px; color:var(--guide-text,#e8edf7); }
        .qa-count { color:var(--guide-muted,#a8b5ca); font-size:10px; white-space:nowrap; }
        .qa-relation-card { padding:13px; margin-top:10px; border:1px solid var(--guide-border,#354158); border-radius:10px; background:var(--guide-card,#101522); }
        .qa-relation-card.is-low-confidence { border-style:dashed; }
        .qa-relation-topline { display:flex; justify-content:space-between; align-items:center; gap:10px; margin-bottom:10px; font-size:12px; }
        .qa-confidence { border-radius:999px; padding:3px 8px; font-size:10px; font-weight:800; background:rgba(230,190,75,.12); color:var(--tone-amber); }
        .confidence-strong { color:var(--tone-green); background:rgba(65,190,130,.12); }
        .confidence-low { color:var(--tone-orange); background:rgba(220,140,65,.12); }
        .qa-signal-grid { display:grid; grid-template-columns:minmax(0,1fr) 24px minmax(0,1fr); gap:9px; align-items:stretch; }
        .qa-signal { min-width:0; padding:10px; border-radius:8px; background:rgba(125,145,175,.08); }
        .qa-signal > span { display:block; font-size:9px; font-weight:900; letter-spacing:.08em; color:var(--guide-muted,#a8b5ca); }
        .qa-signal p { margin:6px 0 0; line-height:1.55; font-size:13px; overflow-wrap:anywhere; }
        .question-signal { border-left:3px solid #69aaf2; }
        .answer-signal { border-left:3px solid #55c995; }
        .qa-arrow { display:grid; place-items:center; color:var(--tone-blue); font-size:20px; }
        .qa-differentiator { margin:10px 0 0; padding:8px 10px; border-radius:7px; background:rgba(90,150,225,.08); color:var(--guide-text,#e8edf7); font-size:12px; font-weight:700; overflow-wrap:anywhere; }
        .qa-why,.qa-distractor p,.qa-quality-note { margin:9px 0 0; color:var(--guide-muted,#a8b5ca); font-size:12px; line-height:1.6; }
        .qa-why b { color:var(--guide-text,#e8edf7); }
        .qa-distractor { margin-top:8px; font-size:12px; }
        .qa-distractor summary { cursor:pointer; color:var(--tone-amber); font-weight:700; }
        .qa-quality-note { padding:8px 10px; border-radius:7px; background:rgba(220,140,65,.08); color:var(--tone-amber); }
        @media (max-width:640px) { .study-guide-line { grid-template-columns:1fr; gap:4px; } .qa-relations { padding:12px; } .qa-signal-grid { grid-template-columns:1fr; } .qa-arrow { transform:rotate(90deg); height:14px; } .qa-relations-heading { align-items:flex-start; } }
      `}</style>
      <header className="exam-topbar">
        <button className="brand-mark" onClick={exitToHome} aria-label="Về trang chủ">
          CERT<span>LAB</span>
        </button>
        <div className={`timer-pill ${remaining < 300 ? 'timer-warning' : ''}`}>
          <Clock3 size={18} /> {formatTime(remaining)}
        </div>
        <div className="top-actions">
          <button
            className="icon-button"
            aria-label="Đổi giao diện"
            onClick={() => setDarkMode(!darkMode)}
          >
            {isDark ? <Sun /> : <Moon />}
          </button>
          <button
            className="secondary-button fullscreen-button"
            onClick={() =>
              document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen?.()
            }
          >
            <Maximize size={16} /> Fullscreen
          </button>
        </div>
      </header>
      <div className={`exam-layout ${sidebarOpen ? '' : 'sidebar-collapsed'}`}>
        {sidebarOpen && (
          <aside className="question-sidebar">
            <div className="sidebar-heading">
              <span>▥ &nbsp; QUESTION MAP</span>
              <button onClick={() => setSidebarOpen(false)} aria-label="Thu gọn danh sách">
                <ArrowLeft size={17} />
              </button>
            </div>
            <div className="progress-area">
              <div>
                <span>PROGRESS</span>
                <strong>
                  {answeredCount}
                  <small>/{session.questions.length}</small>
                </strong>
              </div>
              <div className="progress-track">
                <span style={{ width: `${(answeredCount / session.questions.length) * 100}%` }} />
              </div>
            </div>
            <div className="question-map">
              {session.questions.map((question, index) => (
                <button
                  key={question.id}
                  onClick={() => goToQuestion(index)}
                  className={`map-number ${index === session.currentIndex ? 'current' : ''} ${questionStatus(question)}`}
                  title={`Câu ${index + 1}`}
                >
                  {session.globalIndexes[index] + 1}
                </button>
              ))}
            </div>
            <div className="map-legend">
              <span>
                <i className="legend-current" />
                Current
              </span>
              <span>
                <i className="legend-correct" />
                Correct
              </span>
              <span>
                <i className="legend-wrong" />
                Wrong
              </span>
              <span>
                <i className="legend-empty" />
                Not done
              </span>
            </div>
            <button className="submit-sidebar" onClick={() => setShowSubmitDialog(true)}>
              <Send size={16} /> SUBMIT
            </button>
          </aside>
        )}
        {!sidebarOpen && (
          <button className="reopen-sidebar" onClick={() => setSidebarOpen(true)}>
            <Layers3 size={17} /> Câu hỏi
          </button>
        )}
        <section className="question-card">
          <div className="question-card-header">
            <span className="certification-chip">
              <Layers3 size={14} /> {activeCertification.title}
            </span>
            <span className="answered-chip">
              <CheckCircle2 size={14} /> {answeredCount} answered
            </span>
            <strong>
              Q{session.currentIndex + 1} / {session.questions.length}
            </strong>
          </div>
          <div className="question-content">
            <div className="question-meta">
              <span>
                {activeExam?.title ?? 'EXAM'} · CÂU {session.currentIndex + 1}/
                {session.questions.length}
              </span>
              <span
                className={`practice-mode-indicator ${showPatterns ? 'with-patterns' : 'without-patterns'}`}
              >
                {showPatterns ? 'Pattern hints: ON' : 'Tự luyện: không dùng Pattern'}
              </span>
              {activeQuestion.type === 'multi-select' && (
                <span className="select-hint">
                  Choose {activeQuestion.selectCount ?? activeQuestion.correctAnswers.length}
                </span>
              )}
            </div>
            <QuestionPrompt question={activeQuestion} />
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                margin: '18px 0 12px',
              }}
            >
              <button
                type="button"
                role="switch"
                aria-checked={showStudySummary}
                aria-label="Hiển thị tóm tắt đề, đáp án đúng và Tips and tricks"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  border: 0,
                  borderRadius: 999,
                  padding: '6px 10px',
                  minWidth: 68,
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                  color: '#fff',
                  background: showStudySummary ? '#117a52' : '#5b6472',
                  fontSize: 11,
                  fontWeight: 700,
                }}
                onClick={() => setShowStudySummary((current) => !current)}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: '50%',
                    background: '#fff',
                    display: 'inline-block',
                  }}
                />
                <span>{showStudySummary ? 'ON' : 'OFF'}</span>
              </button>
              <span style={{ fontSize: 13, fontWeight: 600 }}>Gợi ý học tập cho câu hỏi</span>
            </div>
            {showStudySummary &&
              (() => {
                const studyQuestion = activeQuestion as StudySummaryQuestion;
                const summarySections = [
                  { title: 'TÓM TẮT ĐỀ', content: studyQuestion['tóm tắt đề'] },
                  { title: 'TÓM TẮT ĐÁP ÁN ĐÚNG', content: studyQuestion['tóm tắt đáp án đúng'] },
                  { title: 'TIPS AND TRICKS', content: studyQuestion['Tips and tricks'] },
                ].filter(
                  (section) => typeof section.content === 'string' && section.content.trim(),
                );
                return (
                  <section
                    aria-label="Tóm tắt và mẹo làm bài"
                    style={{ display: 'grid', gap: 10, margin: '0 0 18px' }}
                  >
                    {summarySections.length > 0 ? (
                      summarySections.map((section) => (
                        <article
                          key={section.title}
                          style={{
                            padding: 14,
                            borderRadius: 10,
                            border: '1px solid var(--border-color, #d7dce2)',
                            background: 'var(--surface-secondary, rgba(127,127,127,0.06))',
                          }}
                        >
                          <h3
                            style={{
                              margin: '0 0 7px',
                              fontSize: 12,
                              letterSpacing: '.04em',
                              fontWeight: 750,
                            }}
                          >
                            {section.title}
                          </h3>
                          <p style={{ margin: 0, whiteSpace: 'pre-wrap', lineHeight: 1.6 }}>
                            {section.content}
                          </p>
                        </article>
                      ))
                    ) : (
                      <p
                        style={{
                          margin: 0,
                          padding: 12,
                          borderRadius: 8,
                          background: 'rgba(127,127,127,0.08)',
                        }}
                      >
                        Câu hỏi này chưa có dữ liệu tóm tắt. Hãy sử dụng file JSON đã bổ sung 3
                        trường học tập.
                      </p>
                    )}
                  </section>
                );
              })()}
            {activeQuestion.type === 'multi-select' && (
              <p className="multi-hint">
                Select {activeQuestion.selectCount ?? activeQuestion.correctAnswers.length} answers.
              </p>
            )}
            <div className="options-list">
              {visibleOptions.map((option) => {
                const selected = activeAnswer.includes(option.id);
                const isCorrectOption =
                  revealAnswer && activeQuestion.correctAnswers.includes(option.id);
                const isWrongOption =
                  revealAnswer && selected && !activeQuestion.correctAnswers.includes(option.id);
                return (
                  <button
                    key={option.id}
                    disabled={session.settings.examMode && isConfirmed}
                    className={`option-row ${selected ? 'selected' : ''} ${isCorrectOption ? 'option-correct' : ''} ${isWrongOption ? 'option-wrong' : ''}`}
                    onClick={() => chooseOption(option.id)}
                  >
                    <span className="option-letter">{option.id}</span>
                    <span className="option-text">
                      {showPatterns ? (
                        <HighlightedOptionText
                          text={option.text}
                          patternIds={(option as AnalyticsOption).pattern ?? []}
                          patterns={
                            (activeExam as AnalyticsExamFile | undefined)?.answerPatternAnalytics
                              ?.patterns ?? []
                          }
                          keywordPhrases={
                            (option as AnalyticsOption).answerRecognition?.recognitionKeywords ?? []
                          }
                        />
                      ) : (
                        option.text
                      )}
                    </span>
                    {selected && !revealAnswer && (
                      <span className="selected-check">
                        <Check size={16} />
                      </span>
                    )}
                    {isCorrectOption && <Check size={17} className="result-check" />}
                    {isWrongOption && <X size={17} className="result-x" />}
                  </button>
                );
              })}
            </div>
            {showPatterns ? (
              <CorrectAnswerHint
                question={activeQuestion as AnalyticsQuestion}
                patterns={
                  (activeExam as AnalyticsExamFile | undefined)?.answerPatternAnalytics?.patterns ??
                  []
                }
                analytics={(activeExam as AnalyticsExamFile | undefined)?.answerPatternAnalytics}
              />
            ) : null}
            {!!0 && (
              <>
                <div
                  className={`answer-feedback ${correct ? 'feedback-correct' : 'feedback-wrong'}`}
                >
                  <strong>
                    {correct ? (
                      <>
                        <CheckCircle2 size={17} /> Chính xác
                      </>
                    ) : (
                      <>
                        <X size={17} /> Chưa đúng
                      </>
                    )}
                  </strong>
                  <span>
                    Đáp án: <mark>{activeQuestion.correctAnswers.join(', ')}</mark>
                    {!correct && activeAnswer.length > 0 && (
                      <> · Bạn chọn {activeAnswer.join(', ')}</>
                    )}
                  </span>
                  {activeQuestion?.explanation && (
                    <div className="answer-explanation">
                      <strong className="answer-explanation-title">EXPLANATION · GIẢI THÍCH</strong>
                      <div className="answer-explanation-content">
                        <QuestionPrompt
                          question={
                            { ...activeQuestion, question: activeQuestion.explanation } as Question
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>
                <StudyGuidePanel
                  question={activeQuestion as AnalyticsQuestion}
                  selectedAnswers={activeAnswer}
                  patterns={
                    showPatterns
                      ? ((activeExam as AnalyticsExamFile | undefined)?.answerPatternAnalytics
                          ?.patterns ?? [])
                      : []
                  }
                  analytics={
                    showPatterns
                      ? (activeExam as AnalyticsExamFile | undefined)?.answerPatternAnalytics
                      : undefined
                  }
                />
              </>
            )}
            <div className="question-actions">
              <button
                className="secondary-button question-map-button"
                onClick={() => setSidebarOpen(!sidebarOpen)}
              >
                <Layers3 size={17} /> Question map
              </button>
              <div className="center-actions">
                <button
                  className="round-button"
                  onClick={() => setSidebarOpen(!sidebarOpen)}
                  aria-label="Question map"
                >
                  <span>▦</span>
                </button>

                {!session.settings.examMode && !isConfirmed ? (
                  <button
                    className="confirm-button"
                    disabled={activeAnswer.length === 0}
                    onClick={confirmAnswer}
                  >
                    <CheckCircle2 size={17} /> Confirm
                  </button>
                ) : (
                  <button className="next-button" onClick={nextQuestion}>
                    {session.currentIndex === session.questions.length - 1 ? 'Submit' : 'Next'}{' '}
                    <ArrowRight size={17} />
                  </button>
                )}
              </div>
              <div className="right-actions">
                <button
                  className="ask-ai-button"
                  onClick={() =>
                    window.alert(
                      'Tính năng Ask AI chưa được kết nối. Bạn có thể bổ sung API backend sau.',
                    )
                  }
                >
                  <span className="ai-mark">✳</span> Ask AI
                </button>
              </div>
            </div>
          </div>
        </section>
      </div>
      {showSubmitDialog && (
        <div className="modal-backdrop" role="presentation">
          <div
            className="confirm-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="submit-title"
          >
            <button
              className="modal-close"
              onClick={() => setShowSubmitDialog(false)}
              aria-label="Đóng"
            >
              <X size={18} />
            </button>
            <div className="modal-icon">
              <Send size={22} />
            </div>
            <h2 id="submit-title">Nộp bài thi?</h2>
            <p>
              Bạn đã trả lời {answeredCount}/{session.questions.length} câu. Sau khi nộp, hệ thống
              sẽ hiển thị kết quả và cho phép xem lại đáp án.
            </p>
            <div className="modal-actions">
              <button className="secondary-button" onClick={() => setShowSubmitDialog(false)}>
                Tiếp tục làm bài
              </button>
              <button className="primary-button" onClick={() => submitSession(session)}>
                Nộp bài
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function SettingCard({
  icon,
  title,
  description,
  active,
  onToggle,
  color,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  active: boolean;
  onToggle: () => void;
  color: string;
}) {
  return (
    <button className={`setting-card ${active ? 'active' : ''}`} onClick={onToggle}>
      <span className={`setting-icon ${color}`}>{icon}</span>
      <span className="setting-copy">
        <strong>{title}</strong>
        <span>{description}</span>
      </span>
      <span className={`toggle ${active ? 'on' : ''}`}>
        <i />
      </span>
    </button>
  );
}

export default App;
