'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bug, CheckCircle2 } from 'lucide-react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
const MAX_ERRORS = 5;
const MAX_DESC = 1000;

type Category = 'bug' | 'data' | 'ui' | 'idea';

const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'bug', label: 'Something broke' },
  { id: 'data', label: 'Wrong data' },
  { id: 'ui', label: 'Looks off' },
  { id: 'idea', label: 'Suggestion' },
];

function getCachedNetId(): string | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('unfuglyData_') && k !== 'unfuglyData_calendar' && k !== 'unfuglyData_calendar_meta') {
        return k.slice('unfuglyData_'.length) || null;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

export default function ReportPage() {
  const [category, setCategory] = useState<Category>('bug');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [copied, setCopied] = useState(false);
  const errorsRef = useRef<string[]>([]);

  useEffect(() => {
    const push = (msg: string) => {
      errorsRef.current = [...errorsRef.current, msg.slice(0, 300)].slice(-MAX_ERRORS);
    };
    const onError = (e: ErrorEvent) => push(`${e.message} @ ${e.filename || ''}:${e.lineno || 0}`);
    const onRejection = (e: PromiseRejectionEvent) => push(`Unhandled rejection: ${String(e.reason?.message || e.reason)}`);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  const buildMeta = () => ({
    category,
    description: description.trim(),
    route: '/report',
    url: typeof window !== 'undefined' ? window.location.pathname + window.location.search : '/report',
    userAgent: navigator.userAgent,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    screen: `${window.screen.width}x${window.screen.height}`,
    standalone: window.matchMedia('(display-mode: standalone)').matches,
    language: navigator.language,
    online: navigator.onLine,
    netId: getCachedNetId(),
    recentErrors: errorsRef.current,
    reportedAt: new Date().toISOString(),
  });

  const submit = async () => {
    if (description.trim().length < 5) return;
    setStatus('sending');
    try {
      const token = localStorage.getItem('unfugly_token');
      const res = await fetch(`${API_URL}/api/v2/analytics/track`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        credentials: 'include',
        body: JSON.stringify({ eventType: 'issue_report', source: 'webapp', meta: buildMeta() }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setStatus('sent');
      setDescription('');
    } catch {
      setStatus('failed');
    }
  };

  const copyReport = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(buildMeta(), null, 2));
      setCopied(true);
    } catch {
      /* clipboard unavailable */
    }
  };

  return (
    <main className="min-h-screen bg-[#121212] text-gray-200 flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-lg rounded-2xl bg-[#1b1d24] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-[#1E88E5]/15 text-[#64B5F6]">
              <Bug className="w-4 h-4" />
            </div>
            <h1 className="text-base font-bold text-white">Report an issue</h1>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Home</span>
          </Link>
        </div>

        <div className="p-6">
          {status === 'sent' ? (
            <div className="py-6 text-center space-y-3">
              <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
              <div className="text-base font-bold text-white">Report sent</div>
              <p className="text-sm text-gray-400">
                Thanks for helping improve Unfugly. Your report has been logged for review.
              </p>
              <div className="pt-3 flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => { setStatus('idle'); setCopied(false); }}
                  className="px-4 py-2 rounded-xl bg-[#2a2a2a] hover:bg-[#333] text-sm font-semibold text-white transition-colors cursor-pointer"
                >
                  Send another
                </button>
                <Link
                  href="/dashboard"
                  className="px-4 py-2 rounded-xl bg-[#1E88E5] hover:bg-[#1976D2] text-sm font-semibold text-white transition-colors"
                >
                  Back to Unfugly
                </Link>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div>
                <label className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  Category
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setCategory(c.id)}
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                        category === c.id
                          ? 'bg-[#1E88E5]/20 border-[#1E88E5] text-[#64B5F6]'
                          : 'bg-[#14151a] border-white/10 text-gray-300 hover:border-white/25'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label htmlFor="report-desc" className="block text-xs font-semibold text-gray-400 uppercase tracking-wider mb-2">
                  What happened?
                </label>
                <textarea
                  id="report-desc"
                  rows={5}
                  maxLength={MAX_DESC}
                  value={description}
                  onChange={(e) => { setDescription(e.target.value); if (status === 'failed') setStatus('idle'); }}
                  placeholder="Describe what you expected and what went wrong..."
                  className="w-full rounded-xl bg-[#14151a] border border-white/10 focus:border-[#1E88E5] outline-none px-3.5 py-2.5 text-sm text-white placeholder-gray-500 resize-none"
                />
                <div className="flex items-center justify-between mt-1.5 text-[11px] text-gray-500">
                  <span>Device details are attached automatically.</span>
                  <span>{description.length}/{MAX_DESC}</span>
                </div>
              </div>

              {status === 'failed' && (
                <div className="rounded-xl bg-red-500/10 border border-red-500/30 p-3 text-xs text-red-300 flex items-center justify-between gap-3">
                  <span>Could not reach server. Copy details and share them in our community group.</span>
                  <button
                    type="button"
                    onClick={copyReport}
                    className="shrink-0 px-2.5 py-1 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-200 font-semibold cursor-pointer"
                  >
                    {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}

              <button
                type="button"
                onClick={submit}
                disabled={status === 'sending' || description.trim().length < 5}
                className="w-full py-2.5 px-4 rounded-xl bg-[#1E88E5] hover:bg-[#1976D2] disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors cursor-pointer"
              >
                {status === 'sending' ? 'Sending...' : 'Send Report'}
              </button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
