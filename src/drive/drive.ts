import { Readable } from 'node:stream';
import { request as undiciRequest } from 'undici/index.js';
import type { AuthModule } from '../auth/types.js';
import { resolveDiskdGatewayUrl } from '../env/baseUrl.js';
import { createDriveCrontabClient } from './crontab.js';
import { createDriveDbClient } from './driveDb.js';
import type {
  DriveAppendedLine,
  DriveDeleteResult,
  DriveDiskUsageResult,
  DriveDownloadFileResult,
  DriveDownloadUrlResult,
  DriveExcelCell,
  DriveFileMetadata,
  DrivePathEntry,
  DrivePathMutationResult,
  DrivePathType,
  DriveReadFilePart,
  DriveReadFileResult,
  DriveToolsAppendLinesResult,
  DriveToolsBiQueryResult,
  DriveToolsDocument,
  DriveToolsDocumentPart,
  DriveToolsExcelReadCellsResult,
  DriveToolsExcelSetCellsResult,
  DriveToolsGlobResult,
  DriveToolsGrepResult,
  DriveToolsInodesQueryResult,
  DriveToolsLsResult,
  DriveToolsQueryWarning,
  DriveToolsReadLinesResult,
  DriveToolsTableData,
  DriveToolsTgMessage,
  DriveToolsTgSearchResult,
  DriveToolsTgTopic,
  DriveToolsVsearchResult,
  DriveToolsWarning,
  DriveToolsWriteResult,
  DriveUploadCommitResult,
  DriveUploadFileResult,
  DriveUploadStartResult,
} from './driveTypes.js';
import { createRoutineArtifacts } from './routineArtifacts.js';
import { jsonRpcCall } from './rpc.js';
import { createDriveSessionClient } from './session.js';
import { createDriveSessionManager } from './sessionObject.js';
import type { DriveClient } from './types.js';

// ---------------------------------------------------------------------------
// Decode helpers (wire -> domain)
// ---------------------------------------------------------------------------

type RawObject = { readonly [key: string]: unknown };

const isObject = (value: unknown): value is RawObject =>
  typeof value === 'object' && value !== null;

const str = (obj: RawObject, key: string): string | null => {
  const v = obj[key];
  return typeof v === 'string' && v.length > 0 ? v : null;
};

const strRequired = (obj: RawObject, key: string): string => {
  const v = str(obj, key);
  if (!v) throw new Error(`Invalid Drive response: '${key}' must be a non-empty string`);
  return v;
};

const num = (obj: RawObject, key: string): number | null => {
  const v = obj[key];
  return typeof v === 'number' ? v : null;
};

const numRequired = (obj: RawObject, key: string): number => {
  const v = num(obj, key);
  if (v === null) throw new Error(`Invalid Drive response: '${key}' must be a number`);
  return v;
};

const bool = (obj: RawObject, key: string, fallback: boolean): boolean => {
  const v = obj[key];
  return typeof v === 'boolean' ? v : fallback;
};

const boolOptional = (obj: RawObject, key: string): boolean | undefined => {
  const v = obj[key];
  return typeof v === 'boolean' ? v : undefined;
};

const metadata = (obj: RawObject, key: string): Readonly<Record<string, unknown>> => {
  const v = obj[key];
  if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
    return v as Readonly<Record<string, unknown>>;
  }
  return {};
};

const attrs = (obj: RawObject, key: string): readonly string[] => {
  const v = obj[key];
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
};

const items = (result: unknown): readonly unknown[] => {
  if (!isObject(result)) throw new Error('Invalid Drive response: expected object');
  const arr = (result as { items?: unknown }).items;
  if (!Array.isArray(arr)) throw new Error('Invalid Drive response: items must be array');
  return arr;
};

const raw = (result: unknown): RawObject => {
  if (!isObject(result)) throw new Error('Invalid Drive response: expected object');
  return result;
};

const isDrivePathType = (v: unknown): v is DrivePathType =>
  v === 'file' ||
  v === 'dir' ||
  v === 'symlink' ||
  v === 'index' ||
  v === 'capsule' ||
  v === 'note' ||
  v === 'chat';

// ---------------------------------------------------------------------------
// Decoders
// ---------------------------------------------------------------------------

