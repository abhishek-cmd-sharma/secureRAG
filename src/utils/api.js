import { Capacitor } from '@capacitor/core';

const ENV_API_URL = (import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const NATIVE_LAN_FALLBACK_URL = (
  import.meta.env.VITE_NATIVE_FALLBACK_URL ||
  (!import.meta.env.PROD ? 'http://10.38.53.95:5000/api' : '')
).trim().replace(/\/+$/, '');

function isLocalhostUrl(url) {
  return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(String(url || '').trim());
}

function resolveDefaultApiUrl() {
  if (ENV_API_URL) {
    return ENV_API_URL;
  }

  if (Capacitor.isNativePlatform()) {
    return NATIVE_LAN_FALLBACK_URL;
  }

  // Production web build served behind reverse proxy (e.g. Nginx /api/ -> backend:5000)
  if (import.meta.env.PROD) {
    return '/api';
  }

  // Development web build: if opened from another device via LAN IP, target that same host on port 5000
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const host = window.location.hostname;
    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      return `${window.location.protocol === 'https:' ? 'https' : 'http'}://${host}:5000/api`;
    }
  }

  return 'http://localhost:5000/api';
}

const DEFAULT_API_URL = resolveDefaultApiUrl();

function isNetworkFailure(err) {
  if (!err) return false;
  const msg = String(err.message || '');
  return (
    err.name === 'TypeError' &&
    (/failed to fetch/i.test(msg) || /networkerror/i.test(msg) || /load failed/i.test(msg))
  ) || /network request failed/i.test(msg);
}

