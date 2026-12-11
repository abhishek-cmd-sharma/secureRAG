import React from 'react';
import { Shield, ShieldAlert, Layers, Sparkles } from 'lucide-react';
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
      <div
        className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center shrink-0 mt-0.5 border ${
          msg.isDenied
            ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400'
            : 'bg-[#2563EB] border-[#2563EB] text-white'
        }`}
      >
        {msg.isDenied ? (
          <ShieldAlert className="w-4 h-4" />
        ) : (
          <Shield className="w-4 h-4" />
        )}
      </div>

      {/* Clean, Cardless Assistant Content */}
      <div className="flex-1 min-w-0 pt-0.5">
        {/* Coreference / Tool Steps (only subtle inline pills, no heavy card) */}
        {msg.rewrittenQuery && (
          <div className="inline-flex items-center gap-1.5 mb-2 text-[11px] text-[#6B7280] dark:text-zinc-400 bg-[#F7F7F8] dark:bg-zinc-800/80 border border-[#E5E7EB] dark:border-zinc-700 px-2.5 py-0.5 rounded-full">
            <Sparkles className="w-3 h-3 text-[#2563EB] dark:text-blue-400 shrink-0" />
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
                    : 'bg-[#F7F7F8] dark:bg-zinc-800 border-[#E5E7EB] dark:border-zinc-700 text-[#6B7280] dark:text-zinc-300'
                }`}
              >
                <Sparkles className="w-2.5 h-2.5 text-[#2563EB] dark:text-blue-400 shrink-0" />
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
