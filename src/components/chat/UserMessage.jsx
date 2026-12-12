import React from 'react';
import { FileAttachmentChip } from './FileAttachment';

export function UserMessage({ msg }) {
  const attachments = msg.attachments || [];

  return (
    <div className="flex justify-end animate-message-in">
      <div className="max-w-[85%] sm:max-w-[75%] space-y-2">
        {attachments.length > 0 && (
          <div className="flex flex-wrap justify-end gap-1.5">
            {attachments.map((file, idx) => (
              <FileAttachmentChip key={file.id || idx} file={file} compact />
            ))}
          </div>
        )}
        <div className="px-4 py-2.5 rounded-2xl rounded-br-md bg-slate-100 dark:bg-[#151D31] border border-slate-200/80 dark:border-[rgba(148,163,184,0.16)] text-[#0F172A] dark:text-[#F5F7FF] text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap break-words shadow-sm">
          {msg.text}
        </div>
      </div>
    </div>
  );
}
