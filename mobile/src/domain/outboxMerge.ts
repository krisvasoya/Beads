import type { OutboxEntryRow, SyncOperationInput } from '../types/sync';

/**
 * Merges pending outbox changes into at most ONE operation per `(entity, entityId)`:
 * - create + update -> create (latest payload)
 * - update + update -> update (keeps first baseUpdatedAt, latest payload)
 * - create + delete -> nothing (dropped)
 * - update + delete -> delete (keeps first baseUpdatedAt)
 */
export function mergePendingOutboxEntries(entries: OutboxEntryRow[]): OutboxEntryRow[] {
  const pendingOnly = entries
    .filter((e) => e.status === 'PENDING')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const mergedByKey = new Map<string, OutboxEntryRow | null>();

  for (const op of pendingOnly) {
    const key = `${op.entity}:${op.entityId}`;
    const existing = mergedByKey.get(key);

    if (existing === undefined) {
      mergedByKey.set(key, { ...op });
      continue;
    }

    if (existing === null) {
      // Previously cancelled by create + delete; a subsequent create starts fresh
      if (op.action === 'create') {
        mergedByKey.set(key, { ...op });
      }
      continue;
    }

    if (existing.action === 'create' && op.action === 'update') {
      mergedByKey.set(key, {
        ...existing,
        payloadJson: op.payloadJson,
        updatedAt: op.updatedAt,
      });
    } else if (existing.action === 'create' && op.action === 'delete') {
      mergedByKey.set(key, null);
    } else if (existing.action === 'update' && op.action === 'update') {
      mergedByKey.set(key, {
        ...existing,
        payloadJson: op.payloadJson,
        updatedAt: op.updatedAt,
      });
    } else if (existing.action === 'update' && op.action === 'delete') {
      mergedByKey.set(key, {
        ...existing,
        action: 'delete',
        payloadJson: '{}',
        updatedAt: op.updatedAt,
      });
    } else {
      mergedByKey.set(key, {
        ...existing,
        action: op.action,
        payloadJson: op.payloadJson,
        updatedAt: op.updatedAt,
      });
    }
  }

  const out: OutboxEntryRow[] = [];
  for (const val of mergedByKey.values()) {
    if (val) {
      out.push(val);
    }
  }
  return out.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function outboxEntriesToSyncOperations(entries: OutboxEntryRow[]): SyncOperationInput[] {
  return mergePendingOutboxEntries(entries).map((entry) => ({
    opId: entry.id,
    entity: entry.entity,
    action: entry.action,
    entityId: entry.entityId,
    baseUpdatedAt: entry.baseUpdatedAt,
    payload: JSON.parse(entry.payloadJson) as Record<string, unknown>,
  }));
}
