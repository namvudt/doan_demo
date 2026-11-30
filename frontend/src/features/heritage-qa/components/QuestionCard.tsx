import { useId } from "react";

export function QuestionCard({
  question,
  label,
  placeholder,
  maxLength,
  busy,
  onQuestionChange,
}: {
  question: string;
  label: string;
  placeholder: string;
  maxLength: number;
  busy: boolean;
  onQuestionChange: (question: string) => void;
}) {
  const questionId = useId();
  const counterId = useId();

  return (
    <div className="ai-prompt-field">
      <div className="ai-prompt-label">
        <label htmlFor={questionId}>{label}</label>
        <span id={counterId}>
          {question.length}/{maxLength}
        </span>
      </div>
      <textarea
        id={questionId}
        rows={3}
        value={question}
        maxLength={maxLength}
        disabled={busy}
        onChange={(event) => onQuestionChange(event.target.value)}
        placeholder={placeholder}
        aria-describedby={counterId}
      />
    </div>
  );
}
