import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Archive,
  Download,
  Eye,
  FileText,
  History,
  Pencil,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { api, apiBlob, apiUpload, getErrorMessage, saveBlob } from '../../lib/api';
import { formatDateTime, formatFileSize } from '../../lib/format';
import { notifyNotificationsChanged } from '../../lib/notifications';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  type DocumentCategory,
  type DocumentDetail,
  type DocumentVersion,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';
import { Spinner } from '../ui/Spinner';
import { DocumentCategoryBadge } from '../statusBadges';
import { DocumentPreviewModal } from './DocumentPreviewModal';

interface DocumentDetailsModalProps {
  open: boolean;
  documentId: string | null;
  canManage: boolean;
  onClose: () => void;
  onChanged?: () => void;
}

interface PreviewTarget {
  documentId: string;
  versionId?: string;
  filename: string;
  mimeType: string;
}

export function DocumentDetailsModal({
  open,
  documentId,
  canManage,
  onClose,
  onChanged,
}: DocumentDetailsModalProps) {
  const [document, setDocument] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editCategory, setEditCategory] = useState<DocumentCategory>('OTHER');
  const [versionFile, setVersionFile] = useState<File | null>(null);
  const [versionDescription, setVersionDescription] = useState('');
  const [versionFileKey, setVersionFileKey] = useState(0);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  const loadDocument = useCallback(async () => {
    if (!documentId) return;
    setLoading(true);
    setError(null);
    try {
      const result = await api<{ document: DocumentDetail }>(`/api/documents/${documentId}`);
      setDocument(result.document);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [documentId]);

  useEffect(() => {
    if (!open || !documentId) return;
    setNotice(null);
    setActionError(null);
    setEditing(false);
    setVersionFile(null);
    setVersionDescription('');
    setVersionFileKey((key) => key + 1);
    setPreview(null);
    void loadDocument();
  }, [open, documentId, loadDocument]);

  const applyDocument = (updated: DocumentDetail) => {
    setDocument(updated);
    onChanged?.();
  };

  const handleDownload = async (versionId: string | undefined, filename: string) => {
    if (!document) return;
    setActionError(null);
    try {
      const query = versionId ? `?versionId=${encodeURIComponent(versionId)}` : '';
      const { blob, filename: serverName } = await apiBlob(`/api/documents/${document.id}/download${query}`);
      saveBlob(blob, serverName ?? filename);
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleEdit = async () => {
    if (!document) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    try {
      const result = await api<{ document: DocumentDetail }>(`/api/documents/${document.id}`, {
        method: 'PATCH',
        body: { name: editName.trim(), description: editDescription.trim(), category: editCategory },
      });
      applyDocument(result.document);
      setEditing(false);
      setNotice('Document details were updated.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!document) return;
    setBusy(true);
    setActionError(null);
    setNotice(null);
    const action = document.archivedAt ? 'restore' : 'archive';
    try {
      const result = await api<{ document: DocumentDetail }>(`/api/documents/${document.id}/${action}`, {
        method: 'PATCH',
      });
      applyDocument(result.document);
      setNotice(action === 'archive' ? 'Document was archived.' : 'Document was restored.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleVersionUpload = async () => {
    if (!document) return;
    if (!versionFile) {
      setActionError('Choose a file for the new version.');
      return;
    }
    setBusy(true);
    setActionError(null);
    setNotice(null);
    const formData = new FormData();
    if (versionDescription.trim()) formData.append('description', versionDescription.trim());
    formData.append('file', versionFile);
    try {
      const result = await apiUpload<{ document: DocumentDetail }>(
        `/api/documents/${document.id}/versions`,
        formData,
      );
      applyDocument(result.document);
      setVersionFile(null);
      setVersionDescription('');
      setVersionFileKey((key) => key + 1);
      setNotice(`Version ${result.document.latestVersionNumber} was uploaded.`);
      notifyNotificationsChanged();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const startEditing = () => {
    if (!document) return;
    setEditName(document.name);
    setEditDescription(document.description ?? '');
    setEditCategory(document.category);
    setEditing(true);
    setActionError(null);
    setNotice(null);
  };

  return (
    <>
      <Modal
        open={open}
        onClose={onClose}
        title={document?.name ?? 'Document'}
        description={document ? `Uploaded ${formatDateTime(document.createdAt)}` : undefined}
        maxWidth="max-w-3xl"
      >
        {loading && !document ? (
          <div className="flex items-center justify-center gap-2.5 py-10 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading document…
          </div>
        ) : error ? (
          <Alert tone="error">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <span>{error}</span>
              <Button size="sm" variant="secondary" onClick={() => void loadDocument()}>
                Try again
              </Button>
            </div>
          </Alert>
        ) : document ? (
          <div className="space-y-5">
            {actionError && <Alert tone="error">{actionError}</Alert>}
            {notice && <Alert tone="success">{notice}</Alert>}

            <div className="flex flex-wrap items-center gap-1.5">
              <DocumentCategoryBadge category={document.category} />
              {document.archivedAt && <Badge tone="neutral">Archived</Badge>}
              <Badge tone="brand">v{document.latestVersionNumber}</Badge>
              <span className="text-[13px] text-muted">
                {document.fileExtension.toUpperCase()} · {formatFileSize(document.fileSize)}
              </span>
            </div>

            {document.description && (
              <p className="whitespace-pre-line text-sm text-ink-soft">{document.description}</p>
            )}

            <div className="grid gap-4 rounded-md border border-line bg-surface-muted/40 p-4 sm:grid-cols-2">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Client</p>
                <p className="mt-1 text-sm">
                  {document.client ? (
                    <Link to={`/clients/${document.client.id}`} className="text-brand hover:underline">
                      {document.client.companyName}
                    </Link>
                  ) : (
                    <span className="text-muted">Not linked</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Enquiry</p>
                <p className="mt-1 text-sm">
                  {document.enquiry ? (
                    <Link to={`/enquiries/${document.enquiry.id}`} className="text-brand hover:underline">
                      {document.enquiry.title}
                    </Link>
                  ) : (
                    <span className="text-muted">Not linked</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Project</p>
                <p className="mt-1 text-sm">
                  {document.project ? (
                    <Link to={`/projects/${document.project.id}`} className="font-medium text-brand hover:underline">
                      {document.project.title}
                    </Link>
                  ) : (
                    <span className="text-muted">Not linked</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Task</p>
                <p className="mt-1 text-sm">
                  {document.task ? (
                    <span>{document.task.title}</span>
                  ) : (
                    <span className="text-muted">Not linked</span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Uploaded by</p>
                <p className="mt-1 text-sm">{document.uploadedBy.name}</p>
              </div>
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">Last updated</p>
                <p className="mt-1 text-sm">{formatDateTime(document.updatedAt)}</p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={() => void handleDownload(undefined, document.latestVersion?.originalFilename ?? document.name)}
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Download
              </Button>
              {document.previewable && document.latestVersion && (
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() =>
                    setPreview({
                      documentId: document.id,
                      filename: document.latestVersion!.originalFilename,
                      mimeType: document.latestVersion!.mimeType,
                    })
                  }
                >
                  <Eye className="h-4 w-4" aria-hidden="true" />
                  Preview
                </Button>
              )}
              {canManage && !document.archivedAt && !editing && (
                <Button size="sm" variant="secondary" onClick={startEditing}>
                  <Pencil className="h-4 w-4" aria-hidden="true" />
                  Edit details
                </Button>
              )}
              {canManage && (
                <Button
                  size="sm"
                  variant="secondary"
                  loading={busy}
                  onClick={() => void handleArchiveToggle()}
                >
                  {document.archivedAt ? (
                    <>
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      Restore
                    </>
                  ) : (
                    <>
                      <Archive className="h-4 w-4" aria-hidden="true" />
                      Archive
                    </>
                  )}
                </Button>
              )}
            </div>

            {editing && (
              <div className="space-y-3 rounded-md border border-line p-4">
                <h3 className="text-sm font-semibold text-ink-soft">Edit document details</h3>
                <Input label="Document name" value={editName} onChange={(event) => setEditName(event.target.value)} />
                <div>
                  <label htmlFor="edit-doc-category" className="mb-1.5 block text-sm font-medium text-ink-soft">
                    Category
                  </label>
                  <Select
                    id="edit-doc-category"
                    value={editCategory}
                    onChange={(event) => setEditCategory(event.target.value as DocumentCategory)}
                  >
                    {DOCUMENT_CATEGORIES.map((value) => (
                      <option key={value} value={value}>
                        {DOCUMENT_CATEGORY_LABELS[value]}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label htmlFor="edit-doc-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
                    Description
                  </label>
                  <textarea
                    id="edit-doc-description"
                    value={editDescription}
                    onChange={(event) => setEditDescription(event.target.value)}
                    rows={3}
                    className="input-base"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditing(false)}>
                    Cancel
                  </Button>
                  <Button size="sm" loading={busy} onClick={() => void handleEdit()}>
                    Save changes
                  </Button>
                </div>
              </div>
            )}

            {!document.archivedAt && (
              <div className="space-y-3 rounded-md border border-line p-4">
                <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                  <Upload className="h-4 w-4" aria-hidden="true" />
                  Upload a new version
                </h3>
                <input
                  key={versionFileKey}
                  type="file"
                  aria-label="New version file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
                  onChange={(event) => setVersionFile(event.target.files?.[0] ?? null)}
                  className="block w-full cursor-pointer rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:rounded file:border-0 file:bg-brand-soft file:px-2.5 file:py-1.5 file:text-sm file:font-medium file:text-brand-dark"
                />
                <Input
                  label="Version note (optional)"
                  value={versionDescription}
                  onChange={(event) => setVersionDescription(event.target.value)}
                  placeholder="What changed in this version?"
                  maxLength={2000}
                />
                <div className="flex justify-end">
                  <Button size="sm" loading={busy} onClick={() => void handleVersionUpload()}>
                    Upload version {document.latestVersionNumber + 1}
                  </Button>
                </div>
              </div>
            )}

            <div>
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
                <History className="h-4 w-4" aria-hidden="true" />
                Version history
              </h3>
              <ul className="mt-2 divide-y divide-line rounded-md border border-line">
                {(document.versions ?? []).map((version: DocumentVersion) => {
                  const isLatest = version.versionNumber === document.latestVersionNumber;
                  return (
                    <li key={version.id} className="flex flex-col gap-2 px-3.5 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <FileText className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden="true" />
                          <span className="text-sm font-medium text-ink">v{version.versionNumber}</span>
                          {isLatest && <Badge tone="success">Latest</Badge>}
                          <span className="truncate text-sm text-ink-soft">{version.originalFilename}</span>
                        </div>
                        <p className="mt-0.5 text-[13px] text-muted">
                          {formatFileSize(version.fileSize)} · {version.uploadedBy.name} ·{' '}
                          {formatDateTime(version.createdAt)}
                          {version.description ? ` · ${version.description}` : ''}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {['pdf', 'png', 'jpg', 'jpeg', 'webp', 'txt', 'csv'].includes(version.fileExtension) && (
                          <Button
                            size="sm"
                            variant="secondary"
                            aria-label={`Preview version ${version.versionNumber}`}
                            onClick={() =>
                              setPreview({
                                documentId: document.id,
                                versionId: version.id,
                                filename: version.originalFilename,
                                mimeType: version.mimeType,
                              })
                            }
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                          </Button>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => void handleDownload(version.id, version.originalFilename)}
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Download
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="flex justify-end border-t border-line pt-4">
              <Button variant="secondary" onClick={onClose}>
                Close
              </Button>
            </div>
          </div>
        ) : null}
      </Modal>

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
    </>
  );
}
