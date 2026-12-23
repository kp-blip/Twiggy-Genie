import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import React, { useState } from 'react';
import type { OrderPreview } from '../types';

interface OrderPreviewCardProps {
  preview: OrderPreview;
  status?: 'pending' | 'confirmed' | 'dismissed';
  isPlacing: boolean;
  onConfirm: (preview: OrderPreview, highBudgetConfirmed: boolean) => void;
  onDismiss?: () => void;
}

export const OrderPreviewCard: React.FC<OrderPreviewCardProps> = ({
  preview,
  status = 'pending',
  isPlacing,
  onConfirm,
  onDismiss,
}) => {
  const [highBudgetChecked, setHighBudgetChecked] = useState(false);
  const canConfirm =
    status === 'pending' &&
    !isPlacing &&
    (!preview.requires_high_budget_confirmation || highBudgetChecked);

  return (
    <div className="overflow-hidden rounded-2xl border border-orange-200 bg-white shadow-sm">
      <div className="flex items-center justify-between bg-gradient-to-r from-orange-500 to-amber-500 px-4 py-2.5 text-white">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" />
          <span className="font-display text-sm font-bold">
            Order Preview & Confirmation
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-full bg-white/20 px-2 py-0.5 text-[11px] font-medium">
            <Clock className="h-3 w-3" />
            {preview.eta_minutes} min ETA
          </span>
          {status === 'pending' && onDismiss && (
            <button
              type="button"
              onClick={onDismiss}
              className="rounded-full p-0.5 hover:bg-white/20"
              aria-label="Dismiss preview"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3 p-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-sm font-semibold text-stone-900">
              {preview.restaurant.name}
            </p>
            <p className="flex items-center gap-1 text-xs text-stone-500">
              <MapPin className="h-3 w-3" />
              {preview.delivery_address}
            </p>
          </div>
          <span className="rounded-md bg-stone-100 px-2 py-0.5 font-mono text-[10px] text-stone-500">
            #{preview.confirmation_id.slice(0, 8)}
          </span>
        </div>

        <div className="divide-y divide-stone-100 rounded-xl border border-stone-100 bg-stone-50/70 px-3">
          {preview.items.map((item) => (
            <div
              key={item.dish_id}
              className="flex items-center justify-between py-2 text-xs"
            >
              <div className="min-w-0">
                <span className="font-medium text-stone-800">
                  {item.quantity}× {item.dish_name}
                </span>
                <span className="ml-1.5 text-[10px] text-stone-400 uppercase">
                  {item.veg_type}
                </span>
              </div>
              <span className="shrink-0 font-semibold text-stone-800">
                ₹{item.line_total}
              </span>
            </div>
          ))}
        </div>

        <div className="space-y-1 text-xs">
          <div className="flex justify-between text-stone-600">
            <span>Subtotal</span>
            <span>₹{preview.subtotal}</span>
          </div>
          <div className="flex justify-between text-stone-600">
            <span>Delivery fee</span>
            <span className={preview.delivery_fee === 0 ? 'font-medium text-emerald-600' : ''}>
              {preview.delivery_fee === 0 ? 'FREE' : `₹${preview.delivery_fee}`}
            </span>
          </div>
          <div className="flex justify-between border-t border-stone-100 pt-1.5 text-sm font-bold text-stone-900">
            <span>Total</span>
            <span>₹{preview.total}</span>
          </div>
        </div>

        {(preview.exceeds_user_budget || preview.requires_high_budget_confirmation) && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-1">
                {preview.budget_warning && <p>{preview.budget_warning}</p>}
                {preview.requires_high_budget_confirmation && status === 'pending' && (
                  <label className="mt-1.5 flex cursor-pointer items-center gap-2 font-medium text-amber-950">
                    <input
                      type="checkbox"
                      checked={highBudgetChecked}
                      onChange={(e) => setHighBudgetChecked(e.target.checked)}
                      className="h-3.5 w-3.5 rounded border-amber-400 accent-orange-600"
                    />
                    I confirm placing this high-budget order over ₹2,000
                  </label>
                )}
              </div>
            </div>
          </div>
        )}

        {status === 'confirmed' ? (
          <div className="flex items-center justify-center gap-2 rounded-xl bg-emerald-50 py-2.5 text-xs font-semibold text-emerald-700">
            <CheckCircle2 className="h-4 w-4" />
            Order Confirmed & Placed
          </div>
        ) : status === 'dismissed' ? (
          <div className="rounded-xl bg-stone-100 py-2 text-center text-xs text-stone-500">
            Preview dismissed
          </div>
        ) : (
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() => onConfirm(preview, highBudgetChecked)}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-stone-300"
          >
            {isPlacing ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Placing Order...
              </>
            ) : (
              <>Confirm & Place Order (₹{preview.total})</>
            )}
          </button>
        )}
      </div>
    </div>
  );
};
