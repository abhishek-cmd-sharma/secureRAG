import React, { useState, useRef, useEffect, useMemo } from 'react';
import { useOutletContext } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import { CitationDrawer } from './CitationDrawer';
import { DocumentPreviewModal } from '../documents/DocumentPreviewModal';
import { ChatHeader } from './ChatHeader';
import { WelcomeScreen } from './WelcomeScreen';
import { MessageList } from './MessageList';
import { ChatInput } from './ChatInput';
import { AstrixConversationBackground } from './AstrixConversationBackground';

export function ChatWindow() {
  const outletCtx = useOutletContext() || {};
  const {
    currentUser,
    documents,
    addDocument,
    activeSession,
    createNewSession,
    sendMessage,
    retryAgentTask,
    approveAgentTask,
    cancelAgentTask,
    refreshAgentTaskStatus,
    setFeedback,
    isAiTyping,
    addToast
  } = useApp();

  const [inputMessage, setInputMessage] = useState('');
  const [selectedDocScope, setSelectedDocScope] = useState('all');
  const [activeCitation, setActiveCitation] = useState(null);
  const [previewDocFromCitation, setPreviewDocFromCitation] = useState(null);
  const [chatUploads, setChatUploads] = useState([]);
  const [isDragOverChat, setIsDragOverChat] = useState(false);

  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const lastSubmitRef = useRef(0);

  const authorizedDocs = documents;

  const messages = activeSession?.messages || [];
  const isEmpty = !activeSession || messages.length === 0;

  // Find active queued/running task in the current conversation for Stop button
  const activeTask = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i--) {
      const tp = messages[i]?.taskPlan;
      if (tp && ['queued', 'running'].includes(tp.status)) {
        return tp;
      }
    }
    return null;
  }, [messages]);

  // Real-time orb state driven strictly by actual app state
  const orbState = (isAiTyping || Boolean(activeTask))
    ? 'thinking'
    : inputMessage.trim().length > 0
      ? 'typing'
      : 'idle';

  useEffect(() => {
    if (!isEmpty) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages.length, isAiTyping, isEmpty]);

  const handleSend = (overrideText = null) => {
    const textToSend = typeof overrideText === 'string' ? overrideText : inputMessage;
    const now = Date.now();
    if (!textToSend.trim() || isAiTyping || now - lastSubmitRef.current < 300) return;
    lastSubmitRef.current = now;

    const readyAttachments = chatUploads
      .filter(u => u.status === 'indexed')
      .map(u => ({ id: u.id, name: u.name, status: 'indexed' }));

    if (typeof overrideText !== 'string') {
      setInputMessage('');
      setChatUploads(prev => prev.filter(u => u.status === 'uploading'));
    }

    sendMessage(textToSend, selectedDocScope, readyAttachments);
  };

  const handleFilesUpload = async (fileList) => {
    const files = Array.from(fileList || []);
    if (files.length === 0) return;

    const uploadedIds = [];
    for (const file of files) {
      const tempId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setChatUploads(prev => [...prev, { id: tempId, name: file.name, status: 'uploading', error: null }]);

      try {
        const result = await addDocument({
          name: file.name,
          file,
          accessLevel: 'Internal'
        });

        if (result && (result.id || result._id)) {
          const docId = String(result.id || result._id);
          uploadedIds.push(docId);
          setChatUploads(prev =>
            prev.map(item => (item.id === tempId ? { ...item, id: docId, status: 'indexed' } : item))
          );
        } else {
          setChatUploads(prev =>
            prev.map(item => (item.id === tempId ? { ...item, status: 'failed', error: 'Extraction failed' } : item))
          );
        }
      } catch (err) {
        setChatUploads(prev =>
          prev.map(item => (item.id === tempId ? { ...item, status: 'failed', error: err.message } : item))
        );
      }
    }

    if (uploadedIds.length === 1) {
      setSelectedDocScope(uploadedIds[0]);
    } else if (uploadedIds.length > 1) {
      setSelectedDocScope(uploadedIds);
    }
  };

  const handleSuggestionClick = (item) => {
    setInputMessage(item.prompt);
    inputRef.current?.focus();
  };

  const handleCopy = (msgId, text) => {
    navigator.clipboard.writeText(text);
    addToast('Copied to clipboard', 'success', 2000);
  };

  const handleRetryErrorMsg = (msg) => {
    if (msg.retryAvailableAt && Date.now() < msg.retryAvailableAt) {
      const rem = Math.ceil((msg.retryAvailableAt - Date.now()) / 1000);
      addToast(`Please wait ${rem} second${rem === 1 ? '' : 's'} before retrying.`, 'warning');
      return;
    }
    sendMessage(msg.retryPrompt, msg.retryScope || selectedDocScope);
  };

  const handlePreviewDocumentFromCitation = (citation) => {
    if (!citation) return;
    const doc = documents.find(d =>
      (citation.docId && (d.id === citation.docId || d._id === citation.docId)) ||
      (citation.docName && (d.name === citation.docName || d.title === citation.docName))
    );
    if (doc) {
      setPreviewDocFromCitation(doc);
    } else {
      setPreviewDocFromCitation({
        id: citation.docId,
        name: citation.docName || 'Source Document',
        title: citation.docName || 'Source Document',
        type: 'PDF',
        accessLevel: 'Internal',
        summary: citation.snippet || citation.excerpt || ''
      });
    }
  };

  return (
    <div
      className="flex-1 flex flex-col h-full min-h-0 bg-[#F8FAFC] dark:bg-[#0B1020] relative"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOverChat(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setIsDragOverChat(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOverChat(false);
        if (e.dataTransfer?.files?.length) {
          handleFilesUpload(e.dataTransfer.files);
        }
      }}
    >
      <ChatHeader
        title={isEmpty ? 'ASTRIX' : activeSession?.title}
        onOpenMobileSidebar={outletCtx.openMobileSidebar}
        onNewChat={createNewSession}
        authorizedDocs={authorizedDocs}
        selectedDocScope={Array.isArray(selectedDocScope) ? 'all' : selectedDocScope}
        onSelectDocScope={setSelectedDocScope}
      />

      {isEmpty ? (
        <WelcomeScreen
          userName={currentUser?.name || ''}
          orbState={orbState}
          inputValue={inputMessage}
          onInputChange={setInputMessage}
          onSend={() => handleSend()}
          onSuggestionClick={handleSuggestionClick}
          onFilesSelected={handleFilesUpload}
          uploads={chatUploads}
          onRemoveUpload={(id) => setChatUploads(prev => prev.filter(x => x.id !== id))}
          isAiTyping={isAiTyping}
          isDragOver={isDragOverChat}
          inputRef={inputRef}
        />
      ) : (
        <>
          <div className="relative flex-1 overflow-hidden">
            {/* Persistent Astrix Orb Background — responds to real idle/typing/thinking states */}
            <AstrixConversationBackground orbState={orbState} />

            <div className="relative z-10 h-full overflow-y-auto overscroll-contain">
              <MessageList
                messages={messages}
                sessionId={activeSession?.id}
                isAiTyping={isAiTyping}
                messagesEndRef={messagesEndRef}
                onCopy={handleCopy}
                onRegenerate={(prompt) => handleSend(prompt)}
                onFeedback={setFeedback}
                onRetry={handleRetryErrorMsg}
                onSelectCitation={setActiveCitation}
                onCancelTask={cancelAgentTask}
                onRefreshTask={refreshAgentTaskStatus}
                onRetryTask={retryAgentTask}
                onApproveTask={approveAgentTask}
                onToast={addToast}
              />
            </div>
          </div>

          <div
            className="shrink-0 px-3 sm:px-6 pt-2 pb-3 bg-[#F8FAFC]/90 dark:bg-[#0B1020]/90 backdrop-blur-md"
            style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom, 0px))' }}
          >
            <ChatInput
              value={inputMessage}
              onChange={setInputMessage}
              onSend={() => handleSend()}
              onFilesSelected={handleFilesUpload}
              uploads={chatUploads}
              onRemoveUpload={(id) => setChatUploads(prev => prev.filter(x => x.id !== id))}
              isAiTyping={isAiTyping}
              isDragOver={isDragOverChat}
              activeTask={activeTask}
              onStopTask={() => activeTask && cancelAgentTask(activeSession?.id, activeTask.taskId)}
              inputRef={inputRef}
            />
          </div>
        </>
      )}

      {/* Drag & Drop Overlay */}
      {isDragOverChat && (
        <div className="absolute inset-0 z-30 bg-[#2563EB]/10 dark:bg-blue-500/15 backdrop-blur-[1px] border-2 border-dashed border-[#2563EB] flex items-center justify-center pointer-events-none">
          <div className="px-5 py-3 rounded-2xl bg-white dark:bg-zinc-900 border border-[#E5E7EB] dark:border-zinc-700 shadow-lg text-sm font-medium text-[#202123] dark:text-zinc-100">
            Drop files here to upload &amp; analyze
          </div>
        </div>
      )}

      {/* Citation Inspector Drawer */}
      <CitationDrawer
        isOpen={Boolean(activeCitation)}
        onClose={() => setActiveCitation(null)}
        citation={activeCitation}
        onPreviewDocument={handlePreviewDocumentFromCitation}
      />

      {/* Document Preview Modal */}
      <DocumentPreviewModal
        isOpen={Boolean(previewDocFromCitation)}
        onClose={() => setPreviewDocFromCitation(null)}
        document={previewDocFromCitation}
        onAskAboutDoc={() => {
          setPreviewDocFromCitation(null);
          inputRef.current?.focus();
        }}
      />
    </div>
  );
}
