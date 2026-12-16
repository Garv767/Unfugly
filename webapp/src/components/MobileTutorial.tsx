'use client';

import { useEffect, useState, useCallback, useMemo } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, X, Sparkles } from 'lucide-react';
import { getTutorialState, setTutorialStatus } from '@/utils/profileStorage';

interface TourStep {
  id: string;
  route: string;
  tabTarget?: string;
  selector: string;
  fallbackSelector?: string;
  title: string;
  description: string;
  mobileOnly?: boolean;
  showSwipeHand?: boolean;
  onEnter?: (isMobile: boolean) => void;
  onLeave?: () => void;
}

const ALL_STEPS: TourStep[] = [
  {
    id: 'tt-toolbar',
    route: '/dashboard',
    tabTarget: 'Timetable',
    selector: '[data-tour="tt-edit-toolbar"]',
    title: 'Customize & Download Timetable',
    description:
      'Use Hide, Show/Save, and Modify to rename classes or update rooms—and tap the Download icon to save your timetable as an image.',
  },
  {
    id: 'tt-swipe',
    route: '/dashboard',
    tabTarget: 'Timetable',
    selector: '[data-tour="tt-mobile-dayorder"]',
    title: 'Swipe to Switch Day Order',
    description:
      'Swipe left or right on your schedule card (or tap the arrows) to flip between Day Orders.',
    mobileOnly: true,
    showSwipeHand: true,
  },
  {
    id: 'attendance-predict',
    route: '/dashboard',
    tabTarget: 'Attendance',
    selector: '[data-tour="attendance-predict"]',
    title: 'Attendance Predictor',
    description:
      'Tap Predict to pick any future date range and simulate absences—see your exact projected attendance before you bunk.',
  },
  {
    id: 'marks-modal',
    route: '/dashboard',
    tabTarget: 'Marks',
    selector: '[data-tour="marks-info-popup"]',
    fallbackSelector: '[data-tour="marks-info-btn"]',
    title: 'End-Sem Grade Target Popup',
    description:
      'Tap (i) on any subject to see faculty lookup, credits, and the exact End-Sem marks needed for each grade (auto-adapts to 26-reg 100→50 and 21-reg 75→40).',
    onEnter: () => {
      window.dispatchEvent(new CustomEvent('unfuglyTourMarksInfo', { detail: { open: true } }));
    },
    onLeave: () => {
      window.dispatchEvent(new CustomEvent('unfuglyTourMarksInfo', { detail: { open: false } }));
    },
  },
  {
    id: 'calendar-nav',
    route: '/calendar',
    selector: '[data-tour="calendar-semester-month"]',
    fallbackSelector: '[data-tour="calendar-months-btn"]',
    title: 'Change Semester & Month',
    description:
      'Use the top arrows or dropdown to switch Semesters, and tap any Month below to jump straight to it (or swipe left/right on mobile).',
    onEnter: (isMobile) => {
      if (isMobile) {
        window.dispatchEvent(new CustomEvent('unfuglyTourCalendarMinimap', { detail: { open: true } }));
      }
    },
    onLeave: () => {
      window.dispatchEvent(new CustomEvent('unfuglyTourCalendarMinimap', { detail: { open: false } }));
    },
  },
  {
    id: 'gpa-past-credits',
    route: '/gpa',
    selector: '[data-tour="gpa-past-credits"]',
    title: 'Edit Previous Semester Credits',
    description:
      'Expand Previous Cumulative Record to edit total credits for any past semester—your credit delta overrides are saved automatically.',
    onEnter: () => {
      window.dispatchEvent(new CustomEvent('unfuglyTourPastGpa', { detail: { open: true } }));
    },
    onLeave: () => {
      window.dispatchEvent(new CustomEvent('unfuglyTourPastGpa', { detail: { open: false } }));
    },
  },
  {
    id: 'gpa-bodmas-calc',
    route: '/gpa',
    selector: '[data-tour="gpa-bodmas-calc"]',
    title: 'Online BODMAS Internal Calculator',
    description:
      'Enter marks or math expressions like (12+8)/2 up to your remaining internal marks (plus End-Sem /100 for 26-reg) to predict SGPA & CGPA.',
    onEnter: () => {
      window.dispatchEvent(new CustomEvent('unfuglyTourPastGpa', { detail: { open: false } }));
    },
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export default function MobileTutorial() {
  const pathname = usePathname();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(true);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);

  useEffect(() => {
    const updateViewport = () => setIsMobile(window.innerWidth < 1024);
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  const steps = useMemo(
    () => ALL_STEPS.filter((s) => !s.mobileOnly || isMobile),
    [isMobile]
  );

  const currentStep = steps[Math.min(stepIndex, Math.max(0, steps.length - 1))];

  useEffect(() => {
    const handleOpen = () => {
      setStepIndex(0);
      setIsOpen(true);
    };
    window.addEventListener('unfuglyOpenTutorial', handleOpen);
    return () => window.removeEventListener('unfuglyOpenTutorial', handleOpen);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (pathname !== '/dashboard') return;

    const mobile = window.innerWidth < 1024;
    const webappStatus = getTutorialState().webapp;
    if (mobile && webappStatus === 'not_done') {
      const timer = setTimeout(() => {
        setStepIndex(0);
        setIsOpen(true);
      }, 700);
      return () => clearTimeout(timer);
    }
  }, [pathname]);

  const cleanupTourSideEffects = useCallback(() => {
    ALL_STEPS.forEach((s) => s.onLeave?.());
  }, []);

  const finishTutorial = useCallback((status: 'completed' | 'skipped') => {
    setTutorialStatus('webapp', status);
    cleanupTourSideEffects();
    setTargetRect(null);
    setIsOpen(false);
  }, [cleanupTourSideEffects]);

  const measureTarget = useCallback((step: TourStep): boolean => {
    if (typeof document === 'undefined') return false;
    const findVisible = (sel: string) => {
      const els = Array.from(document.querySelectorAll(sel)) as HTMLElement[];
      return els.find((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
    };

    const el = findVisible(step.selector) || (step.fallbackSelector ? findVisible(step.fallbackSelector) : undefined);
    if (!el) return false;

    const r = el.getBoundingClientRect();
    const pad = 6;
    setTargetRect({
      top: Math.max(4, r.top - pad),
      left: Math.max(4, r.left - pad),
      width: Math.min(window.innerWidth - 8, r.width + pad * 2),
      height: Math.min(window.innerHeight - 8, r.height + pad * 2),
    });
    return true;
  }, []);

  useEffect(() => {
    if (!isOpen || !currentStep) return;

    let cancelled = false;
    setTargetRect(null);

    if (pathname !== currentStep.route) {
      router.push(currentStep.route);
    }

    if (currentStep.tabTarget) {
      localStorage.setItem('dashboardActiveTab', currentStep.tabTarget);
      window.dispatchEvent(new CustomEvent('unfuglyTabChange', { detail: currentStep.tabTarget }));
    }

    const enterTimer = setTimeout(() => {
      if (!cancelled) {
        currentStep.onEnter?.(isMobile);
      }
    }, 180);

    let attempts = 0;
    const pollId = setInterval(() => {
      if (cancelled) return;
      attempts++;
      const found = measureTarget(currentStep);
      if (found) {
        const el =
          (document.querySelector(currentStep.selector) as HTMLElement | null) ||
          (currentStep.fallbackSelector ? (document.querySelector(currentStep.fallbackSelector) as HTMLElement | null) : null);
        if (el) {
          const r = el.getBoundingClientRect();
          if (r.top < 16 || r.bottom > window.innerHeight - 16) {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            setTimeout(() => !cancelled && measureTarget(currentStep), 280);
          }
        }
        clearInterval(pollId);
      } else if (attempts >= 20) {
        clearInterval(pollId);
      }
    }, 150);

    const handleRelayout = () => measureTarget(currentStep);
    window.addEventListener('resize', handleRelayout);
    window.addEventListener('scroll', handleRelayout, true);

    return () => {
      cancelled = true;
      clearTimeout(enterTimer);
      clearInterval(pollId);
      window.removeEventListener('resize', handleRelayout);
      window.removeEventListener('scroll', handleRelayout, true);
      currentStep.onLeave?.();
    };
  }, [isOpen, currentStep, pathname, router, isMobile, measureTarget]);

  if (!isOpen || !currentStep) return null;

  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= steps.length - 1;

  // Position tooltip card above or below the spotlight without overlapping it
  const getTooltipStyle = (): React.CSSProperties => {
    if (!targetRect || typeof window === 'undefined') {
      return { bottom: '24px', left: '50%', transform: 'translateX(-50%)' };
    }
    const vh = window.innerHeight;
    const spaceBelow = vh - (targetRect.top + targetRect.height);
    const spaceAbove = targetRect.top;

    if (spaceBelow >= 210) {
      return {
        top: `${Math.min(vh - 200, targetRect.top + targetRect.height + 14)}px`,
        left: '50%',
        transform: 'translateX(-50%)',
      };
    }
    if (spaceAbove >= 210) {
      return {
        bottom: `${Math.min(vh - 200, vh - targetRect.top + 14)}px`,
        left: '50%',
        transform: 'translateX(-50%)',
      };
    }
    return {
      bottom: '20px',
      left: '50%',
      transform: 'translateX(-50%)',
    };
  };

  return (
    <div className="fixed inset-0 z-[80] pointer-events-auto">
      {/* Click-blocking backdrop (transparent when spotlight provides the dark cutout) */}
      <div
        className="fixed inset-0"
        style={!targetRect ? { backgroundColor: 'rgba(0, 0, 0, 0.78)' } : undefined}
        onClick={() => finishTutorial('skipped')}
      />

      {/* Spotlight Cutout Ring */}
      {targetRect && (
        <div
          className="fixed z-[81] pointer-events-none rounded-2xl border-2 border-brand transition-all duration-300 ease-out"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
            boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.78), 0 0 28px color-mix(in srgb, var(--ac) 45%, transparent)',
          }}
        >
          {currentStep.showSwipeHand && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="tour-hand-swipe flex flex-col items-center gap-1 bg-black/65 backdrop-blur-md px-3.5 py-2 rounded-2xl border border-white/20 shadow-xl">
                <svg
                  width="32"
                  height="32"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="stroke-brand-light"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 11V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
                  <path d="M14 10V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v2" />
                  <path d="M10 10.5V6a2 2 0 0 0-2-2a2 2 0 0 0-2 2v8" />
                  <path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
                </svg>
                <span className="text-[10px] font-bold uppercase tracking-wider text-white">
                  Swipe
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Floating Tour Dialog */}
      <div
        className="fixed z-[82] w-[calc(100vw-24px)] max-w-sm bg-[#1c1c1e]/95 backdrop-blur-2xl border border-white/15 rounded-2xl p-4 shadow-[0_20px_60px_rgba(0,0,0,0.85)] text-left transition-all duration-300"
        style={getTooltipStyle()}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-2.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-brand/15 text-brand-light border border-brand/30">
              <Sparkles className="w-3 h-3" />
              Feature Tour
            </span>
            <span className="text-[11px] text-gray-400 font-medium">
              {stepIndex + 1} / {steps.length}
            </span>
          </div>
          <button
            type="button"
            onClick={() => finishTutorial('skipped')}
            aria-label="Close tutorial"
            className="p-1 rounded-full text-gray-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <h3 className="text-sm font-bold text-white leading-snug">{currentStep.title}</h3>
        <p className="text-xs text-gray-300 leading-relaxed mt-1 mb-3.5">
          {currentStep.description}
        </p>

        <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-white/10">
          {isFirst ? (
            <button
              type="button"
              onClick={() => finishTutorial('skipped')}
              className="px-2.5 py-1.5 text-xs font-semibold text-gray-400 hover:text-white transition-colors cursor-pointer"
            >
              Skip
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-semibold text-gray-200 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              Back
            </button>
          )}

          {isLast ? (
            <button
              type="button"
              onClick={() => finishTutorial('completed')}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-brand hover:bg-brand-dark text-xs font-bold text-white shadow-[0_4px_16px_color-mix(in_srgb,var(--ac)_40%,transparent)] transition-all cursor-pointer"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(steps.length - 1, i + 1))}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-brand hover:bg-brand-dark text-xs font-bold text-white shadow-[0_4px_16px_color-mix(in_srgb,var(--ac)_40%,transparent)] transition-all cursor-pointer"
            >
              Next
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