const decodePathEntry = (o: unknown): DrivePathEntry => {
  const r = raw(o);
  const t = r.type;
  if (!isDrivePathType(t)) throw new Error('Invalid Drive item: type is invalid');
  return {
    id: strRequired(r, 'inode'),
    name: strRequired(r, 'name'),
    type: t,
    parentId: str(r, 'parent_inode') ?? str(r, 'parentInode'),
    mimeType: str(r, 'mime_type') ?? str(r, 'mimeType'),
    fileId: str(r, 'file_id') ?? str(r, 'fileId'),
    etag: str(r, 'etag'),
    size: num(r, 'size'),
    metadata: metadata(r, 'metadata'),
    attributes: attrs(r, 'attributes'),
    createdAt: num(r, 'created_at') ?? num(r, 'createdAt'),
    updatedAt: num(r, 'updated_at') ?? num(r, 'updatedAt'),
    indexingStatus: str(r, 'indexing_status') ?? str(r, 'indexingStatus'),
    processingStatus: str(r, 'processing_status') ?? str(r, 'processingStatus'),
    processingError: str(r, 'processing_error') ?? str(r, 'processingError'),
    externalStatus: str(r, 'external_status') ?? str(r, 'externalStatus'),
    externalError: str(r, 'external_error') ?? str(r, 'externalError'),
    fullPath: str(r, 'full_path') ?? str(r, 'fullPath'),
  };
};

const decodeMutationResult = (o: unknown): DrivePathMutationResult => {
  const r = raw(o);
  const t = r.type;
  if (!isDrivePathType(t)) throw new Error('Invalid Drive mutation result: type is invalid');
  return {
    id: strRequired(r, 'inode'),
    parentId: str(r, 'parent_inode') ?? str(r, 'parentInode'),
    name: strRequired(r, 'name'),
    type: t,
    fileId: str(r, 'file_id') ?? str(r, 'fileId'),
    etag: str(r, 'etag'),
    metadata: metadata(r, 'metadata'),
    attributes: attrs(r, 'attributes'),
    updatedAt: numRequired(r, 'updated_at'),
  };
};

const decodeDeleteResult = (o: unknown): DriveDeleteResult => {
  const r = raw(o);
  return {
    success: bool(r, 'success', false),
    ids: Array.isArray(r.inodes) ? r.inodes.filter((x): x is string => typeof x === 'string') : [],
    size: numRequired(r, 'size'),
  };
};

const decodeUploadStart = (o: unknown): DriveUploadStartResult => {
  const r = raw(o);
  return {
    intentId: strRequired(r, 'intent_id'),
    id: strRequired(r, 'inode'),
    uploadUrl: strRequired(r, 'upload_url'),
    expiresIn: numRequired(r, 'expires_in'),
    multipart: bool(r, 'multipart', false),
  };
};

const decodeUploadCommit = (o: unknown): DriveUploadCommitResult => {
  const r = raw(o);
  return {
    id: strRequired(r, 'inode'),
    etag: strRequired(r, 'etag'),
    version: numRequired(r, 'version'),
    committedAt: strRequired(r, 'committed_at'),
  };
};

const decodeFileMetadata = (o: unknown): DriveFileMetadata => {
  const r = raw(o);
  return {
    id: strRequired(r, 'inode'),
    name: strRequired(r, 'name'),
    size: numRequired(r, 'size'),
    etag: str(r, 'etag'),
    versions: numRequired(r, 'versions'),
    createdAt: strRequired(r, 'created_at'),
    updatedAt: strRequired(r, 'updated_at'),
    metadata: metadata(r, 'metadata'),
    attributes: attrs(r, 'attributes'),
  };
};

const decodeDownloadUrl = (o: unknown): DriveDownloadUrlResult => {
  const r = raw(o);
  return {
    url: strRequired(r, 'url'),
    expiresIn: numRequired(r, 'expires_in'),
  };
};

const decodeDiskUsage = (o: unknown): DriveDiskUsageResult => {
  const r = raw(o);
  return { used: numRequired(r, 'used') };
};

const decodeReadFilePart = (o: unknown): DriveReadFilePart => {
  const r = raw(o);
  const t = strRequired(r, 'type');
  return {
    type: t as DriveReadFilePart['type'],
    content: strRequired(r, 'content'),
    title: str(r, 'title') ?? undefined,
    pageNumber: num(r, 'page_number') ?? num(r, 'pageNumber') ?? undefined,
    confidence: num(r, 'confidence') ?? undefined,
  };
};

/** A file etag: a non-empty string, or null for a file that has none (#3248); anything else is invalid. */
const etagOf = (r: Record<string, unknown>): string | null => {
  const value = r.etag;
  if (value === null) return null;
  if (typeof value === 'string' && value.length > 0) return value;
  throw new Error("Invalid Drive response: 'etag' must be a non-empty string or null");
};

