import React from 'react';
import { Shield, Sparkles, FileText, Globe, FileSpreadsheet } from 'lucide-react';
import { ChatInput } from './ChatInput';

const SUGGESTIONS = [
  {
    id: 'ask',
    title: 'Ask Anything',
    description: 'Get explanations, answers, and help with any topic.',
    icon: Sparkles,
    prompt: 'Explain how Retrieval-Augmented Generation works and when to use it.'
  },
  {
    id: 'analyze',
    title: 'Analyze Documents',
    description: 'Upload a PDF, DOCX, Excel, or other supported file and ask questions.',
    icon: FileText,
    prompt: 'Summarize the key findings and important deadlines in my uploaded documents.'
  },
  {
    id: 'research',
    title: 'Deep Research',
    description: 'Research complex topics and compare multiple sources.',
    icon: Globe,
    prompt: 'Research and compare the key points across my documents with reliable sources.'
  },
  {
    id: 'deliverables',
    title: 'Generate Deliverables',
    description: 'Create reports, notes, summaries, and downloadable files.',
    icon: FileSpreadsheet,
    prompt: 'Create a structured executive report with key insights and export it as a PDF.'
  }
];

export function WelcomeScreen({
  inputValue,
  onInputChange,
  onSend,
  onSuggestionClick,
  onFilesSelected,
  uploads,
  onRemoveUpload,
  isAiTyping,
  isDragOver,
  inputRef
}) {
  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 sm:px-6 py-8 overflow-y-auto">
      <div className="w-full max-w-2xl mx-auto flex flex-col items-center text-center animate-message-in">
        {/* Brand Emblem */}
        <div className="w-11 h-11 rounded-2xl bg-[#2563EB] text-white flex items-center justify-center shadow-sm mb-5">
          <Shield className="w-6 h-6" />
        </div>

        {/* Welcome Heading */}
        <h1 className="text-2xl sm:text-3xl font-semibold text-[#202123] dark:text-zinc-100 tracking-tight">
          How can I help you today?
        </h1>
        <p className="mt-2 text-sm text-[#6B7280] dark:text-zinc-400 max-w-lg">
          Ask questions, analyze documents, research topics, and create useful deliverables.
        </p>

        {/* Centered Chat Composer */}
        <div className="w-full mt-7">
          <ChatInput
            value={inputValue}
            onChange={onInputChange}
            onSend={onSend}
            onFilesSelected={onFilesSelected}
            uploads={uploads}
            onRemoveUpload={onRemoveUpload}
            isAiTyping={isAiTyping}
            isDragOver={isDragOver}
            inputRef={inputRef}
            centered
          />
        </div>

        {/* Four Suggestion Cards */}
        <div className="w-full mt-7 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
          {SUGGESTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSuggestionClick(item)}
                className="p-3.5 rounded-2xl border border-[#E5E7EB] dark:border-zinc-800 bg-white dark:bg-zinc-900/60 hover:bg-[#F7F7F8] dark:hover:bg-zinc-800/80 hover:border-[#2563EB]/40 dark:hover:border-blue-500/40 transition-all group cursor-pointer"
              >
                <div className="flex items-center gap-2 mb-1">
                  <Icon className="w-4 h-4 text-[#2563EB] dark:text-blue-400 shrink-0" />
                  <span className="text-xs font-semibold text-[#202123] dark:text-zinc-100">
                    {item.title}
                  </span>
                </div>
                <p className="text-xs text-[#6B7280] dark:text-zinc-400 leading-relaxed">
                  {item.description}
                </p>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
