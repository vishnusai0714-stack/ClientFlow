import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Archive,
  Download,
  Eye,
  FileText,
  Plus,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import { useAuth } from '../auth/AuthContext';
import { api, apiBlob, apiPage, getErrorMessage, saveBlob } from '../lib/api';
import { formatDate, formatFileSize } from '../lib/format';
import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  type AssignableUser,
  type Client,
  type DocumentCategory,
  type DocumentItem,
  type Project,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { EmptyState } from '../components/ui/EmptyState';
import { Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';
import { DocumentCategoryBadge } from '../components/statusBadges';
import { DocumentDetailsModal } from '../components/documents/DocumentDetailsModal';
import { DocumentPreviewModal } from '../components/documents/DocumentPreviewModal';
import { DocumentUploadModal } from '../components/documents/DocumentUploadModal';

const PAGE_SIZE = 10;
type ArchivedFilter = 'active' | 'archived' | 'all';

export function DocumentsPage() {
  const { can } = useAuth();
  const canUpload = can('documents:upload');
  const canManage = can('documents:manage');
  const canAssign = can('team:assign');
  const [searchParams, setSearchParams] = useSearchParams();
  const documentParam = searchParams.get('document');

  const [items, setItems] = useState<DocumentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [page, setPage] = useState(1);
  const [searchInput, setSearchInput] = useState(() => searchParams.get('search') ?? '');
  const [search, setSearch] = useState(() => searchParams.get('search') ?? '');
  const [category, setCategory] = useState<'' | DocumentCategory>(() => {
    const value = searchParams.get('category');
    return value && (DOCUMENT_CATEGORIES as string[]).includes(value)
      ? (value as DocumentCategory)
      : '';
  });
  const [clientFilter, setClientFilter] = useState(() => searchParams.get('clientId') ?? '');
  const [projectFilter, setProjectFilter] = useState(() => searchParams.get('projectId') ?? '');
  const [taskFilter, setTaskFilter] = useState(() => searchParams.get('taskId') ?? '');
  const [uploaderFilter, setUploaderFilter] = useState('');
  const [archivedFilter, setArchivedFilter] = useState<ArchivedFilter>('active');
  const [sort, setSort] = useState('createdAt:desc');

  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [users, setUsers] = useState<AssignableUser[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [preview, setPreview] = useState<{
    documentId: string;
    versionId?: string;
    filename: string;
    mimeType: string;
  } | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setSearch(searchInput.trim());
      setPage(1);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    api<Client[]>('/api/clients?pageSize=100&sortBy=name&sortOrder=asc')
      .then(setClients)
      .catch(() => {
        // The client filter is optional.
      });
    api<Project[]>('/api/projects?pageSize=100&sortBy=title&sortOrder=asc&includeArchived=true')
      .then(setProjects)
      .catch(() => {
        // The project filter is optional.
      });
  }, []);

  useEffect(() => {
    if (!canAssign) return;
    api<{ users: AssignableUser[] }>('/api/users/assignable')
      .then((result) => setUsers(result.users))
      .catch(() => {
        // The uploader filter is optional.
      });
  }, [canAssign]);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    params.set('page', String(page));
    params.set('pageSize', String(PAGE_SIZE));
    const [sortBy, sortOrder] = sort.split(':') as [string, 'asc' | 'desc'];
    params.set('sortBy', sortBy);
    params.set('sortOrder', sortOrder);
    if (search) params.set('search', search);
    if (category) params.set('category', category);
    if (clientFilter) params.set('clientId', clientFilter);
    if (projectFilter) params.set('projectId', projectFilter);
    if (taskFilter) params.set('taskId', taskFilter);
    if (uploaderFilter) params.set('uploadedById', uploaderFilter);
    if (archivedFilter === 'archived') params.set('archived', 'true');
    if (archivedFilter === 'all') params.set('includeArchived', 'true');

    try {
      const result = await apiPage<DocumentItem>(`/api/documents?${params.toString()}`);
      setItems(result.items);
      setTotal(result.meta.total);
      setTotalPages(result.meta.totalPages);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [
    page,
    sort,
    search,
    category,
    clientFilter,
    projectFilter,
    taskFilter,
    uploaderFilter,
    archivedFilter,
    reloadKey,
  ]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const openDetails = (id: string) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.set('document', id);
        return next;
      },
      { replace: true },
    );
  };

  const closeDetails = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('document');
        return next;
      },
      { replace: true },
    );
  };

  const handleDownload = async (doc: DocumentItem) => {
    setActionError(null);
    try {
      const { blob, filename } = await apiBlob(`/api/documents/${doc.id}/download`);
      saveBlob(blob, filename ?? doc.latestVersion?.originalFilename ?? doc.name);
    } catch (err) {
      setActionError(getErrorMessage(err));
    }
  };

  const handleArchiveToggle = async (doc: DocumentItem) => {
    setBusyId(doc.id);
    setActionError(null);
    setNotice(null);
    const action = doc.archivedAt ? 'restore' : 'archive';
    try {
      await api(`/api/documents/${doc.id}/${action}`, { method: 'PATCH' });
      setNotice(action === 'archive' ? `"${doc.name}" was archived.` : `"${doc.name}" was restored.`);
      setReloadKey((key) => key + 1);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  const visibleClients = clients;
  const visibleProjects = projects;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Documents</p>
          <h1 className="mt-1 font-display text-3xl">Document library</h1>
          <p className="mt-2 max-w-2xl text-[15px] text-muted">
            Upload, organise and share business files linked to clients, enquiries, projects and tasks.
          </p>
        </div>
        {canUpload && (
          <Button onClick={() => setUploadOpen(true)}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload document
          </Button>
        )}
      </div>

      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5" aria-label="Document filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative sm:col-span-2">
            <label htmlFor="document-search" className="mb-1.5 block text-sm font-medium text-ink-soft">
              Search
            </label>
            <Search
              className="pointer-events-none absolute left-3 top-[2.35rem] h-4 w-4 text-muted"
              aria-hidden="true"
            />
            <input
              id="document-search"
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Search names, filenames, clients, projects…"
              className="input-base pl-9"
            />
          </div>
          <Select
            label="Category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value as '' | DocumentCategory);
              setPage(1);
            }}
          >
            <option value="">All categories</option>
            {DOCUMENT_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {DOCUMENT_CATEGORY_LABELS[value]}
              </option>
            ))}
          </Select>
          <Select
            label="Status"
            value={archivedFilter}
            onChange={(event) => {
              setArchivedFilter(event.target.value as ArchivedFilter);
              setPage(1);
            }}
          >
            <option value="active">Active documents</option>
            <option value="archived">Archived only</option>
            <option value="all">Active and archived</option>
          </Select>
          <Select
            label="Client"
            value={clientFilter}
            onChange={(event) => {
              setClientFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All clients</option>
            {visibleClients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.companyName}
              </option>
            ))}
          </Select>
          <Select
            label="Project"
            value={projectFilter}
            onChange={(event) => {
              setProjectFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">All projects</option>
            {visibleProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.projectCode} · {project.title}
              </option>
            ))}
          </Select>
          <Select
            label="Uploaded by"
            value={uploaderFilter}
            onChange={(event) => {
              setUploaderFilter(event.target.value);
              setPage(1);
            }}
          >
            <option value="">Anyone</option>
            <option value="me">Me</option>
            {users.map((user) => (
              <option key={user.id} value={user.id}>
                {user.name}
              </option>
            ))}
          </Select>
          <Select
            label="Sort by"
            value={sort}
            onChange={(event) => {
              setSort(event.target.value);
              setPage(1);
            }}
          >
            <option value="createdAt:desc">Newest first</option>
            <option value="createdAt:asc">Oldest first</option>
            <option value="name:asc">Name A–Z</option>
            <option value="name:desc">Name Z–A</option>
            <option value="category:asc">Category A–Z</option>
            <option value="updatedAt:desc">Recently updated</option>
          </Select>
        </div>
        {taskFilter && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[13px] text-muted">
            <Badge tone="brand">Filtered by task</Badge>
            <button
              type="button"
              onClick={() => {
                setTaskFilter('');
                setPage(1);
                setSearchParams(
                  (prev) => {
                    const next = new URLSearchParams(prev);
                    next.delete('taskId');
                    return next;
                  },
                  { replace: true },
                );
              }}
              className="font-medium text-brand hover:underline"
            >
              Clear task filter
            </button>
          </div>
        )}
        {(clientFilter || projectFilter) && (
          <p className="mt-3 text-[13px] text-muted">
            Showing documents linked to the selected{' '}
            {[clientFilter && 'client', projectFilter && 'project'].filter(Boolean).join(' and ')}.{' '}
            <Link to="/documents" className="font-medium text-brand hover:underline">
              Show all documents
            </Link>
          </p>
        )}
      </section>

      {error && (
        <Alert tone="error">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>{error}</span>
            <Button size="sm" variant="secondary" onClick={() => void loadDocuments()}>
              Try again
            </Button>
          </div>
        </Alert>
      )}
      {actionError && <Alert tone="error">{actionError}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Documents">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2.5 px-6 py-16 text-sm text-muted" role="status">
            <Spinner className="h-4 w-4 text-brand" />
            Loading documents…
          </div>
        ) : items.length === 0 ? (
          <EmptyState
            icon={<FileText className="h-5 w-5" aria-hidden="true" />}
            title="No documents found"
            description={
              canUpload
                ? 'Upload a document or change the filters to see more files.'
                : 'Documents linked to your clients and projects will show here.'
            }
            action={
              canUpload ? (
                <Button size="sm" onClick={() => setUploadOpen(true)}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  Upload document
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="divide-y divide-line">
            {items.map((doc) => (
              <li
                key={doc.id}
                className="flex flex-col gap-3 px-4 py-4 sm:px-5 lg:flex-row lg:items-center lg:justify-between lg:gap-4"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <FileText className="h-4 w-4 shrink-0 text-ink-soft" aria-hidden="true" />
                    <button
                      type="button"
                      onClick={() => openDetails(doc.id)}
                      className="truncate text-left text-sm font-medium text-ink hover:text-brand hover:underline"
                    >
                      {doc.name}
                    </button>
                    <DocumentCategoryBadge category={doc.category} />
                    {doc.archivedAt && <Badge tone="neutral">Archived</Badge>}
                    <Badge tone="brand">v{doc.latestVersionNumber}</Badge>
                    {doc.previewable && <Badge tone="success">Preview</Badge>}
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                    <span>
                      {doc.fileExtension.toUpperCase()} · {formatFileSize(doc.fileSize)}
                    </span>
                    <span>
                      Uploaded by {doc.uploadedBy.name} · {formatDate(doc.createdAt)}
                    </span>
                  </p>
                  <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                    {doc.client && (
                      <Link to={`/clients/${doc.client.id}`} className="hover:text-brand hover:underline">
                        {doc.client.companyName}
                      </Link>
                    )}
                    {doc.enquiry && (
                      <Link to={`/enquiries/${doc.enquiry.id}`} className="hover:text-brand hover:underline">
                        {doc.enquiry.title}
                      </Link>
                    )}
                    {doc.project && (
                      <Link to={`/projects/${doc.project.id}`} className="hover:text-brand hover:underline">
                        {doc.project.projectCode} · {doc.project.title}
                      </Link>
                    )}
                    {doc.task && <span>Task: {doc.task.title}</span>}
                    {!doc.client && !doc.enquiry && !doc.project && !doc.task && (
                      <span>No linked record</span>
                    )}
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
                      Preview
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => void handleDownload(doc)}
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => openDetails(doc.id)}>
                    Details
                  </Button>
                  {canManage && (
                    <Button
                      size="sm"
                      variant="ghost"
                      loading={busyId === doc.id}
                      onClick={() => void handleArchiveToggle(doc)}
                    >
                      {doc.archivedAt ? (
                        <>
                          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                          Restore
                        </>
                      ) : (
                        <>
                          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                          Archive
                        </>
                      )}
                    </Button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {total > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 sm:flex-row">
          <p className="text-[13px] text-muted">
            Page {page} of {totalPages} · {total} document{total === 1 ? '' : 's'}
          </p>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="secondary"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Next
            </Button>
          </div>
        </div>
      )}

      <DocumentUploadModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        onUploaded={(document) => {
          setUploadOpen(false);
          setNotice(`"${document.name}" was uploaded.`);
          setPage(1);
          setReloadKey((key) => key + 1);
        }}
      />

      <DocumentDetailsModal
        open={documentParam !== null}
        documentId={documentParam}
        canManage={canManage}
        onClose={closeDetails}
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
    </div>
  );
}
