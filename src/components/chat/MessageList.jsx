import React from 'react';
import { Shield } from 'lucide-react';
import { UserMessage } from './UserMessage';
import { AssistantMessage } from './AssistantMessage';

export function MessageList({
  messages = [],
  sessionId,
  isAiTyping,
  messagesEndRef,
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
    <div className="w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      {messages.map((msg, idx) => {
        if (msg.sender === 'user') {
          return <UserMessage key={msg.id} msg={msg} />;
        }

        // Find preceding user message for Regenerate
        let prevUserPrompt = null;
        for (let i = idx - 1; i >= 0; i--) {
          if (messages[i].sender === 'user') {
            prevUserPrompt = messages[i].text;
            break;
          }
        }

        return (
          <AssistantMessage
            key={msg.id}
            msg={msg}
            sessionId={sessionId}
            isAiTyping={isAiTyping}
            onCopy={onCopy}
            onRegenerate={prevUserPrompt ? () => onRegenerate?.(prevUserPrompt) : null}
            onFeedback={onFeedback}
            onRetry={onRetry}
            onSelectCitation={onSelectCitation}
            onCancelTask={onCancelTask}
            onRefreshTask={onRefreshTask}
            onRetryTask={onRetryTask}
            onApproveTask={onApproveTask}
            onToast={onToast}
          />
        );
      })}

      {/* Typing / Thinking Indicator */}
      {isAiTyping && (
        <div className="flex items-start gap-3 sm:gap-4 animate-message-in">
          <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-[#2563EB] text-white flex items-center justify-center shrink-0">
            <Shield className="w-4 h-4" />
          </div>
          <div className="flex items-center gap-2 pt-2 text-xs text-[#6B7280] dark:text-zinc-400">
            <span>Thinking</span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] animate-pulse-dot-1" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] animate-pulse-dot-2" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#2563EB] animate-pulse-dot-3" />
            </span>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} className="h-2" />
    </div>
  );
}
