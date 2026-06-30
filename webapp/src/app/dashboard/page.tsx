'use client';

import { useEffect, useState, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import TimetableView from '@/components/TimetableView';
import AttendancePredict from '@/components/AttendancePredict';

export default function Dashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState('Timetable');
  const [loading, setLoading] = useState(true);
  const [isBgScraping, setIsBgScraping] = useState(false);
  const [showCookieModal, setShowCookieModal] = useState(false);
  const [cookieTsv, setCookieTsv] = useState('');
  const [cookieLoading, setCookieLoading] = useState(false);
  const [progressMsg, setProgressMsg] = useState('Initializing...');
  const [data, setData] = useState<any>(null);
  const [calendarData, setCalendarData] = useState<any>(null);
  const [timetableViewState, setTimetableViewState] = useState<'show' | 'hide'>('show');
  const [hoveredCardIndex, setHoveredCardIndex] = useState<number | null>(null);
  const scrapingStarted = useRef(false);

  useEffect(() => {
    const token = localStorage.getItem('unfugly_token');
    const net_id = localStorage.getItem('unfugly_net_id');

    if (!token || !net_id) {
      router.push('/login');
      return;
    }

    // Try to fetch cached data first
    fetch('http://localhost:3000/api/v1/user/data', {
      headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => res.json())
    .then(cachedData => {
      if (cachedData.profileData && cachedData.attendanceData) {
        // We have cached data, show immediately!
        setData(cachedData);
        setLoading(false);
        // Start background scrape anyway (auto-refresh)
        startScraping(token, net_id, true);
      } else {
        // No cached data, hard scrape
        startScraping(token, net_id, false);
      }
    })
    .catch(err => {
      console.error(err);
      startScraping(token, net_id, false);
    });

    // Optionally fetch calendar data here to pass to Timetable/Predict
    fetch('http://localhost:3000/api/v1/calendar')
      .then(res => res.json())
      .then(calData => setCalendarData(calData))
      .catch(e => console.log('Calendar not available or endpoint missing yet', e));
  }, [router]);

  const startScraping = (token: string, net_id: string, isBackground: boolean) => {
    if (scrapingStarted.current) return;
    scrapingStarted.current = true;
    
    if (isBackground) setIsBgScraping(true);
    else setLoading(true);

    const eventSource = new EventSource(`http://localhost:3000/api/v1/scrape/progress/${net_id}`);
    
    eventSource.onmessage = (event) => {
      const parsed = JSON.parse(event.data);
      setProgressMsg(parsed.message);
      if (parsed.step === 'complete' || parsed.step === 'error') {
        eventSource.close();
      }
    };

    fetch('http://localhost:3000/api/v1/scrape/all', {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` }
    })
    .then(res => res.json())
    .then(scrapedData => {
      if (scrapedData.error) {
        if (!isBackground) {
           alert(scrapedData.error);
           router.push('/login');
        } else {
           setIsBgScraping(false);
           scrapingStarted.current = false;
        }
        return;
      }
      
      setData((prev: any) => ({
        ...scrapedData,
        editedSlots: prev?.editedSlots || {}
      }));
      setLoading(false);
      setIsBgScraping(false);
      scrapingStarted.current = false; // Reset for future scrapes if needed
      
      // Save it back to DB
      fetch('http://localhost:3000/api/v1/user/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          net_id,
          profile_data: scrapedData.profileData,
          attendance_json: scrapedData.attendanceData,
          marks_json: scrapedData.marksData,
          timetable_html: scrapedData.timetableHTML,
          course_slot_map_json: scrapedData.courseSlotMap,
          source: 'webapp',
          last_updated_ist: new Date().toISOString()
        })
      });

    })
    .catch(err => {
      console.error(err);
      if (!isBackground) {
        setLoading(false);
        alert('Failed to scrape data. Please login again.');
        router.push('/login');
      } else {
        setIsBgScraping(false);
        scrapingStarted.current = false;
      }
    });
  };

  const handleLogout = () => {
     localStorage.removeItem('unfugly_token');
     localStorage.removeItem('unfugly_net_id');
     router.push('/login');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#1F1F2E] flex flex-col items-center justify-center space-y-4">
        <div className="w-16 h-16 border-4 border-accent border-t-transparent rounded-full animate-spin"></div>
        <p className="text-xl font-medium text-accent2 animate-pulse">{progressMsg}</p>
        <p className="text-sm text-muted">This usually takes 15-30 seconds depending on Academia speeds.</p>
      </div>
    );
  }

  if (!data || !data.profileData) return null;

  return (
    <div className="min-h-screen bg-[#121212] text-white flex flex-col lg:flex-row font-sans overflow-hidden">
      
      {/* Top Navigation Bar (Mobile Only) */}
      <header className="lg:hidden sticky top-0 z-50 bg-[#1e1e1e] border-b border-[#333] shadow-md px-6 py-4 flex justify-between items-center w-full">
         <div className="flex items-center gap-3">
            <div className="bg-[#bbdefb] text-black font-bold px-2 py-1 rounded text-sm tracking-wider">SRM</div>
            <div className="text-lg font-semibold tracking-wide flex items-center gap-2 text-white">
               <span className="bg-[#333] px-2 py-1 rounded text-sm">Unfuglied</span>
            </div>
         </div>
         
         {/* Hamburger Menu & Profile Dropdown */}
         <div className="relative group">
            <button className="flex flex-col gap-1.5 p-2 bg-[#2a2a2a] rounded-lg border border-[#444] hover:bg-[#333] transition">
               <span className="w-5 h-0.5 bg-white"></span>
               <span className="w-5 h-0.5 bg-white"></span>
               <span className="w-5 h-0.5 bg-white"></span>
            </button>
            
            {/* Dropdown Menu */}
            <div className="absolute right-0 top-12 bg-[#2a2a2a] border border-[#444] rounded-xl shadow-2xl opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all w-[250px] p-4 text-left z-50">
               <h3 className="text-white text-lg font-bold mb-3 border-b border-[#555] pb-2">Profile</h3>
               <div className="space-y-2 text-[13px] text-gray-300 mb-4">
                 <div><span className="font-bold text-white">Name:</span> {data.profileData.name}</div>
                 <div><span className="font-bold text-white">Reg No:</span> {data.profileData.registrationNo}</div>
                 <div><span className="font-bold text-white">Program:</span> {data.profileData.programmeBranch}</div>
                 <div><span className="font-bold text-white">Section:</span> {data.profileData.section}</div>
                 <div><span className="font-bold text-white mt-2 block">Department:</span> {data.profileData.schoolDepartment}</div>
               </div>
               <button onClick={handleLogout} className="w-full py-2 bg-[#ff5252]/10 text-[#ff5252] rounded hover:bg-[#ff5252]/20 font-bold transition text-sm">Logout</button>
            </div>
         </div>
      </header>

      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-[260px] xl:w-[300px] bg-[#2a2a2a] m-4 mr-2 rounded-2xl p-6 flex-col flex-shrink-0 h-[calc(100vh-32px)] overflow-y-auto custom-scrollbar">
         <h2 className="text-white text-2xl font-bold mb-6">Profile</h2>
         <div className="space-y-4 text-[14px] text-gray-300 font-medium">
           <div><span className="font-bold text-white">Name:</span> {data.profileData.name}</div>
           <div><span className="font-bold text-white">Reg No:</span> {data.profileData.registrationNo}</div>
           <div><span className="font-bold text-white">Program:</span> {data.profileData.programmeBranch}</div>
           <div><span className="font-bold text-white">Section:</span> {data.profileData.section}</div>
           <div><span className="font-bold text-white">Semester:</span> {data.profileData.semester || '4'}</div>
           <div><span className="font-bold text-white">Day Order:</span> {data.profileData.dayOrder || 'No Day Order'}</div>
           <div><span className="font-bold text-white mt-2 block">Department:</span> {data.profileData.schoolDepartment}</div>
         </div>
         <div className="flex justify-center mt-10 mb-4">
            <img src={data.profileData.profilePhotoUrl || 'https://via.placeholder.com/150'} alt="Profile" className="w-[100px] h-[100px] rounded-full border-4 border-[#1E88E5] object-cover shadow-lg" />
         </div>
         <button onClick={handleLogout} className="mt-auto w-full py-2 bg-[#ff5252]/10 text-[#ff5252] rounded-lg hover:bg-[#ff5252]/20 font-bold transition text-sm border border-[#ff5252]/20">Logout</button>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-4 lg:p-8 lg:m-4 lg:ml-2 lg:bg-[#2a2a2a] lg:rounded-2xl h-[calc(100vh-32px)] overflow-y-auto w-full relative custom-scrollbar">
         {isBgScraping && (
            <div className="absolute top-4 right-6 bg-[#333] px-3 py-1.5 rounded-full text-xs text-white flex items-center shadow border border-[#444] z-50">
               <div className="w-3 h-3 rounded-full border-2 border-accent border-t-transparent animate-spin mr-2"></div> 
               Syncing latest data...
               <span className="ml-2 text-muted truncate max-w-[150px] italic">({progressMsg})</span>
            </div>
         )}
         
         <div className="max-w-[1400px] mx-auto space-y-12">
             {/* Timetable Section */}
             <div className={`w-full overflow-x-auto lg:min-w-[700px] ${activeTab === 'Timetable' ? 'block' : 'hidden lg:block'}`}>
                 {(data.timetableHTML || (data.timetableJSON && data.timetableJSON.days)) && (
                     <TimetableView 
                       htmlContent={data.timetableHTML || ''} 
                       courseData={data.courseData} 
                       netId={data.profileData.registrationNo} 
                       calendarData={calendarData}
                       timetableJSON={data.timetableJSON}
                       profileData={data.profileData}
                       dbEditedSlots={data.editedSlots}
                     />
                 )}
             </div>

             {/* Attendance Section */}
             <div className={`lg:min-w-[700px] ${activeTab === 'Attendance' ? 'block' : 'hidden lg:block'}`}>
                <div className="flex items-center mb-6">
                   <h2 className="text-2xl font-bold text-white">Attendance</h2>
                   <AttendancePredict attendanceData={data.attendanceData} courseData={data.courseData} />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                  {data.attendanceData?.map((item: any, i: number) => {
                     let bgColor = '#1e1e1e';
                     let borderColor = '#333';
                     let marginText = '';
                     let marginColor = '';

                     const isLocked = item.isLocked === true;
                     const hoursConducted = item.hoursConducted !== undefined ? item.hoursConducted : item.totalClasses;

                     if (isLocked) {
                         marginText = 'Attendance Locked';
                         marginColor = '#81c784';
                     } else if (hoursConducted !== 'N/A' && !isNaN(parseInt(hoursConducted as string))) {
                        if (item.percentage >= 75) {
                           marginText = `Can skip: ${item.classesToSkip}`;
                           marginColor = '#81c784';
                        } else {
                           marginText = `Needs: ${item.classesToAttend}`;
                           marginColor = '#e57373';
                        }
                     }

                     return (
                        <div key={i} className="rounded-xl p-4 shadow-lg flex flex-col justify-between" style={{ backgroundColor: bgColor, border: `1px solid ${borderColor}` }}>
                           <div className="flex justify-between items-start mb-2">
                              <div className="flex-1 pr-2">
                                 <div className="text-[11px] text-gray-400 mb-1">{item.courseCode}</div>
                                 <h3 className="font-bold text-white text-[14px] leading-tight mb-3" title={item.courseTitle}>
                                    {item.courseTitle}
                                 </h3>
                              </div>
                              <div className={`text-lg font-bold ${item.percentage >= 75 ? 'text-[#81c784]' : 'text-[#e57373]'}`}>
                                 {item.percentage > 0 ? item.percentage.toFixed(2) : 0}%
                              </div>
                           </div>
                           
                           {item.totalClasses !== 'N/A' && (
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
             </div>

             {/* Marks Section */}
             <div className={`lg:min-w-[700px] pb-10 ${activeTab === 'Marks' ? 'block' : 'hidden lg:block'}`}>
                <h2 className="text-2xl font-bold text-white mb-6">Marks</h2>
                <div className="space-y-4">
                  {data.marksData?.map((item: any, i: number) => {
                     return (
                     <div 
                        key={i} 
                        className="bg-[#1e1e1e] border border-[#333] rounded-xl p-5 relative transition-all"
                        style={{ zIndex: hoveredCardIndex === i ? 50 : 1 }}
                        onMouseEnter={() => setHoveredCardIndex(i)}
                        onMouseLeave={() => setHoveredCardIndex(null)}
                     >
                         <div className="flex justify-between items-start mb-4 relative z-20">
                           <div className="max-w-[75%]">
                              <h3 className="font-bold text-[1.1em] m-0">
                                 {item.CourseCode} - {(() => {
                                     if (!data.courseData) return '';
                                     const actualCourseData = data.courseData.slotToCourse || data.courseData;
                                     const c = (Object.values(actualCourseData) as any[]).find((c: any) => c['Course Code'] === item.CourseCode);
                                     return c ? c['Course Title'] : '';
                                 })()}
                              </h3>
                              <p className="text-gray-400 text-[0.9em] mt-[2px] mb-0 opacity-80">
                                 {item.CourseType}
                                 {(item.CourseCode.trim().toUpperCase().endsWith('P') || item.TotalMaxMarks > 60) && (
                                     <span className="text-[0.8em] text-[#FBC02D]"> (Internal)</span>
                                 )}
                              </p>
                           </div>
                           <div className="flex flex-col items-end">
                              <div className="flex items-center gap-3">
                                  <span className="font-bold text-[1em]" style={{ color: (() => {
                                     const isInternal = item.CourseCode.trim().toUpperCase().endsWith('P') || item.TotalMaxMarks > 60;
                                     const pct = item.TotalMaxMarks > 0 ? (item.TotalObtainedMarks / item.TotalMaxMarks) * 100 : 0;
                                     if (isInternal) {
                                        if (pct > 91) return '#81c784';
                                        if (pct > 50) return '#fbc02d';
                                        return '#e57373';
                                     } else {
                                        if (pct > 85) return '#81c784';
                                        if (pct > 50) return '#fbc02d';
                                        return '#e57373';
                                     }
                                  })() }}>
                                     {item.TotalObtainedMarks} <span className="text-gray-200">/ {item.TotalMaxMarks}</span>
                                  </span>
                                  
                                  <div className="text-gray-500 hover:text-white cursor-help group relative z-50">
                                     <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                        <circle cx="12" cy="12" r="10"></circle>
                                        <line x1="12" y1="16" x2="12" y2="12"></line>
                                        <line x1="12" y1="8" x2="12.01" y2="8"></line>
                                     </svg>
                                     
                                     <div className="absolute right-0 top-6 bg-[#1a1a2e] border border-[#333] rounded-[10px] shadow-[0_6px_24px_rgba(0,0,0,0.6)] opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-all z-50 p-[14px_16px] min-w-[260px] text-left cursor-default pointer-events-auto leading-[1.7]" onClick={(e) => e.stopPropagation()}>
                                         <b className="text-[1em] text-white">Course Info</b><br/>
                                         <span className="text-[0.85em] text-[#eee]">Credit: <b className="text-white">{(() => {
                                            if (!data.courseData) return 'N/A';
                                            const actualCourseData = data.courseData.slotToCourse || data.courseData;
                                            const c = (Object.values(actualCourseData) as any[]).find((c: any) => c['Course Code'] === item.CourseCode);
                                            return c ? c.Credit : 'N/A';
                                         })()}</b></span><br/>
                                         <span className="text-[0.85em] text-[#eee]">Faculty: <span className="text-[#64b5f6] hover:underline cursor-pointer">{(() => {
                                            if (!data.courseData) return 'N/A';
                                            const actualCourseData = data.courseData.slotToCourse || data.courseData;
                                            const c = (Object.values(actualCourseData) as any[]).find((c: any) => c['Course Code'] === item.CourseCode);
                                            return c ? c['Faculty Name'] : 'N/A';
                                         })()}</span></span><br/>
                                         <div className="mt-1 text-[#aaa] text-[0.82em]">
                                            Type: {(item.CourseCode.trim().toUpperCase().endsWith('P') || item.TotalMaxMarks > 60) ? '🔒 Fully Internal' : '📄 Theory (60+40)'}
                                         </div>
                                         
                                         {!(item.CourseCode.trim().toUpperCase().endsWith('P') || item.TotalMaxMarks > 60) && (
                                            <table className="w-full mt-3 text-[0.85em] text-left border-collapse">
                                               <tbody>
                                                  {[
                                                     { grade: 'O', min: 91 },
                                                     { grade: 'A+', min: 81 },
                                                     { grade: 'A', min: 71 },
                                                     { grade: 'B+', min: 61 },
                                                     { grade: 'B', min: 56 },
                                                     { grade: 'C', min: 50 }
                                                  ].map(g => {
                                                     const internalObtained = item.Components
                                                        ? item.Components.reduce((sum: number, c: any) => sum + (parseFloat(c.ObtainedMarks) || 0), 0)
                                                        : 0;
                                                     const extNeeded40 = Math.max(0, g.min - internalObtained);
                                                     const extNeeded75 = extNeeded40 > 40 ? '—' : Math.ceil(extNeeded40 * 75 / 40);
                                                     const impossible = extNeeded75 === '—' || (typeof extNeeded75 === 'number' && extNeeded75 > 75);
                                                     const rowColor = impossible ? '#E57373' : (extNeeded75 <= 37 ? '#81C784' : '#FBC02D');
                                                     const displayNeeded = impossible ? '✗' : `${extNeeded75}/75`;
                                                     return (
                                                        <tr key={g.grade} className="border-b border-[#2a2a2a]">
                                                           <td className="py-[3px] px-[6px] font-bold text-white">{g.grade}</td>
                                                           <td className="py-[3px] px-[6px] text-[#ccc]">{g.min}</td>
                                                           <td className="py-[3px] px-[6px] font-bold" style={{ color: rowColor }}>
                                                              {displayNeeded}
                                                           </td>
                                                        </tr>
                                                     );
                                                  })}
                                               </tbody>
                                            </table>
                                         )}
                                     </div>
                                  </div>
                              </div>
                           </div>
                        </div>

                        {item.TotalMaxMarks > 0 && (
                           <div className="w-full bg-[#333] h-[8px] rounded-[4px] mb-[8px] relative z-0 overflow-hidden">
                              <div 
                                 className="h-full transition-all duration-400 ease-in-out"
                                 style={{ 
                                    width: `${Math.min(100, item.TotalMaxMarks > 0 ? (item.TotalObtainedMarks / item.TotalMaxMarks) * 100 : 0)}%`,
                                    backgroundColor: (() => {
                                       const isInternal = item.CourseCode.trim().toUpperCase().endsWith('P') || item.TotalMaxMarks > 60;
                                       const pct = item.TotalMaxMarks > 0 ? (item.TotalObtainedMarks / item.TotalMaxMarks) * 100 : 0;
                                       if (isInternal) {
                                          if (pct > 91) return '#81C784';
                                          if (pct > 50) return '#FBC02D';
                                          return '#E57373';
                                       } else {
                                          if (pct > 85) return '#81C784';
                                          if (pct > 50) return '#FBC02D';
                                          return '#E57373';
                                       }
                                    })()
                                 }}
                              ></div>
                           </div>
                        )}

                        {item.Components && item.Components.length > 0 && (
                           <div className="flex flex-wrap gap-[8px] relative z-0">
                              {item.Components.map((comp: any, j: number) => {
                                 const isAbsent = comp.ObtainedMarks === 'Absent';
                                 const obtained = parseFloat(comp.ObtainedMarks);
                                 const max = parseFloat(comp.MaxMarks);
                                 const compPct = !isAbsent && max > 0 && !isNaN(obtained) ? (obtained / max) * 100 : 0;
                                 
                                 const isInternal = item.CourseCode.trim().toUpperCase().endsWith('P') || item.TotalMaxMarks > 60;
                                 const getScoreColor = (pct: number) => {
                                     if (isInternal) {
                                         if (pct > 91) return '#81C784';
                                         if (pct > 50) return '#FBC02D';
                                         return '#E57373';
                                     } else {
                                         if (pct > 85) return '#81C784';
                                         if (pct > 50) return '#FBC02D';
                                         return '#E57373';
                                     }
                                 };
                                 
                                 const chipBgColor = isAbsent ? '#4a2020' : getScoreColor(compPct);
                                 const chipTextColor = isAbsent ? '#E57373' : '#000000';
                                 
                                 return (
                                    <span 
                                       key={j}
                                       className="text-[0.8em] font-[500] px-[8px] py-[3px] rounded-[12px]"
                                       style={{ backgroundColor: chipBgColor, color: chipTextColor }}
                                    >
                                       {comp.ComponentName}: {isAbsent ? 'Absent' : `${comp.ObtainedMarks}/${comp.MaxMarks}`}
                                    </span>
                                 );
                              })}
                           </div>
                        )}
                     </div>
                     );
                  })}
                </div>
             </div>
         </div>
      </main>

       {/* Bottom Navigation Bar (Mobile) */}
       <nav className="lg:hidden fixed bottom-0 left-0 w-full bg-[#1a1a1a] border-t border-[#333] flex justify-around items-center h-16 z-40 pb-safe shadow-[0_-5px_20px_rgba(0,0,0,0.5)]">
           {[
              { id: 'Timetable', icon: '📅' }, 
              { id: 'Attendance', icon: '✅' }, 
              { id: 'Marks', icon: '📊' }, 
              { id: 'Calendar', icon: '📆' }
           ].map((tab) => (
              <button 
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex flex-col items-center justify-center w-full h-full space-y-1 transition-colors ${activeTab === tab.id ? 'text-[#1E88E5]' : 'text-gray-500 hover:text-gray-300'}`}
              >
                  <span className="text-xl">{tab.icon}</span>
                  <span className="text-[10px] font-bold uppercase tracking-wider">{tab.id}</span>
              </button>
           ))}
       </nav>
    </div>
  );
}
