import React from 'react';
import { AstrixLogo } from '../ui/AstrixLogo';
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
    <div className="w-full max-w-[850px] mx-auto px-4 sm:px-6 py-6 space-y-6">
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
          <AstrixLogo size="sm" rounded="rounded-full" className="sm:w-8 sm:h-8" />
          <div className="flex items-center gap-2 pt-1.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
            <span>Astrix is thinking</span>
            <span className="flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3978F6] animate-pulse-dot-1" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#8B5CF6] animate-pulse-dot-2" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#3978F6] animate-pulse-dot-3" />
            </span>
          </div>
        </div>
      )}

      <div ref={messagesEndRef} className="h-2" />
    </div>
  );
}
