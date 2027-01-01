import type { OutboxAction, OutboxEntity, OutboxEntryRow, SyncOperationInput } from '../types/sync';

export const MAX_SYNC_OPERATIONS = 500;

/**
 * Matches desktop `operation_priority` (`src-tauri/src/sync/ops.rs`):
 * 1. customer/buyer/product/expense create or update
 * 2. invoice create
 * 3. payment create
 * 4. deletes
 */
export function syncOperationPriority(entry: {
  entity: OutboxEntity | string;
  action: OutboxAction | string;
}): number {
  const entity = entry.entity.toLowerCase();
  const action = entry.action.toLowerCase();
  if (
    (entity === 'customer' || entity === 'buyer' || entity === 'product' || entity === 'expense') &&
    (action === 'create' || action === 'update')
  ) {
    return 1;
  }
  if (entity === 'invoice' && action === 'create') return 2;
  if (entity === 'payment' && action === 'create') return 3;
  if (action === 'delete') return 4;
  return 5;
}

/**
 * Merges pending outbox changes into at most ONE operation per `(entity, entityId)`:
 * - create + update -> create (latest payload)
 * - update + update -> update (keeps first baseUpdatedAt, latest payload)
 * - create + delete -> nothing (dropped)
 * - update + delete -> delete (keeps first baseUpdatedAt)
 * Returns merged entries sorted in strict desktop dependency order.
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
  return out.sort(
    (a, b) => syncOperationPriority(a) - syncOperationPriority(b) || a.createdAt.localeCompare(b.createdAt),
  );
}

export function outboxEntriesToSyncOperations(
  entries: OutboxEntryRow[],
  maxOperations: number = MAX_SYNC_OPERATIONS,
): SyncOperationInput[] {
  return mergePendingOutboxEntries(entries)
    .slice(0, maxOperations)
    .map((entry) => ({
      opId: entry.id,
      entity: entry.entity,
      action: entry.action,
      entityId: entry.entityId,
      baseUpdatedAt: entry.baseUpdatedAt,
      payload: JSON.parse(entry.payloadJson) as Record<string, unknown>,
    }));
}
