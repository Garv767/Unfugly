import Link from 'next/link';
import { ArrowLeft, CheckCircle2, Globe, Puzzle, Sparkles, ShieldCheck } from 'lucide-react';

interface ChangelogEntry {
  title: string;
  description: string;
}

const EXTENSION_UPDATES: ChangelogEntry[] = [
  {
    title: 'Elective Polling Assistant (Academia)',
    description: 'Build a priority list of your favorite electives on My Electives. On the polling page, Unfugly automatically fills in your top available choice and retries quickly if the server is busy.',
  },
  {
    title: 'All-in-One Student Portal Dashboard',
    description: 'View your timetable, attendance margins (classes you can skip or need to attend), and internal marks in one clean dark-mode dashboard inside Student Portal.',
  },
  {
    title: '1-Click Feedback Fast-Track (Student Portal & Academia)',
    description: 'Quickly fill out course feedback forms with your chosen rating and comments in one click, then review and submit safely yourself.',
  },
  {
    title: 'Academia Dashboard',
    description: 'A clean dark-mode dashboard and sidebar on Academia with grouped tabs, drag-and-drop reordering, and a live clock.',
  },
  {
    title: '1-Click Faculty Lookup',
    description: 'Click any faculty name in your timetable or marks view to open their details directly in SRM Staff Finder.',
  },
  {
    title: 'eCurricula 2FA Companion',
    description: 'A movable floating bar for eCurricula that shows your live 2FA code, lets you scan your Google Authenticator QR code, and fills in OTPs automatically.',
  },
];

const WEBAPP_UPDATES: ChangelogEntry[] = [
  {
    title: 'Easier Sign-In & Onboarding',
    description: 'Sign in with a quick email OTP or directly with your Academia account, and stay signed in for up to 60 days.',
  },
  {
    title: 'Editable Timetable & Auto Sync',
    description: 'Tap any timetable slot to edit it cleanly in-app, and keep your timetable automatically saved whenever it is fetched using the extension on desktop.',
  },
  {
    title: 'Installable App & Issue Reporting',
    description: 'Install Unfugly on your phone or desktop as a web app, and report any bug anytime—even before signing in.',
  },
];

export default function ExtensionChangelogPage() {
  return (
    <main className="min-h-screen bg-[#121212] text-gray-200 px-4 py-10 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center justify-between gap-4 mb-8">
          <Link
            href="/dashboard"
            className="inline-flex items-center gap-2 text-sm font-medium text-gray-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Unfugly</span>
          </Link>

          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-[#1E88E5]/15 text-[#64B5F6] border border-[#1E88E5]/30">
            <Sparkles className="w-3.5 h-3.5" />
            <span>v3.0.4 Released</span>
          </span>
        </div>

        <header className="mb-10">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-3">
            What&apos;s New in Unfugly
          </h1>
          <p className="text-sm sm:text-base text-gray-400 leading-relaxed">
            Here is a quick look at the latest improvements across the browser extension and the web app.
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Extension Section */}
          <section className="rounded-2xl bg-[#1b1d24] border border-white/10 p-6 shadow-lg flex flex-col">
            <div className="flex items-center gap-2.5 mb-5 pb-4 border-b border-white/10">
              <div className="p-2 rounded-lg bg-[#1E88E5]/15 text-[#64B5F6]">
                <Puzzle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Extension</h2>
                <p className="text-xs text-gray-400">Student Portal, Academia &amp; eCurricula</p>
              </div>
            </div>

            <ul className="space-y-4">
              {EXTENSION_UPDATES.map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#1E88E5] mt-1 flex-shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <p className="text-xs text-gray-400 leading-relaxed mt-0.5">{item.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {/* Webapp Section */}
          <section className="rounded-2xl bg-[#1b1d24] border border-white/10 p-6 shadow-lg flex flex-col">
            <div className="flex items-center gap-2.5 mb-5 pb-4 border-b border-white/10">
              <div className="p-2 rounded-lg bg-[#1E88E5]/15 text-[#64B5F6]">
                <Globe className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Webapp</h2>
                <p className="text-xs text-gray-400">unfugly.app dashboard &amp; tools</p>
              </div>
            </div>

            <ul className="space-y-4">
              {WEBAPP_UPDATES.map((item) => (
                <li key={item.title} className="flex items-start gap-3">
                  <CheckCircle2 className="w-4 h-4 text-[#1E88E5] mt-1 flex-shrink-0" />
                  <div>
                    <div className="text-sm font-semibold text-white">{item.title}</div>
                    <p className="text-xs text-gray-400 leading-relaxed mt-0.5">{item.description}</p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <footer className="mt-10 pt-6 border-t border-white/10 flex flex-wrap items-center justify-between gap-4 text-xs text-gray-500">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1E88E5]" />
            <span>Your extension settings and elective queues stay private in your browser.</span>
          </div>
          <Link href="/login" className="text-[#64B5F6] hover:underline font-medium">
            Open Unfugly Webapp
          </Link>
        </footer>
      </div>
    </main>
  );
}
