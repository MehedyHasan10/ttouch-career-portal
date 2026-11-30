// Allow-list sanitizer for rich text written by staff (exam questions) before
// it is shown to candidates. Runs in the browser (DOMParser).

const ALLOWED_TAGS = new Set([
  "P", "BR", "STRONG", "B", "EM", "I", "U", "S", "H2", "H3", "UL", "OL", "LI",
  "A", "CODE", "PRE", "BLOCKQUOTE", "SPAN",
]);

function clean(node: Node, doc: Document): Node | null {
  if (node.nodeType === Node.TEXT_NODE) return doc.createTextNode(node.textContent ?? "");
  if (node.nodeType !== Node.ELEMENT_NODE) return null;

  const element = node as Element;
  const children = Array.from(element.childNodes)
    .map((child) => clean(child, doc))
    .filter((child): child is Node => child !== null);

  // Unknown tags keep their text but lose the element (and any attributes).
  if (!ALLOWED_TAGS.has(element.tagName)) {
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE"].includes(element.tagName)) return null;
    const fragment = doc.createDocumentFragment();
    children.forEach((child) => fragment.appendChild(child));
    return fragment;
  }

  const copy = doc.createElement(element.tagName.toLowerCase());
  if (element.tagName === "A") {
    const href = element.getAttribute("href") ?? "";
    if (/^(https?:|mailto:)/i.test(href)) {
      copy.setAttribute("href", href);
      copy.setAttribute("target", "_blank");
      copy.setAttribute("rel", "noopener noreferrer nofollow");
    }
  }
  children.forEach((child) => copy.appendChild(child));
  return copy;
}

/** Returns safe HTML: allowed tags only, no attributes except safe links. */
export function sanitizeHtml(html: string) {
  if (typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const out = doc.createElement("div");
  Array.from(doc.body.childNodes).forEach((child) => {
    const cleaned = clean(child, doc);
    if (cleaned) out.appendChild(cleaned);
  });
  return out.innerHTML;
}
