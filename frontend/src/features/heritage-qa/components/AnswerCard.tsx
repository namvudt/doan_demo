import type { ReactNode } from "react";
import { Sparkles } from "lucide-react";
import { Markdown } from "../../../ui/Markdown";

export function AnswerCard({
  title = "Câu trả lời",
  meta,
  answer,
}: {
  title?: string;
  meta: ReactNode;
  answer: string;
}) {
  return (
    <section className="answer-card">
      <div className="answer-card-head">
        <span>
          <Sparkles size={18} /> {title}
        </span>
        {meta}
      </div>
      <Markdown>{answer}</Markdown>
    </section>
  );
}
