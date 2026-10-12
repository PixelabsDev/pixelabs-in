// Lightweight, dependency-free syntax highlighting for article code blocks.
// Every span carries BOTH an hljs-* class (for the theme in styles.css)
// AND an inline colour, so code shows colours even when the stylesheet
// is stale or the class rules are overridden.

const KEYWORDS = new Set([
  // control flow + declarations (js/ts/python/go-ish)
  "if",
  "else",
  "elif",
  "fi",
  "then",
  "do",
  "done",
  "for",
  "while",
  "until",
  "case",
  "esac",
  "switch",
  "return",
  "function",
  "const",
  "let",
  "var",
  "new",
  "class",
  "import",
  "export",
  "from",
  "as",
  "async",
  "await",
  "try",
  "catch",
  "finally",
  "throw",
  "break",
  "continue",
  "default",
  "def",
  "lambda",
  "pass",
  "with",
  "yield",
  "raise",
  "in",
  "is",
  "not",
  "and",
  "or",
  "struct",
  "enum",
  "public",
  "private",
  "protected",
  "static",
  "void",
  "int",
  "float",
  "str",
  "string",
  "bool",
  "true",
  "false",
  "null",
  "undefined",
  "None",
  "True",
  "False",
  "nil",
  // shell verbs common in cyber / dev articles
  "echo",
  "print",
  "sudo",
  "apt",
  "apt-get",
  "npm",
  "npx",
  "bun",
  "yarn",
  "git",
  "curl",
  "wget",
  "pip",
  "pip3",
  "python",
  "python3",
  "node",
  "docker",
  "kubectl",
  "cd",
  "ls",
  "mkdir",
  "rm",
  "cp",
  "mv",
  "chmod",
  "chown",
  "grep",
  "awk",
  "sed",
  "cat",
  "tail",
  "head",
  "ssh",
  "scp",
  "tar",
  "zip",
  "unzip",
  "systemctl",
  "service",
  "ufw",
  "iptables",
  "nslookup",
  "dig",
  "whois",
  "ping",
  "traceroute",
  "nmap",
]);

// group order matters: strings, hex colours (#fff) BEFORE # comments, etc.
const MASTER = new RegExp(
  [
    // 1: strings
    `("(?:[^"\\\\\\n]|\\\\.)*"|'(?:[^'\\\\\\n]|\\\\.)*'|\`(?:[^\`\\\\]|\\\\.)*\`)`,
    // 2: hex colour (so "#fff" is a number, not a comment)
    `(#[0-9a-fA-F]{3,8}(?![\\w-]))`,
    // 3: comments
    `(\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*|#[^\\n]*)`,
    // 4: numbers (hex / decimal)
    `(\\b0x[\\da-fA-F]+\\b|\\b\\d+(?:\\.\\d+)?(?:e[+-]?\\d+)?\\b)`,
    // 5: $variables
    `(\\$\\{[^}\\n]*\\}|\\$\\w+)`,
  ].join("|"),
  "g",
);

// "&" is built at runtime so this source file stays free of HTML entities.
const AMP = String.fromCharCode(38);

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, AMP + "amp;")
    .replace(/</g, AMP + "lt;")
    .replace(/>/g, AMP + "gt;");
}

const COLORS: Record<string, string> = {
  "hljs-comment": "#8b949e",
  "hljs-keyword": "#ff7b72",
  "hljs-string": "#a5d6ff",
  "hljs-number": "#ffa657",
  "hljs-variable": "#79c0ff",
};

function span(cls: string, text: string): string {
  const color = COLORS[cls];
  const style = color ? ` style="color:${color}"` : "";
  return `<span class="${cls}"${style}>${escapeHtml(text)}</span>`;
}

/** Highlight every `pre > code` block under `root`. Idempotent per element. */
export function highlightCodeBlocks(root: ParentNode): void {
  const blocks = root.querySelectorAll("pre code");
  blocks.forEach((el) => {
    const code = el as HTMLElement;
    if (code.dataset.hl === "1") return;
    code.dataset.hl = "1";
    code.classList.add("hljs");
    code.innerHTML = highlight(code.textContent ?? "");
  });
}

/** Tokenize source text and return themed HTML (escaped). */
export function highlight(source: string): string {
  let out = "";
  let last = 0;
  for (const m of source.matchAll(MASTER)) {
    const idx = m.index ?? 0;
    out += markupPlain(source.slice(last, idx));
    if (m[1] !== undefined) out += span("hljs-string", m[1]);
    else if (m[2] !== undefined) out += span("hljs-number", m[2]);
    else if (m[3] !== undefined) out += span("hljs-comment", m[3]);
    else if (m[4] !== undefined) out += span("hljs-number", m[4]);
    else if (m[5] !== undefined) out += span("hljs-variable", m[5]);
    last = idx + m[0].length;
  }
  out += markupPlain(source.slice(last));
  return out;
}

/** Plain text: keyword-ify known words, escape the rest. */
function markupPlain(text: string): string {
  if (!text) return "";
  return text
    .split(/([A-Za-z_][A-Za-z0-9_-]*)/g)
    .map((piece) => {
      if (piece && KEYWORDS.has(piece)) return span("hljs-keyword", piece);
      return escapeHtml(piece);
    })
    .join("");
}
