import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, Eye, FileText, Plus } from 'lucide-react';
import { useAuth } from '../../auth/AuthContext';
import { apiBlob, apiPage, getErrorMessage, saveBlob } from '../../lib/api';
import { formatDate, formatFileSize } from '../../lib/format';
import type { DocumentItem } from '../../types';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Spinner } from '../ui/Spinner';
import { DocumentCategoryBadge } from '../statusBadges';
import { DocumentDetailsModal } from './DocumentDetailsModal';
import { DocumentPreviewModal } from './DocumentPreviewModal';
import { DocumentUploadModal } from './DocumentUploadModal';

interface DocumentSectionProps {
  clientId?: string;
  enquiryId?: string;
  projectId?: string;
  taskId?: string;
  title?: string;
  description?: string;
}

export function DocumentSection({
  clientId,
  enquiryId,
  projectId,
  taskId,
  title = 'Documents',
  description = 'Files linked to this record.',
}: DocumentSectionProps) {
  const { can } = useAuth();
  const canUpload = can('documents:upload');
  const canManage = can('documents:manage');
  const canRead = can('documents:read');

  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<{
    documentId: string;
    versionId?: string;
    filename: string;
    mimeType: string;
  } | null>(null);

  const associationParams = () => {
    const params = new URLSearchParams();
    if (clientId) params.set('clientId', clientId);
    if (enquiryId) params.set('enquiryId', enquiryId);
    if (projectId) params.set('projectId', projectId);
    if (taskId) params.set('taskId', taskId);
    return params;
  };

  const loadDocuments = useCallback(async () => {
    if (!canRead) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    const params = associationParams();
    params.set('page', '1');
    params.set('pageSize', '5');
    params.set('sortBy', 'createdAt');
    params.set('sortOrder', 'desc');
    try {
      const result = await apiPage<DocumentItem>(`/api/documents?${params.toString()}`);
      setDocuments(result.items);
      setTotal(result.meta.total);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
    // Association props are primitive values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canRead, clientId, enquiryId, projectId, taskId]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments, reloadKey]);

  const handleDownload = async (doc: DocumentItem) => {
    setActionError(null);
    try {
      const { blob, filename } = await apiBlob(`/api/documents/${doc.id}/download`);
      saveBlob(blob, filename ?? doc.latestVersion?.originalFilename ?? doc.name);
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  if (!canRead) return null;

  const viewAllParams = associationParams().toString();
  const preset = { clientId, enquiryId, projectId, taskId };

  return (
    <section className="rounded-lg border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4 sm:px-6">
        <div>
          <h2 className="flex items-center gap-2 font-display text-lg">
            <FileText className="h-4 w-4 text-ink-soft" aria-hidden="true" />
            {title}
            {total > 0 && <span className="font-sans text-[13px] font-normal text-muted">({total})</span>}
          </h2>
          <p className="mt-0.5 text-[13px] text-muted">{description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {total > 0 && (
            <Link
              to={`/documents?${viewAllParams}`}
              className="text-sm font-medium text-brand hover:text-brand-dark"
            >
              View all
            </Link>
          )}
          {canUpload && (
            <Button size="sm" onClick={() => setUploadOpen(true)}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Upload
            </Button>
          )}
        </div>
      </div>

      {actionError && (
        <div className="px-5 pt-4 sm:px-6">
          <Alert tone="error">{actionError}</Alert>
        </div>
      )}

      {loading && documents.length === 0 ? (
        <div className="flex items-center justify-center gap-2.5 px-6 py-10 text-sm text-muted" role="status">
          <Spinner className="h-4 w-4 text-brand" />
          Loading documents…
        </div>
      ) : error ? (
        <div className="px-5 py-6 sm:px-6">
          <Alert tone="error">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => setReloadKey((key) => key + 1)}>
                Try again
              </Button>
            </div>
          </Alert>
        </div>
      ) : documents.length === 0 ? (
        <p className="px-5 py-8 text-sm text-muted sm:px-6">
          No documents linked yet.{canUpload ? ' Upload the first file for this record.' : ''}
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {documents.map((doc) => (
            <li
              key={doc.id}
              className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-6"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSelectedId(doc.id)}
                    className="truncate text-left text-sm font-medium text-ink hover:text-brand hover:underline"
                  >
                    {doc.name}
                  </button>
                  <DocumentCategoryBadge category={doc.category} />
                  {doc.archivedAt && <Badge tone="neutral">Archived</Badge>}
                  <Badge tone="brand">v{doc.latestVersionNumber}</Badge>
                </div>
                <p className="mt-1 text-[13px] text-muted">
                  {doc.fileExtension.toUpperCase()} · {formatFileSize(doc.fileSize)} · {doc.uploadedBy.name} ·{' '}
                  {formatDate(doc.createdAt)}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {doc.previewable && doc.latestVersion && (
                  <Button
                    size="sm"
                    variant="secondary"
                    aria-label={`Preview ${doc.name}`}
                    onClick={() =>
                      setPreview({
                        documentId: doc.id,
                        filename: doc.latestVersion!.originalFilename,
                        mimeType: doc.latestVersion!.mimeType,
                      })
                    }
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Download ${doc.name}`}
                  onClick={() => void handleDownload(doc)}
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setSelectedId(doc.id)}>
                  View
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <DocumentUploadModal
        open={uploadOpen}
        preset={preset}
        onClose={() => setUploadOpen(false)}
        onUploaded={() => {
          setUploadOpen(false);
          setReloadKey((key) => key + 1);
        }}
      />

      <DocumentDetailsModal
        open={selectedId !== null}
        documentId={selectedId}
        canManage={canManage}
        onClose={() => setSelectedId(null)}
        onChanged={() => setReloadKey((key) => key + 1)}
      />

      {preview && (
        <DocumentPreviewModal
          open
          documentId={preview.documentId}
          versionId={preview.versionId}
          filename={preview.filename}
          mimeType={preview.mimeType}
          onClose={() => setPreview(null)}
        />
      )}
    </section>
  );
}
