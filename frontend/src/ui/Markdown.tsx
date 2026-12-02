import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Element, Root, Text } from "hast";
import type { RetrievedSource } from "../api/schema";

function safeHref(value?: string) {
  if (!value) return undefined;
  if (value.startsWith("#")) return value;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:"
      ? parsed.toString()
      : undefined;
  } catch {
    return undefined;
  }
}

export type MarkdownSourceRef = Pick<
  RetrievedSource,
  "source_id" | "number" | "title"
>;

function rehypeCitations(sources: readonly MarkdownSourceRef[]) {
  const lookup = new Map(sources.map((source) => [source.source_id, source]));
  return (tree: Root) => {
    function visit(node: Root | Element) {
      for (let index = 0; index < node.children.length; index += 1) {
        const child = node.children[index];
        if (child.type === "element" && !["a", "code"].includes(child.tagName))
          visit(child);
        if (child.type !== "text") continue;

        const parts: (Text | Element)[] = [];
        let end = 0;
        for (const match of child.value.matchAll(/\[([A-Za-z0-9_-]+)\]/g)) {
          const source = lookup.get(match[1]);
          if (!source) continue;
          parts.push(
            { type: "text", value: child.value.slice(end, match.index) },
            {
              type: "element",
              tagName: "a",
              properties: { href: `#source-${source.source_id}` },
              children: [
                { type: "text", value: `${source.number}. ${source.title}` },
              ],
            },
          );
          end = match.index + match[0].length;
        }
        if (!parts.length) continue;
        parts.push({ type: "text", value: child.value.slice(end) });
        node.children.splice(index, 1, ...parts);
        index += parts.length - 1;
      }
    }
    visit(tree);
  };
}

/** Generated answers are rendered as Markdown without raw HTML or remote images. */
export function Markdown({
  children,
  sources,
}: {
  children: string;
  sources?: readonly MarkdownSourceRef[];
}) {
  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={sources?.length ? [[rehypeCitations, sources]] : []}
        components={{
          a: ({ href, children: label }) => {
            const safe = safeHref(href);
            if (!safe) return <span>{label}</span>;
            return safe.startsWith("#") ? (
              <a href={safe}>{label}</a>
            ) : (
              <a href={safe} target="_blank" rel="noopener noreferrer">
                {label}
              </a>
            );
          },
          img: () => (
            <span className="inline-notice">
              Ảnh ngoài trong nội dung đã được ẩn.
            </span>
          ),
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
