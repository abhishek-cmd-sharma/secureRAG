import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { api } from '../utils/api';
import {
  Brain,
  Plus,
  Trash2,
  Pencil,
  AlertCircle,
  ShieldCheck
} from 'lucide-react';

export function Memory() {
  const { addToast } = useApp();

  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memories, setMemories] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [newMemory, setNewMemory] = useState({
    title: '',
    content: '',
    category: 'preference',
    projectKey: '',
    expiryDays: ''
  });
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [clearAllOpen, setClearAllOpen] = useState(false);

  const loadMemories = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getMemories();
      if (res?.success && res.data) {
        setMemoryEnabled(res.data.memoryEnabled !== false);
        setMemories(res.data.memories || []);
      }
    } catch (err) {
      setError(err.message || 'Unable to load AI memories.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMemories();
  }, [loadMemories]);

  const handleToggleMemory = async () => {
    const next = !memoryEnabled;
    try {
      const res = await api.updateMemorySettings(next);
      if (res?.success) {
        setMemoryEnabled(res.data.memoryEnabled);
        addToast(
          res.data.memoryEnabled
            ? 'AI Memory enabled'
            : 'AI Memory disabled (existing memories will not be used)',
          'info'
        );
      }
    } catch (err) {
      addToast(err.message || 'Failed to update memory setting', 'error');
    }
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!newMemory.title.trim() || !newMemory.content.trim()) return;
    try {
      const res = await api.createMemory({
        title: newMemory.title,
        content: newMemory.content,
        category: newMemory.category,
        projectKey: newMemory.projectKey?.trim() || '',
        expiresAt: newMemory.expiryDays
          ? new Date(Date.now() + Number(newMemory.expiryDays) * 86400000).toISOString()
          : null
      });
      if (res?.success && res.data) {
        setMemories(prev => [res.data, ...prev.filter(m => m.id !== res.data.id)]);
        setNewMemory({ title: '', content: '', category: 'preference', projectKey: '', expiryDays: '' });
        addToast(res.data.conflictResolved ? 'Existing memory updated' : 'Memory saved', 'success');
      }
    } catch (err) {
      addToast(err.message || 'Failed to save memory', 'error');
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editing) return;
    try {
      const res = await api.updateMemory(editing.id, {
        title: editing.title,
        content: editing.content,
        category: editing.category
      });
      if (res?.success && res.data) {
        setMemories(prev => prev.map(m => (m.id === res.data.id ? res.data : m)));
        setEditing(null);
        addToast('Memory updated', 'success');
      }
    } catch (err) {
      addToast(err.message || 'Failed to update memory', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      await api.deleteMemory(deleteTarget.id);
      setMemories(prev => prev.filter(m => m.id !== deleteTarget.id));
      addToast('Memory deleted', 'info');
    } catch (err) {
      addToast(err.message || 'Failed to delete memory', 'error');
    } finally {
      setDeleteTarget(null);
    }
  };

  const handleClearAll = async () => {
    try {
      await api.clearAllMemories();
      setMemories([]);
      addToast('All memories cleared', 'info');
    } catch (err) {
      addToast(err.message || 'Failed to clear memories', 'error');
    } finally {
      setClearAllOpen(false);
    }
  };

  const inputClass =
    'w-full px-3 py-2 text-xs sm:text-sm bg-slate-50 dark:bg-[#151D31] border border-slate-200 dark:border-[rgba(148,163,184,0.16)] rounded-xl text-[#0F172A] dark:text-[#F5F7FF] placeholder:text-[#64748B] dark:placeholder:text-[#68758F] focus:outline-none focus:border-[#8957FF] transition-colors';

  return (
    <div className="space-y-6 animate-message-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-[rgba(148,163,184,0.14)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A] dark:text-[#F5F7FF] flex items-center gap-2">
            <Brain className="w-5 h-5 text-[#8957FF]" />
            <span>AI Memory</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#9BA8C7] mt-1">
            Manage what Astrix remembers across your conversations.
          </p>
        </div>

        <button
          type="button"
          onClick={handleToggleMemory}
          className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer self-start sm:self-auto ${
            memoryEnabled
              ? 'bg-gradient-to-r from-[#8957FF] to-[#4385FF] text-white border-[#8957FF]/40 shadow-[0_0_16px_rgba(137,87,255,0.25)]'
              : 'bg-white dark:bg-[#11182A] text-[#64748B] dark:text-[#9BA8C7] border-slate-200 dark:border-[rgba(148,163,184,0.14)]'
          }`}
        >
          {memoryEnabled ? 'Memory Enabled' : 'Memory Disabled'}
        </button>
      </div>

      {/* Privacy Explanation */}
      <div className="p-3.5 rounded-2xl border border-slate-200 dark:border-[#8957FF]/25 bg-white dark:bg-[#11182A] flex items-start gap-3 text-xs text-[#64748B] dark:text-[#9BA8C7]">
        <ShieldCheck className="w-4 h-4 text-[#8957FF] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          Memories are scoped strictly to your account. Passwords, API keys, and sensitive credentials are automatically blocked, and disabling memory stops Astrix from reading or creating memories.
        </p>
      </div>

      {/* Create Memory */}
      <form
        onSubmit={handleCreate}
        className="p-4 sm:p-5 rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.14)] bg-white dark:bg-[#11182A] space-y-3"
      >
        <h2 className="text-xs font-semibold uppercase tracking-wider text-[#64748B] dark:text-[#9BA8C7]">
          Add Memory
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Title (e.g. Response Format)"
            value={newMemory.title}
            onChange={(e) => setNewMemory({ ...newMemory, title: e.target.value })}
            maxLength={80}
            className={inputClass}
            required
          />
          <select
            value={newMemory.category}
            onChange={(e) => setNewMemory({ ...newMemory, category: e.target.value })}
            className={inputClass}
          >
            <option value="preference">Preference</option>
            <option value="project">Project Context</option>
            <option value="workflow">Workflow</option>
            <option value="general">General</option>
          </select>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            placeholder="Project tag (optional)"
            value={newMemory.projectKey}
            onChange={(e) => setNewMemory({ ...newMemory, projectKey: e.target.value })}
            maxLength={60}
            className={inputClass}
          />
          <select
            value={newMemory.expiryDays}
            onChange={(e) => setNewMemory({ ...newMemory, expiryDays: e.target.value })}
            className={inputClass}
          >
            <option value="">No expiration</option>
            <option value="7">Expires in 7 days</option>
            <option value="30">Expires in 30 days</option>
            <option value="90">Expires in 90 days</option>
          </select>
        </div>
        <textarea
          rows={2}
          placeholder="What should Astrix remember?"
          value={newMemory.content}
          onChange={(e) => setNewMemory({ ...newMemory, content: e.target.value })}
          maxLength={500}
          className={inputClass}
          required
        />
        <div className="flex justify-end">
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[#3978F6] hover:bg-[#2563EB] text-white transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Save Memory</span>
          </button>
        </div>
      </form>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center gap-2 text-xs text-rose-500">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Memory Cards */}
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map(i => (
            <div key={i} className="h-20 rounded-2xl bg-slate-200/70 dark:bg-[#111827] animate-pulse" />
          ))}
        </div>
      ) : memories.length === 0 ? (
        <div className="p-8 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center">
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            No saved memories yet.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
              Saved Memories ({memories.length})
            </span>
            <button
              type="button"
              onClick={() => setClearAllOpen(true)}
              className="text-xs text-rose-500 hover:underline cursor-pointer"
            >
              Clear All Memories
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {memories.map((mem) => (
              <div
                key={mem.id}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827]"
              >
                {editing?.id === mem.id ? (
                  <form onSubmit={handleSaveEdit} className="space-y-2">
                    <input
                      type="text"
                      value={editing.title}
                      onChange={(e) => setEditing({ ...editing, title: e.target.value })}
                      className={inputClass}
                    />
                    <textarea
                      rows={2}
                      value={editing.content}
                      onChange={(e) => setEditing({ ...editing, content: e.target.value })}
                      className={inputClass}
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditing(null)}
                        className="px-3 py-1 rounded-lg text-xs text-[#64748B] dark:text-[#94A3B8] hover:bg-slate-100 dark:hover:bg-[#151C2F] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        className="px-3 py-1 rounded-lg text-xs font-medium bg-[#3978F6] text-white cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          {mem.title}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#151C2F] border border-slate-200 dark:border-slate-700/70 text-[#64748B] dark:text-[#94A3B8] capitalize">
                          {mem.category}
                        </span>
                        {mem.projectKey && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#3978F6]/10 text-[#3978F6]">
                            #{mem.projectKey}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1.5 leading-relaxed">
                        {mem.content}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setEditing({ id: mem.id, title: mem.title, content: mem.content, category: mem.category })}
                        className="p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] cursor-pointer"
                        title="Edit memory"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(mem)}
                        className="p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                        title="Delete memory"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
        title="Delete Memory?"
        message={`Permanently delete "${deleteTarget?.title || ''}"?`}
        confirmText="Delete"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={clearAllOpen}
        onClose={() => setClearAllOpen(false)}
        onConfirm={handleClearAll}
        title="Clear All Memories?"
        message="This will permanently remove all saved AI memories for your account."
        confirmText="Clear All"
        variant="danger"
      />
    </div>
  );
}
