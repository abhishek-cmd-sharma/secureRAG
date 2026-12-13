import React, { useState } from 'react';
import { Server, CheckCircle2, AlertCircle, Loader2 } from 'lucide-react';
import { api } from '../../utils/api';

export function ServerUrlConfig({ autoExpand = false }) {
  const [open, setOpen] = useState(autoExpand);
  const [urlInput, setUrlInput] = useState(api.baseUrl || '');
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState(null); // { ok: boolean, message: string }

  const handleSaveAndTest = async (e) => {
    e.preventDefault();
    setTesting(true);
    setStatus(null);
    const prevUrl = api.baseUrl;
    try {
      api.setBaseUrl(urlInput.trim() || null);
      const res = await api.getHealth();
      setUrlInput(api.baseUrl);
      setStatus({
        ok: true,
        message: `Connected (${res?.status || 'ok'})`
      });
    } catch (err) {
      api.setBaseUrl(prevUrl);
      setStatus({
        ok: false,
        message: err.message || 'Server unreachable'
      });
    } finally {
      setTesting(false);
    }
  };

  if (!open && !autoExpand) {
    return (
      <div className="mt-4 text-center">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex items-center gap-1.5 text-[11px] text-[#68758F] hover:text-[#9BA8C7] transition-colors cursor-pointer"
        >
          <Server className="w-3 h-3" />
          <span>Server: {api.baseUrl}</span>
        </button>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSaveAndTest}
      className="mt-4 p-3.5 rounded-xl bg-[#11182A]/90 border border-[rgba(148,163,184,0.14)] space-y-2.5 text-left"
    >
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#9BA8C7]">
          <Server className="w-3.5 h-3.5 text-[#4385FF]" />
          Backend Server URL
        </span>
        <button
          type="button"
          onClick={() => {
            api.setBaseUrl(null);
            setUrlInput(api.baseUrl);
            setStatus(null);
          }}
          className="text-[11px] text-[#4385FF] hover:text-[#26D9E8] cursor-pointer"
        >
          Reset
        </button>
      </div>

      <div className="flex gap-2">
        <input
          type="url"
          value={urlInput}
          onChange={(e) => setUrlInput(e.target.value)}
          placeholder="https://your-backend-domain.com/api"
          className="flex-1 min-w-0 px-2.5 py-1.5 text-xs bg-[#151D31] border border-[rgba(148,163,184,0.16)] rounded-lg text-[#F5F7FF] placeholder:text-[#68758F] focus:outline-none focus:border-[#4385FF]"
        />
        <button
          type="submit"
          disabled={testing}
          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#4385FF] hover:bg-[#3574EC] text-white disabled:opacity-60 cursor-pointer shrink-0 inline-flex items-center gap-1"
        >
          {testing ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Test'}
        </button>
      </div>

      {status && (
        <div
          className={`flex items-center gap-1.5 text-[11px] ${
            status.ok ? 'text-emerald-400' : 'text-rose-400'
          }`}
        >
          {status.ok ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
          <span className="truncate">{status.message}</span>
        </div>
      )}
    </form>
  );
}
