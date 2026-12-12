import React, { useRef, useEffect } from 'react';
import { Paperclip, ArrowUp, Square, Loader2 } from 'lucide-react';
import { FileAttachmentChip } from './FileAttachment';

const ACCEPTED_FILES = '.pdf,.docx,.txt,.md,.csv,.xlsx,.pptx,.png,.jpg,.jpeg';

export function ChatInput({
  value,
  onChange,
  onSend,
  onFilesSelected,
  uploads = [],
  onRemoveUpload,
  isAiTyping = false,
  isDragOver = false,
  activeTask = null,
  onStopTask,
  inputRef,
  centered = false
}) {
  const internalRef = useRef(null);
  const textareaRef = inputRef || internalRef;
  const fileInputRef = useRef(null);

  const isUploading = uploads.some(u => u.status === 'uploading');
  const canSend = Boolean(value.trim()) && !isAiTyping && !isUploading;

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value, textareaRef]);

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (canSend) {
        onSend();
      }
    }
  };

  return (
    <div className={`w-full ${centered ? 'max-w-[780px] mx-auto' : 'max-w-[850px] mx-auto'}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSend();
        }}
        className={`relative rounded-2xl border transition-all duration-200 backdrop-blur-md ${
          isDragOver
            ? 'border-[#4385FF] bg-[#4385FF]/10 ring-2 ring-[#4385FF]/30'
            : 'border-slate-200 dark:border-[rgba(148,163,184,0.18)] bg-[#FFFFFF] dark:bg-[#11182A]/90 focus-within:border-[#4385FF]/70 dark:focus-within:border-[#8957FF]/70 focus-within:shadow-[0_0_24px_rgba(67,133,255,0.16)] shadow-sm'
        }`}
      >
        {/* Uploaded File Chips */}
        {uploads.length > 0 && (
          <div className="px-3.5 pt-3 pb-1 flex flex-wrap gap-1.5">
            {uploads.map(up => (
              <FileAttachmentChip
                key={up.id}
                file={up}
                onRemove={onRemoveUpload}
              />
            ))}
          </div>
        )}

        {/* Multiline Auto-growing Textarea */}
        <div className="px-4 pt-3 pb-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message Astrix..."
            className="w-full resize-none bg-transparent text-sm sm:text-[15px] text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none leading-6 max-h-[180px]"
          />
        </div>

        {/* Bottom Controls */}
        <div className="flex items-center justify-between px-3 pb-2.5">
          <div className="flex items-center gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept={ACCEPTED_FILES}
              className="hidden"
              onChange={(e) => {
                if (e.target.files?.length) {
                  onFilesSelected?.(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] transition-colors cursor-pointer disabled:opacity-50"
              title="Attach file (PDF, DOCX, TXT, MD, CSV, XLSX, PPTX, PNG, JPG)"
              aria-label="Attach file"
            >
              <Paperclip className="w-4 h-4" />
              <span className="hidden sm:inline">Attach</span>
            </button>
            <span className="hidden md:inline text-[11px] text-[#64748B]/70 dark:text-[#94A3B8]/60">
              PDF, DOCX, XLSX, CSV, PPTX, MD, TXT, Images
            </span>
          </div>

          <div className="flex items-center gap-2">
            {activeTask && ['queued', 'running'].includes(activeTask.status) ? (
              <button
                type="button"
                onClick={onStopTask}
                className="w-8 h-8 rounded-full bg-rose-600 hover:bg-rose-500 text-white flex items-center justify-center transition-colors cursor-pointer"
                title="Stop task generation"
                aria-label="Stop generation"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!canSend}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                  canSend
                    ? 'bg-gradient-to-r from-[#4385FF] to-[#8957FF] hover:brightness-110 text-white shadow-[0_0_14px_rgba(67,133,255,0.35)] cursor-pointer'
                    : 'bg-slate-200 dark:bg-[#151D31] text-[#64748B] dark:text-[#68758F] cursor-not-allowed'
                }`}
                title="Send message"
                aria-label="Send message"
              >
                {isAiTyping ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <ArrowUp className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        </div>
      </form>

      <p className="mt-2 text-center text-[11px] text-[#64748B] dark:text-[#68758F]">
        ASTRIX AI can make mistakes. Verify important information.
      </p>
    </div>
  );
}
