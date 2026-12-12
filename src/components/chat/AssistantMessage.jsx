import React from 'react';
import { ShieldAlert, Layers, Sparkles } from 'lucide-react';
import { AstrixLogo } from '../ui/AstrixLogo';
import { MarkdownMessage } from './MarkdownMessage';
import { TaskProgress } from './TaskProgress';
import { DeliverableCard } from './DeliverableCard';
import { CitationList } from './CitationList';
import { MessageActions } from './MessageActions';

export function AssistantMessage({
  msg,
  sessionId,
  isAiTyping,
  onCopy,
  onRegenerate,
  onFeedback,
  onRetry,
  onSelectCitation,
  onCancelTask,
  onRefreshTask,
  onRetryTask,
  onApproveTask,
  onToast
}) {
  return (
    <div className="flex items-start gap-3 sm:gap-4 animate-message-in">
      {/* Minimal Assistant Avatar */}
      {msg.isDenied ? (
        <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 border bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400">
          <ShieldAlert className="w-4 h-4" />
        </div>
      ) : (
        <AstrixLogo size="sm" rounded="rounded-full" className="mt-0.5 sm:w-8 sm:h-8" />
      )}

      {/* Clean, Cardless Assistant Content */}
      <div className="flex-1 min-w-0 pt-0.5">
        <div className="text-xs font-semibold text-[#0F172A] dark:text-[#F5F7FF] mb-1 flex items-center gap-1.5">
          <span>Astrix</span>
          <span className="text-[10px] font-medium text-[#4385FF] dark:text-[#26D9E8]">AI</span>
        </div>
        {/* Coreference / Tool Steps (only subtle inline pills, no heavy card) */}
        {msg.rewrittenQuery && (
          <div className="inline-flex items-center gap-1.5 mb-2 text-[11px] text-[#64748B] dark:text-[#9BA8C7] bg-slate-100 dark:bg-[#11182A] border border-slate-200 dark:border-[rgba(148,163,184,0.14)] px-2.5 py-0.5 rounded-full">
            <Sparkles className="w-3 h-3 text-[#4385FF] dark:text-[#26D9E8] shrink-0" />
            <span>Understood as: &ldquo;{msg.rewrittenQuery}&rdquo;</span>
          </div>
        )}

        {!msg.taskPlan && msg.toolSteps && msg.toolSteps.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-2">
            {msg.toolSteps.map((step, sIdx) => (
              <span
                key={sIdx}
                className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border ${
                  step.status === 'failed'
                    ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                    : 'bg-slate-100 dark:bg-[#11182A] border-slate-200 dark:border-[rgba(148,163,184,0.14)] text-[#64748B] dark:text-[#9BA8C7]'
                }`}
              >
                <Sparkles className="w-2.5 h-2.5 text-[#8957FF] shrink-0" />
                <span>{step.label || step.tool}</span>
              </span>
            ))}
          </div>
        )}

        {/* Multi-Step Task Plan & Approval Controls */}
        {msg.taskPlan && (
          <TaskProgress
            taskPlan={msg.taskPlan}
            sessionId={sessionId}
            isAiTyping={isAiTyping}
            onCancel={onCancelTask}
            onRefresh={onRefreshTask}
            onRetry={onRetryTask}
            onApprove={onApproveTask}
          />
        )}

        {/* Searched Documents Indicator */}
        {msg.searchedDocuments && msg.searchedDocuments.length > 0 && (
          <div className="inline-flex items-center gap-1.5 mb-2 text-[11px] text-[#6B7280] dark:text-zinc-400 bg-[#F7F7F8] dark:bg-zinc-800/80 border border-[#E5E7EB] dark:border-zinc-700 px-2.5 py-0.5 rounded-full">
            <Layers className="w-3 h-3 shrink-0" />
            <span>
              Searched {msg.searchedDocuments.length} document{msg.searchedDocuments.length > 1 ? 's' : ''}:{' '}
              {msg.searchedDocuments.map(d => d.title || d.name).join(', ')}
            </span>
          </div>
        )}

        {/* Main Markdown Response */}
        <div className={msg.isDenied ? 'p-3.5 rounded-xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60' : ''}>
          <MarkdownMessage content={msg.text} />
        </div>

        {/* Downloadable Deliverables */}
        {msg.deliverables && msg.deliverables.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {msg.deliverables.map((deliv) => (
              <DeliverableCard
                key={deliv.id}
                deliverable={deliv}
                onError={(errMsg) => onToast?.(errMsg, 'error')}
              />
            ))}
          </div>
        )}

        {/* Document Citations, Web Sources & Grounding Badges */}
        <CitationList
          citations={msg.citations}
          webSources={msg.webSources}
          contextUsed={msg.contextUsed}
          onSelectCitation={onSelectCitation}
        />

        {/* Response Actions */}
        <MessageActions
          msg={msg}
          sessionId={sessionId}
          isAiTyping={isAiTyping}
          onCopy={onCopy}
          onRegenerate={onRegenerate}
          onFeedback={onFeedback}
          onRetry={onRetry}
          onOpenCitations={onSelectCitation}
        />
      </div>
    </div>
  );
}
