import { useEffect, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Loader2, Paperclip, X } from 'lucide-react';
import {
  downloadProtectedFile,
  fetchProtectedImageBlobUrl,
  type UploadedAttachment,
} from '../lib/api';

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ProtectedImageThumb({
  url,
  name,
  compact,
}: {
  url: string;
  name: string;
  compact: boolean;
}) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    fetchProtectedImageBlobUrl(url)
      .then((blobUrl) => {
        createdUrl = blobUrl;
        if (active) {
          setObjectUrl(blobUrl);
        } else {
          URL.revokeObjectURL(blobUrl);
        }
      })
      .catch(() => {
        if (active) setObjectUrl(null);
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [url]);

  if (!objectUrl) {
    return (
      <span
        className={`${
          compact ? 'w-6 h-6' : 'w-8 h-8'
        } rounded bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0 text-indigo-300`}
      >
        <ImageIcon className="w-3.5 h-3.5" />
      </span>
    );
  }

  return (
    <img
      src={objectUrl}
      alt={name}
      className={`${compact ? 'w-6 h-6' : 'w-8 h-8'} rounded object-cover border border-white/10 shrink-0`}
    />
  );
}

export function AttachmentList({
  attachments,
  compact = false,
}: {
  attachments?: UploadedAttachment[];
  compact?: boolean;
}) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  if (!attachments || attachments.length === 0) return null;

  async function handleDownload(att: UploadedAttachment) {
    setDownloadingId(att.fileId);
    setDownloadError(null);
    try {
      await downloadProtectedFile(att.url, att.name);
    } catch (err) {
      setDownloadError(err instanceof Error ? err.message : `Failed to download ${att.name}`);
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="mt-2 space-y-1.5">
      <div className="flex flex-wrap gap-2">
        {attachments.map((att) => {
          const isImage = att.mimeType?.startsWith('image/');
          const busy = downloadingId === att.fileId;
          return (
            <button
              key={att.fileId}
              type="button"
              onClick={() => void handleDownload(att)}
              disabled={busy}
              className={`group flex items-center gap-2 rounded-lg border border-white/[0.1] bg-[#0E1019]/90 hover:border-indigo-400/60 transition text-left cursor-pointer ${
                compact ? 'px-2 py-1 text-[10.5px]' : 'px-2.5 py-1.5 text-[11px]'
              }`}
            >
              {isImage ? (
                <ProtectedImageThumb url={att.url} name={att.name} compact={compact} />
              ) : (
                <span className="h-7 w-7 rounded bg-indigo-500/15 border border-indigo-400/30 flex items-center justify-center shrink-0 text-indigo-300">
                  <FileText className="w-3.5 h-3.5" />
                </span>
              )}
              <div className="min-w-0 max-w-[180px]">
                <div className="truncate font-medium text-slate-200 group-hover:text-white">
                  {att.name}
                </div>
                {att.sizeBytes > 0 && (
                  <div className="text-[9.5px] text-slate-400">{formatBytes(att.sizeBytes)}</div>
                )}
              </div>
              {busy ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-300 shrink-0" />
              ) : (
                <Download className="w-3.5 h-3.5 text-slate-400 group-hover:text-indigo-300 shrink-0" />
              )}
            </button>
          );
        })}
      </div>
      {downloadError && <div className="text-[11px] text-rose-300">{downloadError}</div>}
    </div>
  );
}

export function PendingFilesStrip({
  files,
  onRemove,
}: {
  files: File[];
  onRemove: (idx: number) => void;
}) {
  if (files.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {files.map((file, idx) => (
        <span
          key={`${file.name}-${idx}`}
          className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500/35 bg-indigo-500/15 px-2.5 py-1 text-[11px] text-indigo-200"
        >
          <Paperclip className="w-3 h-3 shrink-0" />
          <span className="max-w-[160px] truncate">{file.name}</span>
          <span className="text-[9.5px] text-indigo-300/80">{formatBytes(file.size)}</span>
          <button
            type="button"
            onClick={() => onRemove(idx)}
            className="text-indigo-300 hover:text-white cursor-pointer"
            aria-label={`Remove ${file.name}`}
          >
            <X className="w-3 h-3" />
          </button>
        </span>
      ))}
    </div>
  );
}
