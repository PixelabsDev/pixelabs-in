import { useMemo, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  Quote,
  List,
  ListOrdered,
  Image as ImageIcon,
  Upload,
  Link as LinkIcon,
  Code,
  Minus,
  Youtube,
  Info,
} from "lucide-react";


interface Props {
  value: string;
  onChange: (next: string) => void;
  cover?: string;
  goal?: number;
  rows?: number;
}

export function MarkdownEditor({ value, onChange, cover, goal = 2000, rows = 22 }: Props) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);


  const wordCount = useMemo(
    () => value.trim().split(/\s+/).filter(Boolean).length,
    [value],
  );
  const readMinutes = Math.max(1, Math.round(wordCount / 220));
  const progress = Math.min(100, Math.round((wordCount / goal) * 100));

  function wrap(before: string, after = before, placeholder = "") {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    const selected = value.slice(start, end) || placeholder;
    const next = value.slice(0, start) + before + selected + after + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = start + before.length + selected.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  function insertLine(text: string) {
    const ta = textareaRef.current;
    if (!ta) return;
    const start = ta.selectionStart;
    const before = value.slice(0, start);
    const after = value.slice(start);
    const needsNewline = before.length && !before.endsWith("\n");
    const insertion = (needsNewline ? "\n" : "") + text + "\n";
    onChange(before + insertion + after);
    requestAnimationFrame(() => {
      ta.focus();
      const pos = before.length + insertion.length;
      ta.setSelectionRange(pos, pos);
    });
  }

  function insertImage() {
    const url = window.prompt("Image URL (https://…)");
    if (!url) return;
    const alt = window.prompt("Short description (alt text)") ?? "";
    insertLine(`![${alt}](${url})`);
  }

  function insertLink() {
    const url = window.prompt("Link URL");
    if (!url) return;
    wrap("[", `](${url})`, "link text");
  }

  function insertEmbed() {
    const url = window.prompt("YouTube or video URL");
    if (!url) return;
    let embed = url;
    const yt = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/))([\w-]{6,})/);
    if (yt) embed = `https://www.youtube.com/embed/${yt[1]}`;
    insertLine(`<iframe src="${embed}" allowfullscreen></iframe>`);
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <Label htmlFor="content">Content</Label>
        <div className="text-xs text-muted-foreground">
          {wordCount.toLocaleString()} / {goal.toLocaleString()} words · {readMinutes} min read
        </div>
      </div>

      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-all"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="flex flex-wrap gap-1 rounded-md border border-border bg-card p-1.5">
        <ToolBtn onClick={() => wrap("**", "**", "bold")} title="Bold"><Bold className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => wrap("*", "*", "italic")} title="Italic"><Italic className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => insertLine("## Heading")} title="Heading 2"><Heading2 className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => insertLine("### Subheading")} title="Heading 3"><Heading3 className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => insertLine("> A quote that lands.")} title="Quote"><Quote className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => insertLine("- Item")} title="Bulleted list"><List className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => insertLine("1. Item")} title="Numbered list"><ListOrdered className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={insertLink} title="Link"><LinkIcon className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={insertImage} title="Image"><ImageIcon className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={insertEmbed} title="Embed video"><Youtube className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => wrap("`", "`", "code")} title="Inline code"><Code className="h-4 w-4" /></ToolBtn>
        <ToolBtn onClick={() => insertLine("---")} title="Divider"><Minus className="h-4 w-4" /></ToolBtn>
        <ToolBtn
          onClick={() => insertLine('<div class="callout">\n\n💡 A helpful tip or callout.\n\n</div>')}
          title="Callout"
        >
          <Info className="h-4 w-4" />
        </ToolBtn>
      </div>

      <Tabs defaultValue="write">
        <TabsList>
          <TabsTrigger value="write">Write</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>
        <TabsContent value="write" className="mt-2">
          <Textarea
            id="content"
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            rows={rows}
            placeholder="Start writing…"
            required
            className="font-mono text-[15px] leading-relaxed"
          />
          <p className="mt-1 text-xs text-muted-foreground">
            Supports Markdown: # heading · **bold** · *italic* · ![alt](url) · [link](url) · &gt; quote · - list · ```code```
          </p>
        </TabsContent>
        <TabsContent value="preview" className="mt-2">
          <div className="rounded-md border border-border bg-background p-6">
            {cover && (
              <img
                src={cover}
                alt=""
                className="mb-6 aspect-[16/9] w-full rounded-lg object-cover"
              />
            )}
            <div className="prose-post">
              <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw]}>
                {value}
              </ReactMarkdown>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function ToolBtn({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      className="inline-flex h-8 w-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}