async function fetchWithTimeout(targetUrl, baseConfig, timeoutMs, externalSignal) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      clearTimeout(timeoutId);
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  try {
    return await fetch(targetUrl, {
      ...baseConfig,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeoutId);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

class ApiClient {
  constructor() {
    const isNative = Capacitor.isNativePlatform();
    const savedUrl = typeof localStorage !== 'undefined' ? localStorage.getItem('astrix_api_url') : null;
    const isRemoteBrowser =
      !isNative &&
      typeof window !== 'undefined' &&
      window.location?.hostname &&
      !['localhost', '127.0.0.1'].includes(window.location.hostname);

    if (ENV_API_URL) {
      this.baseUrl = ENV_API_URL;
    } else if (savedUrl && !((isNative || isRemoteBrowser) && isLocalhostUrl(savedUrl))) {
      this.baseUrl = savedUrl.trim().replace(/\/+$/, '');
    } else {
      this.baseUrl = DEFAULT_API_URL;
    }

    if (import.meta.env.DEV) {
      console.info(`[API] Selected base URL: ${this.baseUrl}`);
    }
  }

  setBaseUrl(url) {
    if (url && typeof url === 'string') {
      const clean = url.trim().replace(/\/+$/, '');
      if (Capacitor.isNativePlatform() && isLocalhostUrl(clean)) {
        this.baseUrl = DEFAULT_API_URL;
        localStorage.removeItem('astrix_api_url');
        return;
      }
      this.baseUrl = clean;
      localStorage.setItem('astrix_api_url', clean);
    } else {
      this.baseUrl = DEFAULT_API_URL;
      localStorage.removeItem('astrix_api_url');
    }
  }

  getToken() {
    return localStorage.getItem('securerag_jwt_token');
  }

  setToken(token) {
    if (token) {
      localStorage.setItem('securerag_jwt_token', token);
    } else {
      localStorage.removeItem('securerag_jwt_token');
    }
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseUrl}${endpoint}`;
    const token = this.getToken();

    const headers = {
      ...(options.headers || {})
    };

    // If body is NOT FormData, set application/json
    if (!(options.body instanceof FormData)) {
      headers['Content-Type'] = 'application/json';
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const timeoutMs = options.timeoutMs || 60000;
    const externalSignal = options.signal;

    const config = {
      ...options,
      headers,
      credentials: 'include' // Sends HttpOnly cookie when supported
    };
    delete config.signal;
    delete config.timeoutMs;

    if (config.body && typeof config.body === 'object' && !(config.body instanceof FormData)) {
      config.body = JSON.stringify(config.body);
    }

    try {
      let response;
      try {
        response = await fetchWithTimeout(url, config, timeoutMs, externalSignal);
      } catch (networkErr) {
        const canFallbackToLan =
          Capacitor.isNativePlatform() &&
          !ENV_API_URL &&
          !externalSignal?.aborted &&
          NATIVE_LAN_FALLBACK_URL &&
          this.baseUrl !== NATIVE_LAN_FALLBACK_URL &&
          isLocalhostUrl(this.baseUrl);

        if (canFallbackToLan) {
          const fallbackUrl = `${NATIVE_LAN_FALLBACK_URL}${endpoint}`;
          response = await fetchWithTimeout(fallbackUrl, config, timeoutMs, externalSignal);
          this.baseUrl = NATIVE_LAN_FALLBACK_URL;
        } else {
          throw networkErr;
        }
      }

      // Handle CSV export blob
      if (response.headers.get('content-type')?.includes('text/csv')) {
        return response.blob();
      }

      let data = {};
      try {
        data = await response.json();
      } catch {
        data = {};
      }

      if (!response.ok) {
        const fallbackMsg =
          response.status >= 500
            ? 'ASTRIX servers encountered an internal error. Please try again shortly.'
            : `Request failed with status ${response.status}`;
        const error = new Error(data.message || fallbackMsg);
        error.status = response.status;
        error.data = data;
        const retryHeader = response.headers.get('retry-after');
        const retrySeconds = data.retryAfterSeconds || (retryHeader ? parseInt(retryHeader, 10) : null);
        if (retrySeconds && Number.isFinite(retrySeconds)) {
          error.retryAfterSeconds = retrySeconds;
        }
        throw error;
      }

      return data;
    } catch (err) {
      if (err.name === 'AbortError') {
        const timeoutErr = new Error('Request timed out. Please check your internet connection and try again.');
        timeoutErr.code = 'REQUEST_TIMEOUT';
        throw timeoutErr;
      }
      if (isNetworkFailure(err)) {
        if (import.meta.env.DEV) {
          console.warn(`[API] Network/CORS failure on ${options.method || 'GET'} ${url}:`, err.message);
        }
        const netErr = new Error('Unable to connect to ASTRIX servers. Please check your internet connection and try again.');
        netErr.code = 'NETWORK_ERROR';
        throw netErr;
      }
      if (import.meta.env.DEV) {
        console.warn(`[API] Error on ${options.method || 'GET'} ${endpoint}:`, err.message);
      }
      throw err;
    }
  }

  // Health check endpoint
  async getHealth() {
    return this.request('/health');
  }

  // Auth endpoints
  async login(email, password) {
    const res = await this.request('/auth/login', {
      method: 'POST',
      body: { email, password }
    });
    if (res.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async register(name, email, password, organizationSlug) {
    const res = await this.request('/auth/register', {
      method: 'POST',
      body: { name, email, password, organizationSlug }
    });
    if (res.token) {
      this.setToken(res.token);
    }
    return res;
  }

  async getMe() {
    return this.request('/auth/me');
  }

  async logout() {
    try {
      await this.request('/auth/logout', { method: 'POST' });
    } finally {
      this.setToken(null);
    }
  }

  // Dashboard endpoints
  async getDashboardSummary() {
    return this.request('/dashboard/summary');
  }

  async getDashboardActivity() {
    return this.request('/dashboard/activity');
  }

  // Documents endpoints
  async getDocuments(params = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/documents${query ? `?${query}` : ''}`);
  }

  async getDocumentById(id) {
    return this.request(`/documents/${id}`);
  }

  async uploadDocument(formData) {
    return this.request('/documents/upload', {
      method: 'POST',
      body: formData
    });
  }

  async reindexDocument(id) {
    return this.request(`/documents/${id}/reindex`, {
      method: 'POST'
    });
  }

  async getDocumentStatus(id) {
    return this.request(`/documents/${id}/status`);
  }

  // Unified Agent endpoint (general QA + autonomous document tools)
  async askAgent(message, documentScope = 'all', conversationId = null) {
    const payload = { message, conversationId };
    if (Array.isArray(documentScope)) {
      payload.documentIds = documentScope;
    } else if (documentScope && documentScope !== 'all') {
      payload.documentId = documentScope;
    }
    return this.request('/agent/chat', {
      method: 'POST',
      body: payload
    });
  }

  async getAgentTaskStatus(taskId, conversationId = null) {
    const q = conversationId ? `?conversationId=${encodeURIComponent(conversationId)}` : '';
    return this.request(`/agent/tasks/${encodeURIComponent(taskId)}${q}`);
  }

  async cancelAgentTask(taskId, conversationId = null) {
    return this.request(`/agent/tasks/${encodeURIComponent(taskId)}/cancel`, {
      method: 'POST',
      body: conversationId ? { conversationId } : {}
    });
  }

  async retryAgentTask(taskId, conversationId) {
    return this.request(`/agent/tasks/${encodeURIComponent(taskId)}/retry`, {
      method: 'POST',
      body: { conversationId }
    });
  }

  async approveAgentTask(taskId, conversationId, approved = true) {
    return this.request(`/agent/tasks/${encodeURIComponent(taskId)}/approve`, {
      method: 'POST',
      body: { conversationId, approved }
    });
  }

  async downloadDeliverable(deliverableId, fileName = 'deliverable') {
    const token = this.getToken();
    const res = await fetch(`${this.baseUrl}/agent/deliverables/${encodeURIComponent(deliverableId)}/download`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include'
    });
    if (!res.ok) {
      throw new Error(`Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  // User-controlled AI Memory endpoints
  async getMemories() {
    return this.request('/agent/memories');
  }

  async updateMemorySettings(memoryEnabled) {
    return this.request('/agent/memories/settings', {
      method: 'PATCH',
      body: { memoryEnabled }
    });
  }

  async createMemory(data) {
    return this.request('/agent/memories', {
      method: 'POST',
      body: data
    });
  }

  async updateMemory(id, data) {
    return this.request(`/agent/memories/${id}`, {
      method: 'PATCH',
      body: data
    });
  }

  async deleteMemory(id) {
    return this.request(`/agent/memories/${id}`, {
      method: 'DELETE'
    });
  }

  async clearAllMemories() {
    return this.request('/agent/memories', {
      method: 'DELETE'
    });
  }

  // Legacy RAG Chat & Document Intelligence endpoints
  async askQuestion(question, documentScope = 'all', conversationId = null) {
    const payload = { question, conversationId };
    if (Array.isArray(documentScope)) {
      payload.documentIds = documentScope;
    } else {
      payload.documentId = documentScope;
    }
    return this.request('/chat/ask', {
      method: 'POST',
      body: payload
    });
  }

  async summarizeDocument(documentId, summaryType = 'detailed') {
    return this.request('/chat/summarize', {
      method: 'POST',
      body: { documentId, summaryType }
    });
  }

  async compareDocuments(documentIds, comparisonFields = []) {
    return this.request('/chat/compare', {
      method: 'POST',
      body: { documentIds, comparisonFields }
    });
  }

  async extractDocumentInfo(documentId, extractionType = 'technologies', customSchema = null) {
    return this.request('/chat/extract', {
      method: 'POST',
      body: { documentId, extractionType, customSchema }
    });
  }

  async getConversations() {
    return this.request('/chat/conversations');
  }

  async getConversationById(id) {
    return this.request(`/chat/conversations/${id}`);
  }

  async deleteConversation(id) {
    return this.request(`/chat/conversations/${id}`, {
      method: 'DELETE'
    });
  }

  async createDocument(data) {
    return this.request('/documents', {
      method: 'POST',
      body: data
    });
  }

  async updateDocument(id, data) {
    return this.request(`/documents/${id}`, {
      method: 'PATCH',
      body: data
    });
  }

  async deleteDocument(id) {
    return this.request(`/documents/${id}`, {
      method: 'DELETE'
    });
  }

  // Users endpoints
  async getUsers(params = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/users${query ? `?${query}` : ''}`);
  }

  async getUserById(id) {
    return this.request(`/users/${id}`);
  }

  async createUser(data) {
    return this.request('/users', {
      method: 'POST',
      body: data
    });
  }

  async updateUser(id, data) {
    return this.request(`/users/${id}`, {
      method: 'PATCH',
      body: data
    });
  }

  async deleteUser(id) {
    return this.request(`/users/${id}`, {
      method: 'DELETE'
    });
  }

  // Organizations endpoints
  async getOrganizations() {
    return this.request('/organizations');
  }

  async getOrganizationById(id) {
    return this.request(`/organizations/${id}`);
  }

  async createOrganization(data) {
    return this.request('/organizations', {
      method: 'POST',
      body: data
    });
  }

  async updateOrganization(id, data) {
    return this.request(`/organizations/${id}`, {
      method: 'PATCH',
      body: data
    });
  }

  // Audit Logs endpoints
  async getAuditLogs(params = {}) {
    const query = new URLSearchParams(params).toString();
    return this.request(`/audit-logs${query ? `?${query}` : ''}`);
  }

  async exportAuditCsv() {
    return this.request('/audit-logs/export/csv');
  }
}

export const api = new ApiClient();