const decodeReadFileResult = (o: unknown): DriveReadFileResult => {
  const r = raw(o);
  const arr = r.parts;
  if (!Array.isArray(arr)) throw new Error('Invalid Drive response: parts must be array');
  return {
    parts: arr.map(decodeReadFilePart),
    totalParts: num(r, 'total_parts') ?? num(r, 'totalParts') ?? undefined,
    partsOffset: num(r, 'parts_offset') ?? num(r, 'partsOffset') ?? undefined,
    nextOffset: num(r, 'next_offset') ?? num(r, 'nextOffset') ?? undefined,
    eof: boolOptional(r, 'eof'),
    etag: etagOf(r),
  };
};

/** REQ-3680-008: decode one workbook cell, refusing values and fills outside the contract. */
const decodeExcelCell = (o: unknown): DriveExcelCell => {
  const r = raw(o);
  const value = r.value;
  if (
    !(
      value === null ||
      typeof value === 'string' ||
      typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value))
    )
  ) {
    throw new Error(
      "Invalid Drive response: cell 'value' must be text, a number, a boolean or null"
    );
  }
  const bgcolor = r.bgcolor;
  if (bgcolor !== null && !(typeof bgcolor === 'string' && /^[0-9A-F]{6}$/.test(bgcolor))) {
    throw new Error("Invalid Drive response: cell 'bgcolor' must be RRGGBB or null");
  }
  return { cell: strRequired(r, 'cell'), value, bgcolor };
};

/** REQ-3680-008: decode paths/tools/excel-set-cells. */
const decodeExcelSetCellsResult = (o: unknown): DriveToolsExcelSetCellsResult => {
  const r = raw(o);
  return {
    id: strRequired(r, 'inode'),
    path: strRequired(r, 'path'),
    etag: etagOf(r),
    sheet: strRequired(r, 'sheet'),
    cellsWritten: numRequired(r, 'cells_written'),
  };
};

/** REQ-3680-008: decode paths/tools/excel-read-cells. */
const decodeExcelReadCellsResult = (o: unknown): DriveToolsExcelReadCellsResult => {
  const r = raw(o);
  if (!Array.isArray(r.cells)) throw new Error('Invalid Drive response: cells must be array');
  return {
    id: strRequired(r, 'inode'),
    path: strRequired(r, 'path'),
    etag: etagOf(r),
    sheet: strRequired(r, 'sheet'),
    cells: r.cells.map(decodeExcelCell),
  };
};

const decodeWriteResult = (o: unknown): DriveToolsWriteResult => {
  const r = raw(o);
  return {
    id: strRequired(r, 'inode'),
    path: strRequired(r, 'path'),
    etag: etagOf(r),
  };
};

/** Decode one appended line, refusing statuses outside the contract. */
const decodeAppendedLine = (o: unknown): DriveAppendedLine => {
  const r = raw(o);
  const status = strRequired(r, 'status');
  if (status !== 'appended' && status !== 'duplicate') {
    throw new Error(`Invalid Drive response: unknown line status ${status}`);
  }
  return { id: strRequired(r, 'id'), status };
};

/** Decode paths/tools/append-lines; the storage sequence stays inside Drive. */
const decodeAppendLinesResult = (o: unknown): DriveToolsAppendLinesResult => {
  const r = raw(o);
  if (!Array.isArray(r.lines)) throw new Error('Invalid Drive response: lines must be array');
  return {
    id: strRequired(r, 'inode'),
    path: strRequired(r, 'path'),
    lines: r.lines.map(decodeAppendedLine),
  };
};

/** Decode paths/tools/read-lines; lines may be empty strings, next_cursor is null at end of file. */
const decodeReadLinesResult = (o: unknown): DriveToolsReadLinesResult => {
  const r = raw(o);
  if (!Array.isArray(r.lines) || !r.lines.every((line) => typeof line === 'string')) {
    throw new Error('Invalid Drive response: lines must be an array of strings');
  }
  const next = r.next_cursor;
  if (next !== null && typeof next !== 'string') {
    throw new Error('Invalid Drive response: next_cursor must be a string or null');
  }
  return { lines: [...r.lines], nextCursor: next, etag: etagOf(r) };
};

// -- Typed tools decoders --

// Prefer the reusable source document origin over converter-local part paths.
const decodeDocumentPart = (
  o: unknown,
  documentOriginUrl: string | null
): DriveToolsDocumentPart => {
  const r = raw(o);
  return {
    type: strRequired(r, 'type'),
    title: str(r, 'title'),
    content: typeof r.content === 'string' ? r.content : '',
    pageNumber: num(r, 'page_number') ?? num(r, 'pageNumber'),
    originUrl: documentOriginUrl ?? str(r, 'origin_url') ?? str(r, 'originUrl'),
    author: str(r, 'author'),
    timestamp: num(r, 'timestamp'),
  };
};

