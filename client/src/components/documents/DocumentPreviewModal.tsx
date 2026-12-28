import { useEffect, useState } from 'react';
import { apiBlob, getErrorMessage } from '../../lib/api';
import { Alert } from '../ui/Alert';
import { Modal } from '../ui/Modal';
import { Spinner } from '../ui/Spinner';

interface DocumentPreviewModalProps {
  open: boolean;
  documentId: string;
  versionId?: string;
  filename: string;
  mimeType: string;
  onClose: () => void;
}

export function DocumentPreviewModal({
  open,
  documentId,
  versionId,
  filename,
  mimeType,
  onClose,
}: DocumentPreviewModalProps) {
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isText = mimeType.startsWith('text/');
  const isImage = mimeType.startsWith('image/');
  const isPdf = mimeType === 'application/pdf';

  useEffect(() => {
    if (!open) return;
    let active = true;
    let objectUrl: string | null = null;
    setLoading(true);
    setError(null);
    setUrl(null);
    setText(null);

    const query = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
    apiBlob(`/api/documents/${documentId}/preview${query}`)
      .then(async ({ blob }) => {
        if (!active) return;
        if (isText) {
          setText(await blob.text());
        } else {
          objectUrl = URL.createObjectURL(blob);
          setUrl(objectUrl);
        }
      })
      .catch((err) => {
        if (active) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [open, documentId, versionId, isText]);

  return (
    <Modal open={open} onClose={onClose} title={`Preview · ${filename}`} maxWidth="max-w-5xl">
      {loading ? (
        <div className="flex items-center justify-center gap-2.5 py-12 text-sm text-muted" role="status">
          <Spinner className="h-4 w-4 text-brand" />
          Loading preview…
        </div>
      ) : error ? (
        <Alert tone="error">{error}</Alert>
      ) : isText && text !== null ? (
        <pre className="max-h-[70dvh] overflow-auto whitespace-pre-wrap rounded-md border border-line bg-surface-muted/40 p-4 text-[13px] text-ink">
          {text}
        </pre>
      ) : isImage && url ? (
        <div className="flex max-h-[70dvh] items-center justify-center overflow-auto rounded-md border border-line bg-surface-muted/30 p-2">
          <img src={url} alt={filename} className="max-h-[68dvh] max-w-full object-contain" />
        </div>
      ) : isPdf && url ? (
        <iframe src={url} title={filename} className="h-[70dvh] w-full rounded-md border border-line" />
      ) : (
        <p className="text-sm text-muted">This file cannot be previewed. Download it instead.</p>
      )}
    </Modal>
  );
}
