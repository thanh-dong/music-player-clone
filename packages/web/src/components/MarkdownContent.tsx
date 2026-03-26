import type { ReactNode } from "react";
import type { Components } from "react-markdown";
import Markdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";

const components: Components = {
  h1({ children }) {
    return <h1 className="mb-2 mt-3 text-lg font-bold text-text-primary">{children}</h1>;
  },
  h2({ children }) {
    return <h2 className="mb-1.5 mt-2.5 text-base font-semibold text-text-primary">{children}</h2>;
  },
  h3({ children }) {
    return <h3 className="mb-1 mt-2 text-sm font-semibold text-text-primary">{children}</h3>;
  },
  blockquote({ children }) {
    return (
      <blockquote className="my-2 border-l-2 border-green-accent/50 pl-3 italic text-text-muted">
        {children}
      </blockquote>
    );
  },
  hr() {
    return <hr className="my-3 border-border" />;
  },
  del({ children }) {
    return <del className="text-text-muted line-through">{children}</del>;
  },
  a({ href, children }) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="text-green-accent underline decoration-green-accent/40 hover:decoration-green-accent"
      >
        {children}
      </a>
    );
  },
  code({ className, children, ...props }) {
    const isBlock = className?.startsWith("language-") || String(children).includes("\n");
    if (isBlock) {
      return (
        <pre className="markdown-code-block">
          <code className={className} {...props}>
            {children}
          </code>
        </pre>
      );
    }
    return (
      <code className="markdown-code-inline" {...props}>
        {children}
      </code>
    );
  },
  pre({ children }) {
    return <>{children}</>;
  },
};

interface MarkdownContentProps {
  content: string;
  className?: string;
}

export function MarkdownContent({ content, className }: MarkdownContentProps): ReactNode {
  return (
    <div className={`prose prose-sm prose-invert max-w-none ${className ?? ""}`}>
      <Markdown rehypePlugins={[rehypeSanitize]} components={components}>
        {content}
      </Markdown>
    </div>
  );
}
