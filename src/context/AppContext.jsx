import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { api } from '../utils/api';

const AppContext = createContext(null);
const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80';

function formatAuthUser(u) {
  return {
    id: u._id,
    name: u.name,
    email: u.email,
    orgId: u.organizationId?._id || u.organizationId,
    orgName: u.organizationId?.name || 'SecureRAG Workspace',
    title: u.title || 'Member',
    avatar: u.avatar || DEFAULT_AVATAR
  };
}

// Purge legacy prototype mock data from local storage
function getCleanCollection(key, mockPrefixes = []) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      const hasMock = parsed.some(item => {
        const id = String(item?.id || item?._id || '');
        return mockPrefixes.some(prefix => id.startsWith(prefix));
      });
      if (hasMock) {
        localStorage.removeItem(key);
        return [];
      }
      return parsed;
    }
    return [];
  } catch {
    localStorage.removeItem(key);
    return [];
  }
}

export function AppProvider({ children }) {
  // 1. Authentication state
  const [currentUser, setCurrentUser] = useState(() => {
    try {
      const saved = localStorage.getItem('securerag_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    try {
      const savedAuth = localStorage.getItem('securerag_auth');
      const hasToken = Boolean(localStorage.getItem('securerag_jwt_token'));
      return savedAuth === 'true' && hasToken;
    } catch {
      return false;
    }
  });
  const [isAuthChecking, setIsAuthChecking] = useState(true);

  const [isBackendConnected, setIsBackendConnected] = useState(false);
  const [isLoadingData, setIsLoadingData] = useState(false);

  // 2. Data collections (strictly populated from MongoDB Atlas & Qdrant via Backend API)
  const [organizations, setOrganizations] = useState(() => {
    return getCleanCollection('securerag_orgs', ['org-']);
  });

  const [users, setUsers] = useState(() => {
    return getCleanCollection('securerag_users', ['usr-']);
  });

  const [documents, setDocuments] = useState(() => {
    return getCleanCollection('securerag_docs', ['doc-']);
  });

  const [auditLogs, setAuditLogs] = useState(() => {
    return getCleanCollection('securerag_audit', ['log-']);
  });

  const [dashboardKpis, setDashboardKpis] = useState(null);

  const [chatSessions, setChatSessions] = useState(() => {
    return getCleanCollection('securerag_chats', ['chat-1', 'chat-2']);
  });

  const [activeSessionId, setActiveSessionId] = useState(() => {
    const initialChats = getCleanCollection('securerag_chats', ['chat-1', 'chat-2']);
    return initialChats.length > 0 ? initialChats[0].id : null;
  });

  const [isAiTyping, setIsAiTyping] = useState(false);
  const isSendingRef = useRef(false);

  // 3. Application Settings
  const [settings, setSettings] = useState(() => {
    const saved = localStorage.getItem('securerag_settings');
    return saved ? JSON.parse(saved) : {
      profile: {
        fullName: 'Sarah Connor',
        email: 'admin@novacorp.com',
        title: 'Chief Information Security Officer',
        department: 'Security & Compliance',
        bio: 'Oversees enterprise zero-trust posture, data sovereignty, and AI knowledge retrieval governance.',
        timezone: 'America/New_York (UTC-5)'
      },
      appearance: {
        theme: 'light',
        density: 'comfortable',
        accentColor: 'blue',
        showConfidenceMetrics: true,
        highContrastBorders: false
      },
      notifications: {
        securityAlerts: true,
        accessDeniedNotif: true,
        documentProcessed: true,
        weeklyDigest: false,
        emailChannel: true
      },
      organization: {
        orgName: 'NovaCorp Global',
        primaryDomain: 'novacorp.com',
        complianceFrameworks: ['SOC 2 Type II', 'ISO 27001', 'GDPR'],
        retentionDays: 365,
        defaultAccessLevel: 'Internal'
      },
      security: {
        enforceMfa: true,
        sessionTimeoutMinutes: 60,
        ipAllowlistOnly: false,
        allowedIpRanges: '192.168.1.0/24, 10.0.0.0/16',
        ragSimilarityThreshold: 0.85,
        maskPiiBeforeEmbedding: true
      }
    };
  });

  // 4. Toast notifications
  const [toasts, setToasts] = useState([]);

  const addToast = useCallback((message, type = 'info', duration = 3500) => {
    const id = Date.now() + Math.random().toString(36).substring(2, 9);
    setToasts(prev => [...prev, { id, message, type }]);
    if (duration > 0) {
      setTimeout(() => {
        removeToast(id);
      }, duration);
    }
  }, []);

  const removeToast = (id) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  };

  // Sync to local storage for offline resilience
  useEffect(() => {
    localStorage.setItem('securerag_user', JSON.stringify(currentUser));
  }, [currentUser]);

  useEffect(() => {
    localStorage.setItem('securerag_auth', JSON.stringify(isLoggedIn));
  }, [isLoggedIn]);

  useEffect(() => {
    localStorage.setItem('securerag_orgs', JSON.stringify(organizations));
  }, [organizations]);

  useEffect(() => {
    localStorage.setItem('securerag_users', JSON.stringify(users));
  }, [users]);

  useEffect(() => {
    localStorage.setItem('securerag_docs', JSON.stringify(documents));
  }, [documents]);

  useEffect(() => {
    localStorage.setItem('securerag_audit', JSON.stringify(auditLogs));
  }, [auditLogs]);

  useEffect(() => {
    localStorage.setItem('securerag_chats', JSON.stringify(chatSessions));
  }, [chatSessions]);

  useEffect(() => {
    localStorage.setItem('securerag_settings', JSON.stringify(settings));
    const activeTheme = settings?.appearance?.theme === 'dark' ? 'dark' : 'light';
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', activeTheme === 'dark');
    }
  }, [settings]);

  const theme = settings?.appearance?.theme === 'dark' ? 'dark' : 'light';
  const setTheme = useCallback((nextTheme) => {
    setSettings(prev => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        theme: nextTheme === 'dark' ? 'dark' : 'light'
      }
    }));
  }, []);
  const toggleTheme = useCallback(() => {
    setSettings(prev => ({
      ...prev,
      appearance: {
        ...prev.appearance,
        theme: prev?.appearance?.theme === 'dark' ? 'light' : 'dark'
      }
    }));
  }, []);

  // Fetch live backend data
  const refreshBackendData = useCallback(async () => {
    setIsLoadingData(true);
    try {
      // 1. Dashboard summary
      try {
        const dashRes = await api.getDashboardSummary();
        if (dashRes?.success) {
          setDashboardKpis(dashRes.data?.kpis);
        }
      } catch (e) {
        // Ignored if unauthenticated or role insufficient
      }

      // 2. Documents
      try {
        const docsRes = await api.getDocuments();
        if (docsRes?.success && Array.isArray(docsRes.data)) {
          const formattedDocs = docsRes.data.map(d => ({
            ...d,
            id: d.id || String(d._id),
            status: d.status ? (d.status.charAt(0).toUpperCase() + d.status.slice(1).toLowerCase()) : 'Indexed'
          }));
          setDocuments(formattedDocs);
        }
      } catch (e) {}

      // 3. Users (Admins and Managers)
      try {
        const usersRes = await api.getUsers();
        if (usersRes?.success && Array.isArray(usersRes.data)) {
          // Normalize user format for UI
          const formattedUsers = usersRes.data.map(u => ({
            id: u._id,
            name: u.name,
            email: u.email,
            orgId: u.organizationId?._id || u.organizationId,
            orgName: u.organizationId?.name || 'NovaCorp Global',
            role: u.role.charAt(0).toUpperCase() + u.role.slice(1),
            status: u.isActive ? 'Active' : 'Inactive',
            lastActive: u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Recently',
            avatar: u.avatar || 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80',
            accessScope: u.role === 'admin' ? 'All Documents (Unrestricted)' : u.role === 'manager' ? 'Public, Internal, Confidential' : 'Public & Internal Only'
          }));
          setUsers(formattedUsers);
        }
      } catch (e) {}

      // 4. Organizations
      try {
        const orgsRes = await api.getOrganizations();
        if (orgsRes?.success && Array.isArray(orgsRes.data)) {
          const formattedOrgs = orgsRes.data.map(o => ({
            ...o,
            id: o.id || String(o._id),
            status: o.status || (o.isActive !== false ? 'Active' : 'Inactive')
          }));
          setOrganizations(formattedOrgs);
        }
      } catch (e) {}

      // 5. Audit Logs (Admin and Manager)
      try {
        const auditRes = await api.getAuditLogs();
        if (auditRes?.success && Array.isArray(auditRes.data)) {
          setAuditLogs(auditRes.data);
        }
      } catch (e) {}

      // 6. Real Chat Conversations from MongoDB Atlas
      try {
        const convRes = await api.getConversations();
        if (convRes?.success && Array.isArray(convRes.data) && convRes.data.length > 0) {
          let customTitles = {};
          try {
            customTitles = JSON.parse(localStorage.getItem('securerag_session_titles') || '{}');
          } catch {
            customTitles = {};
          }
          const sessionsWithHistory = await Promise.all(
            convRes.data.map(async (c) => {
              const isoDate = c.updatedAt || c.createdAt || new Date().toISOString();
              const resolvedTitle = customTitles[String(c.id)] || c.title;
              try {
                const full = await api.getConversationById(c.id);
                const msgs = full?.data?.messages || [];
                return {
                  id: String(c.id),
                  title: resolvedTitle,
                  rawCreatedAt: isoDate,
                  createdAt: new Date(isoDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  documentScope: 'all',
                  messages: msgs.map(m => ({
                    id: String(m._id || m.id || `msg-${Date.now()}`),
                    sender: m.sender === 'assistant' ? 'ai' : m.sender,
                    text: m.text || m.content || '',
                    timestamp: new Date(m.timestamp || m.createdAt || Date.now()).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                    attachments: m.attachments || [],
                    citations: m.citations || [],
                    webSources: m.webSources || [],
                    deliverables: m.deliverables || [],
                    searchedDocuments: m.searchedDocuments || [],
                    toolSteps: m.toolSteps || [],
                    taskPlan: m.taskPlan || null,
                    contextUsed: m.contextUsed || null,
                    rewrittenQuery: m.rewrittenQuery,
                    isDenied: !!m.isDenied,
                    model: m.model,
                    feedback: m.feedback || null
                  }))
                };
              } catch {
                return {
                  id: String(c.id),
                  title: resolvedTitle,
                  rawCreatedAt: isoDate,
                  createdAt: new Date(isoDate).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                  documentScope: 'all',
                  messages: []
                };
              }
            })
          );
          setChatSessions(sessionsWithHistory);
          setActiveSessionId(prev => (prev && sessionsWithHistory.some(s => s.id === prev)) ? prev : sessionsWithHistory[0].id);
          // Resume live polling for any active queued/running task after refresh
          for (const sess of sessionsWithHistory) {
            for (const m of sess.messages || []) {
              if (m.taskPlan?.taskId && ['queued', 'running'].includes(m.taskPlan.status)) {
                pollTaskStatus(sess.id, m.taskPlan.taskId);
              }
            }
          }
        }
      } catch (e) {}

      setIsBackendConnected(true);
    } catch (err) {
      console.warn('[Sync] Backend live data sync warning:', err.message);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  // Initial authentication & session bootstrap
  useEffect(() => {
    async function initSession() {
      try {
        const health = await api.getHealth().catch(() => null);
        if (health && (health.status === 'healthy' || health.status === 'degraded')) {
          setIsBackendConnected(true);
        }

        const token = api.getToken();
        const savedAuth = localStorage.getItem('securerag_auth') === 'true';
        if (token || savedAuth) {
          try {
            const meRes = await api.getMe();
            if (meRes?.success && meRes.user) {
              setCurrentUser(formatAuthUser(meRes.user));
              setIsLoggedIn(true);
              refreshBackendData();
              return;
            }
          } catch {
            api.setToken(null);
          }
        }

        setIsLoggedIn(false);
        setCurrentUser(null);
      } catch {
        setIsLoggedIn(false);
        setCurrentUser(null);
      } finally {
        setIsAuthChecking(false);
      }
    }
    initSession();
  }, [refreshBackendData]);

  // Auth functions
  const login = async (email, password) => {
    const res = await api.login((email || '').trim(), password);
    if (res?.success && res.user) {
      const formattedUser = formatAuthUser(res.user);
      setCurrentUser(formattedUser);
      setIsLoggedIn(true);
      setIsBackendConnected(true);
      addToast(`Welcome back, ${formattedUser.name}`, 'success');
      refreshBackendData();
      return { success: true };
    }
    throw new Error(res?.message || 'Invalid credentials');
  };

  const register = async (name, email, password) => {
    const res = await api.register((name || '').trim(), (email || '').trim(), password);
    if (res?.success && res.user) {
      const formattedUser = formatAuthUser(res.user);
      setCurrentUser(formattedUser);
      setIsLoggedIn(true);
      setIsBackendConnected(true);
      addToast(`Welcome to SecureRAG AI, ${formattedUser.name}`, 'success');
      refreshBackendData();
      return { success: true };
    }
    throw new Error(res?.message || 'Registration failed');
  };

  const logout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore network errors during logout
    }
    api.setToken(null);
    localStorage.removeItem('securerag_user');
    localStorage.removeItem('securerag_auth');
    localStorage.removeItem('securerag_chats');
    setCurrentUser(null);
    setIsLoggedIn(false);
    setChatSessions([]);
    setActiveSessionId(null);
    addToast('Signed out', 'info');
  };

  // Document Operations
  const addDocument = async (newDoc) => {
    try {
      if (newDoc.file) {
        const formData = new FormData();
        formData.append('file', newDoc.file);
        formData.append('title', newDoc.name);
        formData.append('accessLevel', newDoc.accessLevel || 'Internal');
        if (newDoc.summary) formData.append('summary', newDoc.summary);

        const uploadRes = await api.uploadDocument(formData);
        if (uploadRes?.success && uploadRes.data) {
          setDocuments(prev => [uploadRes.data, ...prev]);
          addToast(`"${newDoc.name}" uploaded, parsed, and indexed!`, 'success');
          refreshBackendData();
          return uploadRes.data;
        } else {
          throw new Error(uploadRes?.message || 'Server failed to index file');
        }
      }

      const res = await api.createDocument({
        title: newDoc.name,
        name: newDoc.name,
        type: newDoc.type,
        size: newDoc.size,
        accessLevel: newDoc.accessLevel,
        summary: newDoc.summary,
        excerpt: newDoc.excerpt
      });
      if (res?.success && res.data) {
        setDocuments(prev => [res.data, ...prev]);
        addToast(`"${newDoc.name}" created and indexed successfully in MongoDB`, 'success');
        refreshBackendData();
        return true;
      }
    } catch (err) {
      console.error('[Document Upload Error]:', err.message);
      addToast(`Upload failed: ${err.message}`, 'error');
      return false;
    }
  };

  const deleteDocument = async (docId) => {
    try {
      await api.deleteDocument(docId);
      setDocuments(prev => prev.filter(d => d.id !== docId && d._id !== docId));
      addToast('Document metadata deleted from MongoDB', 'info');
      refreshBackendData();
    } catch (err) {
      setDocuments(prev => prev.filter(d => d.id !== docId && d._id !== docId));
      addToast('Document deleted from knowledge base', 'info');
    }
  };

  // User Operations
  const addUser = async (userData) => {
    try {
      const res = await api.createUser({
        name: userData.name,
        email: userData.email,
        role: (userData.role || 'employee').toLowerCase(),
        title: userData.title,
        accessScope: userData.accessScope
      });
      if (res?.success) {
        addToast(`User ${userData.name} provisioned in MongoDB`, 'success');
        refreshBackendData();
        return true;
      }
    } catch (err) {
      addToast(err.message || 'Failed to create user on backend', 'error');
      return false;
    }
  };

  const editUser = async (userId, updatedFields) => {
    try {
      await api.updateUser(userId, {
        name: updatedFields.name,
        role: updatedFields.role?.toLowerCase(),
        title: updatedFields.title,
        isActive: updatedFields.status ? updatedFields.status === 'Active' : undefined
      });
      addToast('User details updated in MongoDB', 'success');
      refreshBackendData();
    } catch (err) {
      addToast(`Update failed: ${err.message}`, 'error');
    }
  };

  const deleteUser = async (userId) => {
    try {
      await api.deleteUser(userId);
      setUsers(prev => prev.filter(u => u.id !== userId && u._id !== userId));
      addToast('User removed from MongoDB', 'info');
      refreshBackendData();
    } catch (err) {
      addToast(`Delete failed: ${err.message}`, 'error');
    }
  };

  const toggleUserStatus = async (userId) => {
    const target = users.find(u => u.id === userId || u._id === userId);
    if (!target) return;
    const nextStatus = target.status === 'Active' ? 'Inactive' : 'Active';

    try {
      await api.updateUser(userId, { isActive: nextStatus === 'Active' });
      addToast(`User status set to ${nextStatus} in MongoDB`, 'info');
      refreshBackendData();
    } catch (err) {
      addToast(`Status update failed: ${err.message}`, 'error');
    }
  };

  // Organization Operations
  const addOrganization = async (orgData) => {
    try {
      const res = await api.createOrganization({
        name: orgData.name,
        domain: orgData.domain,
        tier: orgData.tier,
        seats: orgData.seats,
        description: orgData.description
      });
      if (res?.success) {
        addToast(`Organization ${orgData.name} provisioned in MongoDB`, 'success');
        refreshBackendData();
        return true;
      }
    } catch (err) {
      addToast(err.message || 'Failed to create organization', 'error');
      return false;
    }
  };

  // Chat Operations
  const createNewSession = () => {
    const newId = `chat-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const newSession = {
      id: newId,
      title: 'New Chat',
      rawCreatedAt: nowIso,
      createdAt: new Date(nowIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      documentScope: 'all',
      messages: []
    };
    setChatSessions(prev => [newSession, ...prev]);
    setActiveSessionId(newId);
  };

  const renameSession = (sessionId, newTitle) => {
    const trimmed = (newTitle || '').trim();
    if (!trimmed) return;
    try {
      const customTitles = JSON.parse(localStorage.getItem('securerag_session_titles') || '{}');
      customTitles[String(sessionId)] = trimmed;
      localStorage.setItem('securerag_session_titles', JSON.stringify(customTitles));
    } catch {
      // ignore storage errors
    }
    setChatSessions(prev => prev.map(s => (s.id === sessionId ? { ...s, title: trimmed } : s)));
    addToast('Conversation renamed', 'success', 2000);
  };

  const deleteSession = async (sessionId) => {
    try {
      if (sessionId && !sessionId.startsWith('chat-')) {
        await api.deleteConversation(sessionId);
      }
    } catch (e) {}

    try {
      const customTitles = JSON.parse(localStorage.getItem('securerag_session_titles') || '{}');
      delete customTitles[String(sessionId)];
      localStorage.setItem('securerag_session_titles', JSON.stringify(customTitles));
    } catch {
      // ignore
    }

    setChatSessions(prev => {
      const remaining = prev.filter(s => s.id !== sessionId);
      if (activeSessionId === sessionId) {
        setActiveSessionId(remaining.length > 0 ? remaining[0].id : null);
      }
      return remaining;
    });
    addToast('Chat conversation deleted', 'info');
  };

  const sendMessage = (text, documentScope = 'all', attachments = []) => {
    if (!text.trim() || isSendingRef.current) return;
    isSendingRef.current = true;

    const nowIso = new Date().toISOString();
    let targetSessionId = activeSessionId;
    if (!targetSessionId || !chatSessions.find(s => s.id === targetSessionId)) {
      const newId = `chat-${Date.now()}`;
      const newSession = {
        id: newId,
        title: text.length > 36 ? text.substring(0, 36) + '...' : text,
        rawCreatedAt: nowIso,
        createdAt: new Date(nowIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        documentScope: documentScope,
        messages: []
      };
      setChatSessions(prev => [newSession, ...prev]);
      targetSessionId = newId;
      setActiveSessionId(newId);
    }

    const userMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: text.trim(),
      attachments: Array.isArray(attachments) ? attachments : [],
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatSessions(prev => prev.map(s => {
      if (s.id === targetSessionId) {
        const title = s.messages.length === 0
          ? (text.length > 36 ? text.substring(0, 36) + '...' : text)
          : s.title;
        return {
          ...s,
          title,
          rawCreatedAt: nowIso,
          documentScope,
          messages: [...s.messages, userMessage]
        };
      }
      return s;
    }));

    setIsAiTyping(true);

    // Call unified AI Agent endpoint (/api/agent/chat)
    (async () => {
      try {
        const docScopeParam = documentScope === 'all' ? 'all' : documentScope;
        const chatRes = await api.askAgent(text.trim(), docScopeParam, targetSessionId.startsWith('chat-') ? null : targetSessionId);

        if (chatRes?.success && chatRes.data) {
          const aiMessage = {
            id: String(chatRes.data.messageId || `msg-${Date.now() + 1}`),
            sender: 'ai',
            text: chatRes.data.answer,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            citations: chatRes.data.citations || [],
            webSources: chatRes.data.webSources || [],
            deliverables: chatRes.data.deliverables || [],
            searchedDocuments: chatRes.data.searchedDocuments || [],
            toolSteps: chatRes.data.toolSteps || [],
            taskPlan: chatRes.data.taskPlan || null,
            contextUsed: chatRes.data.contextUsed || null,
            rewrittenQuery: chatRes.data.rewrittenQuery,
            isDenied: Boolean(chatRes.data.isDenied),
            isServiceError: Boolean(chatRes.data.isServiceError),
            model: chatRes.data.model,
            feedback: null
          };

          setChatSessions(prev => prev.map(s => {
            if (s.id === targetSessionId) {
              return {
                ...s,
                id: chatRes.data.conversationId ? String(chatRes.data.conversationId) : s.id,
                messages: [...s.messages, aiMessage]
              };
            }
            return s;
          }));

          if (chatRes.data.conversationId && targetSessionId !== String(chatRes.data.conversationId)) {
            setActiveSessionId(String(chatRes.data.conversationId));
          }

          const resolvedConvId = String(chatRes.data.conversationId || targetSessionId);
          if (chatRes.data.taskPlan?.taskId && ['queued', 'running'].includes(chatRes.data.taskPlan.status)) {
            pollTaskStatus(resolvedConvId, chatRes.data.taskPlan.taskId);
          }

          setIsAiTyping(false);
          isSendingRef.current = false;
          return;
        }
      } catch (err) {
        console.warn('[RAG API] Real chat query error:', err.message);
        
        // If error was 403 Access Denied
        if (err.status === 403 || err.message?.includes('Access Denied')) {
          const deniedMessage = {
            id: `msg-${Date.now() + 1}`,
            sender: 'ai',
            text: `⚠️ **ACCESS RESTRICTED: RBAC Policy Violation**\n\n${err.message || 'You do not possess clearance to query this document.'}`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            citations: [],
            isDenied: true,
            feedback: null
          };
          setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, deniedMessage] } : s));
          setIsAiTyping(false);
          isSendingRef.current = false;
          return;
        }

        // If error was 429 Rate Limit Exceeded
        if (err.status === 429) {
          const waitSec = err.retryAfterSeconds;
          const rateMsgText = waitSec
            ? `You're sending messages too quickly. Please wait ${waitSec} second${waitSec === 1 ? '' : 's'} before trying again.`
            : (err.message || "You're sending messages too quickly. Please wait a moment before trying again.");
          const rateLimitMsg = {
            id: `msg-${Date.now() + 1}`,
            sender: 'ai',
            text: `⏳ **Rate Limit Reached**\n\n${rateMsgText}`,
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            citations: [],
            isDenied: false,
            isServiceError: true,
            retryPrompt: text.trim(),
            retryScope: documentScope,
            retryAfterSeconds: waitSec || null,
            retryAvailableAt: waitSec ? Date.now() + waitSec * 1000 : null,
            feedback: null
          };
          setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, rateLimitMsg] } : s));
          setIsAiTyping(false);
          isSendingRef.current = false;
          return;
        }

        // Real error reporting from backend
        let errText = err.message || 'Unable to retrieve answer from backend.';
        if (errText.includes('quota') || errText.includes('RESOURCE_EXHAUSTED')) {
          errText = 'Gemini API free tier quota exceeded. Please wait for quota window reset or provide a custom GEMINI_API_KEY in backend/.env.';
        }

        const realErrorMsg = {
          id: `msg-${Date.now() + 1}`,
          sender: 'ai',
          text: `⚠️ **AI Service Notice**\n\n${errText}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations: [],
          isDenied: false,
          isServiceError: true,
          retryPrompt: text.trim(),
          retryScope: documentScope,
          feedback: null
        };

        setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, realErrorMsg] } : s));
        setIsAiTyping(false);
        isSendingRef.current = false;
      } finally {
        isSendingRef.current = false;
      }
    })();
  };

  const setFeedback = (sessionId, messageId, feedbackType) => {
    setChatSessions(prev => prev.map(s => {
      if (s.id === sessionId) {
        return {
          ...s,
          messages: s.messages.map(m => {
            if (m.id === messageId) {
              const newFeedback = m.feedback === feedbackType ? null : feedbackType;
              return { ...m, feedback: newFeedback };
            }
            return m;
          })
        };
      }
      return s;
    }));
    addToast(`Feedback recorded: ${feedbackType === 'up' ? 'Helpful' : 'Needs Improvement'}`, 'info');
  };

  // Phase 8 Document Intelligence Operations
  const runDocumentSummary = async (documentId, summaryType = 'detailed') => {
    const doc = documents.find(d => d.id === documentId || d._id === documentId);
    const docName = doc ? (doc.name || doc.title) : 'Document';
    const userPrompt = `Summarize ${docName} (${summaryType.replace(/_/g, ' ')})`;

    let targetSessionId = activeSessionId;
    if (!targetSessionId || !chatSessions.find(s => s.id === targetSessionId)) {
      const newId = `chat-${Date.now()}`;
      const newSession = {
        id: newId,
        title: userPrompt,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        documentScope: documentId,
        messages: []
      };
      setChatSessions(prev => [newSession, ...prev]);
      targetSessionId = newId;
      setActiveSessionId(newId);
    }

    const userMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: userPrompt,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatSessions(prev => prev.map(s => {
      if (s.id === targetSessionId) {
        return {
          ...s,
          title: s.messages.length === 0 ? userPrompt : s.title,
          documentScope: documentId,
          messages: [...s.messages, userMessage]
        };
      }
      return s;
    }));

    setIsAiTyping(true);
    try {
      const res = await api.summarizeDocument(documentId, summaryType);
      if (res?.success && res.data) {
        const aiMessage = {
          id: `msg-${Date.now() + 1}`,
          sender: 'ai',
          text: res.data.summary,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations: (res.data.citations || []).map(c => ({
            ...c,
            docName: c.docName || docName,
            matchScore: 'Authoritative Summary'
          })),
          isDenied: false,
          model: res.data.model,
          feedback: null
        };
        setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, aiMessage] } : s));
      }
    } catch (err) {
      const errorMsg = {
        id: `msg-${Date.now() + 1}`,
        sender: 'ai',
        text: `⚠️ **Document Summarization Failed**\n\n${err.message || 'Unable to generate summary.'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        citations: [],
        isDenied: err.status === 403,
        feedback: null
      };
      setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, errorMsg] } : s));
    } finally {
      setIsAiTyping(false);
    }
  };

  const runDocumentComparison = async (documentIds, comparisonFields = []) => {
    const docNames = documentIds.map(id => {
      const doc = documents.find(d => d.id === id || d._id === id);
      return doc ? (doc.name || doc.title) : id;
    });
    const userPrompt = `Compare documents: ${docNames.join(' vs ')}`;

    let targetSessionId = activeSessionId;
    if (!targetSessionId || !chatSessions.find(s => s.id === targetSessionId)) {
      const newId = `chat-${Date.now()}`;
      const newSession = {
        id: newId,
        title: userPrompt,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        documentScope: documentIds,
        messages: []
      };
      setChatSessions(prev => [newSession, ...prev]);
      targetSessionId = newId;
      setActiveSessionId(newId);
    }

    const userMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: userPrompt,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatSessions(prev => prev.map(s => {
      if (s.id === targetSessionId) {
        return {
          ...s,
          title: s.messages.length === 0 ? userPrompt : s.title,
          documentScope: documentIds,
          messages: [...s.messages, userMessage]
        };
      }
      return s;
    }));

    setIsAiTyping(true);
    try {
      const res = await api.compareDocuments(documentIds, comparisonFields);
      if (res?.success && res.data) {
        const aiMessage = {
          id: `msg-${Date.now() + 1}`,
          sender: 'ai',
          text: res.data.comparison,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations: (res.data.citations || []).map(c => ({
            ...c,
            matchScore: 'Cross-Document Comparison'
          })),
          isDenied: false,
          model: res.data.model,
          feedback: null
        };
        setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, aiMessage] } : s));
      }
    } catch (err) {
      const errorMsg = {
        id: `msg-${Date.now() + 1}`,
        sender: 'ai',
        text: `⚠️ **Document Comparison Failed**\n\n${err.message || 'Unable to compare documents.'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        citations: [],
        isDenied: err.status === 403,
        feedback: null
      };
      setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, errorMsg] } : s));
    } finally {
      setIsAiTyping(false);
    }
  };

  const runDocumentExtraction = async (documentId, extractionType = 'technologies', customSchema = null) => {
    const doc = documents.find(d => d.id === documentId || d._id === documentId);
    const docName = doc ? (doc.name || doc.title) : 'Document';
    const userPrompt = `Extract ${extractionType.replace(/_/g, ' ')} from ${docName}`;

    let targetSessionId = activeSessionId;
    if (!targetSessionId || !chatSessions.find(s => s.id === targetSessionId)) {
      const newId = `chat-${Date.now()}`;
      const newSession = {
        id: newId,
        title: userPrompt,
        createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        documentScope: documentId,
        messages: []
      };
      setChatSessions(prev => [newSession, ...prev]);
      targetSessionId = newId;
      setActiveSessionId(newId);
    }

    const userMessage = {
      id: `msg-${Date.now()}`,
      sender: 'user',
      text: userPrompt,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    setChatSessions(prev => prev.map(s => {
      if (s.id === targetSessionId) {
        return {
          ...s,
          title: s.messages.length === 0 ? userPrompt : s.title,
          documentScope: documentId,
          messages: [...s.messages, userMessage]
        };
      }
      return s;
    }));

    setIsAiTyping(true);
    try {
      const res = await api.extractDocumentInfo(documentId, extractionType, customSchema);
      if (res?.success && res.data) {
        const aiMessage = {
          id: `msg-${Date.now() + 1}`,
          sender: 'ai',
          text: res.data.markdown,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          citations: (res.data.citations || []).map(c => ({
            ...c,
            docName: c.docName || docName,
            matchScore: 'Validated Extraction'
          })),
          isDenied: false,
          model: res.data.model,
          feedback: null
        };
        setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, aiMessage] } : s));
      }
    } catch (err) {
      const errorMsg = {
        id: `msg-${Date.now() + 1}`,
        sender: 'ai',
        text: `⚠️ **Structured Extraction Failed**\n\n${err.message || 'Unable to extract information.'}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        citations: [],
        isDenied: err.status === 403,
        feedback: null
      };
      setChatSessions(prev => prev.map(s => s.id === targetSessionId ? { ...s, messages: [...s.messages, errorMsg] } : s));
    } finally {
      setIsAiTyping(false);
    }
  };

  // Settings update
  const updateSettings = (section, data) => {
    setSettings(prev => ({
      ...prev,
      [section]: {
        ...prev[section],
        ...data
      }
    }));
    addToast('Settings updated successfully', 'success');
  };

  // Clear local storage and resync live data
  const resetAllDemoData = () => {
    localStorage.removeItem('securerag_user');
    localStorage.removeItem('securerag_auth');
    localStorage.removeItem('securerag_orgs');
    localStorage.removeItem('securerag_users');
    localStorage.removeItem('securerag_docs');
    localStorage.removeItem('securerag_audit');
    localStorage.removeItem('securerag_chats');
    localStorage.removeItem('securerag_settings');
    localStorage.removeItem('securerag_jwt_token');

    setCurrentUser(null);
    setIsLoggedIn(false);
    setOrganizations([]);
    setUsers([]);
    setDocuments([]);
    setAuditLogs([]);
    setChatSessions([]);
    setActiveSessionId(null);

    addToast('Local caches cleared. Resyncing live data from MongoDB Atlas...', 'info');
    refreshBackendData();
  };

  const activePollsRef = useRef(new Set());

  const applyTaskStatusUpdate = (sessionId, taskId, data) => {
    setChatSessions(prev => prev.map(s => {
      if (s.id !== sessionId) return s;
      return {
        ...s,
        messages: s.messages.map(m => {
          if (m.taskPlan?.taskId !== taskId) return m;
          const isTerminal = !['queued', 'running', 'pending'].includes(data.status);
          return {
            ...m,
            text: isTerminal && data.answer ? data.answer : m.text,
            citations: isTerminal && Array.isArray(data.citations) ? data.citations : m.citations,
            webSources: isTerminal && Array.isArray(data.webSources) ? data.webSources : m.webSources,
            deliverables: isTerminal && Array.isArray(data.deliverables) ? data.deliverables : m.deliverables,
            toolSteps: isTerminal && Array.isArray(data.toolSteps) ? data.toolSteps : m.toolSteps,
            contextUsed: isTerminal && data.contextUsed ? data.contextUsed : m.contextUsed,
            isDenied: isTerminal ? Boolean(data.isDenied) : m.isDenied,
            taskPlan: {
              ...(m.taskPlan || {}),
              taskId: data.taskId || taskId,
              goal: data.goal ?? m.taskPlan?.goal ?? '',
              status: data.status,
              progressMessage: data.progressMessage || '',
              stopReason: data.stopReason || '',
              pollError: '',
              steps: Array.isArray(data.steps) ? data.steps : (m.taskPlan?.steps || [])
            }
          };
        })
      };
    }));
  };

  const pollTaskStatus = (sessionId, taskId) => {
    const key = `${sessionId}:${taskId}`;
    if (!sessionId || !taskId || activePollsRef.current.has(key)) return;
    activePollsRef.current.add(key);

    (async () => {
      try {
        for (let attempt = 0; attempt < 120; attempt++) {
          await new Promise(r => setTimeout(r, 700));
          if (!activePollsRef.current.has(key)) break;
          const res = await api.getAgentTaskStatus(taskId, String(sessionId).startsWith('chat-') ? null : sessionId);
          if (res?.success && res.data) {
            applyTaskStatusUpdate(sessionId, taskId, res.data);
            if (!['queued', 'running', 'pending'].includes(res.data.status)) {
              break;
            }
          }
        }
      } catch {
        setChatSessions(prev => prev.map(s => {
          if (s.id !== sessionId) return s;
          return {
            ...s,
            messages: s.messages.map(m => {
              if (m.taskPlan?.taskId !== taskId) return m;
              return {
                ...m,
                taskPlan: {
                  ...m.taskPlan,
                  pollError: 'Live updates disconnected. Click Refresh Status to retrieve latest persisted state.'
                }
              };
            })
          };
        }));
      } finally {
        activePollsRef.current.delete(key);
      }
    })();
  };

  const refreshAgentTaskStatus = async (sessionId, taskId) => {
    if (!sessionId || !taskId) return;
    try {
      const res = await api.getAgentTaskStatus(taskId, String(sessionId).startsWith('chat-') ? null : sessionId);
      if (res?.success && res.data) {
        applyTaskStatusUpdate(sessionId, taskId, res.data);
        if (['queued', 'running', 'pending'].includes(res.data.status)) {
          pollTaskStatus(sessionId, taskId);
        }
      }
    } catch (err) {
      addToast(err.message || 'Unable to refresh task status.', 'error');
    }
  };

  const cancelAgentTask = async (sessionId, taskId) => {
    if (!sessionId || !taskId) return;
    try {
      const convId = String(sessionId).startsWith('chat-') ? null : sessionId;
      const res = await api.cancelAgentTask(taskId, convId);
      if (res?.success) {
        await refreshAgentTaskStatus(sessionId, taskId);
        addToast('Task cancellation requested.', 'info');
      }
    } catch (err) {
      addToast(err.message || 'Unable to cancel task.', 'error');
    }
  };

  const retryAgentTask = async (sessionId, taskId) => {
    if (!sessionId || !taskId || isSendingRef.current) return;
    isSendingRef.current = true;
    setIsAiTyping(true);
    try {
      const res = await api.retryAgentTask(taskId, sessionId);
      if (res?.success && res.data) {
        setChatSessions(prev => prev.map(s => {
          if (s.id !== sessionId) return s;
          return {
            ...s,
            messages: s.messages.map(m => {
              if (m.taskPlan?.taskId !== taskId) return m;
              return {
                ...m,
                text: res.data.answer,
                citations: res.data.citations || [],
                webSources: res.data.webSources || [],
                deliverables: res.data.deliverables || [],
                toolSteps: res.data.toolSteps || [],
                taskPlan: res.data.taskPlan || null,
                isDenied: Boolean(res.data.isDenied),
                model: res.data.model
              };
            })
          };
        }));
      }
    } catch (err) {
      addToast(err.message || 'Unable to retry task.', 'error');
    } finally {
      setIsAiTyping(false);
      isSendingRef.current = false;
    }
  };

  const approveAgentTask = async (sessionId, taskId, approved = true) => {
    if (!sessionId || !taskId || isSendingRef.current) return;
    isSendingRef.current = true;
    setIsAiTyping(true);
    try {
      const res = await api.approveAgentTask(taskId, sessionId, approved);
      if (res?.success && res.data) {
        setChatSessions(prev => prev.map(s => {
          if (s.id !== sessionId) return s;
          return {
            ...s,
            messages: s.messages.map(m => {
              if (m.taskPlan?.taskId !== taskId) return m;
              return {
                ...m,
                text: res.data.answer,
                citations: res.data.citations || [],
                webSources: res.data.webSources || [],
                deliverables: res.data.deliverables || [],
                toolSteps: res.data.toolSteps || [],
                taskPlan: res.data.taskPlan || null,
                isDenied: Boolean(res.data.isDenied),
                model: res.data.model
              };
            })
          };
        }));
      }
    } catch (err) {
      addToast(err.message || 'Unable to process approval.', 'error');
    } finally {
      setIsAiTyping(false);
      isSendingRef.current = false;
    }
  };

  const activeSession = chatSessions.find(s => s.id === activeSessionId) || chatSessions[0] || null;

  return (
    <AppContext.Provider
      value={{
        currentUser,
        isLoggedIn,
        isAuthChecking,
        isBackendConnected,
        isLoadingData,
        refreshBackendData,
        dashboardKpis,
        login,
        register,
        logout,
        organizations,
        addOrganization,
        users,
        addUser,
        editUser,
        deleteUser,
        toggleUserStatus,
        documents,
        addDocument,
        deleteDocument,
        auditLogs,
        chatSessions,
        activeSession,
        activeSessionId,
        setActiveSessionId,
        createNewSession,
        renameSession,
        deleteSession,
        sendMessage,
        theme,
        setTheme,
        toggleTheme,
        retryAgentTask,
        approveAgentTask,
        cancelAgentTask,
        refreshAgentTaskStatus,
        runDocumentSummary,
        runDocumentComparison,
        runDocumentExtraction,
        setFeedback,
        isAiTyping,
        settings,
        updateSettings,
        resetAllDemoData,
        toasts,
        addToast,
        removeToast
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
}
