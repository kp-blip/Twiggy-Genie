import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Loader2,
  Wrench,
} from 'lucide-react';
import React, { useState } from 'react';
import type { ToolTrace } from '../types';

export const ToolCallCard: React.FC<{ trace: ToolTrace }> = ({ trace }) => {
  const [expanded, setExpanded] = useState(false);

  return (
    <div
      className={`overflow-hidden rounded-xl border text-xs transition ${
        trace.isError
          ? 'border-red-200 bg-red-50/60'
          : 'border-stone-200 bg-stone-50/90'
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left hover:bg-stone-100/70"
      >
        <div className="flex min-w-0 items-center gap-2">
          {expanded ? (
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-stone-500" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-stone-500" />
          )}
          <Wrench className="h-3.5 w-3.5 shrink-0 text-orange-600" />
          <span className="truncate font-mono font-semibold text-stone-800">
            {trace.name}
          </span>
        </div>

        <span className="flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 font-medium">
          {trace.status === 'running' ? (
            <span className="inline-flex items-center gap-1 text-amber-700">
              <Loader2 className="h-3 w-3 animate-spin" />
              Running
            </span>
          ) : trace.isError ? (
            <span className="inline-flex items-center gap-1 text-red-700">
              <AlertTriangle className="h-3 w-3" />
              Blocked
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <CheckCircle2 className="h-3 w-3" />
              OK
            </span>
          )}
        </span>
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-stone-200/80 bg-white px-3 py-2.5">
          <div>
            <div className="mb-1 text-[10px] font-semibold tracking-wider text-stone-400 uppercase">
              Arguments
            </div>
            <pre className="max-h-36 overflow-auto rounded-lg bg-stone-900 p-2 font-mono text-[11px] text-stone-100">
              {JSON.stringify(trace.args, null, 2)}
            </pre>
          </div>

          {trace.status === 'done' && (
            <div>
              <div className="mb-1 text-[10px] font-semibold tracking-wider text-stone-400 uppercase">
                Result
              </div>
              <pre
                className={`max-h-56 overflow-auto rounded-lg p-2 font-mono text-[11px] ${
                  trace.isError
                    ? 'bg-red-950 text-red-100'
                    : 'bg-stone-900 text-emerald-100'
                }`}
              >
                {JSON.stringify(trace.result, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
