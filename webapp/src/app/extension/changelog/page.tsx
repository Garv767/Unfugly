'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Globe,
  Puzzle,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface ChangelogEntry {
  title: string;
  description: string;
}

interface VersionRelease {
  version: string;
  launchDate: string;
  dateNote?: string;
  badge?: string;
  summary: string;
  extension?: ChangelogEntry[];
  webapp?: ChangelogEntry[];
}

// Launch dates match the date version.txt was updated in git history
// (manifest-only releases without a version.txt commit are explicitly noted).
const RELEASES: VersionRelease[] = [
  {
    version: '3.0.6',
    launchDate: 'Jan 1, 2027',
    badge: 'Latest',
    summary: 'Automatic Student Portal sign-in linking and active-only extension sessions.',
    extension: [
      {
        title: 'Automatic Student Portal Account Linking',
        description: 'When you sign in to Student Portal with your SRM Google account, Unfugly verifies your student identity to link your name and registration number to your profile automatically.',
      },
      {
        title: 'Smarter Session Handling',
        description: 'Extension sessions stay active while you are actively using Student Portal and clear automatically as soon as you log out or go idle.',
      },
    ],
  },
  {
    version: '3.0.5',
    launchDate: 'Jan 1, 2027',
    summary: 'Redesigned inline Feedback Fast-Track with Fill & submit and Autofill & Review, faster filling, and Academia navbar fix.',
    extension: [
      {
        title: 'Inline Feedback Cards (No Floating Popups)',
        description: 'Feedback controls now sit directly inside the Academia and Student Portal feedback pages beside the existing details instead of floating over form fields, and wrap cleanly on narrower screens.',
      },
      {
        title: 'Fill & submit and Autofill & Review',
        description: 'Choose Fill & submit to complete feedback in a couple of seconds, or Autofill & Review to fill every rating and comment so you can verify before submitting yourself. Ratings default to Poor with dynamic preset comment placeholders and an accurate +1 submission count.',
      },
      {
        title: 'Much Faster Autofill & Cleaner Resets',
        description: 'Reduced Academia rating option lookups from ~100 requests to 1 cached call and switched to direct dropdown selection so ratings do not get dropped. Unfugly Reset clears fields cleanly, and already-completed feedback pages load without delay.',
      },
      {
        title: 'Academia Navbar Resize Fix & Dark Scrollbar',
        description: 'Fixed top navigation bar tabs overlapping notification and profile icons when resizing the browser window on Academia, and matched the feedback comment box scrollbar to dark mode.',
      },
    ],
  },
  {
    version: '3.0.4',
    launchDate: 'Dec 30, 2026',
    summary: 'Elective polling assistant, Student Portal feedback fast-track, toast notifications, redesigned popup, and public changelog.',
    extension: [
      {
        title: 'Elective Polling Assistant (Academia)',
        description: 'Build a priority list of your favorite electives on My Electives. On the polling page, Unfugly fills in your top available choice and retries quickly if the server is busy.',
      },
      {
        title: 'All-in-One Student Portal Dashboard',
        description: 'View your timetable, attendance margins (classes you can skip or need to attend), and internal marks in one clean dark-mode dashboard inside Student Portal, with live status toast notifications.',
      },
      {
        title: '1-Click Feedback Fast-Track (Student Portal & Academia)',
        description: 'Quickly fill out course feedback forms with your chosen rating and comments in one click, then review and submit safely yourself.',
      },
      {
        title: 'Redesigned Popup & Auto Changelog',
        description: 'Quick side-by-side buttons for Student Portal, Academia, eCurricula, Web App, Changelog, and Report Issue, plus a Chrome Web Store review link. Opens this changelog automatically after updates.',
      },
    ],
    webapp: [
      {
        title: 'Public Extension Changelog & Issue Reporting',
        description: 'Added this version-by-version changelog page and a standalone report-an-issue page accessible even before signing in.',
      },
    ],
  },
  {
    version: '3.0.0',
    launchDate: 'Nov 30, 2026',
    badge: 'Major Release',
    summary: 'Redesigned Academia dashboard, eCurricula 2FA companion, Faculty Lookup, and V3 web app onboarding.',
    extension: [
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
    ],
    webapp: [
      {
        title: 'Easier Sign-In & Onboarding',
        description: 'Sign in with a quick email OTP or directly with your Academia account, and stay signed in for up to 60 days.',
      },
      {
        title: 'Editable Timetable & Auto Sync',
        description: 'Tap any timetable slot to edit it cleanly in-app, and keep your timetable automatically saved whenever it is fetched using the extension on desktop.',
      },
      {
        title: 'Installable Web App',
        description: 'Install Unfugly on your phone or desktop as a web app and report any bug anytime—even before signing in.',
      },
    ],
  },
  {
    version: '2.0.06',
    launchDate: 'Sep 22, 2026',
    dateNote: 'Manifest bump',
    summary: 'Added inline attendance margin tracking directly inside Student Portal.',
    extension: [
      {
        title: 'Inline Attendance Margin (Student Portal)',
        description: 'Shows how many classes you can safely skip or need to attend directly inside the Course Wise Attendance table.',
      },
    ],
  },
  {
    version: '2.0.04',
    launchDate: 'Jul 18, 2026',
    summary: 'Timetable capture stability, attendance predictor fixes, and web app polish.',
    extension: [
      {
        title: 'Cleaner Timetable Capture',
        description: 'Stopped the layout from flickering or disappearing while downloading your timetable image.',
      },
      {
        title: 'Attendance Predictor Fixes',
        description: 'Fixed calculation edge cases for locked courses and cached data.',
      },
    ],
    webapp: [
      {
        title: 'Landing Page & Link Updates',
        description: 'Updated landing page links, SEO metadata, and social/community icons.',
      },
    ],
  },
  {
    version: '2.0.03',
    launchDate: 'Jul 18, 2026',
    summary: 'Toolbar popup, extra slot cleanup, and feedback submission tracking.',
    extension: [
      {
        title: 'Extension Toolbar Popup',
        description: 'Added a quick popup menu linking to the Web App and WhatsApp community.',
      },
      {
        title: 'Smarter Timetable Slot Display',
        description: 'Only shows extra L slots when they actually have scheduled classes.',
      },
      {
        title: 'Feedback Submission Counter',
        description: 'Tracks successful feedback autofill submissions automatically.',
      },
    ],
  },
  {
    version: '2.0.0',
    launchDate: 'Jul 13, 2026',
    dateNote: 'Manifest bump',
    summary: 'Launched the Unfugly Web App alongside major extension sync improvements.',
    extension: [
      {
        title: 'Faster & More Reliable Sync',
        description: 'Upgraded background syncing, calendar requests, and structured error handling.',
      },
    ],
    webapp: [
      {
        title: 'Unfugly Web App Launch',
        description: 'Brought your timetable, attendance, marks, and mobile editing to unfugly.app with secure sign-in and initials avatar fallback.',
      },
    ],
  },
  {
    version: '1.09.0',
    launchDate: 'Apr 12, 2026',
    summary: 'Stability release and maintenance updates.',
    extension: [
      {
        title: 'Routine Maintenance',
        description: 'Version bump and minor stability improvements.',
      },
    ],
  },
  {
    version: '1.08.0',
    launchDate: 'Mar 14, 2026',
    summary: 'Introduced attendance prediction with selectable date ranges.',
    extension: [
      {
        title: 'Attendance Predictor',
        description: 'Pick a date range to preview how skipping or attending upcoming classes affects your attendance percentage.',
      },
    ],
  },
  {
    version: '1.07.0',
    launchDate: 'Mar 13, 2026',
    summary: 'Added academic calendar scraping and automatic daily syncing.',
    extension: [
      {
        title: 'Academic Calendar Sync',
        description: 'Automatically pulls the academic calendar and keeps it updated every 24 hours.',
      },
    ],
  },
  {
    version: '1.06.0',
    launchDate: 'Jan 30, 2026',
    summary: 'Added real-time analytics and support for extra lab slots.',
    extension: [
      {
        title: 'Extra L-Slot Support & Analytics',
        description: 'Added handling for extra L timetable slots and lightweight usage analytics.',
      },
    ],
  },
  {
    version: '1.05.8',
    launchDate: 'Jan 22, 2026',
    summary: 'Cleanup and stability patch.',
    extension: [
      {
        title: 'General Stability',
        description: 'Removed leftover development files and tightened extension packaging.',
      },
    ],
  },
  {
    version: '1.05.7',
    launchDate: 'Jan 21, 2026',
    summary: 'Restored attendance and marks processing with multiple bug fixes.',
    extension: [
      {
        title: 'Attendance & Marks Restored',
        description: 'Re-enabled attendance and marks enhancements with bug fixes across portal pages.',
      },
    ],
  },
  {
    version: '1.05.5 – 1.05.6',
    launchDate: 'Jan 13, 2026',
    summary: 'More reliable page detection and updated storage structure.',
    extension: [
      {
        title: 'ID-Based Page Detection',
        description: 'Switched to safer ID-based element selection and cleaned up stored data format.',
      },
    ],
  },
  {
    version: '1.05.4',
    launchDate: 'Jan 12, 2026',
    summary: 'Added edit timetable initialization notice and minor patches.',
    extension: [
      {
        title: 'Timetable Editing Feedback',
        description: 'Added a confirmation message when timetable editing initializes.',
      },
    ],
  },
  {
    version: '1.05.0 – 1.05.2',
    launchDate: 'Jan 9 – Jan 10, 2026',
    summary: 'Enabled in-extension timetable editing and stronger version checks.',
    extension: [
      {
        title: 'Timetable Editing Enabled',
        description: 'Added editTimetable.js so you can customize slot names and rooms right inside the extension.',
      },
      {
        title: 'More Reliable Update Checks',
        description: 'Made update checking resilient against temporary network errors.',
      },
    ],
  },
  {
    version: '1.04.2',
    launchDate: 'Jan 3, 2026',
    summary: 'Updated course registration URL and finalized timetable edit helpers.',
    extension: [
      {
        title: 'Course Registration URL & Edit Helpers',
        description: 'Updated the course registration page URL and finalized Edit, Hide, and Remove slot functions.',
      },
    ],
  },
  {
    version: '1.04.1',
    launchDate: 'Dec 1, 2025',
    dateNote: 'Initial publish Nov 23, 2025',
    summary: 'Automatic marks totalling and duplicate notification fix.',
    extension: [
      {
        title: 'Automatic Marks Totalling',
        description: 'Added automatic totals inside Student Academic Status and inline marks views.',
      },
      {
        title: 'Notification Polish',
        description: 'Fixed duplicate update alerts.',
      },
    ],
  },
  {
    version: '1.03.0',
    launchDate: 'Nov 14, 2025',
    summary: 'Early timetable customization groundwork and asset updates.',
    extension: [
      {
        title: 'Timetable Editor Groundwork',
        description: 'Laid the foundation for custom timetable edits and updated extension icons.',
      },
    ],
  },
  {
    version: '1.02.0',
    launchDate: 'Aug 27, 2025',
    summary: 'Initial tracked release with update checking and total marks fix.',
    extension: [
      {
        title: 'Initial Release',
        description: 'Added automatic version checking, fixed total marks calculation, and updated the Unified Timetable URL.',
      },
    ],
  },
];

