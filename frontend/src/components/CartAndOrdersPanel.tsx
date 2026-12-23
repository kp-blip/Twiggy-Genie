import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Minus,
  Package,
  Plus,
  ShoppingBag,
  Trash2,
  XCircle,
} from 'lucide-react';
import React from 'react';
import {
  ORDER_STAGES,
  type CartSummary,
  type OrderRecord,
  type OrderStatus,
} from '../types';

const STAGE_LABELS: Record<OrderStatus, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
};

const CANCELLABLE_SET = new Set<OrderStatus>(['PLACED', 'ACCEPTED', 'PREPARING']);

interface CartAndOrdersPanelProps {
  cart: CartSummary | null;
  orders: OrderRecord[];
  cartBusyDishId: string | null;
  cancellingOrderId: string | null;
  isPreviewing: boolean;
  onUpdateQty: (dishId: string, quantity: number) => void;
  onRemoveItem: (dishId: string) => void;
  onClearCart: () => void;
  onPreviewCheckout: () => void;
  onCancelOrder: (orderId: string) => void;
}

export const CartAndOrdersPanel: React.FC<CartAndOrdersPanelProps> = ({
  cart,
  orders,
  cartBusyDishId,
  cancellingOrderId,
  isPreviewing,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
  onPreviewCheckout,
  onCancelOrder,
}) => {
  const hasItems = Boolean(cart && cart.items.length > 0);
  const isHighBudget = Boolean(cart && cart.total > 2000);

  return (
    <div className="flex h-full min-h-0 flex-col divide-y divide-stone-200 overflow-y-auto bg-stone-50/70">
      {/* Live Cart Section */}
      <section className="p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-4 w-4 text-orange-600" />
            <h2 className="font-display text-sm font-bold text-stone-900">
              Live Cart
            </h2>
            {cart && cart.item_count > 0 && (
              <span className="rounded-full bg-orange-100 px-2 py-0.5 text-[11px] font-bold text-orange-700">
                {cart.item_count}
              </span>
            )}
          </div>
          {hasItems && (
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs font-medium text-stone-500 hover:text-red-600"
            >
              Clear
            </button>
          )}
        </div>

        {!hasItems || !cart ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/80 px-4 py-7 text-center">
            <ShoppingBag className="mx-auto mb-2 h-7 w-7 text-stone-300" />
            <p className="text-xs font-medium text-stone-500">Your cart is empty</p>
            <p className="mt-0.5 text-[11px] text-stone-400">
              Ask Genie to add dishes or use Browse Menu.
            </p>
          </div>
        ) : (
          <div className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
            {cart.restaurant && (
              <div className="flex items-center justify-between border-b border-stone-100 pb-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-stone-900">
                    {cart.restaurant.name}
                  </p>
                  <p className="text-[11px] text-stone-500">{cart.restaurant.city}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <span
                    className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      cart.restaurant.is_open
                        ? 'bg-emerald-50 text-emerald-700'
                        : 'bg-red-50 text-red-700'
                    }`}
                  >
                    {cart.restaurant.is_open ? 'OPEN' : 'CLOSED'}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-stone-100 px-2 py-0.5 text-[10px] font-medium text-stone-600">
                    <Clock className="h-3 w-3" />
                    {cart.eta_minutes}m
                  </span>
                </div>
              </div>
            )}

            <div className="space-y-2.5">
              {cart.items.map((item) => {
                const busy = cartBusyDishId === item.dish_id;
                return (
                  <div
                    key={item.dish_id}
                    className="flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-stone-800">
                        {item.dish_name}
                      </p>
                      <p className="text-[10px] text-stone-400">
                        ₹{item.unit_price} each •{' '}
                        <span className="uppercase">{item.veg_type}</span>
                        {item.jain_friendly ? ' • Jain' : ''}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <div className="flex items-center rounded-lg border border-stone-200 bg-stone-50">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onUpdateQty(item.dish_id, item.quantity - 1)}
                          className="p-1 text-stone-600 hover:text-orange-600 disabled:opacity-40"
                          aria-label="Decrease quantity"
                        >
                          <Minus className="h-3 w-3" />
                        </button>
                        <span className="min-w-[1.5rem] text-center font-semibold text-stone-800">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onUpdateQty(item.dish_id, item.quantity + 1)}
                          className="p-1 text-stone-600 hover:text-orange-600 disabled:opacity-40"
                          aria-label="Increase quantity"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      </div>
                      <span className="w-12 text-right font-semibold text-stone-800">
                        ₹{item.line_total}
                      </span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onRemoveItem(item.dish_id)}
                        className="rounded-md p-1 text-stone-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-40"
                        aria-label="Remove item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="space-y-1 border-t border-stone-100 pt-2.5 text-xs">
              <div className="flex justify-between text-stone-600">
                <span>Subtotal</span>
                <span>₹{cart.subtotal}</span>
              </div>
              <div className="flex justify-between text-stone-600">
                <span>
                  Delivery fee{' '}
                  {cart.delivery_fee > 0 && (
                    <span className="text-[10px] text-stone-400">
                      (free above ₹{cart.free_delivery_threshold})
                    </span>
                  )}
                </span>
                <span
                  className={
                    cart.delivery_fee === 0 ? 'font-semibold text-emerald-600' : ''
                  }
                >
                  {cart.delivery_fee === 0 ? 'FREE' : `₹${cart.delivery_fee}`}
                </span>
              </div>
              <div className="flex justify-between pt-1 text-sm font-bold text-stone-900">
                <span>Total</span>
                <span>₹{cart.total}</span>
              </div>
            </div>

            {(cart.exceeds_user_budget || isHighBudget) && (
              <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  {cart.budget_warning ??
                    (isHighBudget
                      ? 'Order total exceeds ₹2,000 and requires explicit confirmation.'
                      : 'Order total exceeds your budget.')}
                </span>
              </div>
            )}

            <button
              type="button"
              disabled={isPreviewing || !cart.restaurant?.is_open}
              onClick={onPreviewCheckout}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 py-2.5 text-xs font-bold text-white transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-stone-300"
            >
              {isPreviewing ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  Validating Order...
                </>
              ) : (
                <>Preview &amp; Confirm Order (₹{cart.total})</>
              )}
            </button>
          </div>
        )}
      </section>

      {/* Live Order Tracker Section */}
      <section className="flex-1 p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Package className="h-4 w-4 text-orange-600" />
            <h2 className="font-display text-sm font-bold text-stone-900">
              Live Order Tracker
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-600">
            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
            Live 5s poll
          </span>
        </div>

        {orders.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/80 px-4 py-7 text-center">
            <Package className="mx-auto mb-2 h-7 w-7 text-stone-300" />
            <p className="text-xs font-medium text-stone-500">No orders yet</p>
            <p className="mt-0.5 text-[11px] text-stone-400">
              Placed orders progress automatically every 15 seconds.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const stageIndex = ORDER_STAGES.indexOf(order.status);
              const isCancelled = order.status === 'CANCELLED';
              const isDelivered = order.status === 'DELIVERED';
              const canCancel = CANCELLABLE_SET.has(order.status);

              return (
                <div
                  key={order.id}
                  className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-stone-900">
                        {order.restaurant_name ?? order.restaurant_id}
                      </p>
                      <p className="font-mono text-[10px] text-stone-400">
                        #{order.id.slice(0, 8)} • ₹{order.total_amount}
                        {order.eta_minutes ? ` • ETA ${order.eta_minutes}m` : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${
                        isCancelled
                          ? 'bg-red-50 text-red-700'
                          : isDelivered
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-orange-50 text-orange-700'
                      }`}
                    >
                      {order.status}
                    </span>
                  </div>

                  {isCancelled ? (
                    <div className="flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
                      <XCircle className="h-4 w-4 shrink-0" />
                      Order was cancelled
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1">
                        {ORDER_STAGES.map((stage, idx) => {
                          const completed = stageIndex >= idx;
                          const current = stageIndex === idx;
                          return (
                            <div
                              key={stage}
                              className={`h-1.5 flex-1 rounded-full transition-all duration-500 ${
                                completed
                                  ? current && !isDelivered
                                    ? 'animate-pulse bg-orange-500'
                                    : isDelivered
                                      ? 'bg-emerald-500'
                                      : 'bg-orange-500'
                                  : 'bg-stone-200'
                              }`}
                            />
                          );
                        })}
                      </div>
                      <div className="flex justify-between text-[9px] font-medium text-stone-500">
                        {ORDER_STAGES.map((stage, idx) => (
                          <span
                            key={stage}
                            className={
                              stageIndex === idx
                                ? 'font-bold text-orange-600'
                                : stageIndex > idx
                                  ? 'text-stone-700'
                                  : 'text-stone-400'
                            }
                          >
                            {STAGE_LABELS[stage]}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="text-[11px] text-stone-500">
                    {order.items
                      .map((item) => `${item.quantity}× ${item.dish_name}`)
                      .join(', ')}
                  </div>

                  <div className="flex items-center justify-between pt-0.5">
                    {isDelivered ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Delivered
                      </span>
                    ) : (
                      <span className="text-[10px] text-stone-400">
                        {canCancel
                          ? 'Cancellation available before dispatch'
                          : isCancelled
                            ? ''
                            : 'Cannot cancel once out for delivery'}
                      </span>
                    )}

                    {canCancel && (
                      <button
                        type="button"
                        disabled={cancellingOrderId === order.id}
                        onClick={() => onCancelOrder(order.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-[11px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                      >
                        {cancellingOrderId === order.id && (
                          <Loader2 className="h-3 w-3 animate-spin" />
                        )}
                        Cancel Order
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
