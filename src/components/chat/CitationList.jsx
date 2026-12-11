import React from 'react';
import { FileText, Globe, ExternalLink } from 'lucide-react';
import { sanitizeMarkdownUrl } from './MarkdownMessage';

export function CitationList({
  citations = [],
  webSources = [],
  contextUsed = null,
  onSelectCitation
}) {
  const hasCitations = citations.length > 0;
  const hasWebSources = webSources.length > 0;

  if (!hasCitations && !hasWebSources && !contextUsed) return null;

  return (
    <div className="mt-3 space-y-3">
      {/* Grounding / Context Metadata Pills */}
      {contextUsed && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6B7280] dark:text-zinc-400">
          <span className="px-2 py-0.5 rounded-full bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 font-medium text-[#202123] dark:text-zinc-300">
            {contextUsed.groundingMode === 'hybrid'
              ? 'Hybrid (Docs + Web)'
              : contextUsed.groundingMode === 'web_grounded'
                ? 'Web-Researched'
                : contextUsed.groundingMode === 'document_grounded'
                  ? 'Document-Grounded'
                  : 'General AI'}
          </span>
          {contextUsed.webSearchUsed && (
            <span className="px-2 py-0.5 rounded-full bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700">
              Web Sources: {contextUsed.webSourcesCount || 0}
            </span>
          )}
          {contextUsed.memoryEnabled && contextUsed.memoriesUsed?.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700">
              Memories used: {contextUsed.memoriesUsed.length}
            </span>
          )}
        </div>
      )}

      {/* Document Citations */}
      {hasCitations && (
        <div className="pt-2 border-t border-[#E5E7EB] dark:border-zinc-800">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280] dark:text-zinc-400 mb-2">
            <FileText className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
            <span>Document Sources ({citations.length})</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {citations.map((cite, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => onSelectCitation?.(cite)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#F7F7F8] dark:bg-zinc-800/80 border border-[#E5E7EB] dark:border-zinc-700 hover:border-[#2563EB] dark:hover:border-blue-500 text-[11px] text-[#202123] dark:text-zinc-200 transition-colors cursor-pointer"
              >
                <span className="font-medium truncate max-w-[180px]">{cite.docName}</span>
                <span className="text-[#6B7280] dark:text-zinc-400">p.{cite.page}</span>
                <ExternalLink className="w-3 h-3 text-[#6B7280] dark:text-zinc-400" />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Live Web Sources (kept separate from internal documents) */}
      {hasWebSources && (
        <div className="pt-2 border-t border-[#E5E7EB] dark:border-zinc-800">
          <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#6B7280] dark:text-zinc-400 mb-2">
            <Globe className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400" />
            <span>Web Sources ({webSources.length})</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {webSources.map((src, idx) => {
              const safeUrl = sanitizeMarkdownUrl(src.url);
              if (!safeUrl) return null;
              return (
                <a
                  key={idx}
                  href={safeUrl}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="p-2.5 rounded-xl bg-[#F7F7F8] dark:bg-zinc-800/70 border border-[#E5E7EB] dark:border-zinc-700 hover:border-[#2563EB] dark:hover:border-blue-500 transition-colors flex flex-col gap-1 group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-[#2563EB] dark:text-blue-400 group-hover:underline truncate">
                      {src.title || src.domain}
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      {src.sourceType === 'official' && (
                        <span className="text-[9px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/60">
                          Official
                        </span>
                      )}
                      {src.reliability && src.sourceType !== 'official' && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-white dark:bg-zinc-900 text-[#6B7280] dark:text-zinc-400 border border-[#E5E7EB] dark:border-zinc-700 capitalize">
                          {src.reliability}
                        </span>
                      )}
                      <ExternalLink className="w-3 h-3 text-[#6B7280] dark:text-zinc-400" />
                    </div>
                  </div>
                  <span className="text-[10px] text-[#6B7280] dark:text-zinc-400 truncate">
                    {src.domain}
                    {src.publishedDate ? ` • ${src.publishedDate}` : ''}
                  </span>
                  {src.snippet && (
                    <p className="text-[11px] text-[#6B7280] dark:text-zinc-400 line-clamp-2 leading-snug">
                      {src.snippet}
                    </p>
                  )}
                </a>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
