import { ArrowUpRight, Sparkles } from "lucide-react";

export function QuestionSuggestions({
  suggestions,
  busy,
  onSelect,
}: {
  suggestions: string[];
  busy: boolean;
  onSelect: (question: string) => void;
}) {
  if (!suggestions.length) return null;
  return (
    <div className="suggestion-row ai-suggestions" aria-label="Gợi ý câu hỏi">
      {suggestions.map((suggestion) => (
        <button
          key={suggestion}
          type="button"
          disabled={busy}
          onClick={() => onSelect(suggestion)}
        >
          <Sparkles size={16} aria-hidden="true" />
          <span>{suggestion}</span>
          <ArrowUpRight size={15} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}
