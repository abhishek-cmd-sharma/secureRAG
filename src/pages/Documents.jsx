import React, { useState, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { DocumentPreviewModal } from '../components/documents/DocumentPreviewModal';
import { DocumentDetailsModal } from '../components/documents/DocumentDetailsModal';
import { UploadDocumentModal } from '../components/documents/UploadDocumentModal';
import {
  FileText,
  UploadCloud,
  Search,
  Eye,
  Info,
  Trash2,
  MessageSquare
} from 'lucide-react';

export function Documents() {
  const { documents, deleteDocument } = useApp();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [searchTerm, setSearchTerm] = useState(searchParams.get('search') || '');
  const [selectedType, setSelectedType] = useState('All');
  const [selectedStatus, setSelectedStatus] = useState('All');

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [detailsDoc, setDetailsDoc] = useState(null);
  const [deleteDocTarget, setDeleteDocTarget] = useState(null);

  const filteredDocuments = useMemo(() => {
    return documents.filter(doc => {
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const name = (doc.name || doc.title || '').toLowerCase();
        const summary = (doc.summary || '').toLowerCase();
        if (!name.includes(query) && !summary.includes(query)) return false;
      }
      if (selectedType !== 'All') {
        const docType = (doc.fileType || doc.type || '').toUpperCase();
        if (docType !== selectedType.toUpperCase()) return false;
      }
      if (selectedStatus !== 'All') {
        const st = (doc.status || 'Indexed').toLowerCase();
        if (st !== selectedStatus.toLowerCase()) return false;
      }
      return true;
    });
  }, [documents, searchTerm, selectedType, selectedStatus]);

  const fileTypes = useMemo(() => {
    const set = new Set(documents.map(d => (d.fileType || d.type || '').toUpperCase()).filter(Boolean));
    return ['All', ...Array.from(set)];
  }, [documents]);

  const formatSize = (doc) => {
    if (doc.fileSize) return doc.fileSize;
    if (typeof doc.fileSizeBytes === 'number') {
      if (doc.fileSizeBytes < 1024) return `${doc.fileSizeBytes} B`;
      if (doc.fileSizeBytes < 1024 * 1024) return `${(doc.fileSizeBytes / 1024).toFixed(1)} KB`;
      return `${(doc.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB`;
    }
    return '—';
  };

  return (
    <div className="space-y-6 animate-message-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-[rgba(148,163,184,0.14)] pb-4">
        <div>
          <h1 className="text-xl font-semibold text-[#0F172A] dark:text-[#F5F7FF] flex items-center gap-2">
            <FileText className="w-5 h-5 text-[#4385FF] dark:text-[#26D9E8]" />
            <span>My Documents</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#64748B] dark:text-[#9BA8C7] mt-1">
            Upload, inspect, and manage documents available to Astrix.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setUploadModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-medium text-white bg-[#3978F6] hover:bg-[#2563EB] rounded-xl transition-colors self-start sm:self-auto cursor-pointer"
        >
          <UploadCloud className="w-4 h-4" />
          <span>Upload Document</span>
        </button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#64748B] dark:text-[#94A3B8] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search documents by name or summary..."
            className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl text-[#0F172A] dark:text-[#F8FAFC] placeholder:text-[#64748B] dark:placeholder:text-[#94A3B8] focus:outline-none focus:border-[#3978F6]"
          />
        </div>

        <select
          value={selectedType}
          onChange={(e) => setSelectedType(e.target.value)}
          aria-label="Filter by file type"
          className="px-3 py-2 text-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#3978F6]"
        >
          {fileTypes.map(t => (
            <option key={t} value={t}>{t === 'All' ? 'All File Types' : t}</option>
          ))}
        </select>

        <select
          value={selectedStatus}
          onChange={(e) => setSelectedStatus(e.target.value)}
          aria-label="Filter by processing status"
          className="px-3 py-2 text-xs bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 rounded-xl text-[#0F172A] dark:text-[#F8FAFC] focus:outline-none focus:border-[#3978F6]"
        >
          <option value="All">All Statuses</option>
          <option value="Indexed">Indexed</option>
          <option value="Processing">Processing</option>
          <option value="Failed">Failed</option>
        </select>
      </div>

      {/* Document List */}
      {filteredDocuments.length === 0 ? (
        <div className="p-10 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] text-center">
          <FileText className="w-8 h-8 text-[#3978F6] mx-auto mb-3 opacity-80" />
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
            {documents.length === 0 ? 'No documents uploaded yet' : 'No matching documents'}
          </h2>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1">
            Upload a PDF, DOCX, TXT, MD, CSV, XLSX, PPTX, or image to ask Astrix questions about it.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredDocuments.map((doc) => {
            const docId = doc.id || doc._id;
            const docName = doc.name || doc.title || 'Untitled';
            const docType = (doc.fileType || doc.type || 'FILE').toUpperCase();
            const status = doc.status || 'Indexed';
            const isFailed = status.toLowerCase() === 'failed';
            const isProcessing = status.toLowerCase() === 'processing';

            return (
              <div
                key={docId}
                className="p-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] hover:border-[#3978F6]/40 transition-colors flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-[#3978F6]/10 text-[#3978F6] flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {docName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#64748B] dark:text-[#94A3B8] mt-1">
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#151C2F] font-medium">
                          {docType}
                        </span>
                        <span>{formatSize(doc)}</span>
                        <span
                          className={`px-1.5 py-0.5 rounded font-medium ${
                            isFailed
                              ? 'bg-rose-500/10 text-rose-500'
                              : isProcessing
                                ? 'bg-amber-500/10 text-amber-500'
                                : 'bg-emerald-500/10 text-emerald-500'
                          }`}
                        >
                          {status}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {doc.summary && (
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] line-clamp-2 leading-relaxed">
                    {doc.summary}
                  </p>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-200/80 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => navigate('/chat')}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3978F6] hover:underline cursor-pointer"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Ask Astrix</span>
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setPreviewDoc(doc)}
                      className="p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] cursor-pointer"
                      title="Preview"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDetailsDoc(doc)}
                      className="p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:bg-slate-100 dark:hover:bg-[#151C2F] cursor-pointer"
                      title="Details"
                    >
                      <Info className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteDocTarget(doc)}
                      className="p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <UploadDocumentModal
        isOpen={uploadModalOpen}
        onClose={() => setUploadModalOpen(false)}
      />

      <DocumentPreviewModal
        isOpen={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        document={previewDoc}
        onAskAboutDoc={() => {
          setPreviewDoc(null);
          navigate('/chat');
        }}
      />

      <DocumentDetailsModal
        isOpen={Boolean(detailsDoc)}
        onClose={() => setDetailsDoc(null)}
        document={detailsDoc}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteDocTarget)}
        onClose={() => setDeleteDocTarget(null)}
        onConfirm={() => {
          if (deleteDocTarget) {
            deleteDocument(deleteDocTarget.id || deleteDocTarget._id);
            setDeleteDocTarget(null);
          }
        }}
        title="Delete Document?"
        message={`Delete "${deleteDocTarget?.name || deleteDocTarget?.title || ''}" from your knowledge base?`}
        confirmText="Delete"
        variant="danger"
      />
    </div>
  );
}
