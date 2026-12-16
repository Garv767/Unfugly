'use client';

import AttendancePredict from './AttendancePredict';
import { createPortal } from 'react-dom';
import { useEffect, useState } from 'react';
import { convertFacultyNameToUrl, formatFacultyName } from '@/utils/staffFinder';

export default function AttendanceView({ data, isBgScraping }: { data: any, isBgScraping: boolean }) {
  const [isMobile, setIsMobile] = useState(false);
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);

  useEffect(() => {
     setIsMobile(window.innerWidth < 1024);
     const handleResize = () => setIsMobile(window.innerWidth < 1024);
     window.addEventListener('resize', handleResize);
     return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    // No isMobile guard — watch for the portal node as soon as component mounts
    const tryFind = () => {
      const el = document.getElementById('mobile-header-actions-Attendance');
      if (el) { setPortalNode(el); return true; }
      return false;
    };
    if (!tryFind()) {
      const observer = new MutationObserver(() => { if (tryFind()) observer.disconnect(); });
      observer.observe(document.body, { childList: true, subtree: true });
      return () => observer.disconnect();
    }
  }, []); // mount-only

  const safeData = data || { attendanceData: [], courseData: {}, marksData: [] };
  const filteredAttendanceData = (safeData.attendanceData || []).filter((item: any) => {
    const code = (item?.courseCode || item?.course_code || '').toString().trim().toLowerCase();
    const title = (item?.courseTitle || item?.course_title || '').toString().trim().toLowerCase();
    return code !== 'total' && title !== 'total';
  });
  const predictComponent = <AttendancePredict attendanceData={filteredAttendanceData} courseData={safeData.courseData} timetable={safeData.timetableJSON} />;
  

  return (
    <>
      <div className="hidden lg:flex items-center mb-6">
         <h2 className="text-2xl font-bold text-white">Attendance</h2>
         {predictComponent}
      </div>
      
      {portalNode ? createPortal(predictComponent, portalNode) : null}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {(!filteredAttendanceData || filteredAttendanceData.length === 0) && isBgScraping ? (
            Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="rounded-xl p-4 shadow-lg bg-[#1e1e1e] border border-[#333] h-[140px] animate-pulse flex flex-col justify-between">
                    <div className="flex justify-between">
                        <div className="h-3 w-16 bg-[#333] rounded mb-2"></div>
                        <div className="h-6 w-12 bg-[#333] rounded"></div>
                    </div>
                    <div className="h-4 w-3/4 bg-[#333] rounded mb-4"></div>
                    <div className="flex justify-between mt-auto">
                        <div className="h-4 w-24 bg-[#333] rounded"></div>
                        <div className="h-4 w-16 bg-[#333] rounded"></div>
                    </div>
                </div>
            ))
        ) : filteredAttendanceData.map((item: any, i: number) => {
           let bgColor = '#1e1e1e';
           let borderColor = '#333';
           let marginText = '';
           let marginColor = '';

           const isLocked = item.isLocked === true;
           const hoursConducted = item.hoursConducted !== undefined ? item.hoursConducted : item.totalClasses;
           const absentHours = Number(item.absentHours ?? 0);
           const conductedNum = parseInt(hoursConducted as string, 10);
           const attendedNum = !isNaN(conductedNum) ? Math.max(0, conductedNum - absentHours) : 0;
           const pct = item.percentage !== undefined
              ? Number(item.percentage)
              : (!isNaN(conductedNum) && conductedNum > 0 ? Number(((attendedNum / conductedNum) * 100).toFixed(2)) : 0);
           const canSkip = item.classesToSkip !== undefined
              ? item.classesToSkip
              : (!isNaN(conductedNum) && conductedNum > 0 && pct >= 75 ? Math.max(0, Math.floor(attendedNum / 0.75 - conductedNum)) : 0);
           const needAttend = item.classesToAttend !== undefined
              ? item.classesToAttend
              : (!isNaN(conductedNum) && conductedNum > 0 && pct < 75 ? Math.max(0, Math.ceil((0.75 * conductedNum - attendedNum) / 0.25)) : 0);
           const resolvedTitle = data?.courses?.[item.courseCode]?.title || item.courseTitle || item.courseCode;

           if (isLocked) {
               marginText = 'Attendance Locked';
               marginColor = '#81c784';
           } else if (hoursConducted !== 'N/A' && !isNaN(conductedNum)) {
              if (pct >= 75) {
                 marginText = `Can skip: ${canSkip}`;
                 marginColor = '#81c784';
              } else {
                 marginText = `Needs: ${needAttend}`;
                 marginColor = '#e57373';
              }
           }

           return (
              <div key={i} className="rounded-xl p-4 shadow-lg flex flex-col justify-between overflow-hidden" style={{ backgroundColor: bgColor, border: `1px solid ${borderColor}` }}>
                 <div className="flex justify-between items-start gap-2 mb-2">
                    <div className="flex-1 min-w-0 pr-1">
                       <div className="text-[11px] text-gray-400 mb-1 flex items-center justify-between gap-2 min-w-0">
                          <span className="shrink-0">{item.courseCode}</span>
                          {(() => {
                             const unifiedCourse = data?.courses?.[item.courseCode];
                             let facultyName = unifiedCourse?.faculty || null;
                             if (!facultyName && data?.courseData) {
                                const actualCourseData = data.courseData.slotToCourse || data.courseData;
                                const c = (Object.values(actualCourseData) as any[]).find((c: any) => c && (c['Course Code'] === item.courseCode || c.courseCode === item.courseCode));
                                facultyName = c ? (c['Faculty Name'] || c.facultyName) : null;
                             }
                             if (!facultyName) return null;
                             const cleanFaculty = formatFacultyName(facultyName);
                             const staffUrl = convertFacultyNameToUrl(facultyName);
                             if (!staffUrl) return <span className="text-[10px] text-gray-400 truncate">{cleanFaculty}</span>;
                             return (
                                <a 
                                   href={staffUrl} 
                                   target="_blank" 
                                   rel="noopener noreferrer" 
                                   className="text-[10px] text-brand-light hover:text-brand-light/75 hover:underline inline-flex items-center gap-0.5 truncate min-w-0"
                                   title={`Look up ${cleanFaculty} on SRM Staff Finder`}
                                >
                                   <span className="truncate">{cleanFaculty}</span>
                                   <svg xmlns="http://www.w3.org/2000/svg" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70 shrink-0"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                                </a>
                             );
                          })()}
                       </div>
                       <h3 className="font-bold text-white text-[14px] leading-tight mb-3 break-words" title={resolvedTitle}>
                          {resolvedTitle}
                       </h3>
                    </div>
                    <div className={`text-lg font-bold shrink-0 whitespace-nowrap ${pct >= 75 ? 'text-[#81c784]' : 'text-[#e57373]'}`}>
                       {pct > 0 ? pct.toFixed(2) : 0}%
                    </div>
                 </div>
                 
                 {(hoursConducted !== undefined && hoursConducted !== 'N/A') && (
                     <div className="flex flex-col gap-2">
                        <div className="flex justify-between text-[12px] text-gray-300">
                           <span>Hours Conducted: <b className="text-white">{hoursConducted}</b></span>
                           <span>Hours Absent: <b className="text-white">{item.absentHours}</b></span>
                        </div>
                       <div className="font-bold text-[13px]" style={{ color: marginColor }}>
                          {marginText}
                       </div>
                    </div>
                 )}
              </div>
           );
        })}
      </div>
    </>
  );
}
