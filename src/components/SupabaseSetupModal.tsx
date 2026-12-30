'use client';

import React from 'react';
import { Database, X } from 'lucide-react';

interface SupabaseSetupModalProps {
  open: boolean;
  storageMode: 'supabase' | 'local-demo';
  onClose: () => void;
}

export function SupabaseSetupModal({
  open,
  storageMode,
  onClose,
}: SupabaseSetupModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                Supabase Database Connection
              </h3>
              <p className="text-xs text-slate-500">
                Current mode:{' '}
                <strong className="text-slate-800">
                  {storageMode === 'supabase'
                    ? 'Connected to Live Supabase'
                    : 'Local Demo Mode (Browser Storage)'}
                </strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-xs text-slate-700">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="font-semibold text-slate-900 mb-1">
              Step 1: Run the SQL Schema in Supabase
            </div>
            <p className="text-slate-600">
              Open your Supabase Dashboard → <strong>SQL Editor</strong>, paste the contents of{' '}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[11px]">
                supabase/schema.sql
              </code>{' '}
              and run it. Optionally run{' '}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[11px]">
                supabase/seed.sql
              </code>{' '}
              for sample teachers.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="font-semibold text-slate-900 mb-1">
              Step 2: Configure Environment Variables
            </div>
            <p className="text-slate-600 mb-2">
              Copy{' '}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[11px]">
                .env.local.example
              </code>{' '}
              to{' '}
              <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-[11px]">
                .env.local
              </code>{' '}
              and add your project URL & anon key:
            </p>
            <pre className="overflow-x-auto rounded-lg bg-slate-900 p-3 font-mono text-[11px] text-emerald-300">
{`NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-public-key`}
            </pre>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="font-semibold text-slate-900 mb-1">
              Step 3: Restart Dev Server
            </div>
            <p className="text-slate-600">
              Restart <code className="rounded bg-slate-200 px-1.5 py-0.5 font-mono">npm run dev</code>. The app will automatically switch from Local Demo Mode to live Supabase PostgreSQL persistence.
            </p>
          </div>
        </div>

        <div className="mt-5 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
