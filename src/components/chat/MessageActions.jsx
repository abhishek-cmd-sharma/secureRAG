import React, { useState } from 'react';
import { Copy, Check, RotateCcw, ThumbsUp, ThumbsDown, FileText } from 'lucide-react';

export function MessageActions({
  msg,
  sessionId,
  isAiTyping,
  onCopy,
  onRegenerate,
  onFeedback,
  onRetry,
  onOpenCitations
}) {
  const [copied, setCopied] = useState(false);

  const handleCopyClick = () => {
    onCopy?.(msg.id, msg.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const hasCitations = (msg.citations?.length || 0) > 0;

  return (
    <div className="mt-2.5 flex flex-wrap items-center gap-1 text-[#6B7280] dark:text-zinc-400">
      {/* Manual retry for service/rate-limit errors */}
      {msg.isServiceError && msg.retryPrompt && (
        <button
          type="button"
          disabled={isAiTyping}
          onClick={() => onRetry?.(msg)}
          className="inline-flex items-center gap-1 px-2.5 py-1 mr-1 rounded-lg text-xs font-medium bg-[#2563EB]/10 dark:bg-blue-500/20 text-[#2563EB] dark:text-blue-400 hover:bg-[#2563EB]/20 transition-colors disabled:opacity-40 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      )}

      {/* Copy */}
      <button
        type="button"
        onClick={handleCopyClick}
        className="p-1.5 rounded-lg hover:bg-[#F4F4F5] dark:hover:bg-zinc-800 hover:text-[#202123] dark:hover:text-zinc-100 transition-colors cursor-pointer"
        title="Copy response"
        aria-label="Copy response"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>

      {/* Regenerate (only shown when a preceding user prompt exists) */}
      {onRegenerate && !msg.isServiceError && (
        <button
          type="button"
          disabled={isAiTyping}
          onClick={onRegenerate}
          className="p-1.5 rounded-lg hover:bg-[#F4F4F5] dark:hover:bg-zinc-800 hover:text-[#202123] dark:hover:text-zinc-100 transition-colors disabled:opacity-40 cursor-pointer"
          title="Regenerate response"
          aria-label="Regenerate response"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>
      )}

      {/* Thumbs up */}
      <button
        type="button"
        onClick={() => onFeedback?.(sessionId, msg.id, 'up')}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
          msg.feedback === 'up'
            ? 'text-[#2563EB] dark:text-blue-400 bg-blue-50 dark:bg-blue-950/40'
            : 'hover:bg-[#F4F4F5] dark:hover:bg-zinc-800 hover:text-[#202123] dark:hover:text-zinc-100'
        }`}
        title="Helpful"
        aria-label="Thumbs up"
      >
        <ThumbsUp className="w-3.5 h-3.5" />
      </button>

      {/* Thumbs down */}
      <button
        type="button"
        onClick={() => onFeedback?.(sessionId, msg.id, 'down')}
        className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
          msg.feedback === 'down'
            ? 'text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40'
            : 'hover:bg-[#F4F4F5] dark:hover:bg-zinc-800 hover:text-[#202123] dark:hover:text-zinc-100'
        }`}
        title="Needs improvement"
        aria-label="Thumbs down"
      >
        <ThumbsDown className="w-3.5 h-3.5" />
      </button>

      {/* Source citation details button when available */}
      {hasCitations && (
        <button
          type="button"
          onClick={() => onOpenCitations?.(msg.citations[0])}
          className="inline-flex items-center gap-1 px-2 py-1 ml-1 rounded-lg text-[11px] font-medium hover:bg-[#F4F4F5] dark:hover:bg-zinc-800 text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-100 transition-colors cursor-pointer"
          title="Inspect citation source"
        >
          <FileText className="w-3 h-3 text-[#2563EB] dark:text-blue-400" />
          <span>{msg.citations.length} source{msg.citations.length === 1 ? '' : 's'}</span>
        </button>
      )}
    </div>
  );
}