const decodeDocument = (o: unknown): DriveToolsDocument => {
  const r = raw(o);
  const partsArr = r.parts;
  const originUrl = str(r, 'origin_url') ?? str(r, 'originUrl');
  return {
    id: strRequired(r, 'id'),
    parts: Array.isArray(partsArr)
      ? partsArr.map((part) => decodeDocumentPart(part, originUrl))
      : [],
  };
};

const isErrorResult = (o: unknown): boolean => isObject(o) && 'error' in o;

const decodeLsResult = (o: unknown): DriveToolsLsResult => {
  const r = raw(o);
  const arr = r.items ?? r.entries;
  if (!Array.isArray(arr)) return { entries: [] };
  return { entries: arr.map(decodePathEntry) };
};

const decodeGlobResult = (o: unknown): DriveToolsGlobResult => {
  const r = raw(o);
  const arr = r.items ?? r.entries;
  if (!Array.isArray(arr)) return { entries: [] };
  return { entries: arr.map(decodePathEntry) };
};

const decodeDocumentResults = (o: unknown): readonly DriveToolsDocument[] => {
  const r = raw(o);
  const arr = r.results ?? r.documents ?? r.items;
  if (!Array.isArray(arr)) return [];
  return arr.filter((item) => !isErrorResult(item)).map(decodeDocument);
};

// Decode non-fatal Drive tool notices so callers can render partial-result warnings.
const decodeToolWarning = (o: unknown): DriveToolsWarning => {
  const r = raw(o);
  const inodes = Array.isArray(r.inodes)
    ? r.inodes.filter((inode): inode is string => typeof inode === 'string')
    : [];
  return {
    code: strRequired(r, 'code'),
    message: str(r, 'message') ?? '',
    inodes,
  };
};

// Keep warning decoding local to tool results because the JSON-RPC envelope stays unchanged.
const decodeToolWarnings = (o: unknown): readonly DriveToolsWarning[] => {
  const r = raw(o);
  return Array.isArray(r.warnings) ? r.warnings.map(decodeToolWarning) : [];
};

const decodeGrepResult = (o: unknown): DriveToolsGrepResult => ({
  documents: decodeDocumentResults(o),
  warnings: decodeToolWarnings(o),
});

const decodeVsearchResult = (o: unknown): DriveToolsVsearchResult => ({
  documents: decodeDocumentResults(o),
});

const decodeTableData = (o: unknown): DriveToolsTableData => {
  const r = raw(o);
  const headers = Array.isArray(r.headers)
    ? r.headers.filter((h): h is string => typeof h === 'string')
    : [];
  const rows = Array.isArray(r.rows)
    ? r.rows.map((row) =>
        Array.isArray(row)
          ? row.map((cell) => {
              if (typeof cell === 'string' || typeof cell === 'number' || typeof cell === 'boolean')
                return cell;
              return null;
            })
          : []
      )
    : [];
  return { headers, rows };
};

const isTableDataLike = (o: unknown): boolean =>
  isObject(o) && Array.isArray((o as RawObject).headers) && Array.isArray((o as RawObject).rows);

const decodeBiQueryResult = (o: unknown): DriveToolsBiQueryResult => {
  const r = raw(o);
  const tablesRaw = r.tables;
  if (!isObject(tablesRaw)) return { tables: {} };
  const tables: Record<string, DriveToolsTableData> = {};
  for (const [key, value] of Object.entries(tablesRaw as RawObject)) {
    if (isTableDataLike(value)) {
      tables[key] = decodeTableData(value);
    }
  }
  return { tables };
};

const decodeInodesQueryResult = (o: unknown): DriveToolsInodesQueryResult => {
  const r = raw(o);
  const documents = decodeDocumentResults(o);
  const tablesRaw = r.tables;
  const tables: Record<string, DriveToolsTableData> = {};
  if (isObject(tablesRaw)) {
    for (const [key, value] of Object.entries(tablesRaw as RawObject)) {
      if (isTableDataLike(value)) {
        tables[key] = decodeTableData(value);
      }
    }
  }
  return {
    documents,
    tables,
    total: num(r, 'total'),
    nextOffset: num(r, 'next_offset'),
    warnings: decodeQueryWarnings(r.warnings),
  };
};

/** Pure: the strings of a JSON array; anything else is left out. */
const stringList = (value: unknown): readonly string[] =>
  Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : [];

