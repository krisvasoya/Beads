import type { SqlDatabase } from '../db/driver';
import {
  applySyncResponseAtomically,
  getOutboxCounts,
  prepareNextSyncBatch,
  recoverInFlightOutbox,
} from '../db/offlineMutations';
import { MAX_SYNC_OPERATIONS } from '../domain/outboxMerge';
import type { StoredPairingConfig, SyncSnapshot } from '../types/sync';
import { savePairingConfig } from './pairingStore';
import { syncWithDesktop, type FetchLike } from './syncClient';

export interface SyncRunOutcome {
  skippedAlreadyRunning: boolean;
  appliedCount: number;
  attentionCount: number;
  batchesRun: number;
  latestSnapshot: SyncSnapshot | null;
}

export interface SyncCoordinator {
  isRunning(): boolean;
  runSync(
    db: SqlDatabase,
    cfg: StoredPairingConfig,
    token: string,
    fetchFn?: FetchLike,
  ): Promise<SyncRunOutcome>;
}

/**
 * Ensures only one sync runs at a time, sends at most `MAX_SYNC_OPERATIONS` (500)
 * in dependency order per request, loops across batches until pending entries are
 * drained, and recovers interrupted `IN_FLIGHT` entries cleanly on failure.
 */
export function createSyncCoordinator(): SyncCoordinator {
  let running = false;

  return {
    isRunning: () => running,
    runSync: async (
      db: SqlDatabase,
      cfg: StoredPairingConfig,
      token: string,
      fetchFn: FetchLike = fetch,
    ): Promise<SyncRunOutcome> => {
      if (running) {
        return {
          skippedAlreadyRunning: true,
          appliedCount: 0,
          attentionCount: 0,
          batchesRun: 0,
          latestSnapshot: null,
        };
      }

      running = true;
      let totalApplied = 0;
      let totalAttention = 0;
      let batchesRun = 0;
      let latestSnapshot: SyncSnapshot | null = null;

      try {
        while (true) {
          const ops = await prepareNextSyncBatch(db, MAX_SYNC_OPERATIONS);
          const resp = await syncWithDesktop(cfg.ip, cfg.port, token, ops, fetchFn);
          const reconciled = await applySyncResponseAtomically(db, resp, cfg.prefix);

          batchesRun += 1;
          totalApplied += reconciled.appliedCount;
          totalAttention += reconciled.attentionCount;
          latestSnapshot = resp.snapshot;

          const updatedConfig: StoredPairingConfig = {
            ...cfg,
            shopName: resp.snapshot.profile.shopName || cfg.shopName,
            lastSyncAt: resp.snapshot.generatedAt,
          };
          await savePairingConfig(db, updatedConfig);

          const remaining = await getOutboxCounts(db);
          // Continue batching only when there are still pending items AND we actually made progress
          if (remaining.pending === 0 || ops.length === 0 || reconciled.appliedCount === 0) {
            break;
          }
          if (batchesRun >= 200) {
            break;
          }
        }

        return {
          skippedAlreadyRunning: false,
          appliedCount: totalApplied,
          attentionCount: totalAttention,
          batchesRun,
          latestSnapshot,
        };
      } catch (err) {
        await recoverInFlightOutbox(db).catch(() => {});
        throw err;
      } finally {
        running = false;
      }
    },
  };
}

export const appSyncCoordinator = createSyncCoordinator();
