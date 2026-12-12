import React from 'react';
import { FileText, Globe, FileSpreadsheet, Sparkles } from 'lucide-react';
import { ChatInput } from './ChatInput';
import { AstrixOrb } from '../ui/AstrixOrb';

const SUGGESTIONS = [
  {
    id: 'analyze',
    title: 'Analyze Documents',
    description: 'Understand PDFs, spreadsheets, and reports.',
    icon: FileText,
    prompt: 'Summarize the key findings and important details from my uploaded documents.'
  },
  {
    id: 'research',
    title: 'Research Anything',
    description: 'Explore topics and discover useful information.',
    icon: Globe,
    prompt: 'Research and compare the latest developments on this topic with reliable sources.'
  },
  {
    id: 'create',
    title: 'Create Something',
    description: 'Generate notes, reports, and structured content.',
    icon: FileSpreadsheet,
    prompt: 'Create a structured report with key insights and export it as a PDF deliverable.'
  },
  {
    id: 'ask',
    title: 'Ask Anything',
    description: 'Get answers, explanations, and ideas.',
    icon: Sparkles,
    prompt: 'Explain how Retrieval-Augmented Generation works with a clear example.'
  }
];

export function WelcomeScreen({
  userName = '',
  orbState = 'idle',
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
  const firstName = (userName || '').trim().split(/\s+/)[0];
  const welcomeLine = firstName ? `Welcome back, ${firstName}.` : 'Welcome back.';

  return (
    <div className="relative flex-1 flex flex-col items-center px-4 sm:px-6 py-6 overflow-y-auto overscroll-contain">
      {/* Subtle Centered Aurora Ambient Light */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div
          className="hidden dark:block absolute top-[10%] left-1/2 -translate-x-1/2 w-[560px] h-[340px] rounded-full blur-3xl aurora-ambient"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(67,133,255,0.16) 0%, rgba(137,87,255,0.12) 45%, rgba(38,217,232,0.06) 72%, transparent 100%)'
          }}
        />
      </div>

      <div className="relative z-10 w-full max-w-[820px] mx-auto my-auto flex flex-col items-center text-center animate-message-in">
        {/* Animated Astrix AI Orb */}
        <div className="mb-5">
          <AstrixOrb size="lg" state={orbState} />
        </div>

        {/* Personalized User Greeting */}
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight bg-gradient-to-r from-[#4385FF] via-[#6CA8FF] to-[#26D9E8] bg-clip-text text-transparent">
          {welcomeLine}
        </h1>

        {/* Brand Statement */}
        <p className="mt-1 text-lg sm:text-2xl font-semibold tracking-tight text-[#0F172A] dark:text-[#F5F7FF]">
          Think Beyond.
        </p>

        <p className="mt-1.5 text-sm sm:text-base font-medium text-[#0F172A]/90 dark:text-[#F5F7FF]/90">
          I&apos;m Astrix, your intelligent AI assistant.
        </p>
        <p className="mt-1.5 text-xs sm:text-sm text-[#64748B] dark:text-[#9BA8C7] max-w-lg leading-relaxed">
          Ask questions, analyze documents, explore ideas, and turn complex tasks into meaningful results.
        </p>

        {/* Centered Floating Composer */}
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

        {/* Four Interactive Suggestion Cards */}
        <div className="w-full mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
          {SUGGESTIONS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSuggestionClick(item)}
                className="p-4 rounded-2xl border border-slate-200 dark:border-[rgba(148,163,184,0.14)] bg-[#FFFFFF] dark:bg-[#11182A]/90 hover:bg-slate-50 dark:hover:bg-[#151D31] hover:border-[#4385FF]/50 dark:hover:border-[#4385FF]/45 hover:shadow-[0_0_24px_rgba(67,133,255,0.10)] transition-all duration-200 group cursor-pointer"
              >
                <div className="flex items-center gap-2.5 mb-1.5">
                  <div className="w-8 h-8 rounded-xl bg-[#4385FF]/10 dark:bg-[#4385FF]/15 text-[#4385FF] dark:text-[#26D9E8] flex items-center justify-center shrink-0 group-hover:bg-gradient-to-br group-hover:from-[#4385FF] group-hover:to-[#8957FF] group-hover:text-white transition-all">
                    <Icon className="w-4 h-4" />
                  </div>
                  <span className="text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F5F7FF]">
                    {item.title}
                  </span>
                </div>
                <p className="text-xs text-[#64748B] dark:text-[#9BA8C7] leading-relaxed">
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