/** Decode Drive's coverage warnings; anything that is not a warning object is left out. */
const decodeQueryWarnings = (value: unknown): readonly DriveToolsQueryWarning[] =>
  Array.isArray(value)
    ? value.filter(isObject).map((item) => {
        const w = item as RawObject;
        return {
          code: str(w, 'code') ?? 'UNKNOWN',
          message: str(w, 'message') ?? '',
          matched: num(w, 'matched'),
          returned: num(w, 'returned'),
          count: num(w, 'count'),
          inodes: stringList(w.inodes),
          paths: stringList(w.paths),
        };
      })
    : [];

const decodeTgMessage = (o: unknown): DriveToolsTgMessage => {
  const r = raw(o);
  return {
    messageId: numRequired(r, 'message_id'),
    text: typeof r.text === 'string' ? r.text : '',
    senderName: typeof r.sender_name === 'string' ? r.sender_name : '',
    date: typeof r.date === 'string' ? r.date : '',
    timestamp: num(r, 'timestamp') ?? 0,
    replyToMessageId: num(r, 'reply_to_message_id'),
    isForward: bool(r, 'is_forward', false),
    views: num(r, 'views'),
    channelUsername: str(r, 'channel_username'),
    originUrl: str(r, 'origin_url'),
  };
};

const decodeTgTopic = (o: unknown): DriveToolsTgTopic => {
  const r = raw(o);
  const dateRangeRaw = Array.isArray(r.date_range) ? r.date_range : [];
  const sampleRaw = Array.isArray(r.sample_messages) ? r.sample_messages : [];
  return {
    topicId: typeof r.topic_id === 'string' ? r.topic_id : '',
    title: typeof r.title === 'string' ? r.title : '',
    summary: str(r, 'summary'),
    messageCount: num(r, 'message_count') ?? 0,
    dateRange: [
      typeof dateRangeRaw[0] === 'string' ? dateRangeRaw[0] : '',
      typeof dateRangeRaw[1] === 'string' ? dateRangeRaw[1] : '',
    ] as const,
    sampleMessages: sampleRaw.map(decodeTgMessage),
  };
};

const decodeTgSearchResult = (o: unknown): DriveToolsTgSearchResult => {
  const r = raw(o);

  const queryTypeRaw = r.query_type;
  const queryType: DriveToolsTgSearchResult['queryType'] =
    queryTypeRaw === 'discovery' || queryTypeRaw === 'search' || queryTypeRaw === 'recent'
      ? queryTypeRaw
      : 'search';

  const topicsRaw = Array.isArray(r.topics) ? r.topics : null;
  const topics = topicsRaw ? topicsRaw.map(decodeTgTopic) : null;

  const messagesRaw = Array.isArray(r.messages) ? r.messages : null;
  const messages = messagesRaw
    ? messagesRaw.map((item) => {
        const entry = raw(item);
        return {
          message: decodeTgMessage(entry.message),
          score: num(entry, 'score'),
          replyContext: isObject(entry.reply_context) ? decodeTgMessage(entry.reply_context) : null,
        };
      })
    : null;

  const dateRangeRaw = Array.isArray(r.date_range_applied) ? r.date_range_applied : null;
  const dateRangeApplied: readonly [string, string] | null = dateRangeRaw
    ? ([
        typeof dateRangeRaw[0] === 'string' ? dateRangeRaw[0] : '',
        typeof dateRangeRaw[1] === 'string' ? dateRangeRaw[1] : '',
      ] as const)
    : null;

  return {
    queryType,
    topics,
    messages,
    totalFound: numRequired(r, 'total_found'),
    dateRangeApplied,
    databasePath: typeof r.database_path === 'string' ? r.database_path : '',
  };
};

// ---------------------------------------------------------------------------
// Encode helpers (domain params -> wire snake_case)
// ---------------------------------------------------------------------------

const optional = <T>(key: string, value: T | undefined): Record<string, T> =>
  value !== undefined ? { [key]: value } : {};

// ---------------------------------------------------------------------------
// SHA256 helper (Web Crypto -- works in Node 18+ and browsers)
// ---------------------------------------------------------------------------

const toArrayBuffer = (data: Uint8Array | ArrayBuffer): ArrayBuffer =>
  data instanceof ArrayBuffer ? data : (new Uint8Array(data).buffer as ArrayBuffer);

const sha256hex = async (data: Uint8Array | ArrayBuffer): Promise<string> => {
  const buf = await globalThis.crypto.subtle.digest('SHA-256', toArrayBuffer(data));
  const bytes = new Uint8Array(buf);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
};

type DriveUploadHttpResponse = {
  readonly statusCode: number;
  readonly etag: string | undefined;
  readonly text: string;
};

