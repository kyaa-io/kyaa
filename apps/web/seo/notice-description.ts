type Node = Readonly<Record<string, unknown>>;

const EXCERPT_LIMIT = 140;

function textOf(node: Node): string {
  if (node["type"] === "text") return typeof node["text"] === "string" ? node["text"] : "";
  if (node["type"] === "hardBreak") return " ";
  return Array.isArray(node["content"]) ? (node["content"] as Node[]).map(textOf).join("") : "";
}

function firstParagraphText(nodes: readonly Node[]): string | null {
  for (const node of nodes) {
    if (node["type"] === "paragraph") {
      const text = textOf(node).replace(/\s+/g, " ").trim();
      if (text) return text;
    } else if (Array.isArray(node["content"])) {
      const nested = firstParagraphText(node["content"] as Node[]);
      if (nested) return nested;
    }
  }
  return null;
}

/** Search description of a notice: its first paragraph as written, cut to length (external-content rule: no rewording).
 * Null when the body has no paragraph text, so the caller can fall back to the list page's description. */
export function noticeDescription(body: { readonly content: readonly Node[] }, title: string): string | null {
  const text = firstParagraphText(body.content);
  if (!text || text === title.trim()) return null;
  const characters = Array.from(text);
  return characters.length > EXCERPT_LIMIT ? `${characters.slice(0, EXCERPT_LIMIT - 1).join("").trimEnd()}…` : text;
}
