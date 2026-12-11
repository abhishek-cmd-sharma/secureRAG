import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { SettingsLayout } from '../components/settings/SettingsLayout';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { api } from '../utils/api';
import {
  User,
  Brain,
  Sliders,
  Sun,
  Moon,
  LogOut,
  Plus,
  Trash2,
  Pencil,
  Loader2,
  AlertCircle,
  Save,
  RotateCcw,
  Check
} from 'lucide-react';

export function Settings() {
  const {
    settings,
    updateSettings,
    currentUser,
    theme,
    setTheme,
    logout,
    resetAllDemoData,
    addToast
  } = useApp();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState('profile');
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Supported profile & preference states
  const [profileForm, setProfileForm] = useState(settings.profile);
  const [prefForm, setPrefForm] = useState(settings.appearance);

  // Backend-backed AI Memory states (/api/agent/memories)
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memories, setMemories] = useState([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState('');
  const [newMemoryForm, setNewMemoryForm] = useState({
    title: '',
    content: '',
    category: 'preference',
    projectKey: '',
    expiryDays: ''
  });
  const [editingMemory, setEditingMemory] = useState(null);
  const [deleteMemoryTarget, setDeleteMemoryTarget] = useState(null);
  const [clearMemoriesOpen, setClearMemoriesOpen] = useState(false);

  const loadMemories = useCallback(async () => {
    setMemoryLoading(true);
    setMemoryError('');
    try {
      const res = await api.getMemories();
      if (res?.success && res.data) {
        setMemoryEnabled(res.data.memoryEnabled !== false);
        setMemories(res.data.memories || []);
      }
    } catch (err) {
      setMemoryError(err.message || 'Unable to load AI memories.');
    } finally {
      setMemoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'memory') {
      loadMemories();
    }
  }, [activeTab, loadMemories]);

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

  const handleCreateMemory = async (e) => {
    e.preventDefault();
    if (!newMemoryForm.title.trim() || !newMemoryForm.content.trim()) return;
    try {
      const payload = {
        title: newMemoryForm.title,
        content: newMemoryForm.content,
        category: newMemoryForm.category,
        projectKey: newMemoryForm.projectKey?.trim() || '',
        expiresAt: newMemoryForm.expiryDays
          ? new Date(Date.now() + Number(newMemoryForm.expiryDays) * 86400000).toISOString()
          : null
      };
      const res = await api.createMemory(payload);
      if (res?.success && res.data) {
        setMemories(prev => {
          const filtered = prev.filter(m => m.id !== res.data.id);
          return [res.data, ...filtered];
        });
        setNewMemoryForm({ title: '', content: '', category: 'preference', projectKey: '', expiryDays: '' });
        addToast(res.data.conflictResolved ? 'Existing memory updated' : 'Memory saved', 'success');
      }
    } catch (err) {
      addToast(err.message || 'Failed to save memory', 'error');
    }
  };

  const handleSaveEditMemory = async (e) => {
    e.preventDefault();
    if (!editingMemory) return;
    try {
      const res = await api.updateMemory(editingMemory.id, {
        title: editingMemory.title,
        content: editingMemory.content,
        category: editingMemory.category
      });
      if (res?.success && res.data) {
        setMemories(prev => prev.map(m => (m.id === res.data.id ? res.data : m)));
        setEditingMemory(null);
        addToast('Memory updated', 'success');
      }
    } catch (err) {
      addToast(err.message || 'Failed to update memory', 'error');
    }
  };

  const handleConfirmDeleteMemory = async () => {
    if (!deleteMemoryTarget) return;
    try {
      await api.deleteMemory(deleteMemoryTarget.id);
      setMemories(prev => prev.filter(m => m.id !== deleteMemoryTarget.id));
      addToast('Memory deleted permanently', 'info');
    } catch (err) {
      addToast(err.message || 'Failed to delete memory', 'error');
    } finally {
      setDeleteMemoryTarget(null);
    }
  };

  const handleConfirmClearMemories = async () => {
    try {
      await api.clearAllMemories();
      setMemories([]);
      addToast('All saved memories cleared', 'info');
    } catch (err) {
      addToast(err.message || 'Failed to clear memories', 'error');
    } finally {
      setClearMemoriesOpen(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const tabs = [
    { id: 'profile', label: 'Profile & Account', icon: User },
    { id: 'memory', label: 'AI Memory', icon: Brain },
    { id: 'theme', label: 'Theme', icon: theme === 'dark' ? Moon : Sun },
    { id: 'preferences', label: 'Preferences', icon: Sliders }
  ];

  const inputClass =
    'w-full px-3 py-2 text-xs sm:text-sm bg-[#F7F7F8] dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 rounded-xl text-[#202123] dark:text-zinc-100 focus:outline-none focus:border-[#2563EB] transition-colors';

  return (
    <>
      <SettingsLayout
        title="Settings"
        subtitle="Manage your profile, AI memory, theme, and chat preferences."
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        footerAction={
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setResetConfirmOpen(true)}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-[#6B7280] dark:text-zinc-400 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800 hover:text-[#202123] dark:hover:text-zinc-100 transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Resync Workspace Data</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>Log out</span>
            </button>
          </div>
        }
      >
        {/* PROFILE & ACCOUNT */}
        {activeTab === 'profile' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateSettings('profile', profileForm);
            }}
            className="space-y-5"
          >
            <div className="flex items-center gap-4 pb-4 border-b border-[#E5E7EB] dark:border-zinc-800">
              <img
                src={currentUser?.avatar}
                alt={currentUser?.name}
                className="w-12 h-12 rounded-full object-cover border border-[#E5E7EB] dark:border-zinc-700"
              />
              <div>
                <h2 className="text-sm font-semibold text-[#202123] dark:text-zinc-100">
                  {currentUser?.name}
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-zinc-400">
                  {currentUser?.email} • {currentUser?.orgName}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[#6B7280] dark:text-zinc-400 mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  value={profileForm.fullName || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6B7280] dark:text-zinc-400 mb-1.5">
                  Job Title
                </label>
                <input
                  type="text"
                  value={profileForm.title || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, title: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6B7280] dark:text-zinc-400 mb-1.5">
                  Department
                </label>
                <input
                  type="text"
                  value={profileForm.department || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#6B7280] dark:text-zinc-400 mb-1.5">
                  Timezone
                </label>
                <input
                  type="text"
                  value={profileForm.timezone || ''}
                  onChange={(e) => setProfileForm({ ...profileForm, timezone: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Profile</span>
              </button>
            </div>
          </form>
        )}

        {/* AI MEMORY */}
        {activeTab === 'memory' && (
          <div className="space-y-5">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E5E7EB] dark:border-zinc-800">
              <div>
                <h2 className="text-sm font-semibold text-[#202123] dark:text-zinc-100">
                  Persistent AI Memory
                </h2>
                <p className="text-xs text-[#6B7280] dark:text-zinc-400 mt-0.5">
                  Saved preferences and project context used across conversations.
                </p>
              </div>
              <button
                type="button"
                onClick={handleToggleMemory}
                className={`px-3 py-1.5 rounded-xl text-xs font-medium border transition-colors cursor-pointer ${
                  memoryEnabled
                    ? 'bg-[#2563EB] text-white border-[#2563EB]'
                    : 'bg-[#F7F7F8] dark:bg-zinc-800 text-[#6B7280] dark:text-zinc-400 border-[#E5E7EB] dark:border-zinc-700'
                }`}
              >
                {memoryEnabled ? 'Memory On' : 'Memory Off'}
              </button>
            </div>

            {/* Add Memory Form */}
            <form onSubmit={handleCreateMemory} className="space-y-3 p-4 rounded-xl bg-[#F7F7F8] dark:bg-zinc-800/60 border border-[#E5E7EB] dark:border-zinc-800">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Memory title (e.g. Response Style)"
                  value={newMemoryForm.title}
                  onChange={(e) => setNewMemoryForm({ ...newMemoryForm, title: e.target.value })}
                  maxLength={80}
                  className={inputClass}
                  required
                />
                <select
                  value={newMemoryForm.category}
                  onChange={(e) => setNewMemoryForm({ ...newMemoryForm, category: e.target.value })}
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
                  placeholder="Project tag (optional, e.g. q4-audit)"
                  value={newMemoryForm.projectKey}
                  onChange={(e) => setNewMemoryForm({ ...newMemoryForm, projectKey: e.target.value })}
                  maxLength={60}
                  className={inputClass}
                />
                <select
                  value={newMemoryForm.expiryDays}
                  onChange={(e) => setNewMemoryForm({ ...newMemoryForm, expiryDays: e.target.value })}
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
                placeholder="What should SecureRAG AI remember?"
                value={newMemoryForm.content}
                onChange={(e) => setNewMemoryForm({ ...newMemoryForm, content: e.target.value })}
                maxLength={500}
                className={inputClass}
                required
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Memory</span>
                </button>
              </div>
            </form>

            {memoryError && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800/60 text-xs text-rose-700 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{memoryError}</span>
              </div>
            )}

            {/* Memory List */}
            {memoryLoading ? (
              <div className="py-8 flex items-center justify-center text-xs text-[#6B7280] dark:text-zinc-400 gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Loading memories...</span>
              </div>
            ) : memories.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#6B7280] dark:text-zinc-400">
                No saved memories yet.
              </p>
            ) : (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-[#6B7280] dark:text-zinc-400">
                    Saved Memories ({memories.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setClearMemoriesOpen(true)}
                    className="text-xs text-rose-600 dark:text-rose-400 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>

                {memories.map((mem) => (
                  <div
                    key={mem.id}
                    className="p-3.5 rounded-xl border border-[#E5E7EB] dark:border-zinc-800 bg-[#F7F7F8]/60 dark:bg-zinc-900/80"
                  >
                    {editingMemory?.id === mem.id ? (
                      <form onSubmit={handleSaveEditMemory} className="space-y-2">
                        <input
                          type="text"
                          value={editingMemory.title}
                          onChange={(e) => setEditingMemory({ ...editingMemory, title: e.target.value })}
                          className={inputClass}
                        />
                        <textarea
                          rows={2}
                          value={editingMemory.content}
                          onChange={(e) => setEditingMemory({ ...editingMemory, content: e.target.value })}
                          className={inputClass}
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingMemory(null)}
                            className="px-3 py-1 rounded-lg text-xs text-[#6B7280] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="submit"
                            className="px-3 py-1 rounded-lg text-xs font-medium bg-[#2563EB] text-white cursor-pointer"
                          >
                            Save
                          </button>
                        </div>
                      </form>
                    ) : (
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-xs font-semibold text-[#202123] dark:text-zinc-100">
                              {mem.title}
                            </span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-white dark:bg-zinc-800 border border-[#E5E7EB] dark:border-zinc-700 text-[#6B7280] dark:text-zinc-400 capitalize">
                              {mem.category}
                            </span>
                            {mem.projectKey && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 dark:bg-blue-950/40 text-[#2563EB] dark:text-blue-400">
                                #{mem.projectKey}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#6B7280] dark:text-zinc-300 mt-1 leading-relaxed">
                            {mem.content}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setEditingMemory({ id: mem.id, title: mem.title, content: mem.content, category: mem.category })}
                            className="p-1.5 rounded-lg text-[#6B7280] hover:text-[#202123] dark:hover:text-zinc-100 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
                            title="Edit memory"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteMemoryTarget(mem)}
                            className="p-1.5 rounded-lg text-[#6B7280] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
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
            )}
          </div>
        )}

        {/* THEME */}
        {activeTab === 'theme' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-sm font-semibold text-[#202123] dark:text-zinc-100">
                Color Theme
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-zinc-400 mt-0.5">
                Choose between the default light theme and dark theme.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <button
                type="button"
                onClick={() => setTheme('light')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  theme === 'light'
                    ? 'border-[#2563EB] bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-[#E5E7EB] dark:border-zinc-800 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <Sun className="w-5 h-5 text-amber-500" />
                  {theme === 'light' && <Check className="w-4 h-4 text-[#2563EB]" />}
                </div>
                <p className="text-xs font-semibold text-[#202123] dark:text-zinc-100">Light (Default)</p>
                <p className="text-[11px] text-[#6B7280] dark:text-zinc-400 mt-0.5">
                  Clean white workspace with neutral sidebar.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setTheme('dark')}
                className={`p-4 rounded-2xl border text-left transition-all cursor-pointer ${
                  theme === 'dark'
                    ? 'border-[#2563EB] bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-[#E5E7EB] dark:border-zinc-800 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800/50'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <Moon className="w-5 h-5 text-[#2563EB] dark:text-blue-400" />
                  {theme === 'dark' && <Check className="w-4 h-4 text-[#2563EB] dark:text-blue-400" />}
                </div>
                <p className="text-xs font-semibold text-[#202123] dark:text-zinc-100">Dark</p>
                <p className="text-[11px] text-[#6B7280] dark:text-zinc-400 mt-0.5">
                  Low-glare dark workspace for extended sessions.
                </p>
              </button>
            </div>
          </div>
        )}

        {/* PREFERENCES */}
        {activeTab === 'preferences' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              updateSettings('appearance', prefForm);
            }}
            className="space-y-4"
          >
            <div>
              <h2 className="text-sm font-semibold text-[#202123] dark:text-zinc-100">
                Interface Preferences
              </h2>
              <p className="text-xs text-[#6B7280] dark:text-zinc-400 mt-0.5">
                Customize how messages and citations appear in your workspace.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <label className="flex items-center justify-between p-3.5 rounded-xl border border-[#E5E7EB] dark:border-zinc-800 cursor-pointer">
                <div>
                  <p className="text-xs font-medium text-[#202123] dark:text-zinc-100">
                    Show Citation Confidence Metrics
                  </p>
                  <p className="text-[11px] text-[#6B7280] dark:text-zinc-400">
                    Display similarity scores when inspecting retrieved document chunks.
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(prefForm.showConfidenceMetrics)}
                  onChange={(e) => setPrefForm({ ...prefForm, showConfidenceMetrics: e.target.checked })}
                  className="w-4 h-4 accent-[#2563EB]"
                />
              </label>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium bg-[#2563EB] hover:bg-[#1D4ED8] text-white transition-colors cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Preferences</span>
              </button>
            </div>
          </form>
        )}
      </SettingsLayout>

      <ConfirmDialog
        isOpen={Boolean(deleteMemoryTarget)}
        onClose={() => setDeleteMemoryTarget(null)}
        onConfirm={handleConfirmDeleteMemory}
        title="Delete Memory?"
        message={`Permanently delete "${deleteMemoryTarget?.title || ''}"?`}
        confirmText="Delete"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={clearMemoriesOpen}
        onClose={() => setClearMemoriesOpen(false)}
        onConfirm={handleConfirmClearMemories}
        title="Clear All Memories?"
        message="This will permanently remove all saved AI memories for your account."
        confirmText="Clear All"
        variant="danger"
      />

      <ConfirmDialog
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          setResetConfirmOpen(false);
          resetAllDemoData();
        }}
        title="Resync Workspace Data?"
        message="Clear cached local state and reload fresh conversations and documents from the backend?"
        confirmText="Resync"
      />
    </>
  );
}
