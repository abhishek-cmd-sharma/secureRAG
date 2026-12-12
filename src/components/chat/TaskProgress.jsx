import React, { useState } from 'react';
import {
  ListChecks,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Clock,
  SkipForward,
  X,
  RotateCcw,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { ApprovalActions } from './ApprovalActions';

export function TaskProgress({
  taskPlan,
  sessionId,
  isAiTyping,
  onCancel,
  onRefresh,
  onRetry,
  onApprove
}) {
  const [expanded, setExpanded] = useState(true);

  if (!taskPlan) return null;

  const isActive = ['queued', 'running', 'pending'].includes(taskPlan.status);
  const steps = taskPlan.steps || [];
  const completedCount = steps.filter(s => s.status === 'completed').length;

  const statusBadgeClass =
    taskPlan.status === 'completed'
      ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400'
      : taskPlan.status === 'partial' || taskPlan.status === 'awaiting_approval'
        ? 'bg-amber-500/10 border-amber-500/30 text-amber-600 dark:text-amber-400'
        : isActive
          ? 'bg-[#4385FF]/10 border-[#26D9E8]/35 text-[#26D9E8]'
          : taskPlan.status === 'failed' || taskPlan.status === 'cancelled'
            ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400'
            : 'bg-slate-500/10 border-slate-500/30 text-[#68758F]';

  const renderStepIcon = (status) => {
    if (status === 'completed') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
    if (status === 'running') return <Loader2 className="w-3.5 h-3.5 text-[#26D9E8] animate-spin shrink-0" />;
    if (status === 'failed') return <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
    if (status === 'skipped') return <SkipForward className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
    return <Clock className="w-3.5 h-3.5 text-[#68758F] shrink-0" />;
  };

  return (
    <div className="mb-3.5 rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.14)] bg-[#FFFFFF] dark:bg-[#11182A] p-3.5 text-xs">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setExpanded(prev => !prev)}
          className="flex items-center gap-2 font-medium text-[#0F172A] dark:text-[#F5F7FF] cursor-pointer"
        >
          <ListChecks className="w-4 h-4 text-[#4385FF] dark:text-[#26D9E8] shrink-0" />
          <span>{taskPlan.goal ? taskPlan.goal : 'Task Execution Plan'}</span>
          {steps.length > 0 && (
            <span className="text-[11px] text-[#6B7280] dark:text-zinc-400 font-normal">
              ({completedCount}/{steps.length})
            </span>
          )}
          <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-medium border ${statusBadgeClass}`}>
            {isActive && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
            {taskPlan.status.replace(/_/g, ' ')}
          </span>
          {expanded ? <ChevronUp className="w-3.5 h-3.5 text-[#6B7280]" /> : <ChevronDown className="w-3.5 h-3.5 text-[#6B7280]" />}
        </button>

        {/* Action Controls */}
        <div className="flex items-center gap-1.5">
          {['queued', 'running'].includes(taskPlan.status) && sessionId && (
            <button
              type="button"
              onClick={() => onCancel(sessionId, taskPlan.taskId)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-zinc-800 border border-rose-200 dark:border-rose-800/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>Cancel</span>
            </button>
          )}
          {(taskPlan.pollError || ['queued', 'running'].includes(taskPlan.status)) && sessionId && (
            <button
              type="button"
              onClick={() => onRefresh(sessionId, taskPlan.taskId)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 text-[#202123] dark:text-zinc-200 hover:bg-[#F4F4F5] dark:hover:bg-zinc-700 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Refresh</span>
            </button>
          )}
          {['partial', 'failed', 'cancelled'].includes(taskPlan.status) && sessionId && !String(sessionId).startsWith('chat-') && (
            <button
              type="button"
              disabled={isAiTyping}
              onClick={() => onRetry(sessionId, taskPlan.taskId)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 text-[#202123] dark:text-zinc-200 hover:bg-[#F4F4F5] dark:hover:bg-zinc-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Retry Incomplete</span>
            </button>
          )}
        </div>
      </div>

      {taskPlan.pollError && (
        <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-lg px-2.5 py-1.5">
          {taskPlan.pollError}
        </p>
      )}

      {taskPlan.progressMessage && (
        <p className="mt-1.5 text-[11px] text-[#6B7280] dark:text-zinc-400">
          {taskPlan.progressMessage}
        </p>
      )}

      {expanded && steps.length > 0 && (
        <div className="mt-2.5 space-y-1.5">
          {steps.map((step) => (
            <div
              key={step.stepId}
              className="flex items-start justify-between gap-2.5 rounded-xl bg-slate-50 dark:bg-[#151C2F] border border-slate-200/80 dark:border-slate-800 px-3 py-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <div className="mt-0.5">{renderStepIcon(step.status)}</div>
                <div className="min-w-0">
                  <div className="text-xs font-medium text-[#202123] dark:text-zinc-200">
                    {step.description}
                  </div>
                  {step.tool && (
                    <div className="text-[10px] text-[#6B7280] dark:text-zinc-400 mt-0.5">
                      Tool: <code className="px-1 py-0.2 bg-[#F4F4F5] dark:bg-zinc-800 rounded">{step.tool}</code>
                    </div>
                  )}
                  {step.error && (
                    <div className="text-[10px] text-rose-600 dark:text-rose-400 mt-0.5">{step.error}</div>
                  )}
                </div>
              </div>
              <span className="shrink-0 text-[10px] font-medium text-[#6B7280] dark:text-zinc-400 capitalize">
                {step.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {taskPlan.status === 'awaiting_approval' && (
        <ApprovalActions
          taskId={taskPlan.taskId}
          sessionId={sessionId}
          disabled={isAiTyping}
          onApprove={onApprove}
        />
      )}
    </div>
  );
}
