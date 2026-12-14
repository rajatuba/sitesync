import type { ServerRecord } from '@/domain/inspection';

/** The request or its response was lost, so the caller can't tell whether the server applied it. */
export class NetworkError extends Error {
  name = 'NetworkError';
  constructor(public reason: 'offline' | 'request_lost' | 'timeout') {
    super(`Network error: ${reason}`);
  }
}

/** 409: the record changed since the version the client edited. */
export class ConflictError extends Error {
  name = 'ConflictError';
  constructor(public serverRecord: ServerRecord) {
    super('The record was changed on the server');
  }
}

/** 410: the record is missing or deleted on the server. */
export class GoneError extends Error {
  name = 'GoneError';
}

/** 422: the server rejected the data. The message may be an i18n key (e.g. form.errors.titleRequired). */
export class ValidationError extends Error {
  name = 'ValidationError';
}
