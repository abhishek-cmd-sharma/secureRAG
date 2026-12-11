import React, { useState } from 'react';
import { FileText, Download, Loader2 } from 'lucide-react';
import { api } from '../../utils/api';

export function DeliverableCard({ deliverable, onError }) {
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      await api.downloadDeliverable(deliverable.id, deliverable.fileName);
    } catch (err) {
      onError?.(err.message || 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl bg-[#F7F7F8] dark:bg-zinc-800/90 hover:bg-[#ECECEE] dark:hover:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 text-left transition-colors cursor-pointer disabled:opacity-60"
    >
      <div className="w-8 h-8 rounded-lg bg-[#2563EB]/10 dark:bg-blue-500/20 text-[#2563EB] dark:text-blue-400 flex items-center justify-center shrink-0">
        <FileText className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-[#202123] dark:text-zinc-100 truncate max-w-[200px]">
          {deliverable.fileName}
        </p>
        <p className="text-[10px] uppercase tracking-wider text-[#6B7280] dark:text-zinc-400 font-medium">
          {deliverable.format} Deliverable
        </p>
      </div>
      <div className="pl-1 text-[#6B7280] dark:text-zinc-400">
        {downloading ? (
          <Loader2 className="w-4 h-4 animate-spin text-[#2563EB]" />
        ) : (
          <Download className="w-4 h-4" />
        )}
      </div>
    </button>
  );
}
