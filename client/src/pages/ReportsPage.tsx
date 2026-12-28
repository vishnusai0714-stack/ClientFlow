import { useEffect, useMemo, useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { api, apiBlob, getErrorMessage, saveBlob } from '../lib/api';
import { formatDateTime } from '../lib/format';
import {
  CLIENT_STATUS_LABELS,
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  ENQUIRY_STATUS_LABELS,
  FOLLOW_UP_STATUS_LABELS,
  PROJECT_STATUS_LABELS,
  REPORT_TYPE_LABELS,
  REPORT_TYPES,
  TASK_STATUS_LABELS,
  type Client,
  type DocumentCategory,
  type Project,
  type ReportPreview,
  type ReportType,
} from '../types';
import { Alert } from '../components/ui/Alert';
import { Badge } from '../components/ui/Badge';
import { Button } from '../components/ui/Button';
import { Input, Select } from '../components/ui/Input';
import { Spinner } from '../components/ui/Spinner';

const REPORT_DESCRIPTIONS: Record<ReportType, string> = {
  'client-directory': 'Client contact details, industry, status and creation date.',
  'enquiry-summary': 'Every enquiry in the period with source, status, service and estimated budget.',
  'enquiry-conversion': 'Converted and lost enquiries with conversion rate and average days to convert.',
  'project-overview': 'Projects with client, manager, dates, status, budget, cost and task progress.',
  'project-progress': 'Milestone and task completion details for each project.',
  'task-status': 'Tasks with project, assignee, priority, dates, hours and overdue status.',
  'follow-up-summary': 'Follow-ups with linked record, assignee, priority, schedule and overdue state.',
  'team-workload': 'Per-member managed projects, open work and completed work for the period.',
  'document-inventory': 'Document metadata, associations, versions and file sizes.',
  'financial-summary': 'Estimated budgets, actual recorded costs and variance. Budgets are not revenue.',
};

const CLIENT_FILTER_TYPES: ReportType[] = [
  'client-directory',
  'enquiry-summary',
  'enquiry-conversion',
  'project-overview',
  'project-progress',
  'task-status',
  'follow-up-summary',
  'document-inventory',
  'financial-summary',
];
const PROJECT_FILTER_TYPES: ReportType[] = [
  'project-overview',
  'project-progress',
  'task-status',
  'document-inventory',
  'financial-summary',
];
const ARCHIVE_FILTER_TYPES: ReportType[] = [
  'client-directory',
  'project-overview',
  'project-progress',
  'document-inventory',
];

function statusOptions(type: ReportType): Array<[string, string]> {
  switch (type) {
    case 'client-directory':
      return Object.entries(CLIENT_STATUS_LABELS);
    case 'enquiry-summary':
    case 'enquiry-conversion':
      return Object.entries(ENQUIRY_STATUS_LABELS);
    case 'project-overview':
    case 'project-progress':
    case 'financial-summary':
      return Object.entries(PROJECT_STATUS_LABELS);
    case 'task-status':
      return Object.entries(TASK_STATUS_LABELS);
    case 'follow-up-summary':
      return Object.entries(FOLLOW_UP_STATUS_LABELS);
    default:
      return [];
  }
}

export function ReportsPage() {
  const [searchParams] = useSearchParams();
  const typeParam = searchParams.get('type');
  const initialType: ReportType = REPORT_TYPES.includes(typeParam as ReportType)
    ? (typeParam as ReportType)
    : 'client-directory';

  const [type, setType] = useState<ReportType>(initialType);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState<'' | DocumentCategory>('');
  const [clientId, setClientId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [includeArchived, setIncludeArchived] = useState(false);

  const [clients, setClients] = useState<Client[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);

  const [preview, setPreview] = useState<ReportPreview | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [previewLoading, setPreviewLoading] = useState(false);
  const [exporting, setExporting] = useState<'csv' | 'pdf' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const statuses = useMemo(() => statusOptions(type), [type]);
  const supportsClient = CLIENT_FILTER_TYPES.includes(type);
  const supportsProject = PROJECT_FILTER_TYPES.includes(type);
  const supportsArchive = ARCHIVE_FILTER_TYPES.includes(type);
  const isDocumentReport = type === 'document-inventory';

  useEffect(() => {
    api<Client[]>('/api/clients?pageSize=100&sortBy=name&sortOrder=asc&includeArchived=true')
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

  // Any filter change invalidates the preview and the row selection.
  useEffect(() => {
    setPreview(null);
    setSelectedIds(new Set());
    setError(null);
    setNotice(null);
  }, [type, from, to, status, category, clientId, projectId, includeArchived]);

  const changeType = (next: ReportType) => {
    setType(next);
    setFrom('');
    setTo('');
    setStatus('');
    setCategory('');
    setClientId('');
    setProjectId('');
    setIncludeArchived(false);
  };

  const buildParams = (forExport: boolean): URLSearchParams => {
    const params = new URLSearchParams();
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    if (statuses.length > 0 && status) params.set('status', status);
    if (isDocumentReport && category) params.set('category', category);
    if (supportsClient && clientId) params.set('clientId', clientId);
    if (supportsProject && projectId) params.set('projectId', projectId);
    if (supportsArchive && includeArchived) params.set('includeArchived', 'true');
    if (forExport && preview && selectedIds.size < preview.rows.length) {
      params.set('ids', [...selectedIds].join(','));
    }
    return params;
  };

  const loadPreview = async () => {
    if (from && to && from > to) {
      setError('The end date cannot be before the start date.');
      return;
    }
    setPreviewLoading(true);
    setError(null);
    setNotice(null);
    try {
      const result = await api<{ report: ReportPreview }>(
        `/api/reports/${type}/preview?${buildParams(false).toString()}`,
      );
      setPreview(result.report);
      setSelectedIds(new Set(result.report.rows.map((row) => row.id)));
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setPreviewLoading(false);
    }
  };

  const exportReport = async (format: 'csv' | 'pdf') => {
    if (from && to && from > to) {
      setError('The end date cannot be before the start date.');
      return;
    }
    if (preview && selectedIds.size === 0) {
      setError('Select at least one record to export, or change a filter to reload the preview.');
      return;
    }
    setExporting(format);
    setError(null);
    setNotice(null);
    try {
      const params = buildParams(true);
      params.set('format', format);
      const { blob, filename } = await apiBlob(
        `/api/reports/${type}/export?${params.toString()}`,
      );
      saveBlob(blob, filename ?? `${type}-report.${format}`);
      setNotice(`Downloaded the ${REPORT_TYPE_LABELS[type]} report as ${format.toUpperCase()}.`);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setExporting(null);
    }
  };

  const allSelected = preview
    ? preview.rows.length > 0 && preview.rows.every((row) => selectedIds.has(row.id))
    : false;

  const toggleAll = () => {
    if (!preview) return;
    setSelectedIds(allSelected ? new Set() : new Set(preview.rows.map((row) => row.id)));
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectedCount = selectedIds.size;
  const partialSelection = preview ? selectedCount < preview.rows.length : false;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-brand">Reports</p>
          <h1 className="mt-1 font-display text-3xl">Report centre</h1>
          <p className="mt-2 max-w-3xl text-[15px] text-muted">
            Preview real records, select the rows you need, and export them as CSV or a readable PDF.
            Exports use the same access rules as the rest of the application.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => void loadPreview()} loading={previewLoading}>
            <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />
            Preview
          </Button>
          <Button
            variant="secondary"
            onClick={() => void exportReport('csv')}
            loading={exporting === 'csv'}
            disabled={exporting !== null}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Export CSV
          </Button>
          <Button
            onClick={() => void exportReport('pdf')}
            loading={exporting === 'pdf'}
            disabled={exporting !== null}
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            Export PDF
          </Button>
        </div>
      </div>

      <section className="rounded-lg border border-line bg-surface p-4 sm:p-5" aria-label="Report selection and filters">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Select
            label="Report"
            value={type}
            onChange={(event) => changeType(event.target.value as ReportType)}
            className="sm:col-span-2"
          >
            {REPORT_TYPES.map((value) => (
              <option key={value} value={value}>
                {REPORT_TYPE_LABELS[value]}
              </option>
            ))}
          </Select>
          <Input label="From" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} />
          <Input label="To" type="date" value={to} min={from || undefined} onChange={(event) => setTo(event.target.value)} />

          {statuses.length > 0 && (
            <Select label="Status" value={status} onChange={(event) => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {statuses.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          )}

          {isDocumentReport && (
            <Select
              label="Category"
              value={category}
              onChange={(event) => setCategory(event.target.value as '' | DocumentCategory)}
            >
              <option value="">All categories</option>
              {DOCUMENT_CATEGORIES.map((value) => (
                <option key={value} value={value}>
                  {DOCUMENT_CATEGORY_LABELS[value]}
                </option>
              ))}
            </Select>
          )}

          {supportsClient && (
            <Select label="Client" value={clientId} onChange={(event) => setClientId(event.target.value)}>
              <option value="">All clients</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.companyName}
                </option>
              ))}
            </Select>
          )}

          {supportsProject && (
            <Select label="Project" value={projectId} onChange={(event) => setProjectId(event.target.value)}>
              <option value="">All projects</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.projectCode} · {project.title}
                </option>
              ))}
            </Select>
          )}
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] text-muted">{REPORT_DESCRIPTIONS[type]}</p>
          {supportsArchive && (
            <label className="inline-flex shrink-0 items-center gap-2 text-sm text-ink-soft">
              <input
                type="checkbox"
                checked={includeArchived}
                onChange={(event) => setIncludeArchived(event.target.checked)}
                className="h-4 w-4 rounded border-line-strong accent-brand"
              />
              Include archived records
            </label>
          )}
        </div>
      </section>

      {error && <Alert tone="error">{error}</Alert>}
      {notice && <Alert tone="success">{notice}</Alert>}

      {previewLoading ? (
        <div
          className="flex items-center justify-center gap-2.5 rounded-lg border border-line bg-surface px-6 py-16 text-sm text-muted"
          role="status"
        >
          <Spinner className="h-4 w-4 text-brand" />
          Building report preview…
        </div>
      ) : preview ? (
        <div className="space-y-4">
          <section className="rounded-lg border border-line bg-surface p-4 sm:p-5" aria-label="Report summary">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h2 className="font-display text-xl">{preview.title}</h2>
                <p className="mt-1 text-[13px] text-muted">
                  Generated {formatDateTime(preview.generatedAt)} · {preview.totalRows} record
                  {preview.totalRows === 1 ? '' : 's'}
                </p>
              </div>
              <Badge tone="brand">Preview</Badge>
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {preview.filtersSummary.map((item) => (
                <Badge key={item} tone="neutral">
                  {item}
                </Badge>
              ))}
            </div>
            {preview.summary.length > 0 && (
              <dl className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {preview.summary.map((item) => (
                  <div key={item.label} className="rounded-md border border-line bg-surface-muted/40 px-3 py-2.5">
                    <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">
                      {item.label}
                    </dt>
                    <dd className="mt-1 font-display text-lg">{item.value}</dd>
                  </div>
                ))}
              </dl>
            )}
            {preview.notes.length > 0 && (
              <ul className="mt-4 space-y-1 text-[13px] text-muted">
                {preview.notes.map((note) => (
                  <li key={note}>• {note}</li>
                ))}
              </ul>
            )}
          </section>

          <section className="overflow-hidden rounded-lg border border-line bg-surface" aria-label="Report preview table">
            <div className="flex flex-col gap-2 border-b border-line px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div>
                <h3 className="font-display text-lg">Records</h3>
                <p className="mt-0.5 text-[13px] text-muted">
                  {partialSelection
                    ? `${selectedCount} of ${preview.rows.length} previewed rows selected. Export includes only the selected rows.`
                    : 'All previewed rows are selected. Export includes every matching record.'}
                  {preview.previewTruncated &&
                    ` The preview shows the first ${preview.previewLimit} rows. Export without changing the selection includes all ${preview.totalRows} matching records.`}
                </p>
              </div>
              {preview.rows.length > 0 && (
                <label className="inline-flex shrink-0 items-center gap-2 text-sm text-ink-soft">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleAll}
                    className="h-4 w-4 rounded border-line-strong accent-brand"
                  />
                  Select all previewed
                </label>
              )}
            </div>

            {preview.rows.length === 0 ? (
              <p className="px-4 py-10 text-center text-sm text-muted sm:px-5">
                No records match the selected filters.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] text-left text-sm">
                  <thead className="bg-surface-muted/60 text-[12px] uppercase tracking-[0.08em] text-muted">
                    <tr>
                      <th className="w-10 px-3 py-2.5 sm:px-4">
                        <span className="sr-only">Select</span>
                      </th>
                      {preview.columns.map((column) => (
                        <th
                          key={column.key}
                          className={`px-3 py-2.5 font-medium sm:px-4 ${
                            column.align === 'right' ? 'text-right' : ''
                          }`}
                        >
                          {column.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {preview.rows.map((row) => (
                      <tr key={row.id} className={selectedIds.has(row.id) ? '' : 'opacity-60'}>
                        <td className="px-3 py-2.5 sm:px-4">
                          <input
                            type="checkbox"
                            checked={selectedIds.has(row.id)}
                            onChange={() => toggleRow(row.id)}
                            aria-label="Select row"
                            className="h-4 w-4 rounded border-line-strong accent-brand"
                          />
                        </td>
                        {preview.columns.map((column) => (
                          <td
                            key={column.key}
                            className={`px-3 py-2.5 sm:px-4 ${
                              column.align === 'right' ? 'text-right tabular-nums' : ''
                            }`}
                          >
                            {row.cells[column.key] ?? '—'}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      ) : (
        <div className="rounded-lg border border-dashed border-line-strong bg-surface px-6 py-12 text-center">
          <FileSpreadsheet className="mx-auto h-8 w-8 text-muted" aria-hidden="true" />
          <h3 className="mt-3 font-display text-lg">Choose a report and click Preview</h3>
          <p className="mx-auto mt-1.5 max-w-lg text-sm text-muted">
            The preview shows real records and lets you tick the rows to export. CSV keeps the table
            structure; PDF adds a title, generation date, summary and page numbers. Monetary values
            are shown in INR.
          </p>
        </div>
      )}
    </div>
  );
}
