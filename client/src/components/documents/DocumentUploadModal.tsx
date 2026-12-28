import { useEffect, useState } from 'react';
import { Upload } from 'lucide-react';
import { ApiError, api, apiUpload, getErrorMessage } from '../../lib/api';
import { notifyNotificationsChanged } from '../../lib/notifications';
import {
  ALLOWED_DOCUMENT_EXTENSIONS,
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  type Client,
  type DocumentCategory,
  type DocumentDetail,
  type Enquiry,
  type Project,
  type Task,
} from '../../types';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Input, Select } from '../ui/Input';
import { Modal } from '../ui/Modal';

export interface DocumentPreset {
  clientId?: string;
  enquiryId?: string;
  projectId?: string;
  taskId?: string;
}

interface DocumentUploadModalProps {
  open: boolean;
  onClose: () => void;
  onUploaded: (document: DocumentDetail) => void;
  preset?: DocumentPreset;
  title?: string;
}

export function DocumentUploadModal({
  open,
  onClose,
  onUploaded,
  preset,
  title = 'Upload document',
}: DocumentUploadModalProps) {
  const fixed = Boolean(
    preset && (preset.clientId || preset.enquiryId || preset.projectId || preset.taskId),
  );

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<DocumentCategory>('OTHER');
  const [clientId, setClientId] = useState('');
  const [enquiryId, setEnquiryId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [taskId, setTaskId] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [fileKey, setFileKey] = useState(0);
  const [clients, setClients] = useState<Client[]>([]);
  const [enquiries, setEnquiries] = useState<Enquiry[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setCategory('OTHER');
    setClientId('');
    setEnquiryId('');
    setProjectId('');
    setTaskId('');
    setFile(null);
    setFileKey((key) => key + 1);
    setError(null);
    setFieldErrors({});
    setSubmitting(false);
  }, [open]);

  useEffect(() => {
    if (!open || fixed) return;
    let cancelled = false;
    void Promise.allSettled([
      api<Client[]>('/api/clients?pageSize=100&sortBy=name&sortOrder=asc'),
      api<Enquiry[]>('/api/enquiries?pageSize=100&includeArchived=true'),
      api<Project[]>('/api/projects?pageSize=100&sortBy=title&sortOrder=asc&includeArchived=true'),
      api<Task[]>('/api/tasks?pageSize=100&sortBy=dueDate&sortOrder=asc'),
    ]).then((results) => {
      if (cancelled) return;
      if (results[0]?.status === 'fulfilled') setClients(results[0].value);
      if (results[1]?.status === 'fulfilled') setEnquiries(results[1].value);
      if (results[2]?.status === 'fulfilled') setProjects(results[2].value);
      if (results[3]?.status === 'fulfilled') setTasks(results[3].value);
    });
    return () => {
      cancelled = true;
    };
  }, [open, fixed]);

  const handleSubmit = async () => {
    setError(null);
    setFieldErrors({});
    if (!file) {
      setError('Choose a file to upload.');
      return;
    }
    const association = fixed
      ? preset
      : {
          ...(clientId ? { clientId } : {}),
          ...(enquiryId ? { enquiryId } : {}),
          ...(projectId ? { projectId } : {}),
          ...(taskId ? { taskId } : {}),
        };
    if (!association || Object.keys(association).length === 0) {
      setError('Choose at least one client, enquiry, project or task.');
      return;
    }

    const formData = new FormData();
    if (name.trim()) formData.append('name', name.trim());
    if (description.trim()) formData.append('description', description.trim());
    formData.append('category', category);
    if (association.clientId) formData.append('clientId', association.clientId);
    if (association.enquiryId) formData.append('enquiryId', association.enquiryId);
    if (association.projectId) formData.append('projectId', association.projectId);
    if (association.taskId) formData.append('taskId', association.taskId);
    formData.append('file', file);

    setSubmitting(true);
    try {
      const result = await apiUpload<{ document: DocumentDetail }>('/api/documents', formData);
      notifyNotificationsChanged();
      onUploaded(result.document);
    } catch (err) {
      setError(getErrorMessage(err));
      if (err instanceof ApiError) setFieldErrors(err.fieldErrors);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={`Allowed types: ${ALLOWED_DOCUMENT_EXTENSIONS}. Maximum size: 25 MB.`}
      maxWidth="max-w-xl"
    >
      <div className="space-y-4">
        {error && <Alert tone="error">{error}</Alert>}

        <div>
          <label htmlFor="document-file" className="mb-1.5 block text-sm font-medium text-ink-soft">
            File
          </label>
          <input
            key={fileKey}
            id="document-file"
            type="file"
            accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.webp,.txt,.csv,.zip"
            onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            className="block w-full cursor-pointer rounded-md border border-line-strong bg-surface px-3 py-2 text-sm text-ink file:mr-3 file:rounded file:border-0 file:bg-brand-soft file:px-2.5 file:py-1.5 file:text-sm file:font-medium file:text-brand-dark"
          />
          {fieldErrors.file && <p className="mt-1.5 text-[13px] text-danger">{fieldErrors.file}</p>}
          {file && (
            <p className="mt-1.5 text-[13px] text-muted">
              {file.name} · {Math.max(1, Math.round(file.size / 1024))} KB
            </p>
          )}
        </div>

        <Input
          label="Document name (optional)"
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Uses the filename when empty"
          maxLength={150}
          error={fieldErrors.name}
        />

        <div>
          <label htmlFor="document-category" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Category
          </label>
          <Select
            id="document-category"
            value={category}
            onChange={(event) => setCategory(event.target.value as DocumentCategory)}
            error={fieldErrors.category}
          >
            {DOCUMENT_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {DOCUMENT_CATEGORY_LABELS[value]}
              </option>
            ))}
          </Select>
        </div>

        <div>
          <label htmlFor="document-description" className="mb-1.5 block text-sm font-medium text-ink-soft">
            Description
          </label>
          <textarea
            id="document-description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            maxLength={2000}
            className="input-base"
            placeholder="What is this document?"
          />
        </div>

        {!fixed && (
          <fieldset className="space-y-3 rounded-md border border-line bg-surface-muted/40 p-3.5">
            <legend className="px-1 text-sm font-medium text-ink-soft">
              Link to at least one record
            </legend>
            <Select
              label="Client"
              value={clientId}
              onChange={(event) => setClientId(event.target.value)}
              error={fieldErrors.clientId}
            >
              <option value="">No client</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.companyName}
                </option>
              ))}
            </Select>
            <Select
              label="Enquiry"
              value={enquiryId}
              onChange={(event) => setEnquiryId(event.target.value)}
              error={fieldErrors.enquiryId}
            >
              <option value="">No enquiry</option>
              {enquiries.map((enquiry) => (
                <option key={enquiry.id} value={enquiry.id}>
                  {enquiry.title}
                </option>
              ))}
            </Select>
            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                label="Project"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                error={fieldErrors.projectId}
              >
                <option value="">No project</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.projectCode} · {project.title}
                  </option>
                ))}
              </Select>
              <Select
                label="Task"
                value={taskId}
                onChange={(event) => setTaskId(event.target.value)}
                error={fieldErrors.taskId}
              >
                <option value="">No task</option>
                {tasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.title}
                  </option>
                ))}
              </Select>
            </div>
          </fieldset>
        )}

        <div className="flex justify-end gap-2.5 border-t border-line pt-4">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button onClick={() => void handleSubmit()} loading={submitting}>
            <Upload className="h-4 w-4" aria-hidden="true" />
            Upload
          </Button>
        </div>
      </div>
    </Modal>
  );
}
