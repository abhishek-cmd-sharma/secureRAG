import React from 'react';
import { Check, X } from 'lucide-react';

export function ApprovalActions({ taskId, sessionId, disabled, onApprove }) {
  if (!taskId || !sessionId || String(sessionId).startsWith('chat-')) return null;

  return (
    <div className="flex flex-wrap items-center gap-2 mt-2.5 pt-2.5 border-t border-[#E5E7EB] dark:border-zinc-800">
      <span className="text-[11px] font-medium text-[#6B7280] dark:text-zinc-400 mr-auto">
        Approval required to continue
      </span>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onApprove(sessionId, taskId, true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors disabled:opacity-50 cursor-pointer"
      >
        <Check className="w-3.5 h-3.5" />
        <span>Approve & Continue</span>
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onApprove(sessionId, taskId, false)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-zinc-900 border border-[#E5E7EB] dark:border-zinc-700 text-[#202123] dark:text-zinc-200 hover:bg-rose-50 dark:hover:bg-rose-950/30 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-200 transition-colors disabled:opacity-50 cursor-pointer"
      >
        <X className="w-3.5 h-3.5" />
        <span>Decline</span>
      </button>
    </div>
  );
}
