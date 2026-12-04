import React, { useState, useEffect, useCallback } from 'react';
import { useApp } from '../context/AppContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { api } from '../utils/api';
import {
  User,
  Sliders,
  Bell,
  Building,
  Shield,
  Key,
  RotateCcw,
  Save,
  CheckCircle2,
  Copy,
  Plus,
  Trash2,
  Lock,
  Sparkles,
  Info,
  Brain,
  Pencil,
  Loader2,
  AlertCircle,
  X
} from 'lucide-react';

export function Settings() {
  const { settings, updateSettings, currentUser, resetAllDemoData, addToast } = useApp();

  const [activeTab, setActiveTab] = useState('profile');
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);

  // Local form states
  const [profileForm, setProfileForm] = useState(settings.profile);
  const [appearanceForm, setAppearanceForm] = useState(settings.appearance);
  const [notifForm, setNotifForm] = useState(settings.notifications);
  const [orgForm, setOrgForm] = useState(settings.organization);
  const [securityForm, setSecurityForm] = useState(settings.security);

  // API keys (persisted in local storage)
  const [apiKeys, setApiKeys] = useState(() => {
    const saved = localStorage.getItem('securerag_api_keys');
    return saved ? JSON.parse(saved) : [];
  });

  // Phase 6: User-controlled AI Memory state
  const [memoryEnabled, setMemoryEnabled] = useState(true);
  const [memories, setMemories] = useState([]);
  const [memoryLoading, setMemoryLoading] = useState(false);
  const [memoryError, setMemoryError] = useState('');
  const [newMemoryForm, setNewMemoryForm] = useState({ title: '', content: '', category: 'preference' });
  const [editingMemory, setEditingMemory] = useState(null); // { id, title, content, category }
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
        addToast(res.data.memoryEnabled ? 'AI Memory enabled' : 'AI Memory disabled (existing memories will not be used)', 'info');
      }
    } catch (err) {
      addToast(err.message || 'Failed to update memory setting', 'error');
    }
  };

  const handleCreateMemory = async (e) => {
    e.preventDefault();
    if (!newMemoryForm.title.trim() || !newMemoryForm.content.trim()) return;
    try {
      const res = await api.createMemory(newMemoryForm);
      if (res?.success && res.data) {
        setMemories(prev => [res.data, ...prev]);
        setNewMemoryForm({ title: '', content: '', category: 'preference' });
        addToast('Memory saved', 'success');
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

  const handleSaveProfile = (e) => {
    e.preventDefault();
    updateSettings('profile', profileForm);
  };

  const handleSaveAppearance = (e) => {
    e.preventDefault();
    updateSettings('appearance', appearanceForm);
  };

  const handleSaveNotifs = (e) => {
    e.preventDefault();
    updateSettings('notifications', notifForm);
  };

  const handleSaveOrg = (e) => {
    e.preventDefault();
    updateSettings('organization', orgForm);
  };

  const handleSaveSecurity = (e) => {
    e.preventDefault();
    updateSettings('security', securityForm);
  };

  const handleGenerateKey = () => {
    const newKey = {
      id: `key-${Date.now()}`,
      name: 'Custom Service API Key',
      prefix: `secrag_live_${Math.random().toString(36).substring(2, 6)}***`,
      created: new Date().toISOString().split('T')[0]
    };
    const updated = [newKey, ...apiKeys];
    setApiKeys(updated);
    localStorage.setItem('securerag_api_keys', JSON.stringify(updated));
    addToast('New API key generated. Ensure you copy the secret token.', 'success');
  };

  const handleRevokeKey = (keyId) => {
    const updated = apiKeys.filter(k => k.id !== keyId);
    setApiKeys(updated);
    localStorage.setItem('securerag_api_keys', JSON.stringify(updated));
    addToast('API Key revoked', 'info');
  };

  const tabs = [
    { id: 'profile', label: 'Profile Information', icon: User },
    { id: 'memory', label: 'AI Memory & Context', icon: Brain },
    { id: 'appearance', label: 'Appearance', icon: Sliders },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'organization', label: 'Organization', icon: Building, adminOnly: true },
    { id: 'security', label: 'Security & Access', icon: Shield, adminOnly: true },
    { id: 'api', label: 'API Keys & Integration', icon: Key, adminOnly: true }
  ];

  const visibleTabs = tabs.filter(t => !t.adminOnly || currentUser.role === 'Admin');

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-xs font-semibold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100">
              System Configuration
            </span>
            <span className="text-slate-400 text-xs">•</span>
            <span className="text-xs text-slate-500 font-medium">Local State Controls</span>
          </div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mt-1">
            Enterprise Settings & Preferences
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
            Configure account profiles, security parameters, vector search thresholds, and API integration tokens.
          </p>
        </div>

        {/* Resync Live Data Button */}
        <button
          onClick={() => setResetConfirmOpen(true)}
          className="flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-indigo-600 bg-white hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 rounded-xl transition-all shadow-2xs self-start sm:self-auto cursor-pointer"
        >
          <RotateCcw className="w-4 h-4" />
          <span>Clear Cache & Resync Live Data</span>
        </button>
      </div>

      {/* Tabs & Content Split */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-6 items-start">
        {/* Left Navigation Tabs */}
        <div className="bg-white rounded-2xl border border-slate-200 p-2 shadow-2xs space-y-1">
          {visibleTabs.map(tab => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors text-left ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 font-bold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-indigo-600' : 'text-slate-400'}`} />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* Right Content Panel */}
        <div className="md:col-span-3 bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs">
          {/* TAB 1: PROFILE */}
          {activeTab === 'profile' && (
            <form onSubmit={handleSaveProfile} className="space-y-5 text-xs">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Profile Information</h3>
                <p className="text-[11px] text-slate-500">Update your account identity and notification email address.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Corporate Email</label>
                  <input
                    type="email"
                    value={profileForm.email}
                    onChange={(e) => setProfileForm({ ...profileForm, email: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Job Title</label>
                  <input
                    type="text"
                    value={profileForm.title}
                    onChange={(e) => setProfileForm({ ...profileForm, title: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                  <input
                    type="text"
                    value={profileForm.department}
                    onChange={(e) => setProfileForm({ ...profileForm, department: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Professional Bio</label>
                <textarea
                  rows={2}
                  value={profileForm.bio}
                  onChange={(e) => setProfileForm({ ...profileForm, bio: e.target.value })}
                  className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20 resize-none"
                />
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Profile</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 2: AI MEMORY & CONTEXT */}
          {activeTab === 'memory' && (
            <div className="space-y-6 text-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
                <div>
                  <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                    <Brain className="w-4 h-4 text-indigo-600" />
                    AI Memory & Context Controls
                  </h3>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Save helpful preferences (e.g., preferred explanation style or ongoing project context). Passwords, API keys, and sensitive personal data are never permitted.
                  </p>
                </div>

                {/* Enable / Disable Toggle */}
                <button
                  type="button"
                  onClick={handleToggleMemory}
                  className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer shrink-0 ${
                    memoryEnabled
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100'
                      : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  <span className={`w-2 h-2 rounded-full ${memoryEnabled ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                  <span>{memoryEnabled ? 'Memory Enabled' : 'Memory Disabled'}</span>
                </button>
              </div>

              {!memoryEnabled && (
                <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">AI Memory is currently disabled</p>
                    <p className="text-[11px] text-amber-700 mt-0.5">
                      Saved memories will not be retrieved or created during chats. You can still view, edit, or delete existing memories below, or re-enable memory anytime.
                    </p>
                  </div>
                </div>
              )}

              {/* Add Memory Form */}
              <form onSubmit={handleCreateMemory} className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Add a Preference or Context Memory</span>
                  <span className="text-[10px] text-slate-400">User-scoped & tenant-isolated</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <input
                    type="text"
                    value={newMemoryForm.title}
                    onChange={e => setNewMemoryForm({ ...newMemoryForm, title: e.target.value })}
                    placeholder="Title (e.g., Explanation Style)"
                    maxLength={80}
                    disabled={!memoryEnabled}
                    className="sm:col-span-2 px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                  />
                  <select
                    value={newMemoryForm.category}
                    onChange={e => setNewMemoryForm({ ...newMemoryForm, category: e.target.value })}
                    disabled={!memoryEnabled}
                    className="px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                  >
                    <option value="preference">Preference</option>
                    <option value="project">Project Context</option>
                    <option value="workflow">Workflow</option>
                    <option value="custom">Custom</option>
                  </select>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    value={newMemoryForm.content}
                    onChange={e => setNewMemoryForm({ ...newMemoryForm, content: e.target.value })}
                    placeholder="e.g., Prefer concise bullet points and Python code examples"
                    maxLength={500}
                    disabled={!memoryEnabled}
                    className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 disabled:opacity-50"
                  />
                  <button
                    type="submit"
                    disabled={!memoryEnabled || !newMemoryForm.title.trim() || !newMemoryForm.content.trim()}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white font-semibold rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed shrink-0"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Save Memory</span>
                  </button>
                </div>
              </form>

              {/* Saved Memories List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-800">
                    Saved Memories ({memories.length})
                  </span>
                  {memories.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setClearMemoriesOpen(true)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Clear All Memories</span>
                    </button>
                  )}
                </div>

                {memoryLoading ? (
                  <div className="p-6 text-center text-slate-500 flex items-center justify-center gap-2">
                    <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
                    <span>Loading saved memories...</span>
                  </div>
                ) : memoryError ? (
                  <div className="p-4 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 flex items-center justify-between">
                    <span className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{memoryError}</span>
                    </span>
                    <button
                      type="button"
                      onClick={loadMemories}
                      className="px-2.5 py-1 bg-white border border-rose-200 rounded-lg text-[11px] font-semibold hover:bg-rose-100 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : memories.length === 0 ? (
                  <div className="p-8 text-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50">
                    <Brain className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                    <p className="font-semibold text-slate-700">No saved memories yet</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      Add preferences above to help SecureRAG tailor explanations and workflows to you.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {memories.map(mem => (
                      <div key={mem.id} className="p-3.5 rounded-xl border border-slate-200 bg-white">
                        {editingMemory?.id === mem.id ? (
                          <form onSubmit={handleSaveEditMemory} className="space-y-2.5">
                            <div className="flex gap-2">
                              <input
                                type="text"
                                value={editingMemory.title}
                                onChange={e => setEditingMemory({ ...editingMemory, title: e.target.value })}
                                className="flex-1 px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                              />
                              <select
                                value={editingMemory.category}
                                onChange={e => setEditingMemory({ ...editingMemory, category: e.target.value })}
                                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                              >
                                <option value="preference">Preference</option>
                                <option value="project">Project Context</option>
                                <option value="workflow">Workflow</option>
                                <option value="custom">Custom</option>
                              </select>
                            </div>
                            <input
                              type="text"
                              value={editingMemory.content}
                              onChange={e => setEditingMemory({ ...editingMemory, content: e.target.value })}
                              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg"
                            />
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingMemory(null)}
                                className="px-3 py-1 text-slate-600 hover:bg-slate-100 rounded-lg cursor-pointer inline-flex items-center gap-1"
                              >
                                <X className="w-3 h-3" /> Cancel
                              </button>
                              <button
                                type="submit"
                                className="px-3 py-1 bg-indigo-600 text-white font-semibold rounded-lg hover:bg-indigo-700 cursor-pointer inline-flex items-center gap-1"
                              >
                                <Save className="w-3 h-3" /> Save
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-slate-900">{mem.title}</span>
                                <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-100 capitalize">
                                  {mem.category}
                                </span>
                                {mem.createdAt && (
                                  <span className="text-[10px] text-slate-400">
                                    Saved {new Date(mem.createdAt).toLocaleDateString()}
                                  </span>
                                )}
                              </div>
                              <p className="text-slate-600 mt-1 leading-relaxed break-words">{mem.content}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingMemory({ ...mem })}
                                className="p-1.5 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors cursor-pointer"
                                title="Edit memory"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteMemoryTarget(mem)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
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
            </div>
          )}

          {/* TAB 3: APPEARANCE */}
          {activeTab === 'appearance' && (
            <form onSubmit={handleSaveAppearance} className="space-y-5 text-xs">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Appearance & Theme Preferences</h3>
                <p className="text-[11px] text-slate-500">Tailor the visual density and confidence metrics display.</p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">Interface Density</label>
                <div className="flex gap-3">
                  {['comfortable', 'compact'].map(d => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setAppearanceForm({ ...appearanceForm, density: d })}
                      className={`px-4 py-2 rounded-xl border text-xs capitalize ${
                        appearanceForm.density === d
                          ? 'bg-indigo-50 text-indigo-700 border-indigo-300 font-bold'
                          : 'bg-white text-slate-700 border-slate-200'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={appearanceForm.showConfidenceMetrics}
                    onChange={(e) => setAppearanceForm({ ...appearanceForm, showConfidenceMetrics: e.target.checked })}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 border-slate-300"
                  />
                  <div>
                    <span className="text-xs font-semibold text-slate-800 block">Display Cosine Similarity Match Scores</span>
                    <span className="text-[11px] text-slate-400">Show numeric vector distance percentages on document citations.</span>
                  </div>
                </label>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Preferences</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 3: NOTIFICATIONS */}
          {activeTab === 'notifications' && (
            <form onSubmit={handleSaveNotifs} className="space-y-5 text-xs">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Notification Alerts</h3>
                <p className="text-[11px] text-slate-500">Configure real-time audit alerts and ingestion notifications.</p>
              </div>

              <div className="space-y-3">
                <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForm.securityAlerts}
                    onChange={(e) => setNotifForm({ ...notifForm, securityAlerts: e.target.checked })}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">RBAC Security Alerts</span>
                    <span className="text-[11px] text-slate-500">Alert immediately when an unauthorized role attempts to query confidential documents.</span>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForm.documentProcessed}
                    onChange={(e) => setNotifForm({ ...notifForm, documentProcessed: e.target.checked })}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Document Chunking Completion</span>
                    <span className="text-[11px] text-slate-500">Notify when vector ingestion pipeline finishes indexing into Qdrant.</span>
                  </div>
                </label>

                <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-100 bg-slate-50/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifForm.weeklyDigest}
                    onChange={(e) => setNotifForm({ ...notifForm, weeklyDigest: e.target.checked })}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Weekly Security Summary</span>
                    <span className="text-[11px] text-slate-500">Weekly email digest summarizing questions answered and access event trends.</span>
                  </div>
                </label>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Notification Settings</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 4: ORGANIZATION */}
          {activeTab === 'organization' && (
            <form onSubmit={handleSaveOrg} className="space-y-5 text-xs">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Organization Information</h3>
                <p className="text-[11px] text-slate-500">Manage tenant identity and default data governance policies.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Organization Legal Name</label>
                  <input
                    type="text"
                    value={orgForm.orgName}
                    onChange={(e) => setOrgForm({ ...orgForm, orgName: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Corporate Domain</label>
                  <input
                    type="text"
                    value={orgForm.primaryDomain}
                    onChange={(e) => setOrgForm({ ...orgForm, primaryDomain: e.target.value })}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Audit Retention (Days)</label>
                  <input
                    type="number"
                    value={orgForm.retentionDays}
                    onChange={(e) => setOrgForm({ ...orgForm, retentionDays: Number(e.target.value) })}
                    className="w-full px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Default Ingestion Access Level</label>
                  <select
                    value={orgForm.defaultAccessLevel}
                    onChange={(e) => setOrgForm({ ...orgForm, defaultAccessLevel: e.target.value })}
                    className="w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                  >
                    <option value="Internal">Internal</option>
                    <option value="Public">Public</option>
                    <option value="Confidential">Confidential</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Update Organization</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 5: SECURITY */}
          {activeTab === 'security' && (
            <form onSubmit={handleSaveSecurity} className="space-y-5 text-xs">
              <div className="border-b border-slate-100 pb-3">
                <h3 className="text-sm font-bold text-slate-900">Security & Access Preferences</h3>
                <p className="text-[11px] text-slate-500">Configure zero-trust enforcement, session durations, and vector filtering thresholds.</p>
              </div>

              <div className="space-y-4">
                <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={securityForm.enforceMfa}
                    onChange={(e) => setSecurityForm({ ...securityForm, enforceMfa: e.target.checked })}
                    className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 mt-0.5"
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Enforce Multi-Factor Authentication (MFA)</span>
                    <span className="text-[11px] text-slate-500">Mandates hardware security keys or TOTP authenticators for all organizational users.</span>
                  </div>
                </label>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Idle Session Expiration</label>
                  <select
                    value={securityForm.sessionTimeoutMinutes}
                    onChange={(e) => setSecurityForm({ ...securityForm, sessionTimeoutMinutes: Number(e.target.value) })}
                    className="w-full sm:w-64 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none"
                  >
                    <option value={15}>15 Minutes</option>
                    <option value={30}>30 Minutes</option>
                    <option value={60}>60 Minutes (Standard)</option>
                    <option value={120}>120 Minutes</option>
                  </select>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-semibold text-slate-700">
                      RAG Vector Similarity Confidence Threshold
                    </label>
                    <span className="font-mono text-indigo-600 font-bold">{securityForm.ragSimilarityThreshold}</span>
                  </div>
                  <input
                    type="range"
                    min="0.70"
                    max="0.95"
                    step="0.01"
                    value={securityForm.ragSimilarityThreshold}
                    onChange={(e) => setSecurityForm({ ...securityForm, ragSimilarityThreshold: parseFloat(e.target.value) })}
                    className="w-full accent-indigo-600"
                  />
                  <span className="text-[10px] text-slate-400">Chunks below this cosine threshold will not be passed to the generator.</span>
                </div>
              </div>

              <div className="flex justify-end pt-3 border-t border-slate-100">
                <button
                  type="submit"
                  className="flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Security Policies</span>
                </button>
              </div>
            </form>
          )}

          {/* TAB 6: API KEYS */}
          {activeTab === 'api' && (
            <div className="space-y-5 text-xs">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">API Keys & Integration</h3>
                  <p className="text-[11px] text-slate-500">Manage programmable tokens for document ingestion and retrieval.</p>
                </div>
                <button
                  onClick={handleGenerateKey}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-semibold shadow-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Generate Key</span>
                </button>
              </div>

              <div className="space-y-3">
                {apiKeys.map(key => (
                  <div
                    key={key.id}
                    className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 flex items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900">{key.name}</span>
                        <span className="text-[10px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          Active
                        </span>
                      </div>
                      <span className="font-mono text-slate-500 text-[11px] mt-1 block">{key.prefix}</span>
                      <span className="text-[10px] text-slate-400 mt-0.5 block">Created: {key.created}</span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => addToast('API Token copied to clipboard', 'info')}
                        className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 rounded-lg transition-colors"
                        title="Copy Key"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleRevokeKey(key.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                        title="Revoke Key"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Resync Confirmation Dialog */}
      <ConfirmDialog
        isOpen={resetConfirmOpen}
        onClose={() => setResetConfirmOpen(false)}
        onConfirm={() => {
          resetAllDemoData();
          setResetConfirmOpen(false);
        }}
        title="Clear Local Cache & Resync Live Data"
        message="This will clear cached local browser storage and reload all real documents, users, organizations, and chat conversations directly from MongoDB Atlas and Qdrant."
        confirmText="Confirm Resync"
        isDestructive={false}
      />

      {/* Delete Single Memory Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteMemoryTarget)}
        onClose={() => setDeleteMemoryTarget(null)}
        onConfirm={handleConfirmDeleteMemory}
        title="Delete Saved Memory"
        message={`Permanently delete "${deleteMemoryTarget?.title || 'this memory'}"? It will no longer be used in future AI responses.`}
        confirmText="Delete Memory"
        isDestructive={true}
      />

      {/* Clear All Memories Dialog */}
      <ConfirmDialog
        isOpen={clearMemoriesOpen}
        onClose={() => setClearMemoriesOpen(false)}
        onConfirm={handleConfirmClearMemories}
        title="Clear All AI Memories"
        message="Permanently delete all your saved AI memories? This action cannot be undone."
        confirmText="Clear All"
        isDestructive={true}
      />
    </div>
  );
}
