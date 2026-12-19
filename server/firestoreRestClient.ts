import { loadFirebaseConfig } from './security';

export interface FirestoreRestOptions {
  idToken: string;
}

type FirestoreValue =
  | { stringValue: string }
  | { booleanValue: boolean }
  | { integerValue: string }
  | { doubleValue: number }
  | { timestampValue: string }
  | { arrayValue: { values?: FirestoreValue[] } }
  | { mapValue: { fields?: Record<string, FirestoreValue> } }
  | { nullValue: null };

function encodeValue(val: unknown): FirestoreValue {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'string') return { stringValue: val };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map(encodeValue) } };
  }
  if (typeof val === 'object') {
    const fields: Record<string, FirestoreValue> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (v !== undefined) {
        fields[k] = encodeValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function decodeValue(val: FirestoreValue | undefined): unknown {
  if (!val) return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('booleanValue' in val) return val.booleanValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return val.doubleValue;
  if ('timestampValue' in val) return val.timestampValue;
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) return (val.arrayValue.values ?? []).map((v) => decodeValue(v));
  if ('mapValue' in val) {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val.mapValue.fields ?? {})) {
      out[k] = decodeValue(v);
    }
    return out;
  }
  return undefined;
}

function encodeFields(obj: Record<string, unknown>): Record<string, FirestoreValue> {
  const fields: Record<string, FirestoreValue> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v !== undefined) {
      fields[k] = encodeValue(v);
    }
  }
  return fields;
}

function decodeDocument(doc: { name?: string; fields?: Record<string, FirestoreValue> }): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(doc.fields ?? {})) {
    out[k] = decodeValue(v);
  }
  if (!out.id && doc.name) {
    out.id = doc.name.split('/').pop();
  }
  return out;
}

function getBaseUrls() {
  const cfg = loadFirebaseConfig();
  if (!cfg) {
    throw new Error('Firebase configuration is missing on the server.');
  }
  const dbId = cfg.firestoreDatabaseId || '(default)';
  const docRoot = `projects/${cfg.projectId}/databases/${dbId}/documents`;
  const apiBase = `https://firestore.googleapis.com/v1/${docRoot}`;
  return { docRoot, apiBase };
}

export async function firestoreRestCreateDoc(
  idToken: string,
  docPath: string,
  data: Record<string, unknown>,
  serverTimestampFields: string[] = ['createdAt', 'updatedAt']
): Promise<void> {
  const { docRoot, apiBase } = getBaseUrls();
  const body = {
    writes: [
      {
        update: {
          name: `${docRoot}/${docPath}`,
          fields: encodeFields(data),
        },
        currentDocument: { exists: false },
        updateTransforms: serverTimestampFields.map((fieldPath) => ({
          fieldPath,
          setToServerValue: 'REQUEST_TIME',
        })),
      },
    ],
  };

  const resp = await fetch(`${apiBase}:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Firestore create (${docPath}) failed (${resp.status}): ${errText}`);
  }
}

export async function firestoreRestUpdateDoc(
  idToken: string,
  docPath: string,
  updates: Record<string, unknown>,
  includeUpdatedAt = true
): Promise<void> {
  const { docRoot, apiBase } = getBaseUrls();
  const cleanUpdates: Record<string, unknown> = {};
  const fieldPaths: string[] = [];
  for (const [k, v] of Object.entries(updates)) {
    if (v !== undefined) {
      cleanUpdates[k] = v;
      fieldPaths.push(k);
    }
  }

  const updateTransforms = includeUpdatedAt
    ? [{ fieldPath: 'updatedAt', setToServerValue: 'REQUEST_TIME' }]
    : [];

  const body = {
    writes: [
      {
        update: {
          name: `${docRoot}/${docPath}`,
          fields: encodeFields(cleanUpdates),
        },
        updateMask: {
          fieldPaths,
        },
        currentDocument: { exists: true },
        updateTransforms,
      },
    ],
  };

  const resp = await fetch(`${apiBase}:commit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Firestore update (${docPath}) failed (${resp.status}): ${errText}`);
  }
}

export async function firestoreRestGetDoc(
  idToken: string,
  docPath: string
): Promise<Record<string, unknown> | null> {
  const { apiBase } = getBaseUrls();
  const resp = await fetch(`${apiBase}/${docPath}`, {
    headers: { Authorization: `Bearer ${idToken}` },
    signal: AbortSignal.timeout(8000),
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Firestore get (${docPath}) failed (${resp.status}): ${errText}`);
  }
  const json = (await resp.json()) as { name?: string; fields?: Record<string, FirestoreValue> };
  return decodeDocument(json);
}

export interface SimpleWhereClause {
  field: string;
  op: 'EQUAL' | 'IN';
  value: unknown;
}

export async function firestoreRestQueryCollection(
  idToken: string,
  collectionId: string,
  options: {
    filters?: SimpleWhereClause[];
    limitCount?: number;
  } = {}
): Promise<Array<Record<string, unknown>>> {
  const { apiBase } = getBaseUrls();
  const filterClauses = (options.filters ?? []).map((f) => ({
    fieldFilter: {
      field: { fieldPath: f.field },
      op: f.op,
      value: encodeValue(f.value),
    },
  }));

  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId }],
    limit: options.limitCount ?? 50,
  };

  if (filterClauses.length === 1) {
    structuredQuery.where = filterClauses[0];
  } else if (filterClauses.length > 1) {
    structuredQuery.where = {
      compositeFilter: {
        op: 'AND',
        filters: filterClauses,
      },
    };
  }

  const resp = await fetch(`${apiBase}:runQuery`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({ structuredQuery }),
    signal: AbortSignal.timeout(8000),
  });

  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`Firestore query (${collectionId}) failed (${resp.status}): ${errText}`);
  }

  const rows = (await resp.json()) as Array<{
    document?: { name?: string; fields?: Record<string, FirestoreValue> };
  }>;
  return rows
    .filter((r) => Boolean(r.document))
    .map((r) => decodeDocument(r.document!));
}