/** Send upload bytes with a determinate length in Node and Bun runtimes. */
const putDriveUpload = async (
  url: string,
  headers: Readonly<Record<string, string>>,
  body: ArrayBuffer | ReadableStream<Uint8Array>
): Promise<DriveUploadHttpResponse> => {
  const requestBody =
    body instanceof ArrayBuffer
      ? Buffer.from(body)
      : Readable.fromWeb(body as unknown as import('node:stream/web').ReadableStream<Uint8Array>);
  // Use the installed package entrypoint explicitly so Bun does not select its node:http shim.
  const response = await undiciRequest(url, { method: 'PUT', headers, body: requestBody });
  const rawEtag = response.headers.etag;
  return {
    statusCode: response.statusCode,
    etag: Array.isArray(rawEtag) ? rawEtag[0] : rawEtag,
    text: await response.body.text(),
  };
};

// ---------------------------------------------------------------------------
// Client factory
// ---------------------------------------------------------------------------

export const createDriveClient = (params: {
  readonly version: 'v1';
  readonly auth: AuthModule;
  readonly url?: string;
}): DriveClient => {
  const rpcUrl = params.url
    ? params.url.replace(/\/+$/, '')
    : `${resolveDiskdGatewayUrl('os/drive')}/api/v1`;
  let nextId = 1;

  const createCall =
    (url: string) =>
    async (method: string, rpcParams: unknown): Promise<unknown> => {
      const id = nextId;
      nextId += 1;

      if (params.auth.getRequestHeaders) {
        const headers = await params.auth.getRequestHeaders();
        return jsonRpcCall({ url, headers, method, rpcParams, id });
      }

      const bearerToken = await params.auth.getAccessToken();
      return jsonRpcCall({ url, bearerToken, method, rpcParams, id });
    };

  const call = createCall(rpcUrl);
  const db = createDriveDbClient({ call });
  const crontab = createDriveCrontabClient({
    call: createCall(params.url ? rpcUrl : `${resolveDiskdGatewayUrl('platform/crontab')}/api/v1`),
  });
  const sessionRpc = createDriveSessionClient({
    call: createCall(params.url ? rpcUrl : `${resolveDiskdGatewayUrl('platform/sessions')}/api/v1`),
  });
  const session = createDriveSessionManager({ rpc: sessionRpc });

  return {
    routineArtifacts: createRoutineArtifacts(call),

    // -- Init --
    init: async () => {
      await call('drive/init', {});
    },

    // -- Path operations --
    list: async (listParams) => {
      const result = await call('drive/paths/list', {
        ...optional('path', listParams?.path),
      });
      return items(result).map(decodePathEntry);
    },

    create: async (p) => {
      const name = 'name' in p ? p.name : p.dirName;
      const type = 'type' in p ? p.type : ('dir' as const);
      const result = await call('drive/paths/create', {
        name,
        dir_name: name,
        type,
        ...optional('parent_path', p.parentPath),
        ...optional('metadata', p.metadata),
        ...optional('file_id', p.fileId),
      });
      return decodeMutationResult(result);
    },

    rename: async (p) => {
      const result = await call('drive/paths/rename', {
        path: p.path,
        new_name: p.newName,
        ...optional('new_parent_path', p.newParentPath),
      });
      return decodeMutationResult(result);
    },

    delete: async (p) => {
      const result = await call('drive/paths/delete', {
        paths: [...p.paths],
        ...optional('recursive', p.recursive),
      });
      return decodeDeleteResult(result);
    },

    resolve: async (p) => {
      const result = await call('drive/paths/resolve', {
        paths: [...p.paths],
      });
      return items(result).map(decodePathEntry);
    },

    updateMetadata: async (p) => {
      const result = await call('drive/paths/update-metadata', {
        path: p.path,
        metadata: { ...p.metadata },
      });
      return decodeMutationResult(result);
    },

    updateAttributes: async (p) => {
      const result = await call('drive/paths/update-attributes', {
        path: p.path,
        attributes: [...p.attributes],
      });
      return decodeMutationResult(result);
    },

    // -- Upload --
    upload: {
      file: async (p) => {
        // Resolve size, hash, and body based on input type (buffer vs stream)
        const isStream = p.stream !== undefined;
        const fileSize = isStream
          ? p.size
          : p.data instanceof Uint8Array
            ? p.data.byteLength
            : p.data.byteLength;
        const hash = isStream ? p.sha256Root : await sha256hex(p.data);
        const body: ArrayBuffer | ReadableStream<Uint8Array> = isStream
          ? p.stream
          : toArrayBuffer(p.data instanceof Uint8Array ? p.data : new Uint8Array(p.data));

        // 1. Start upload intent
        const intent = await (async () => {
          const result = await call('drive/upload/start', {
            name: p.name,
            size: fileSize,
            sha256_root: hash,
            ...optional('parent_path', p.parentPath),
            ...optional('mime_type', p.mimeType),
            ...optional('force', p.force),
          });
          return decodeUploadStart(result);
        })();

        p.onProgress?.(0, fileSize);

        // 2. PUT the file data to the upload proxy
        const uploadUrl = rpcUrl.replace(/\/+$/, '').replace(/\/api\/v1$/, '') + intent.uploadUrl;
        const authHeaders: Record<string, string> = params.auth.getRequestHeaders
          ? await params.auth.getRequestHeaders()
          : { Authorization: `Bearer ${await params.auth.getAccessToken()}` };

        const putResponse = await putDriveUpload(
          uploadUrl,
          {
            ...authHeaders,
            'Content-Type': p.mimeType ?? 'application/octet-stream',
            'Content-Length': String(fileSize),
            'X-Upload-Intent-Id': intent.intentId,
          },
          body
        );

        if (putResponse.statusCode < 200 || putResponse.statusCode >= 300) {
          throw new Error(
            `Upload PUT failed (HTTP ${putResponse.statusCode}): ${putResponse.text.slice(0, 200)}`
          );
        }

        const putBody: unknown = putResponse.text ? JSON.parse(putResponse.text) : {};
        const responseEtag = isObject(putBody) ? str(putBody, 'etag') : null;
        const etag = responseEtag ?? putResponse.etag ?? '';
        if (!etag) {
          throw new Error('Upload PUT response missing etag');
        }

        p.onProgress?.(fileSize, fileSize);

        // 3. Commit
        const commitResult = await (async () => {
          const result = await call('drive/upload/commit', {
            intent_id: intent.intentId,
            etag,
          });
          return decodeUploadCommit(result);
        })();

        return {
          id: commitResult.id,
          etag: commitResult.etag,
          version: commitResult.version,
          committedAt: commitResult.committedAt,
          intentId: intent.intentId,
        } satisfies DriveUploadFileResult;
      },

      start: async (p) => {
        const result = await call('drive/upload/start', {
          name: p.name,
          size: p.size,
          sha256_root: p.sha256Root,
          ...optional('parent_path', p.parentPath),
          ...optional('mime_type', p.mimeType),
          ...optional('force', p.force),
        });
        return decodeUploadStart(result);
      },

      commit: async (p) => {
        const result = await call('drive/upload/commit', {
          intent_id: p.intentId,
          etag: p.etag,
        });
        return decodeUploadCommit(result);
      },
    },

    // -- Download --
    download: {
      file: async (p) => {
        // 1. Get signed download URL
        const dlResult = await call('drive/files/download-url', {
          path: p.path,
          ...optional('version', p.version),
        });
        const { url } = decodeDownloadUrl(dlResult);

        // 2. Fetch the file -- stream body, do not buffer
        const authHeaders: Record<string, string> = params.auth.getRequestHeaders
          ? await params.auth.getRequestHeaders()
          : { Authorization: `Bearer ${await params.auth.getAccessToken()}` };

        const response = await fetch(url, { headers: authHeaders });
        if (!response.ok) {
          const text = await response.text();
          throw new Error(`Download failed (HTTP ${response.status}): ${text.slice(0, 200)}`);
        }

        const size = Number(response.headers.get('content-length') ?? '0');
        const mimeType = response.headers.get('content-type');
        const body = response.body;
        if (!body) throw new Error('Download response has no body');

        // 3. Wrap stream with progress tracking if callback provided
        const stream: ReadableStream<Uint8Array> = p.onProgress
          ? (() => {
              let downloaded = 0;
              const reader = body.getReader();
              p.onProgress?.(0, size);
              return new ReadableStream<Uint8Array>({
                async pull(controller) {
                  const { done, value } = await reader.read();
                  if (done) {
                    controller.close();
                    return;
                  }
                  downloaded += value.byteLength;
                  p.onProgress?.(downloaded, size);
                  controller.enqueue(value);
                },
                cancel(reason) {
                  reader.cancel(reason);
                },
              });
            })()
          : (body as ReadableStream<Uint8Array>);

        return { stream, size, mimeType } satisfies DriveDownloadFileResult;
      },
    },

    // -- Files --
    files: {
      metadata: async (p) => {
        const result = await call('drive/files/metadata', { path: p.path });
        return decodeFileMetadata(result);
      },

      metadataBatch: async (p) => {
        const result = await call('drive/files/metadata/batch', {
          paths: [...p.paths],
        });
        return items(result).map(decodePathEntry);
      },

      downloadUrl: async (p) => {
        const result = await call('drive/files/download-url', {
          path: p.path,
          ...optional('version', p.version),
        });
        return decodeDownloadUrl(result);
      },
    },

    // -- Disk usage --
    diskUsage: async () => {
      const result = await call('drive/disk-usage', {});
      return decodeDiskUsage(result);
    },

    // -- Tools (path-based query operations) --
    tools: {
      ls: async (p) => {
        const result = await call('paths/tools/ls', {
          ...optional('path', p?.path),
          ...optional('recursive', p?.recursive),
          ...optional('show_hidden', p?.showHidden),
          ...optional('show_system', p?.showSystem),
        });
        return decodeLsResult(result);
      },

      glob: async (p) => {
        const result = await call('paths/tools/glob', {
          pattern: p.pattern,
          ...optional('path', p.path),
          ...optional('show_hidden', p?.showHidden),
          ...optional('show_system', p?.showSystem),
        });
        return decodeGlobResult(result);
      },

      grep: async (p) => {
        const result = await call('paths/tools/grep', {
          query: p.query,
          paths: [...p.paths],
        });
        return decodeGrepResult(result);
      },

      vsearch: async (p) => {
        const result = await call('paths/tools/vsearch', {
          query: p.query,
          ...optional('top_k', p.topK),
          paths: [...p.paths],
        });
        return decodeVsearchResult(result);
      },

      readFile: async (p) => {
        const result = await call('paths/tools/read', {
          path: p.path,
          ...optional('parts_limit', p.partsLimit),
          ...optional('parts_offset', p.partsOffset),
        });
        return decodeReadFileResult(result);
      },

      writeFile: async (p) => {
        const result = await call('paths/tools/write', {
          path: p.path,
          content: p.content,
          ...optional('expected_etag', p.expectedEtag),
        });
        return decodeWriteResult(result);
      },

      applyPatch: async (p) => {
        const result = await call('paths/tools/apply-patch', {
          path: p.path,
          patch: p.patch,
          ...optional('expected_etag', p.expectedEtag),
        });
        return decodeWriteResult(result);
      },

      appendLines: async (p) => {
        const result = await call('paths/tools/append-lines', {
          path: p.path,
          lines: p.lines.map((line) => ({ id: line.id, line: line.line })),
        });
        return decodeAppendLinesResult(result);
      },

      readLines: async (p) => {
        const result = await call('paths/tools/read-lines', {
          path: p.path,
          ...optional('limit', p.limit),
          ...optional('cursor', p.cursor),
        });
        return decodeReadLinesResult(result);
      },

      biQuery: async (p) => {
        const result = await call('paths/tools/bi-query', {
          query: p.query,
          paths: [...p.paths],
        });
        return decodeBiQueryResult(result);
      },

      inodesQuery: async (p) => {
        const result = await call('paths/tools/inodes-query', {
          query: p.query,
          paths: [...p.paths],
          ...optional('date_start', p.dateStart),
          ...optional('date_end', p.dateEnd),
          ...optional('order_by', p.orderBy),
          ...optional('limit', p.limit),
          ...optional('offset', p.offset),
          ...optional('file_offset', p.fileOffset),
          ...optional('file_limit', p.fileLimit),
        });
        return decodeInodesQueryResult(result);
      },

      tgSearch: async (p) => {
        const result = await call('paths/tools/tg-search', {
          database_path: p.databasePath,
          ...optional('query', p.query),
          ...optional('limit', p.limit),
          ...optional('offset', p.offset),
          ...optional('date_start', p.dateStart),
          ...optional('date_end', p.dateEnd),
          ...optional('order_by', p.orderBy),
        });
        return decodeTgSearchResult(result);
      },

      excelWrite: async (p) => {
        const result = await call('paths/tools/excel-write', {
          path: p.path,
          headers: [...p.headers],
          rows: p.rows.map((row) => [...row]),
          ...optional('sheet_name', p.sheetName),
        });
        return decodeWriteResult(result);
      },

      excelSetCells: async (p) => {
        const result = await call('paths/tools/excel-set-cells', {
          path: p.path,
          sheet: p.sheet,
          cells: p.cells.map((c) => ({ cell: c.cell, value: c.value, bgcolor: c.bgcolor })),
          ...optional(
            'expected',
            p.expected?.map((c) => ({ cell: c.cell, value: c.value }))
          ),
        });
        return decodeExcelSetCellsResult(result);
      },

      excelReadCells: async (p) => {
        const result = await call('paths/tools/excel-read-cells', {
          path: p.path,
          sheet: p.sheet,
          cells: [...p.cells],
        });
        return decodeExcelReadCellsResult(result);
      },
    },

    // -- Database --
    db,

    // -- Crontab --
    crontab,

    // -- Session --
    session,
  };
};
