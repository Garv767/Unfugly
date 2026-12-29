'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { ArrowLeft, Bug } from 'lucide-react';
import { openReportIssue } from '@/components/ReportIssueModal';

export default function ReportPage() {
  useEffect(() => {
    openReportIssue();
  }, []);

  return (
    <main className="min-h-screen bg-[#121212] text-gray-200 flex items-center justify-center px-4 py-10">
      <div className="max-w-md w-full rounded-2xl bg-[#1b1d24] border border-white/10 p-6 text-center shadow-lg">
        <div className="mx-auto mb-4 w-11 h-11 rounded-xl bg-[#1E88E5]/15 text-[#64B5F6] flex items-center justify-center">
          <Bug className="w-5 h-5" />
        </div>
        <h1 className="text-xl font-bold text-white mb-2">Report an Issue</h1>
        <p className="text-sm text-gray-400 mb-6">
          Found a bug or something looking off? Send us a quick report so we can fix it.
        </p>
        <div className="flex flex-col gap-3">
          <button
            type="button"
            onClick={() => openReportIssue()}
            className="w-full py-2.5 px-4 rounded-xl bg-[#1E88E5] hover:bg-[#1976D2] text-white text-sm font-semibold transition-colors cursor-pointer"
          >
            Open Report Form
          </button>
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center gap-2 py-2 text-xs font-medium text-gray-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Unfugly</span>
          </Link>
        </div>
      </div>
    </main>
  );
}
