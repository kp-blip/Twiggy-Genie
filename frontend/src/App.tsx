import {
  AlertCircle,
  CheckCircle2,
  LogOut,
  MessageSquareText,
  RotateCcw,
  Settings,
  Store,
  Utensils,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  authApi,
  commerceApi,
  streamChatMessage,
} from './api/client';
import { AuthScreen } from './components/AuthScreen';
import { BrowsePanel } from './components/BrowsePanel';
import { CartAndOrdersPanel } from './components/CartAndOrdersPanel';
import { ChatPanel } from './components/ChatPanel';
import { ProfileModal } from './components/ProfileModal';
import type {
  CartSummary,
  ChatMessage,
  OrderPreview,
  OrderRecord,
  UserProfile,
} from './types';

const TOKEN_STORAGE_KEY = 'twiggy_genie_token';

interface Toast {
  id: number;
  type: 'success' | 'error';
  text: string;
}

export function App() {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY)
  );
  const [user, setUser] = useState<UserProfile | null>(null);
  const [bootstrapping, setBootstrapping] = useState(Boolean(token));

  const [activeTab, setActiveTab] = useState<'chat' | 'browse'>('chat');
  const [showProfileModal, setShowProfileModal] = useState(false);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isSending, setIsSending] = useState(false);

  const [cart, setCart] = useState<CartSummary | null>(null);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [cartBusyDishId, setCartBusyDishId] = useState<string | null>(null);
  const [cancellingOrderId, setCancellingOrderId] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);

  const [toast, setToast] = useState<Toast | null>(null);

  const showToast = useCallback((type: 'success' | 'error', text: string) => {
    const id = Date.now();
    setToast({ id, type, text });
    window.setTimeout(() => {
      setToast((prev) => (prev?.id === id ? null : prev));
    }, 4500);
  }, []);

  const refreshCart = useCallback(
    async (authToken: string) => {
      try {
        const data = await commerceApi.getCart(authToken);
        setCart(data);
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setUser(null);
        }
      }
    },
    []
  );

  const refreshOrders = useCallback(async (authToken: string) => {
    try {
      const data = await commerceApi.listOrders(authToken);
      setOrders(data.orders);
    } catch {
      // Ignore transient poll errors
    }
  }, []);

  // Hydrate existing session on mount
  useEffect(() => {
    if (!token) {
      setBootstrapping(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const res = await authApi.getProfile(token);
        if (cancelled) return;
        setUser(res.user);
        await Promise.all([refreshCart(token), refreshOrders(token)]);
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_STORAGE_KEY);
          setToken(null);
          setUser(null);
        }
      } finally {
        if (!cancelled) setBootstrapping(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, refreshCart, refreshOrders]);

  // Live 5s polling for Order Status Simulator progression
  useEffect(() => {
    if (!token || !user) return;
    const interval = window.setInterval(() => {
      refreshOrders(token);
    }, 5000);
    return () => window.clearInterval(interval);
  }, [token, user, refreshOrders]);

  const handleAuthenticated = (newToken: string, newUser: UserProfile) => {
    localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
    setMessages([]);
    refreshCart(newToken);
    refreshOrders(newToken);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken(null);
    setUser(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
  };

  const handleNewChat = async () => {
    if (!token) return;
    setMessages([]);
    try {
      await commerceApi.resetChatHistory(token);
      showToast('success', 'Started a fresh conversation');
    } catch {
      // Non-fatal
    }
  };

  const handleSendMessage = async (text: string) => {
    if (!token || isSending) return;

    const userMsgId = `u-${Date.now()}`;
    const assistantMsgId = `a-${Date.now() + 1}`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', text, createdAt: Date.now() },
      {
        id: assistantMsgId,
        role: 'assistant',
        text: '',
        toolTraces: [],
        isStreaming: true,
        createdAt: Date.now() + 1,
      },
    ]);
    setIsSending(true);

    try {
      await streamChatMessage(token, text, {
        onToolCall: (call) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    toolTraces: [
                      ...(m.toolTraces ?? []),
                      {
                        id: call.id,
                        name: call.name,
                        args: call.args,
                        status: 'running',
                      },
                    ],
                  }
                : m
            )
          );
        },
        onToolResult: (res) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    toolTraces: (m.toolTraces ?? []).map((t) =>
                      t.id === res.id
                        ? {
                            ...t,
                            result: res.result,
                            isError: res.isError,
                            status: 'done',
                          }
                        : t
                    ),
                  }
                : m
            )
          );
          if (!res.isError && ['add_to_cart', 'place_order'].includes(res.name)) {
            refreshCart(token);
          }
          if (!res.isError && ['place_order', 'cancel_order'].includes(res.name)) {
            refreshOrders(token);
          }
        },
        onOrderPreview: (preview) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, preview, previewStatus: 'pending' }
                : m
            )
          );
        },
        onText: (delta) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, text: m.text + delta } : m
            )
          );
        },
        onDone: (data) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, isStreaming: false } : m
            )
          );
          if (data.cart_updated) refreshCart(token);
          if (data.order_updated) refreshOrders(token);
        },
        onError: (errData) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? { ...m, isStreaming: false, error: errData.error }
                : m
            )
          );
        },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to stream response';
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantMsgId ? { ...m, isStreaming: false, error: msg } : m
        )
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleAddToCart = async (dishId: string) => {
    if (!token) return;
    try {
      const updated = await commerceApi.addToCart(token, dishId, 1);
      setCart(updated);
      showToast('success', 'Added item to cart');
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not add item to cart'
      );
    }
  };

  const handleUpdateQty = async (dishId: string, quantity: number) => {
    if (!token) return;
    setCartBusyDishId(dishId);
    try {
      const updated = await commerceApi.updateCartItem(token, dishId, quantity);
      setCart(updated);
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to update cart item'
      );
    } finally {
      setCartBusyDishId(null);
    }
  };

  const handleRemoveItem = async (dishId: string) => {
    if (!token) return;
    setCartBusyDishId(dishId);
    try {
      const updated = await commerceApi.removeCartItem(token, dishId);
      setCart(updated);
      showToast('success', 'Removed item from cart');
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to remove item'
      );
    } finally {
      setCartBusyDishId(null);
    }
  };

  const handleClearCart = async () => {
    if (!token) return;
    try {
      const updated = await commerceApi.clearCart(token);
      setCart(updated);
      showToast('success', 'Cart cleared');
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to clear cart'
      );
    }
  };

  const handlePreviewCheckout = async () => {
    if (!token) return;
    setIsPreviewing(true);
    try {
      const preview = await commerceApi.previewOrder(token);
      setActiveTab('chat');
      setMessages((prev) => [
        ...prev,
        {
          id: `preview-${Date.now()}`,
          role: 'assistant',
          text: `Here is your validated order preview from **${preview.restaurant.name}**. Review the breakdown and confirm below to place your order.`,
          preview,
          previewStatus: 'pending',
          createdAt: Date.now(),
        },
      ]);
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to preview order'
      );
    } finally {
      setIsPreviewing(false);
    }
  };

  const handleConfirmPreview = async (
    messageId: string,
    preview: OrderPreview,
    highBudgetConfirmed: boolean
  ) => {
    if (!token) return;
    setIsPlacingOrder(true);
    try {
      const res = await commerceApi.placeOrder(
        token,
        preview.confirmation_id,
        highBudgetConfirmed
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId ? { ...m, previewStatus: 'confirmed' } : m
        )
      );
      showToast(
        'success',
        `Order #${res.order.id.slice(0, 8)} placed! Status: ${res.order.status}`
      );
      await Promise.all([refreshCart(token), refreshOrders(token)]);
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Failed to place order'
      );
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const handleDismissPreview = (messageId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === messageId ? { ...m, previewStatus: 'dismissed' } : m
      )
    );
  };

  const handleCancelOrder = async (orderId: string) => {
    if (!token) return;
    setCancellingOrderId(orderId);
    try {
      await commerceApi.cancelOrder(token, orderId);
      showToast('success', 'Order cancelled');
      await refreshOrders(token);
    } catch (err) {
      showToast(
        'error',
        err instanceof ApiError ? err.message : 'Could not cancel order'
      );
    } finally {
      setCancellingOrderId(null);
    }
  };

  if (bootstrapping) {
    return (
      <div className="flex h-screen items-center justify-center bg-stone-50 text-sm text-stone-500">
        Loading Twiggy Genie...
      </div>
    );
  }

  if (!token || !user) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-stone-100">
      {/* Top Navbar */}
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-stone-200 bg-white px-4 py-2.5 sm:px-6">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm">
              <Utensils className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-base leading-none font-extrabold text-stone-900">
                Twiggy Genie
              </h1>
              <p className="mt-0.5 text-[10px] font-medium text-stone-400">
                {user.city ?? 'No city'} • {user.diet.toUpperCase()}
                {user.budget !== null ? ` • ₹${user.budget}` : ''}
              </p>
            </div>
          </div>

          <div className="flex rounded-xl bg-stone-100 p-1">
            <button
              type="button"
              onClick={() => setActiveTab('chat')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'chat'
                  ? 'bg-white text-orange-600 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <MessageSquareText className="h-3.5 w-3.5" />
              Genie Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('browse')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === 'browse'
                  ? 'bg-white text-orange-600 shadow-xs'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              <Store className="h-3.5 w-3.5" />
              Browse Menu
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {user.allergens.length > 0 && (
            <span className="hidden rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[10px] font-semibold text-red-700 md:inline-block">
              No: {user.allergens.join(', ')}
            </span>
          )}
          <button
            type="button"
            onClick={handleNewChat}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            title="Start a new chat"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">New Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            <Settings className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Profile</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1 rounded-xl border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            title="Sign out"
          >
            <LogOut className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {/* Main Split-Screen Workspace */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        <div className="min-h-0 overflow-hidden border-r border-stone-200 lg:col-span-7 xl:col-span-8">
          {activeTab === 'chat' ? (
            <ChatPanel
              messages={messages}
              isSending={isSending}
              isPlacingOrder={isPlacingOrder}
              onSend={handleSendMessage}
              onConfirmPreview={handleConfirmPreview}
              onDismissPreview={handleDismissPreview}
            />
          ) : (
            <BrowsePanel
              token={token}
              user={user}
              onAddToCart={handleAddToCart}
            />
          )}
        </div>

        <aside className="min-h-0 overflow-hidden border-t border-stone-200 lg:col-span-5 lg:border-t-0 xl:col-span-4">
          <CartAndOrdersPanel
            cart={cart}
            orders={orders}
            cartBusyDishId={cartBusyDishId}
            cancellingOrderId={cancellingOrderId}
            isPreviewing={isPreviewing}
            onUpdateQty={handleUpdateQty}
            onRemoveItem={handleRemoveItem}
            onClearCart={handleClearCart}
            onPreviewCheckout={handlePreviewCheckout}
            onCancelOrder={handleCancelOrder}
          />
        </aside>
      </main>

      {/* Profile Modal */}
      {showProfileModal && (
        <ProfileModal
          token={token}
          user={user}
          onClose={() => setShowProfileModal(false)}
          onSaved={(newToken, updatedUser) => {
            localStorage.setItem(TOKEN_STORAGE_KEY, newToken);
            setToken(newToken);
            setUser(updatedUser);
            refreshCart(newToken);
            showToast('success', 'Profile & safety preferences saved');
          }}
        />
      )}

      {/* Toast Notification */}
      {toast && (
        <div className="fixed right-5 bottom-5 z-50 flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-semibold shadow-xl transition-all sm:max-w-md bg-white border-stone-200">
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-4 w-4 shrink-0 text-red-600" />
          )}
          <span
            className={
              toast.type === 'success' ? 'text-stone-800' : 'text-red-700'
            }
          >
            {toast.text}
          </span>
        </div>
      )}
    </div>
  );
}

export default App;
