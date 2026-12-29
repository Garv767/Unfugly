'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { Bug, X, CheckCircle2 } from 'lucide-react';
import { getCachedUserEntry } from '@/utils/profileStorage';
import { useModalFocus } from '@/utils/useModalFocus';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';
const OPEN_EVENT = 'unfuglyOpenReport';
const MAX_ERRORS = 5;
const MAX_DESC = 1000;

type Category = 'bug' | 'data' | 'ui' | 'idea';

const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'bug', label: 'Something broke' },
  { id: 'data', label: 'Wrong data' },
  { id: 'ui', label: 'Looks off' },
  { id: 'idea', label: 'Suggestion' },
];

/** Opens the report modal from anywhere (sidebar, mobile menu, ...). */
export function openReportIssue(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(OPEN_EVENT));
}

export default function ReportIssueModal() {
  const pathname = usePathname();
  const [isOpen, setIsOpen] = useState(false);
  const [category, setCategory] = useState<Category>('bug');
  const [description, setDescription] = useState('');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'failed'>('idle');
  const [copied, setCopied] = useState(false);
  const errorsRef = useRef<string[]>([]);

  // Keep the last few runtime errors so reports carry a trace without the user doing anything.
  useEffect(() => {
    const push = (msg: string) => {
      errorsRef.current = [...errorsRef.current, msg.slice(0, 300)].slice(-MAX_ERRORS);
    };
    const onError = (e: ErrorEvent) => push(`${e.message} @ ${e.filename || ''}:${e.lineno || 0}`);
    const onRejection = (e: PromiseRejectionEvent) => push(`Unhandled rejection: ${String(e.reason?.message || e.reason)}`);
    window.addEventListener('error', onError);
    window.addEventListener('unhandledrejection', onRejection);
    if (
      typeof window !== 'undefined' &&
      (window.location.pathname === '/report' ||
        new URLSearchParams(window.location.search).get('report') === '1')
    ) {
      setIsOpen(true);
    }
    return () => {
      window.removeEventListener('error', onError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, []);

  useEffect(() => {
    const open = () => {
      setStatus('idle');
      setCopied(false);
      setIsOpen(true);
    };
    window.addEventListener(OPEN_EVENT, open);
    return () => window.removeEventListener(OPEN_EVENT, open);
  }, []);

  const dialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(dialogRef, isOpen, () => setIsOpen(false));

  const buildMeta = () => ({
    category,
    description: description.trim(),
    route: pathname,
    url: typeof window !== 'undefined' ? window.location.pathname + window.location.search : pathname,
    userAgent: navigator.userAgent,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    screen: `${window.screen.width}x${window.screen.height}`,
    standalone: window.matchMedia('(display-mode: standalone)').matches,
    language: navigator.language,
    online: navigator.onLine,
    netId: getCachedUserEntry()?.netId || null,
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

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
      onClick={() => setIsOpen(false)}
    >
      <div
        className="bg-[#1a1d24] border border-white/10 rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md max-h-[92dvh] flex flex-col shadow-2xl outline-none"
        ref={dialogRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Report an issue"
      >
        <div className="flex items-start justify-between gap-3 p-5 pb-3 shrink-0">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-lg bg-brand/15 flex items-center justify-center shrink-0">
              <Bug className="w-4 h-4 text-brand-light" strokeWidth={1.8} />
            </span>
            <div>
              <h3 className="text-base font-bold text-white leading-tight">Report an issue</h3>
              <p className="text-xs text-gray-400">Tell us what went wrong or what could be better.</p>
            </div>
          </div>
          <button onClick={() => setIsOpen(false)} className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition shrink-0" aria-label="Close">
            <X className="w-[18px] h-[18px]" />
          </button>
        </div>

        {status === 'sent' ? (
          <div className="p-6 pt-3 flex flex-col items-center text-center gap-3">
            <CheckCircle2 className="w-10 h-10 text-emerald-400" strokeWidth={1.6} />
            <p className="text-sm font-semibold text-white">Thanks, your report was sent.</p>
            <button onClick={() => setIsOpen(false)} className="w-full sm:w-auto px-6 py-2.5 rounded-lg text-sm font-bold text-white bg-brand hover:bg-brand-dark transition-colors">
              Done
            </button>
          </div>
        ) : (
          <>
            <div className="px-5 pb-2 overflow-y-auto space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={`px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                      category === c.id
                        ? 'bg-brand/15 border-brand/50 text-brand-light'
                        : 'bg-[#111318] border-[#2e2e2e] text-gray-400 hover:text-white'
                    }`}
                  >
                    {c.label}
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-gray-400 mb-1.5 tracking-wider">What happened?</label>
                <textarea
                  value={description}
                  maxLength={MAX_DESC}
                  rows={5}
                  autoFocus
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the problem and what you expected to see."
                  className="w-full bg-[#111318] border border-[#2e2e2e] focus:border-brand rounded-lg px-3 py-2.5 text-sm text-white outline-none transition-colors resize-none"
                />
                <div className="flex justify-between text-[11px] text-gray-500 mt-1">
                  <span>Page, device and recent errors are attached automatically.</span>
                  <span>{description.length}/{MAX_DESC}</span>
                </div>
              </div>

              {status === 'failed' && (
                <div className="text-xs text-[#ff8a80] bg-[#ff5252]/10 border border-[#ff5252]/30 rounded-lg p-3 space-y-2">
                  <p>Could not send right now. You can copy the report and share it instead.</p>
                  <button onClick={copyReport} className="px-3 py-1.5 rounded-md bg-white/10 hover:bg-white/15 text-white font-semibold transition-colors">
                    {copied ? 'Copied' : 'Copy report'}
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2 p-5 pt-3 shrink-0">
              <button onClick={() => setIsOpen(false)} className="flex-1 px-3 py-2.5 rounded-lg text-sm font-semibold text-gray-300 bg-white/5 hover:bg-white/10 transition-colors">
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={status === 'sending' || description.trim().length < 5}
                className="flex-1 px-3 py-2.5 rounded-lg text-sm font-bold text-white bg-brand hover:bg-brand-dark disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {status === 'sending' ? 'Sending...' : 'Send report'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
