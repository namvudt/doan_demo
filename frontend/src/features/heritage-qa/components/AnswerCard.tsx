import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { Markdown, type MarkdownSourceRef } from "../../../ui/Markdown";

export function AnswerCard({
  title = "Câu trả lời",
  meta,
  answer,
  sources,
}: {
  title?: string;
  meta: ReactNode;
  answer: string;
  sources?: readonly MarkdownSourceRef[];
}) {
  return (
    <section className="answer-card">
      <div className="answer-card-head">
        <span>
          <Sparkles size={18} /> {title}
        </span>
        {meta}
      </div>
      <Markdown sources={sources}>{answer}</Markdown>
    </section>
  );
}
