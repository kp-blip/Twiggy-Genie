import { query } from '../db';
import { OrderStatus } from '../types';

export const SIMULATOR_INTERVAL_MS = 15_000;

let simulatorTimer: NodeJS.Timeout | null = null;
let isTicking = false;

export interface SimulatedTransition {
  id: string;
  status: OrderStatus;
}

/**
 * Advances all active (non-terminal) orders by one stage:
 *   PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED
 */
export async function advanceActiveOrders(): Promise<SimulatedTransition[]> {
  if (isTicking) return [];
  isTicking = true;
  try {
    const result = await query<SimulatedTransition>(
      `
      UPDATE orders
      SET
        status = CASE status
          WHEN 'PLACED' THEN 'ACCEPTED'
          WHEN 'ACCEPTED' THEN 'PREPARING'
          WHEN 'PREPARING' THEN 'OUT_FOR_DELIVERY'
          WHEN 'OUT_FOR_DELIVERY' THEN 'DELIVERED'
        END,
        updated_at = NOW()
      WHERE status IN ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY')
      RETURNING id, status
      `
    );
    return result.rows;
  } finally {
    isTicking = false;
  }
}

export function startOrderSimulator(intervalMs = SIMULATOR_INTERVAL_MS): void {
  if (simulatorTimer) return;

  simulatorTimer = setInterval(async () => {
    try {
      const updated = await advanceActiveOrders();
      if (updated.length > 0) {
        console.log(
          `[OrderSimulator] Advanced ${updated.length} order(s):`,
          updated.map((o) => `${o.id}->${o.status}`).join(', ')
        );
      }
    } catch (error) {
      console.error(
        '[OrderSimulator] Failed to advance orders:',
        error instanceof Error ? error.message : error
      );
    }
  }, intervalMs);

  // Do not keep the Node process alive solely for this background timer
  if (typeof simulatorTimer.unref === 'function') {
    simulatorTimer.unref();
  }

  console.log(`[OrderSimulator] Started (interval: ${intervalMs}ms).`);
}

export function stopOrderSimulator(): void {
  if (!simulatorTimer) return;
  clearInterval(simulatorTimer);
  simulatorTimer = null;
  console.log('[OrderSimulator] Stopped.');
}
