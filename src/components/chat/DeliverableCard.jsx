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
      className="inline-flex items-center gap-2.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-[#11182A] hover:bg-slate-200/70 dark:hover:bg-[#151D31] border border-slate-200 dark:border-[rgba(148,163,184,0.14)] hover:border-[#4385FF]/50 text-left transition-all cursor-pointer disabled:opacity-60"
    >
      <div className="w-8 h-8 rounded-lg bg-[#4385FF]/15 text-[#4385FF] dark:text-[#26D9E8] flex items-center justify-center shrink-0">
        <FileText className="w-4 h-4" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-medium text-[#0F172A] dark:text-[#F5F7FF] truncate max-w-[200px]">
          {deliverable.fileName}
        </p>
        <p className="text-[10px] uppercase tracking-wider text-[#64748B] dark:text-[#9BA8C7] font-medium">
          {deliverable.format} Deliverable
        </p>
      </div>
      <div className="pl-1 text-[#64748B] dark:text-[#9BA8C7]">
        {downloading ? (
          <Loader2 className="w-4 h-4 animate-spin text-[#4385FF]" />
        ) : (
          <Download className="w-4 h-4" />
        )}
      </div>
    </button>
  );
}
