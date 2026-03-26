import {
  Bold,
  Code,
  Eye,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Link,
  List,
  ListOrdered,
  Minus,
  Pencil,
  Quote,
  Strikethrough,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { useId, useRef, useState } from "react";
import { MarkdownContent } from "./MarkdownContent.js";

type EditorTab = "write" | "preview";

const tabVariants: Record<"active" | "inactive", string> = {
  active: "bg-green-accent text-page-bg font-semibold",
  inactive: "text-text-secondary hover:text-text-primary font-medium",
};

interface ToolbarAction {
  icon: ReactNode;
  label: string;
  prefix: string;
  suffix: string;
  block?: boolean;
}

interface ToolbarDivider {
  kind: "divider";
  key: string;
}

type ToolbarItem = ToolbarAction | ToolbarDivider;

const ICON_SIZE = 16;

const TOOLBAR_ITEMS: ToolbarItem[] = [
  {
    icon: <Heading1 size={ICON_SIZE} />,
    label: "Heading 1",
    prefix: "# ",
    suffix: "",
    block: true,
  },
  {
    icon: <Heading2 size={ICON_SIZE} />,
    label: "Heading 2",
    prefix: "## ",
    suffix: "",
    block: true,
  },
  {
    icon: <Heading3 size={ICON_SIZE} />,
    label: "Heading 3",
    prefix: "### ",
    suffix: "",
    block: true,
  },
  { kind: "divider", key: "d1" },
  { icon: <Bold size={ICON_SIZE} />, label: "Bold", prefix: "**", suffix: "**" },
  { icon: <Italic size={ICON_SIZE} />, label: "Italic", prefix: "_", suffix: "_" },
  {
    icon: <Strikethrough size={ICON_SIZE} />,
    label: "Strikethrough",
    prefix: "~~",
    suffix: "~~",
  },
  { kind: "divider", key: "d2" },
  { icon: <Code size={ICON_SIZE} />, label: "Code", prefix: "```\n", suffix: "\n```", block: true },
  {
    icon: <Quote size={ICON_SIZE} />,
    label: "Blockquote",
    prefix: "> ",
    suffix: "",
    block: true,
  },
  { icon: <Link size={ICON_SIZE} />, label: "Link", prefix: "[", suffix: "](url)" },
  { kind: "divider", key: "d3" },
  { icon: <List size={ICON_SIZE} />, label: "Bullet list", prefix: "- ", suffix: "", block: true },
  {
    icon: <ListOrdered size={ICON_SIZE} />,
    label: "Numbered list",
    prefix: "1. ",
    suffix: "",
    block: true,
  },
  {
    icon: <Minus size={ICON_SIZE} />,
    label: "Horizontal rule",
    prefix: "\n---\n",
    suffix: "",
    block: true,
  },
];

function applyFormat(
  textareaRef: RefObject<HTMLTextAreaElement | null>,
  value: string,
  action: ToolbarAction,
  onChange: (val: string) => void,
  maxLength: number,
): void {
  const textarea = textareaRef.current;
  if (!textarea) return;

  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = value.slice(start, end);

  let cursorOffset: number;

  if (action.block && action.suffix) {
    // Block-level with wrapping (e.g. code fences)
    const content = selected || action.label.toLowerCase();
    const wrapped = `${action.prefix}${content}${action.suffix}`;
    const newValue = value.slice(0, start) + wrapped + value.slice(end);
    if (newValue.length > maxLength) return;
    onChange(newValue);
    if (!selected) {
      requestAnimationFrame(() => {
        textarea.focus();
        textarea.setSelectionRange(
          start + action.prefix.length,
          start + action.prefix.length + content.length,
        );
      });
      return;
    }
    cursorOffset = start + wrapped.length;
  } else if (action.block) {
    // Block-level prefix only (e.g. headings, list items)
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const before = value.slice(0, lineStart);
    const after = value.slice(lineStart);
    const newValue = `${before}${action.prefix}${after}`;
    if (newValue.length > maxLength) return;
    onChange(newValue);
    cursorOffset = start + action.prefix.length;
  } else if (selected) {
    // Wrap selection
    const wrapped = `${action.prefix}${selected}${action.suffix}`;
    const newValue = value.slice(0, start) + wrapped + value.slice(end);
    if (newValue.length > maxLength) return;
    onChange(newValue);
    cursorOffset = start + wrapped.length;
  } else {
    // Insert placeholder
    const placeholder = action.label.toLowerCase();
    const insertion = `${action.prefix}${placeholder}${action.suffix}`;
    const newValue = value.slice(0, start) + insertion + value.slice(end);
    if (newValue.length > maxLength) return;
    onChange(newValue);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + action.prefix.length,
        start + action.prefix.length + placeholder.length,
      );
    });
    return;
  }

  requestAnimationFrame(() => {
    textarea.focus();
    textarea.setSelectionRange(cursorOffset, cursorOffset);
  });
}

