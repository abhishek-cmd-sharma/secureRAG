import React from 'react';
import { FileText, Loader2, AlertCircle, X, CheckCircle2 } from 'lucide-react';

export function FileAttachmentChip({ file, onRemove, compact = false }) {
  const isUploading = file.status === 'uploading';
  const isFailed = file.status === 'failed';

  return (
    <div
      className={`inline-flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-xs border transition-colors ${
        isUploading
          ? 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800/60 text-amber-800 dark:text-amber-300'
          : isFailed
            ? 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-800/60 text-rose-700 dark:text-rose-300'
            : 'bg-[#F7F7F8] dark:bg-zinc-800 border-[#E5E7EB] dark:border-zinc-700 text-[#202123] dark:text-zinc-200'
      }`}
      title={file.error || file.name}
    >
      {isUploading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-amber-600 dark:text-amber-400" />
      ) : isFailed ? (
        <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
      ) : (
        <FileText className="w-3.5 h-3.5 shrink-0 text-[#2563EB] dark:text-blue-400" />
      )}

      <span className="truncate max-w-[160px] font-medium">{file.name}</span>

      {!compact && (
        <span className="text-[10px] text-[#6B7280] dark:text-zinc-400 flex items-center gap-0.5">
          {isUploading ? (
            'Indexing...'
          ) : isFailed ? (
            file.error ? 'Failed' : 'Error'
          ) : (
            <>
              <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              <span>Ready</span>
            </>
          )}
        </span>
      )}

      {onRemove && (
        <button
          type="button"
          onClick={() => onRemove(file.id)}
          className="p-0.5 rounded-full text-[#6B7280] hover:text-[#202123] dark:text-zinc-400 dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/10 transition-colors cursor-pointer"
          aria-label={`Remove ${file.name}`}
        >
          <X className="w-3 h-3" />
        </button>
      )}
    </div>
  );
}