export default function ExtensionChangelogPage() {
  const [openVersions, setOpenVersions] = useState<string[]>([RELEASES[0].version]);

  const toggleVersion = (version: string) => {
    setOpenVersions((prev) =>
      prev.includes(version) ? prev.filter((v) => v !== version) : [...prev, version]
    );
  };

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
            <span>v{RELEASES[0].version} Released</span>
          </span>
        </div>

        <header className="mb-10">
          <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white mb-3">
            Unfugly Changelog
          </h1>
          <p className="text-sm sm:text-base text-gray-400 leading-relaxed">
            Every update across the browser extension and web app, organized by version and launch date.
          </p>
        </header>

        <div className="space-y-4">
          {RELEASES.map((release) => {
            const isOpen = openVersions.includes(release.version);
            return (
              <section
                key={release.version}
                className={`rounded-2xl border transition-colors shadow-lg overflow-hidden ${
                  isOpen
                    ? 'bg-[#1b1d24] border-[#1E88E5]/40'
                    : 'bg-[#181a20] border-white/10 hover:border-white/20'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleVersion(release.version)}
                  aria-expanded={isOpen}
                  className="w-full px-5 py-4 sm:px-6 sm:py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-lg sm:text-xl font-bold text-white">
                        v{release.version}
                      </span>
                      {release.badge && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#1E88E5]/20 text-[#64B5F6] border border-[#1E88E5]/30">
                          {release.badge}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-400">
                        <Calendar className="w-3.5 h-3.5 text-gray-500" />
                        <span>{release.launchDate}</span>
                        {release.dateNote && (
                          <span className="text-gray-500">({release.dateNote})</span>
                        )}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-gray-400 mt-1.5 leading-relaxed">
                      {release.summary}
                    </p>
                  </div>

                  <ChevronDown
                    className={`w-5 h-5 text-gray-400 flex-shrink-0 transition-transform duration-200 ${
                      isOpen ? 'rotate-180 text-[#64B5F6]' : ''
                    }`}
                  />
                </button>

                {isOpen && (
                  <div className="px-5 pb-6 sm:px-6 pt-2 border-t border-white/10 grid grid-cols-1 md:grid-cols-2 gap-6">
                    {release.extension && release.extension.length > 0 && (
                      <div className={!release.webapp || release.webapp.length === 0 ? 'md:col-span-2' : ''}>
                        <div className="flex items-center gap-2 mb-3">
                          <div className="p-1.5 rounded-lg bg-[#1E88E5]/15 text-[#64B5F6]">
                            <Puzzle className="w-4 h-4" />
                          </div>
                          <h2 className="text-sm font-bold text-white uppercase tracking-wide">
                            Extension
                          </h2>
                        </div>
                        <ul className="space-y-3">
                          {release.extension.map((item) => (
                            <li key={item.title} className="flex items-start gap-2.5">
                              <CheckCircle2 className="w-4 h-4 text-[#1E88E5] mt-0.5 flex-shrink-0" />
                              <div>
                                <div className="text-sm font-semibold text-white">{item.title}</div>
                                <p className="text-xs text-gray-400 leading-relaxed mt-0.5">
                                  {item.description}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {release.webapp && release.webapp.length > 0 && (
                      <div className={!release.extension || release.extension.length === 0 ? 'md:col-span-2' : ''}>
                        <div className="flex items-center gap-2 mb-3">
                          <div className="p-1.5 rounded-lg bg-[#1E88E5]/15 text-[#64B5F6]">
                            <Globe className="w-4 h-4" />
                          </div>
                          <h2 className="text-sm font-bold text-white uppercase tracking-wide">
                            Webapp
                          </h2>
                        </div>
                        <ul className="space-y-3">
                          {release.webapp.map((item) => (
                            <li key={item.title} className="flex items-start gap-2.5">
                              <CheckCircle2 className="w-4 h-4 text-[#1E88E5] mt-0.5 flex-shrink-0" />
                              <div>
                                <div className="text-sm font-semibold text-white">{item.title}</div>
                                <p className="text-xs text-gray-400 leading-relaxed mt-0.5">
                                  {item.description}
                                </p>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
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
