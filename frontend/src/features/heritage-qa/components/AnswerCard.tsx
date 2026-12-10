import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { Markdown } from "../../../ui/Markdown";

export function AnswerCard({
  title = "Câu trả lời",
  meta,
  answer,
  draft = false,
}: {
  title?: string;
  meta: ReactNode;
  answer: string;
  draft?: boolean;
}) {
  return (
    <section className="answer-card">
      <div className="answer-card-head">
        <span>
          <Sparkles size={18} /> {title}
        </span>
        {meta}
      </div>
      {draft ? (
        <p className="heritage-qa-live-draft">{answer}</p>
      ) : (
        <Markdown>{answer}</Markdown>
      )}
    </section>
  );
}
