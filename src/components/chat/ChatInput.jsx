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

  // Auto-grow textarea up to 180px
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
    <div className={`w-full ${centered ? 'max-w-2xl mx-auto' : 'max-w-3xl mx-auto'}`}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (canSend) onSend();
        }}
        className={`relative rounded-2xl border transition-all shadow-sm ${
          isDragOver
            ? 'border-[#2563EB] bg-blue-50/40 dark:bg-blue-950/20 ring-2 ring-[#2563EB]/20'
            : 'border-[#E5E7EB] dark:border-zinc-700/80 bg-[#F7F7F8] dark:bg-zinc-800/80 focus-within:bg-white dark:focus-within:bg-zinc-800 focus-within:border-[#2563EB]/60 dark:focus-within:border-blue-500/60 focus-within:shadow-md'
        }`}
      >
        {/* Attached / Uploaded File Chips */}
        {uploads.length > 0 && (
          <div className="px-3 pt-3 pb-1 flex flex-wrap gap-1.5">
            {uploads.map(up => (
              <FileAttachmentChip
                key={up.id}
                file={up}
                onRemove={onRemoveUpload}
              />
            ))}
          </div>
        )}

        {/* Textarea */}
        <div className="px-3.5 pt-3 pb-2">
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Message SecureRAG AI..."
            className="w-full resize-none bg-transparent text-sm sm:text-[15px] text-[#202123] dark:text-zinc-100 placeholder:text-[#6B7280] dark:placeholder:text-zinc-400 focus:outline-none leading-6 max-h-[180px]"
          />
        </div>

        {/* Bottom Action Row */}
        <div className="flex items-center justify-between px-2.5 pb-2.5">
          <div className="flex items-center gap-1">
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
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#6B7280] dark:text-zinc-400 hover:text-[#202123] dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer disabled:opacity-50"
              title="Attach file (PDF, DOCX, TXT, MD, CSV, XLSX, PPTX, PNG, JPG)"
              aria-label="Attach file"
            >
              <Paperclip className="w-4 h-4" />
              <span className="hidden sm:inline">Attach</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {activeTask && ['queued', 'running'].includes(activeTask.status) ? (
              <button
                type="button"
                onClick={onStopTask}
                className="w-8 h-8 rounded-full bg-[#202123] dark:bg-zinc-100 text-white dark:text-zinc-900 flex items-center justify-center hover:opacity-90 transition-opacity cursor-pointer"
                title="Stop task execution"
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
                    ? 'bg-[#2563EB] hover:bg-[#1D4ED8] text-white cursor-pointer shadow-xs'
                    : 'bg-[#E5E7EB] dark:bg-zinc-700 text-[#6B7280] dark:text-zinc-500 cursor-not-allowed'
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

      <p className="mt-2 text-center text-[11px] text-[#6B7280] dark:text-zinc-500">
        Supported files: PDF, DOCX, TXT, MD, CSV, XLSX, PPTX, PNG, JPG. Press Enter to send, Shift + Enter for new line.
      </p>
    </div>
  );
}
