import path from 'node:path';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/errors.js';

interface FileTypeRule {
  mimeType: string;
  signature: 'pdf' | 'png' | 'jpeg' | 'webp' | 'zip' | 'ole' | 'text';
  clientMimeTypes: string[];
  previewable: boolean;
}

const PDF_MIME = 'application/pdf';
const OCTET = 'application/octet-stream';

export const MAX_UPLOAD_BYTES = env.MAX_UPLOAD_MB * 1024 * 1024;
export const MAX_UPLOAD_MB = env.MAX_UPLOAD_MB;

const FILE_RULES: Record<string, FileTypeRule> = {
  pdf: { mimeType: PDF_MIME, signature: 'pdf', clientMimeTypes: [PDF_MIME, OCTET], previewable: true },
  doc: {
    mimeType: 'application/msword',
    signature: 'ole',
    clientMimeTypes: ['application/msword', OCTET],
    previewable: false,
  },
  docx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    signature: 'zip',
    clientMimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'application/zip', OCTET],
    previewable: false,
  },
  xls: {
    mimeType: 'application/vnd.ms-excel',
    signature: 'ole',
    clientMimeTypes: ['application/vnd.ms-excel', OCTET],
    previewable: false,
  },
  xlsx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    signature: 'zip',
    clientMimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'application/zip', OCTET],
    previewable: false,
  },
  ppt: {
    mimeType: 'application/vnd.ms-powerpoint',
    signature: 'ole',
    clientMimeTypes: ['application/vnd.ms-powerpoint', OCTET],
    previewable: false,
  },
  pptx: {
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    signature: 'zip',
    clientMimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'application/zip', OCTET],
    previewable: false,
  },
  png: { mimeType: 'image/png', signature: 'png', clientMimeTypes: ['image/png', OCTET], previewable: true },
  jpg: { mimeType: 'image/jpeg', signature: 'jpeg', clientMimeTypes: ['image/jpeg', 'image/jpg', OCTET], previewable: true },
  jpeg: { mimeType: 'image/jpeg', signature: 'jpeg', clientMimeTypes: ['image/jpeg', 'image/jpg', OCTET], previewable: true },
  webp: { mimeType: 'image/webp', signature: 'webp', clientMimeTypes: ['image/webp', OCTET], previewable: true },
  txt: {
    mimeType: 'text/plain',
    signature: 'text',
    clientMimeTypes: ['text/plain', OCTET],
    previewable: true,
  },
  csv: {
    mimeType: 'text/csv',
    signature: 'text',
    clientMimeTypes: ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel', OCTET],
    previewable: true,
  },
  zip: {
    mimeType: 'application/zip',
    signature: 'zip',
    clientMimeTypes: ['application/zip', 'application/x-zip-compressed', OCTET],
    previewable: false,
  },
};

export const ALLOWED_EXTENSIONS = Object.keys(FILE_RULES);
export const ALLOWED_EXTENSIONS_TEXT = ALLOWED_EXTENSIONS.map((ext) => ext.toUpperCase()).join(', ');

function validationError(message: string): AppError {
  return new AppError(400, 'VALIDATION_ERROR', message, [{ path: 'file', message }]);
}

function hasSignature(rule: FileTypeRule['signature'], buffer: Buffer): boolean {
  switch (rule) {
    case 'pdf':
      return buffer.length >= 5 && buffer.subarray(0, 5).toString('latin1') === '%PDF-';
    case 'png':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'jpeg':
      return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'webp':
      return (
        buffer.length >= 12 &&
        buffer.subarray(0, 4).toString('latin1') === 'RIFF' &&
        buffer.subarray(8, 12).toString('latin1') === 'WEBP'
      );
    case 'zip':
      return (
        buffer.length >= 4 &&
        buffer[0] === 0x50 &&
        buffer[1] === 0x4b &&
        (buffer[2] === 0x03 || buffer[2] === 0x05 || buffer[2] === 0x07)
      );
    case 'ole':
      return (
        buffer.length >= 8 &&
        buffer[0] === 0xd0 &&
        buffer[1] === 0xcf &&
        buffer[2] === 0x11 &&
        buffer[3] === 0xe0 &&
        buffer[4] === 0xa1 &&
        buffer[5] === 0xb1 &&
        buffer[6] === 0x1a &&
        buffer[7] === 0xe1
      );
    case 'text': {
      if (buffer.includes(0)) return false;
      try {
        new TextDecoder('utf-8', { fatal: true }).decode(buffer);
        return true;
      } catch {
        return false;
      }
    }
    default:
      return false;
  }
}

/** Remove path parts and control characters from the name kept as metadata. */
export function sanitizeOriginalFilename(raw: string): string {
  const base = path.basename(raw.replace(/\\/g, '/'));
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[<>:"|?*]/g, '_')
    .trim()
    .replace(/^\.+/, '');
  if (cleaned.length === 0) return 'file';
  return cleaned.slice(0, 200);
}

export interface ValidatedUpload {
  originalFilename: string;
  extension: string;
  mimeType: string;
  fileSize: number;
  previewable: boolean;
}

export interface UploadedFileInput {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

/**
 * Validate an uploaded file: extension allow-list, size, the browser MIME type
 * and the file signature. The stored MIME type is derived from the extension
 * and signature, never copied from the browser alone.
 */
export function validateUpload(file: UploadedFileInput | undefined): ValidatedUpload {
  if (!file) {
    throw validationError('Choose a file to upload.');
  }
  if (!file.buffer || file.size <= 0 || file.buffer.length === 0) {
    throw validationError('The file is empty.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new AppError(
      413,
      'PAYLOAD_TOO_LARGE',
      `The file is larger than the ${MAX_UPLOAD_MB} MB limit.`,
      [{ path: 'file', message: `The file is larger than the ${MAX_UPLOAD_MB} MB limit.` }],
    );
  }

  const originalFilename = sanitizeOriginalFilename(file.originalname ?? '');
  const extension = path.extname(originalFilename).slice(1).toLowerCase();
  const rule = FILE_RULES[extension];
  if (!rule) {
    throw validationError(`This file type is not allowed. Allowed types: ${ALLOWED_EXTENSIONS_TEXT}.`);
  }

  const suppliedMime = (file.mimetype ?? '').toLowerCase().split(';')[0]?.trim() ?? '';
  if (suppliedMime && !rule.clientMimeTypes.includes(suppliedMime)) {
    throw validationError('The file content type does not match its extension.');
  }

  if (!hasSignature(rule.signature, file.buffer)) {
    throw validationError('The file content does not match its extension.');
  }

  return {
    originalFilename,
    extension,
    mimeType: rule.mimeType,
    fileSize: file.buffer.length,
    previewable: rule.previewable,
  };
}

export function isPreviewableExtension(extension: string): boolean {
  const rule = FILE_RULES[extension.toLowerCase()];
  return rule?.previewable ?? false;
}

export function fileExtension(filename: string): string {
  return path.extname(filename).slice(1).toLowerCase();
}