interface MarkdownEditorProps {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  placeholder?: string;
  rows?: number;
  required?: boolean;
}

export function MarkdownEditor({
  id,
  value,
  onChange,
  maxLength,
  placeholder,
  rows = 6,
  required,
}: MarkdownEditorProps): ReactNode {
  const fallbackId = useId();
  const editorId = id ?? fallbackId;
  const [activeTab, setActiveTab] = useState<EditorTab>("write");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  function handleChange(val: string): void {
    if (val.length <= maxLength) {
      onChange(val);
    }
  }

  return (
    <div className="overflow-hidden rounded-lg border border-border">
      {/* Tab bar + toolbar */}
      <div className="flex flex-col gap-0 border-b border-border bg-surface">
        {/* Tabs row */}
        <div className="flex items-center gap-1 px-3 pt-2 pb-0">
          <button
            type="button"
            onClick={() => setActiveTab("write")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors ${tabVariants[activeTab === "write" ? "active" : "inactive"]}`}
          >
            <Pencil size={13} />
            Write
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("preview")}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors ${tabVariants[activeTab === "preview" ? "active" : "inactive"]}`}
          >
            <Eye size={13} />
            Preview
          </button>
          <span className="ml-auto text-xs tabular-nums text-text-muted">
            {value.length}/{maxLength}
          </span>
        </div>

        {/* Formatting toolbar — only in write mode */}
        {activeTab === "write" && (
          <div className="flex flex-wrap items-center gap-0.5 px-2.5 py-1.5">
            {TOOLBAR_ITEMS.map((item) =>
              "kind" in item ? (
                <div key={item.key} className="mx-1 h-5 w-px bg-border" />
              ) : (
                <button
                  key={item.label}
                  type="button"
                  title={item.label}
                  onClick={() => applyFormat(textareaRef, value, item, onChange, maxLength)}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-surface-elevated hover:text-text-primary"
                >
                  {item.icon}
                </button>
              ),
            )}
          </div>
        )}
      </div>

      {/* Content area */}
      {activeTab === "write" ? (
        <textarea
          ref={textareaRef}
          id={editorId}
          value={value}
          onChange={(e) => handleChange(e.target.value)}
          maxLength={maxLength}
          placeholder={placeholder}
          required={required}
          rows={rows}
          className="w-full resize-none bg-surface-elevated px-3 py-2.5 text-sm leading-relaxed text-text-primary placeholder-text-muted outline-none"
        />
      ) : (
        <div
          className="min-h-[calc(var(--rows)*1.625rem+1.25rem)] bg-surface-elevated px-3 py-2.5"
          style={{ "--rows": rows } as React.CSSProperties}
        >
          {value.trim() ? (
            <MarkdownContent content={value} className="text-text-secondary" />
          ) : (
            <p className="text-sm italic text-text-muted">Nothing to preview</p>
          )}
        </div>
      )}
    </div>
  );
}
