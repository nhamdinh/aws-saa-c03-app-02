import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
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
  {
    id: 'claude-certified-developer-professional',
    title: 'Claude Certified Associate – Foundations',
    description: 'Claude AI fluency, prompt engineering and responsible use',
    exams: [
      {
        id: 'claude-associate-exam-01',
        path: '/data/Claude-Certified-Developer-Professional-exam-01-v1.2-restored-recognition-keywords.json',
      },
    ],
  },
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
  return `${hours > 0 ? `${String(hours).padStart(2, '0')}:` : ''}${String(minutes).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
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
  methodology?: { limitations?: string[]; interpretation?: string };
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
type AnalyticsQuestion = Question & {
  metadata?: { domain?: string; difficulty?: string; tags?: string[] };
  studyGuide?: StudyGuideData | null;
};
type AnalyticsExamFile = ExamFile & {
  answerPatternAnalytics?: PatternAnalytics & {
    questionAnswerRecognition?: {
      coveredQuestionCount?: number;
      totalQuestionCount?: number;
      coveragePercent?: number;
    };
  };
};

function HighlightedOptionText({
  text,
  patternIds = [],
  patterns = [],
  keywordPhrases = [],
}: {
  text: string;
  patternIds?: string[];
  patterns?: AnswerPattern[];
  keywordPhrases?: string[];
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
  const matches = [...patternMatches, ...keywordMatches].sort(
    (a, b) => a.start - b.start || b.end - a.end || (a.kind === 'keyword' ? -1 : 1),
  );

  if (!matches.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.start < cursor) return;
    if (match.start > cursor) parts.push(text.slice(cursor, match.start));
    const className =
      match.kind === 'keyword'
        ? 'recognition-keyword-highlight'
        : match.classification === 'positive'
          ? 'pattern-positive'
          : 'pattern-red';
    const title =
      match.kind === 'keyword'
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
      {/* <h3 style={headingStyle}>Bằng chứng Pattern trong bộ đề</h3>
      {analytics?.summary && (
        <div className="pattern-corpus-summary">
          <div>
            <b>{analytics.summary.patternMatcherCount ?? patterns.length}</b>
            <span>Matchers</span>
          </div>
          <div>
            <b>{analytics.summary.patternFamilyCount ?? analytics.patternFamilies?.length ?? 0}</b>
            <span>Pattern families</span>
          </div>
          <div>
            <b>{analytics.summary.correctOptionCount ?? '—'}</b>
            <span>Đáp án đúng đã phân tích</span>
          </div>
          <div>
            <b>{analytics.summary.incorrectOptionCount ?? '—'}</b>
            <span>Đáp án sai đã phân tích</span>
          </div>
        </div>
      )} */}
      <p className="pattern-corpus-disclaimer">
        Số liệu mô tả mối liên hệ trong bộ đề này, không phải xác suất chắc chắn. Đáp án đúng vẫn
        được xác định bằng answer key.
      </p>
      {analytics?.methodology?.limitations?.length ? (
        <details className="pattern-limitations">
          <summary>Giới hạn của Pattern Analytics</summary>
          <ul>
            {analytics.methodology.limitations.slice(0, 5).map((item, i) => (
              <li key={i}>{item}</li>
            ))}
          </ul>
        </details>
      ) : null}
      <h3 style={headingStyle}>Mẹo cho câu này</h3>
      <div style={cardStyle}>
        <strong style={{ color: '#83a8ff', display: 'block', marginBottom: 12 }}>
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
                  borderLeft: '4px solid #ff817b',
                  padding: '8px 12px',
                  margin: '8px 0',
                  lineHeight: 1.65,
                }}
              >
                <strong style={{ color: '#ff817b' }}>{id} </strong>
                {option && (
                  <>
                    <HighlightedOptionText
                      text={option.text}
                      patternIds={option.pattern}
                      patterns={patterns}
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
      <h3 style={headingStyle}>Đáp án đúng</h3>
      {question.correctAnswers.map((id) => {
        const option = optionById.get(id);
        const clue = guide?.correctAnswerClues?.find((x) => x.optionId === id);
        return (
          <div
            key={id}
            style={{
              borderLeft: '4px solid #55d69a',
              padding: '8px 12px',
              margin: '8px 0',
              lineHeight: 1.65,
            }}
          >
            <strong style={{ color: '#55d69a' }}>{id} </strong>
            {option && (
              <>
                <HighlightedOptionText
                  text={option.text}
                  patternIds={option.pattern}
                  patterns={patterns}
                  keywordPhrases={option.answerRecognition?.recognitionKeywords ?? []}
                />
                <PatternEvidenceList option={option} patterns={patterns} />
              </>
            )}
            {clue?.clue && <p>{clue.clue}</p>}
            {option && <AnswerRecognitionDetails option={option} />}
          </div>
        );
      })}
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
  // This build intentionally exposes only Claude Certified Associate – Foundations.
  // Ignore stale selections from previously enabled certifications in localStorage.
  const [selectedCertificationId, setSelectedCertificationId] = useState(CERTIFICATIONS[0].id);
  const [selectedExamId, setSelectedExamId] = useState(CERTIFICATIONS[0].exams[0].id);
  const [remaining, setRemaining] = useState(0);
  const [showSubmitDialog, setShowSubmitDialog] = useState(false);
  const [darkMode, setDarkMode] = useState(false);
  // Independent learning preference: disable all pattern cues for unbiased self-practice.
  const [showPatterns, setShowPatterns] = useState<boolean>(() =>
    loadStored('certlab-show-patterns-v1', true),
  );
  const [sidebarOpen, setSidebarOpen] = useState(true);

  useEffect(() => {
    try {
      localStorage.setItem('certlab-show-patterns-v1', JSON.stringify(showPatterns));
    } catch {
      /* storage may be unavailable */
    }
  }, [showPatterns]);

  useEffect(() => {
    let cancelled = false;
    Promise.all(
      CERTIFICATIONS.flatMap((certification) =>
        certification.exams.map(async (exam) => {
          const response = await fetch(exam.path);
          if (!response.ok) throw new Error(`Không thể tải dữ liệu ${exam.path}`);
          const file = (await response.json()) as AnalyticsExamFile;
          if (
            !Array.isArray(file.questions) ||
            file.questions.length < 60 ||
            file.questions.length > 200
          ) {
            throw new Error(
              `${file.title}: mỗi đề phải có từ 60 đến 200 câu hỏi (hiện có ${file.questions?.length ?? 0}).`,
            );
          }
          if (file.certificationId !== certification.id) {
            throw new Error(
              `certificationId trong ${exam.path} không khớp cấu hình ${certification.id}.`,
            );
          }

          // Fail fast if any correct option lacks recognition cues.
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
            throw new Error(
              `${file.title}: ${uncoveredCorrectOptions.length} đáp án đúng thiếu pattern/keyword. Ví dụ: ${uncoveredCorrectOptions.slice(0, 10).join(', ')}`,
            );
          }

          const expectedQuestionCount =
            file.answerPatternAnalytics?.questionAnswerRecognition?.totalQuestionCount;
          const coveredQuestionCount =
            file.answerPatternAnalytics?.questionAnswerRecognition?.coveredQuestionCount;
          if (
            expectedQuestionCount !== undefined &&
            (expectedQuestionCount !== file.questions.length ||
              coveredQuestionCount !== file.questions.length)
          ) {
            throw new Error(
              `${file.title}: coverage recognition không khớp số câu hỏi (${coveredQuestionCount}/${expectedQuestionCount}, thực tế ${file.questions.length}).`,
            );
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
    if (!session || session.submitted) return;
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
        .study-guide-line { display:grid; grid-template-columns: 150px minmax(0,1fr); gap:12px; margin:8px 0; align-items:start; }
        .study-guide-line > span { color:#9aaac4; font:700 12px/1.5 ui-monospace,monospace; letter-spacing:.06em; }
        .study-guide-line p { margin:0; line-height:1.65; overflow-wrap:anywhere; }
        .study-guide mark { background:#f5d83f; color:#111827; padding:1px 4px; border-radius:3px; }
        .study-guide-empty,.study-guide-muted { color:#9aaac4; font-size:.92em; }
        .study-guide-empty { margin:0; }
        .study-guide p { line-height:1.65; }
        .practice-mode-indicator { display:inline-flex; align-items:center; margin-left:8px; padding:3px 8px; border-radius:999px; font-size:11px; font-weight:700; }
        .practice-mode-indicator.with-patterns { color:#e6c84f; background:rgba(230,200,79,.12); border:1px solid rgba(230,200,79,.35); }
        .practice-mode-indicator.without-patterns { color:#65c99a; background:rgba(65,180,125,.12); border:1px solid rgba(65,180,125,.35); }
        .pattern-red { background:rgba(255,75,75,.24); color:#ff7777; outline:1px solid rgba(255,75,75,.45); border-radius:3px; padding:0 2px; font-weight:800; }
        .pattern-positive { background:rgba(255,220,65,.30); color:#ffe36e; outline:1px solid rgba(255,220,65,.55); border-radius:3px; padding:0 2px; font-weight:800; }
        .recognition-keyword-highlight { background:rgba(75,190,255,.24); color:#83d7ff; outline:1px solid rgba(75,190,255,.65); border-radius:3px; padding:0 3px; font-weight:900; text-decoration:underline; text-decoration-thickness:1px; text-underline-offset:2px; }
        .pattern-stat-pill { display:inline-flex; flex-wrap:wrap; gap:7px; align-items:center; border:1px solid #a64f4b; color:#ff817b; background:rgba(130,35,35,.12); border-radius:8px; padding:5px 10px; margin:6px 6px 2px 0; font:600 12px/1.5 ui-monospace,monospace; }
        .pattern-stat-pill span { opacity:.9; }
        .pattern-stat-exception { border-color:#b58b29; color:#f3c34d; background:rgba(181,139,41,.08); }

        .option-pattern-evidence { display:flex; flex-wrap:wrap; gap:6px; margin-top:8px; }
        .pattern-evidence-card { flex:1 1 240px; min-width:220px; max-width:100%; border:1px solid var(--guide-border,#39445a); border-radius:8px; padding:6px 9px; background:rgba(120,130,150,.06); font-size:11px; }
        .pattern-evidence-card.is-positive { border-left:3px solid #d7b93e; }
        .pattern-evidence-card.is-red { border-left:3px solid #df6868; }
        .pattern-evidence-card summary { cursor:pointer; display:flex; justify-content:space-between; gap:8px; font-weight:700; }
        .pattern-evidence-card summary small { opacity:.72; white-space:nowrap; }
        .pattern-evidence-metrics { display:flex; flex-wrap:wrap; gap:6px 12px; margin-top:8px; color:var(--guide-muted,#a8b5ca); }
        .pattern-evidence-metrics b { color:var(--guide-text,#e8edf7); }
        .pattern-evidence-warning { margin-top:7px; color:#f2c75c; line-height:1.45; }
        .pattern-evidence-note { margin-top:5px; opacity:.75; }
        .pattern-corpus-summary { display:grid; grid-template-columns:repeat(auto-fit,minmax(125px,1fr)); gap:8px; margin-bottom:10px; }
        .pattern-corpus-summary div { display:flex; flex-direction:column; gap:2px; padding:10px; border:1px solid var(--guide-border,#30384a); border-radius:9px; background:var(--guide-card,#101522); }
        .pattern-corpus-summary b { font-size:18px; }
        .pattern-corpus-summary span,.pattern-corpus-disclaimer { font-size:11px; color:var(--guide-muted,#a8b5ca); }
        .pattern-corpus-disclaimer { line-height:1.5; margin:0 0 12px; }
        .pattern-limitations { margin:8px 0 18px; font-size:12px; color:var(--guide-muted,#a8b5ca); }
        .pattern-limitations summary { cursor:pointer; font-weight:700; }
        .pattern-limitations li { margin:5px 0; }
        .recognition-quality { display:inline-block; margin:6px 0; padding:3px 7px; border-radius:6px; font-size:11px; font-weight:700; }
        .quality-strong { color:#55d69a; background:rgba(50,155,112,.12); }
        .quality-moderate { color:#e7bd54; background:rgba(181,139,41,.12); }
        .quality-low { color:#f0a45a; background:rgba(210,120,45,.12); }
        .recognition-evidence { margin-top:8px; font-size:11px; }
        .recognition-evidence summary { cursor:pointer; font-weight:700; }
        .recognition-evidence-row { display:grid; gap:3px; padding:7px 0; border-bottom:1px solid var(--guide-border,#30384a); }
        .recognition-evidence-row span,.recognition-evidence-row small,.recognition-warning { color:var(--guide-muted,#a8b5ca); }
        .recognition-warning { display:block; margin-top:7px; line-height:1.5; }
        .answer-recognition { margin-top:10px; padding:10px 12px; border:1px solid rgba(85,214,154,.35); border-radius:8px; background:rgba(55,170,115,.07); font-size:12px; }
        .answer-recognition > strong { display:block; margin-bottom:7px; color:#69d9a5; }
        .recognition-keywords { display:flex; flex-wrap:wrap; gap:6px; }
        .recognition-keywords mark { padding:3px 7px; border-radius:5px; background:rgba(85,214,154,.18); color:var(--guide-text,#e8edf7); font-weight:700; overflow-wrap:anywhere; }
        .recognition-pattern-line { margin-top:7px; color:var(--guide-muted,#a8b5ca); line-height:1.5; overflow-wrap:anywhere; }
        .recognition-pattern-line b { color:var(--guide-text,#e8edf7); }

        .pattern-stat-positive { border-color:#329b70; color:#55d69a; background:rgba(50,155,112,.10); }
        .red-flag-list { padding-left:22px; }
        .red-flag-list li { margin:12px 0; line-height:1.7; }
        @media (max-width:640px) { .study-guide-line { grid-template-columns:1fr; gap:4px; } }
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
            <h1 className="whitespace-pre-line">{activeQuestion.question}</h1>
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
            {revealAnswer && (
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
                  {!correct && activeQuestion?.explanation && (
                    <span>{activeQuestion.explanation}</span>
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
