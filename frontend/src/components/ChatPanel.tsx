import { Bot, Loader2, Send, Sparkles, User } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { ChatMessage, OrderPreview } from '../types';
import { OrderPreviewCard } from './OrderPreviewCard';
import { RichText } from './RichText';
import { ToolCallCard } from './ToolCallCard';

const STARTER_PROMPTS = [
  'Order something spicy under ₹300 in 30 mins, no peanuts',
  'Find top-rated restaurants near me',
  'Show me a light Jain-friendly dinner under ₹400',
  'What is currently in my cart?',
];

interface ChatPanelProps {
  messages: ChatMessage[];
  isSending: boolean;
  isPlacingOrder: boolean;
  onSend: (text: string) => void;
  onConfirmPreview: (
    messageId: string,
    preview: OrderPreview,
    highBudgetConfirmed: boolean
  ) => void;
  onDismissPreview: (messageId: string) => void;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({
  messages,
  isSending,
  isPlacingOrder,
  onSend,
  onConfirmPreview,
  onDismissPreview,
}) => {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isSending) return;
    setInput('');
    onSend(trimmed);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-white">
      {/* Messages Area */}
      <div className="flex-1 space-y-4 overflow-y-auto px-4 py-5 sm:px-6">
        {messages.length === 0 ? (
          <div className="mx-auto flex h-full max-w-lg flex-col items-center justify-center text-center">
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-lg shadow-orange-200">
              <Sparkles className="h-7 w-7" />
            </div>
            <h2 className="font-display text-xl font-bold text-stone-900">
              What are you craving today?
            </h2>
            <p className="mt-1.5 text-sm text-stone-500">
              Genie searches restaurants, checks your diet &amp; allergies, builds your
              cart, and asks for confirmation before placing an order.
            </p>
            <div className="mt-6 grid w-full gap-2 sm:grid-cols-2">
              {STARTER_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isSending}
                  onClick={() => onSend(prompt)}
                  className="rounded-2xl border border-stone-200 bg-stone-50/80 px-3.5 py-2.5 text-left text-xs font-medium text-stone-700 transition hover:border-orange-300 hover:bg-orange-50 hover:text-orange-900"
                >
                  “{prompt}”
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 ${
                msg.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-orange-500 to-amber-500 text-white shadow-sm">
                  <Bot className="h-4 w-4" />
                </div>
              )}

              <div
                className={`max-w-[88%] space-y-2.5 sm:max-w-[82%] ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                {/* Collapsible Tool Call Trace cards */}
                {msg.toolTraces && msg.toolTraces.length > 0 && (
                  <div className="space-y-1.5">
                    {msg.toolTraces.map((trace) => (
                      <ToolCallCard key={trace.id} trace={trace} />
                    ))}
                  </div>
                )}

                {/* Chat Bubble */}
                {(msg.text || msg.isStreaming || msg.error) && (
                  <div
                    className={`rounded-2xl px-4 py-3 shadow-xs ${
                      msg.role === 'user'
                        ? 'rounded-tr-sm bg-orange-600 text-white'
                        : msg.error
                          ? 'rounded-tl-sm border border-red-200 bg-red-50 text-red-800'
                          : 'rounded-tl-sm border border-stone-200/80 bg-stone-50 text-stone-800'
                    }`}
                  >
                    {msg.role === 'user' ? (
                      <p className="text-sm leading-relaxed whitespace-pre-wrap">
                        {msg.text}
                      </p>
                    ) : msg.error ? (
                      <p className="text-xs leading-relaxed font-medium">{msg.error}</p>
                    ) : msg.text ? (
                      <RichText text={msg.text} />
                    ) : (
                      <span className="inline-flex items-center gap-2 text-xs text-stone-500">
                        <Loader2 className="h-3.5 w-3.5 animate-spin text-orange-500" />
                        Thinking...
                      </span>
                    )}
                    {msg.isStreaming && msg.text && (
                      <span className="ml-1 inline-block h-3.5 w-1.5 animate-pulse rounded-sm bg-orange-500 align-middle" />
                    )}
                  </div>
                )}

                {/* Inline Order Preview & Confirm Card */}
                {msg.preview && (
                  <div className="pt-1">
                    <OrderPreviewCard
                      preview={msg.preview}
                      status={msg.previewStatus ?? 'pending'}
                      isPlacing={isPlacingOrder}
                      onConfirm={(preview, highBudgetConfirmed) =>
                        onConfirmPreview(msg.id, preview, highBudgetConfirmed)
                      }
                      onDismiss={() => onDismissPreview(msg.id)}
                    />
                  </div>
                )}
              </div>

              {msg.role === 'user' && (
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-stone-800 text-white">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <form
        onSubmit={handleSubmit}
        className="border-t border-stone-200 bg-stone-50/70 px-4 py-3 sm:px-6"
      >
        <div className="flex items-end gap-2">
          <textarea
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit(e);
              }
            }}
            placeholder="Ask Genie to find dishes, edit your cart, or track an order..."
            className="max-h-28 flex-1 resize-none rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-sm outline-none focus:border-orange-500 focus:ring-2 focus:ring-orange-500/20"
          />
          <button
            type="submit"
            disabled={!input.trim() || isSending}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-orange-600 text-white shadow-sm transition hover:bg-orange-700 disabled:cursor-not-allowed disabled:bg-stone-300"
            aria-label="Send message"
          >
            {isSending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
        <p className="mt-1.5 text-center text-[10px] text-stone-400">
          Genie uses live MCP tools with hardcoded allergen, diet, and confirmation guardrails.
        </p>
      </form>
    </div>
  );
};
