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
        <div className="px-4 py-2.5 rounded-3xl rounded-br-md bg-[#F4F4F5] dark:bg-zinc-800 text-[#202123] dark:text-zinc-100 text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap break-words">
          {msg.text}
        </div>
      </div>
    </div>
  );
}
