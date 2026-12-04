import React, { useState, Component } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeHighlight from 'rehype-highlight';
import { Copy, Check, Terminal } from 'lucide-react';

/**
 * Strict URL sanitizer allowing only safe HTTP(S), mailto, tel, and relative links.
 * Blocks javascript:, vbscript:, data:, file:, etc.
 */
export function sanitizeMarkdownUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (trimmed.startsWith('#') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (['http:', 'https:', 'mailto:', 'tel:'].includes(parsed.protocol)) {
      return trimmed;
    }
  } catch {
    return '';
  }
  return '';
}

function CodeBlock({ className, children }) {
  const [copied, setCopied] = useState(false);
  const match = /language-([a-zA-Z0-9_+-]+)/.exec(className || '');
  const language = match ? match[1] : 'code';

  // Extract raw text recursively from highlight.js AST children
  const extractText = (node) => {
    if (typeof node === 'string') return node;
    if (Array.isArray(node)) return node.map(extractText).join('');
    if (node?.props?.children) return extractText(node.props.children);
    return '';
  };

  const rawCode = extractText(children).replace(/\n$/, '');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback if clipboard unavailable
    }
  };

  return (
    <div className="my-3 rounded-xl overflow-hidden border border-slate-800 bg-slate-900 shadow-xs">
      <div className="flex items-center justify-between px-3.5 py-2 bg-slate-950/80 border-b border-slate-800 text-[11px] text-slate-400">
        <span className="flex items-center gap-1.5 font-mono uppercase tracking-wider text-slate-300">
          <Terminal className="w-3.5 h-3.5 text-indigo-400" />
          {language}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors cursor-pointer"
          aria-label="Copy code"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-300">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <div className="overflow-x-auto p-3.5 text-xs sm:text-[13px] leading-relaxed font-mono">
        <pre className="m-0 bg-transparent p-0">
          <code className={className || 'hljs'}>{children}</code>
        </pre>
      </div>
    </div>
  );
}

class MarkdownErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return <div className="whitespace-pre-wrap text-slate-800">{this.props.fallbackText}</div>;
    }
    return this.props.children;
  }
}

const markdownComponents = {
  h1: ({ children }) => (
    <h1 className="text-base sm:text-lg font-bold text-slate-900 mt-4 mb-2 first:mt-0 pb-1 border-b border-slate-200">
      {children}
    </h1>
  ),
  h2: ({ children }) => (
    <h2 className="text-sm sm:text-base font-bold text-slate-900 mt-3.5 mb-1.5 first:mt-0">
      {children}
    </h2>
  ),
  h3: ({ children }) => (
    <h3 className="text-xs sm:text-sm font-bold text-slate-900 mt-3 mb-1 first:mt-0">
      {children}
    </h3>
  ),
  h4: ({ children }) => (
    <h4 className="text-xs sm:text-sm font-semibold text-slate-800 mt-2.5 mb-1 first:mt-0">
      {children}
    </h4>
  ),
  h5: ({ children }) => (
    <h5 className="text-xs font-semibold text-slate-800 mt-2 mb-1 first:mt-0">{children}</h5>
  ),
  h6: ({ children }) => (
    <h6 className="text-xs font-semibold text-slate-600 uppercase tracking-wide mt-2 mb-1 first:mt-0">{children}</h6>
  ),
  p: ({ children }) => (
    <p className="mb-2.5 last:mb-0 leading-relaxed text-slate-800">
      {children}
    </p>
  ),
  strong: ({ children }) => (
    <strong className="font-semibold text-slate-900">{children}</strong>
  ),
  em: ({ children }) => (
    <em className="italic text-slate-700">{children}</em>
  ),
  ul: ({ children }) => (
    <ul className="list-disc pl-5 mb-2.5 space-y-1 text-slate-800 [&_ul]:mt-1 [&_ul]:mb-1 [&_ol]:mt-1 [&_ol]:mb-1">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="list-decimal pl-5 mb-2.5 space-y-1 text-slate-800 [&_ul]:mt-1 [&_ul]:mb-1 [&_ol]:mt-1 [&_ol]:mb-1">
      {children}
    </ol>
  ),
  li: ({ children }) => (
    <li className="leading-relaxed pl-0.5">{children}</li>
  ),
  blockquote: ({ children }) => (
    <blockquote className="my-2.5 pl-3.5 pr-3 py-2 border-l-4 border-indigo-400 bg-indigo-50/50 text-slate-700 rounded-r-lg italic">
      {children}
    </blockquote>
  ),
  hr: () => (
    <hr className="my-3.5 border-slate-200" />
  ),
  a: ({ href, children }) => {
    const safeHref = sanitizeMarkdownUrl(href);
    if (!safeHref) {
      return <span className="text-slate-600 underline decoration-dotted">{children}</span>;
    }
    return (
      <a
        href={safeHref}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="text-indigo-600 hover:text-indigo-800 underline underline-offset-2 font-medium break-words"
      >
        {children}
      </a>
    );
  },
  pre: ({ children }) => <>{children}</>,
  code: ({ node, className, children, ...props }) => {
    const isBlock = Boolean(className) || (typeof children === 'string' && children.includes('\n')) || node?.position?.start?.line !== node?.position?.end?.line;
    if (isBlock) {
      return <CodeBlock className={className}>{children}</CodeBlock>;
    }
    return (
      <code
        className="px-1.5 py-0.5 mx-0.5 rounded-md bg-slate-200/70 text-indigo-800 font-mono text-[0.85em] break-words"
        {...props}
      >
        {children}
      </code>
    );
  },
  table: ({ children }) => (
    <div className="my-3 w-full overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-2xs">
      <table className="w-full border-collapse text-left text-xs sm:text-[13px]">
        {children}
      </table>
    </div>
  ),
  thead: ({ children }) => (
    <thead className="bg-slate-100/90 text-slate-800 border-b border-slate-200">
      {children}
    </thead>
  ),
  tbody: ({ children }) => (
    <tbody className="divide-y divide-slate-100">{children}</tbody>
  ),
  tr: ({ children }) => (
    <tr className="hover:bg-slate-50/80 transition-colors">{children}</tr>
  ),
  th: ({ children }) => (
    <th className="px-3 py-2 font-semibold text-slate-900 whitespace-nowrap">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="px-3 py-2 text-slate-700 align-top">
      {children}
    </td>
  )
};

export function MarkdownMessage({ content }) {
  const text = typeof content === 'string' ? content : String(content ?? '');

  return (
    <MarkdownErrorBoundary fallbackText={text}>
      <div className="markdown-body text-xs sm:text-sm leading-relaxed break-words">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          rehypePlugins={[rehypeHighlight]}
          urlTransform={sanitizeMarkdownUrl}
          components={markdownComponents}
        >
          {text}
        </ReactMarkdown>
      </div>
    </MarkdownErrorBoundary>
  );
}
