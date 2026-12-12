import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { TaskProgress } from '../components/chat/TaskProgress';
import { DeliverableCard } from '../components/chat/DeliverableCard';
import { ListChecks, ArrowRight, Globe, FileText } from 'lucide-react';

export function Tasks() {
  const {
    chatSessions,
    setActiveSessionId,
    isAiTyping,
    cancelAgentTask,
    refreshAgentTaskStatus,
    retryAgentTask,
    approveAgentTask,
    addToast
  } = useApp();
  const navigate = useNavigate();

  const taskEntries = useMemo(() => {
    const items = [];
    for (const session of chatSessions) {
      for (const msg of session.messages || []) {
        if (msg.taskPlan) {
          items.push({
            sessionId: session.id,
            sessionTitle: session.title,
            messageId: msg.id,
            taskPlan: msg.taskPlan,
            deliverables: msg.deliverables || [],
            webSourcesCount: msg.webSources?.length || 0,
            citationsCount: msg.citations?.length || 0
          });
        }
      }
    }
    return items;
  }, [chatSessions]);

  const openInChat = (sessionId) => {
    setActiveSessionId(sessionId);
    navigate('/chat');
  };

  return (
    <div className="space-y-6 animate-message-in">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-[rgba(148,163,184,0.14)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A] dark:text-[#F5F7FF] flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-[#4385FF] dark:text-[#26D9E8]" />
            <span>Research &amp; Tasks</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#9BA8C7] mt-1">
            Monitor multi-step task plans, approvals, and generated deliverables across your chats.
          </p>
        </div>

        <button
          type="button"
          onClick={() => navigate('/chat')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-gradient-to-r from-[#4385FF] to-[#8957FF] hover:brightness-110 text-white shadow-[0_0_16px_rgba(67,133,255,0.25)] transition-all cursor-pointer self-start sm:self-auto"
        >
          <span>Start New Task in Chat</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
      </div>

      {taskEntries.length === 0 ? (
        <div className="p-10 rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.14)] bg-white dark:bg-[#11182A] text-center">
          <ListChecks className="w-8 h-8 text-[#4385FF] dark:text-[#26D9E8] mx-auto mb-3 opacity-85" />
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F5F7FF]">
            No multi-step tasks yet
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#9BA8C7] mt-1 max-w-md mx-auto">
            Ask Astrix to analyze a spreadsheet and generate a PDF report, or compare documents with online research to trigger a multi-step plan.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {taskEntries.map((entry) => (
            <div
              key={`${entry.sessionId}-${entry.messageId}`}
              className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                    {entry.sessionTitle || 'Conversation Task'}
                  </p>
                  <div className="flex items-center gap-3 text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    {entry.citationsCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <FileText className="w-3 h-3 text-[#3978F6]" />
                        {entry.citationsCount} doc source{entry.citationsCount === 1 ? '' : 's'}
                      </span>
                    )}
                    {entry.webSourcesCount > 0 && (
                      <span className="inline-flex items-center gap-1">
                        <Globe className="w-3 h-3 text-[#8B5CF6]" />
                        {entry.webSourcesCount} web source{entry.webSourcesCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => openInChat(entry.sessionId)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-[#151C2F] text-[#0F172A] dark:text-[#F8FAFC] hover:bg-slate-200 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  <span>Open in Chat</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              </div>

              <TaskProgress
                taskPlan={entry.taskPlan}
                sessionId={entry.sessionId}
                isAiTyping={isAiTyping}
                onCancel={cancelAgentTask}
                onRefresh={refreshAgentTaskStatus}
                onRetry={retryAgentTask}
                onApprove={approveAgentTask}
              />

              {entry.deliverables.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {entry.deliverables.map((d) => (
                    <DeliverableCard
                      key={d.id}
                      deliverable={d}
                      onError={(err) => addToast(err, 'error')}
                    />
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
