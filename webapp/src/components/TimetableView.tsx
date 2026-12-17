'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { UnfuglyLog } from '../utils/logger';
import { authFetch } from '@/utils/apiClient';
import { convertFacultyNameToUrl, formatFacultyName } from '@/utils/staffFinder';
import { getCachedUserEntry } from '@/utils/profileStorage';
import { useModalFocus } from '@/utils/useModalFocus';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface TimetableViewProps {
  htmlContent: string;
  courseData: Record<string, { title: string; classRoom?: string; classroom?: string }>;
  netId: string;
  calendarData?: any;
  timetableJSON?: any;
  profileData?: any;
  dbEditedSlots?: any;
}


const COURSE_PALETTE = [
  '#AED6F1', // Soft Sky Blue
  '#A9DFBF', // Soft Mint Green
  '#FAD7A0', // Warm Light Amber
  '#D7BDE2', // Soft Lavender
  '#A3E4D7', // Soft Aquamarine
  '#FADBD8', // Soft Rose
  '#F9E79F', // Soft Pale Sun
  '#EDBB99', // Warm Sand
  '#D2B4DE', // Lilac
  '#A2D9CE', // Soft Seafoam
  '#F5CBA7', // Peach
  '#FCF3CF'  // Soft Cream Yellow
];

function getCourseColor(key: string): string {
  if (!key) return '#AED6F1';
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash << 5) - hash + key.charCodeAt(i);
    hash |= 0;
  }
  const index = Math.abs(hash) % COURSE_PALETTE.length;
  return COURSE_PALETTE[index];
}

function parseTableToJSON(table: HTMLTableElement) {
    const data: any = { headers: [], days: [], extraSlotFlag: false };
    if (!table) return data;

    const rows = table.querySelectorAll('tr');
    if (rows.length === 0) return data;

    const firstRowCells = rows[0].querySelectorAll('th, td');
    if (firstRowCells.length > 0) {
        firstRowCells[0].textContent = 'Time';
    }
    firstRowCells.forEach(cell => data.headers.push(cell.textContent?.trim() || ''));
    data.extraSlotFlag = firstRowCells.length > 11;

    for (let i = 1; i < rows.length; i++) {
        const tr = rows[i];
        const cells = tr.querySelectorAll('td, th');
        if (cells.length === 0) continue;

        const dayName = cells[0].textContent?.trim() || '';
        if (dayName === 'Time' || dayName.includes('Hour/Day Order') || dayName === 'TO') {
            continue;
        }

        const dayObj: any = { 
            dayName: dayName, 
            slots: [] 
        };
        
        for (let j = 1; j < cells.length; j++) {
            const cell = cells[j] as HTMLElement;
            const titleEl = cell.querySelector('.editedSlot-originalTitle');
            const classroomEl = cell.querySelector('.editedSlot-originalClassroom');
            let slotTitle = '';
            let slotClassroom = '';

            if (titleEl) {
                slotTitle = titleEl.textContent?.trim() || '';
            } else {
                slotTitle = cell.textContent?.trim() || '';
            }

            if (classroomEl) {
                slotClassroom = classroomEl.textContent?.trim() || '';
            }

            dayObj.slots.push({
                title: slotTitle,
                classroom: slotClassroom,
                bgColor: cell.getAttribute('bgcolor') || cell.style.backgroundColor || ''
            });
        }
        data.days.push(dayObj);
    }
    return data;
}

function getDayOrderForDate(date: Date, calendarData: any) {
    if (!calendarData) return null;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const year = String(date.getFullYear()).slice(2);
    const monthKey = `${months[date.getMonth()]} '${year}`;
    const dayKey = String(date.getDate());
    const dayData = calendarData[monthKey]?.[dayKey];
    if (!dayData || dayData.dayOrder === '-') return null;
    return dayData.dayOrder;
}

export default function TimetableView({ htmlContent, courseData, netId, calendarData, timetableJSON, profileData, dbEditedSlots }: TimetableViewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isEditMode, setIsEditMode] = useState(false);
  const [viewState, setViewState] = useState<'hide' | 'show' | 'modify'>('show');
  const [isMobile, setIsMobile] = useState(false);
  const [selectedSlotDetails, setSelectedSlotDetails] = useState<{
    slotCode: string;
    courseTitle: string;
    room?: string;
    facultyName?: string | null;
    staffUrl?: string | null;
    courseCode?: string;
  } | null>(null);
  const [editModal, setEditModal] = useState<{ slotId: string; title: string; room: string } | null>(null);
  const editDialogRef = useRef<HTMLDivElement>(null);
  useModalFocus(editDialogRef, editModal !== null, () => setEditModal(null));

  useEffect(() => {
     setIsMobile(window.innerWidth < 1024);
     const handleResize = () => setIsMobile(window.innerWidth < 1024);
     window.addEventListener('resize', handleResize);
     return () => window.removeEventListener('resize', handleResize);
  }, []);
  useEffect(() => {
    // Run on mount: use MutationObserver to find portal node as soon as header is in DOM
    const tryFind = () => {
      const el = document.getElementById('mobile-header-actions-Timetable');
      if (el) { setPortalNode(el); return true; }
      return false;
    };
    if (!tryFind()) {
      const observer = new MutationObserver(() => { if (tryFind()) observer.disconnect(); });
      observer.observe(document.body, { childList: true, subtree: true });
      return () => observer.disconnect();
    }
  }, []); // mount-only

  const [parsedData, setParsedData] = useState<any>(null);
  const [mobileDayIndex, setMobileDayIndex] = useState<number>(() => {
    if (typeof window === 'undefined') return 0;
    try {
      const cal = calendarData || (localStorage.getItem('unfuglyData_calendar') ? JSON.parse(localStorage.getItem('unfuglyData_calendar')!) : null);
      if (cal) {
        const doVal = getDayOrderForDate(new Date(), cal);
        if (doVal && !isNaN(parseInt(doVal))) {
          return Math.max(0, parseInt(doVal) - 1);
        }
      }
    } catch {}
    return 0;
  });
  const [portalNode, setPortalNode] = useState<HTMLElement | null>(null);
  const [touchStartXY, setTouchStartXY] = useState<{x: number, y: number} | null>(null);
  const hasAutoFocusedRef = useRef(false);

  let hasExtraSlots = false;
  if (parsedData?.extraSlotFlag && parsedData?.days) {
      hasExtraSlots = parsedData.days.some((day: any) => 
          day.slots?.slice(-2).some((slot: any) => slot.title && String(slot.title).trim() !== '')
      ) || false;
  }
  
  const [editedSlots, setEditedSlots] = useState<Record<string, { editedTitle: string; editedClassroom: string }>>(() => {
    let initialEdits: Record<string, { editedTitle: string; editedClassroom: string }> = {};
    if (dbEditedSlots && Object.keys(dbEditedSlots).length > 0) {
      try {
        const raw = typeof dbEditedSlots === 'string' ? JSON.parse(dbEditedSlots) : dbEditedSlots;
        Object.keys(raw).forEach(slotKey => {
          if (slotKey === 'last_edited') return; // skip meta-key
          const entry = raw[slotKey];
          initialEdits[slotKey] = {
            editedTitle: entry.editedTitle ?? entry.title ?? '',
            editedClassroom: entry.editedClassroom ?? entry.classroom ?? ''
          };
        });
      } catch (e: any) {
        UnfuglyLog.error('SYNC_02', `Failed to parse DB dbEditedSlots: ${e.message}`);
      }
    }
    return initialEdits;
  });

  useEffect(() => {
    if (dbEditedSlots && Object.keys(dbEditedSlots).length > 0) {
      try {
        const raw = typeof dbEditedSlots === 'string' ? JSON.parse(dbEditedSlots) : dbEditedSlots;
        const newEdits: Record<string, { editedTitle: string; editedClassroom: string }> = {};
        Object.keys(raw).forEach(slotKey => {
          if (slotKey === 'last_edited') return; // skip meta-key
          const entry = raw[slotKey];
          newEdits[slotKey] = {
            editedTitle: entry.editedTitle ?? entry.title ?? '',
            editedClassroom: entry.editedClassroom ?? entry.classroom ?? ''
          };
        });
        setEditedSlots(newEdits);
      } catch(e) {}
    }
  }, [dbEditedSlots, netId]);

  useEffect(() => {
    if (timetableJSON && timetableJSON.days && timetableJSON.days.length > 0) {
        setParsedData(timetableJSON);
        return;
    }

    try {
        const parser = new DOMParser();
        const doc = parser.parseFromString(htmlContent || '', 'text/html');
        const table = doc.querySelector('table');
        if (table) {
            const parsed = parseTableToJSON(table);
            setParsedData(parsed);
        }
    } catch (e: any) {
        UnfuglyLog.error('SCRP_02', `Failed to parse timetable HTML to JSON: ${e.message}`);
    }
  }, [htmlContent, timetableJSON]);

  // Effect to automatically focus the current day order
  useEffect(() => {
      if (typeof window === 'undefined' || hasAutoFocusedRef.current || !calendarData) return;
      
      const currentDayOrderObj = getDayOrderForDate(new Date(), calendarData);
      const activeDayOrder = currentDayOrderObj ? currentDayOrderObj : null; 
      if (activeDayOrder && !isNaN(parseInt(activeDayOrder))) {
          const index = Math.max(0, parseInt(activeDayOrder) - 1);
          setMobileDayIndex(index);
          hasAutoFocusedRef.current = true; // Only auto-focus once per mount
      }
  }, [calendarData]);

  const handleDayIndexChange = (newIndex: number) => {
      setMobileDayIndex(newIndex);
  };

  const updateCache = (newEdits: any) => {
    const entry = getCachedUserEntry();
    if (entry?.key && entry?.data) {
        try {
            const cache = { ...entry.data, editedSlots: newEdits };
            localStorage.setItem(entry.key, JSON.stringify(cache));
        } catch(e) {}
    }
  };

  const persistEdits = (newEdits: Record<string, { editedTitle: string; editedClassroom: string }>) => {
    setEditedSlots(newEdits);
    updateCache(newEdits);
    authFetch(`${API_URL}/api/v2/user/slots`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ edited_slots_json: newEdits })
    }).catch(err => UnfuglyLog.error('SYNC_02', `Failed to save edited slots to backend: ${err.message}`));
  };

  const clearEdit = (slotId: string) => {
    const newEdits = { ...editedSlots };
    delete newEdits[slotId];
    persistEdits(newEdits);
  };

  // Opens the in-app edit modal (replaces the legacy window.prompt dialogs).
  const handleSlotClick = (slotId: string, defaultTitle: string, defaultRoom: string) => {
    setEditModal({ slotId, title: defaultTitle || '', room: defaultRoom || '' });
  };

  const saveSlotEdit = () => {
    if (!editModal) return;
    const { slotId, title, room } = editModal;
    const trimmedTitle = title.trim();
    // Blank name reverts the slot to its original value (matches the edit-mode hint).
    if (!trimmedTitle) {
      clearEdit(slotId);
      setEditModal(null);
      return;
    }
    persistEdits({ ...editedSlots, [slotId]: { editedTitle: trimmedTitle, editedClassroom: room.trim() } });
    setEditModal(null);
  };

  const removeEdit = (e: any, slotId: string) => {
    e.stopPropagation();
    clearEdit(slotId);
  };

  const downloadTimetable = async () => {
    if (!containerRef.current) return;
    const tableEl = containerRef.current.querySelector('table');
    if (!tableEl) return;

    // Create a clone of the container to render off-screen, preventing layout flashing/disappearance
    const clone = containerRef.current.cloneNode(true) as HTMLDivElement;
    clone.style.position = 'absolute';
    clone.style.top = '-9999px';
    clone.style.left = '-9999px';
    clone.style.width = '1200px'; 
    clone.style.padding = '20px';
    clone.style.backgroundColor = '#121212';
    clone.style.display = 'block';

    const cloneTable = clone.querySelector('table');
    if (cloneTable) {
      cloneTable.style.minWidth = '1200px';
      
      // Clear filters/opacities for printing on the clone
      const rows = Array.from(cloneTable.querySelectorAll('tbody tr'));
      rows.forEach(row => {
        const el = row as HTMLElement;
        el.style.filter = 'none';
        el.style.opacity = '1';
      });
    }

    try {
      document.body.appendChild(clone);
      
      // Give a tiny tick for DOM insertion
      await new Promise(res => setTimeout(res, 50));

      // Loaded on demand: the screenshot library is large and only needed for this download.
      const html2canvas = (await import('html2canvas')).default;
      const canvas = await html2canvas(cloneTable || clone, {
        backgroundColor: '#000000',
        scale: 2,
        useCORS: true,
        windowWidth: 1200
      });

      const link = document.createElement('a');
      link.href = canvas.toDataURL('image/png');
      const section = profileData?.section || 'unknown';
      const semester = profileData?.semester || 'unknown';
      link.download = `${section}_${semester}_timetable.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      UnfuglyLog.error('SYS_01', `Error generating timetable image: ${err.message}`);
    } finally {
      if (clone.parentNode) {
        document.body.removeChild(clone);
      }
    }
  };

  const renderEditToolbar = (isMobileView = false) => {
    const buttons = [
      { id: 'hide', label: 'Hide', themeColor: '#546E7A', title: 'Hide Edits' },
      { id: 'show', label: 'Show', themeColor: '#43A047', title: 'Show/Save Edits' },
      { id: 'modify', label: 'Modify', themeColor: 'var(--ac)', title: 'Edit Mode' }
    ];

    return (
      <div 
        id="editMenu" 
        data-tour="tt-edit-toolbar"
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          padding: '4px',
          marginLeft: isMobileView ? '0px' : '20px',
          backgroundColor: 'rgba(255, 255, 255, 0.1)',
          backdropFilter: 'blur(10px)',
          borderRadius: '14px',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          gap: '4px',
          transition: 'all 0.3s ease'
        }}
      >
        {buttons.map(btn => {
          const active = viewState === btn.id;
          const onClick = () => {
            setViewState(btn.id as any);
            setIsEditMode(btn.id === 'modify');
          };

          return (
            <button
              key={btn.id}
              id={`${btn.id}EditsButton`}
              title={btn.title}
              onClick={onClick}
              style={{
                backgroundColor: active ? btn.themeColor : 'transparent',
                color: active ? 'rgba(255, 255, 255, 1)' : 'rgba(255, 255, 255, 0.8)',
                borderWidth: 'medium',
                borderStyle: 'none',
                borderColor: 'currentcolor',
                borderImage: 'none',
                borderRadius: '10px',
                cursor: 'pointer',
                padding: '6px 14px',
                fontFamily: 'Inter, sans-serif',
                fontWeight: 500,
                fontSize: '12px',
                transition: '0.3s cubic-bezier(0.4, 0, 0.2, 1)',
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                minWidth: '65px',
                boxShadow: active ? `color-mix(in srgb, ${btn.themeColor} 40%, transparent) 0px 4px 12px` : 'none',
                transform: active ? 'scale(1.05)' : 'scale(1)'
              }}
            >
              {btn.label}
            </button>
          );
        })}
      </div>
    );
  };

  const renderDesktopTable = () => {
    if (!parsedData || !parsedData.headers || !parsedData.days) return null;

    const today = new Date();
    const currentDayOrderObj = getDayOrderForDate(today, calendarData);
    const activeDayOrder = currentDayOrderObj ? currentDayOrderObj : null; 

    return (
      <table style={{ width: '100%', maxWidth: '1200px', margin: '0 auto', borderCollapse: 'separate', borderSpacing: '2px', backgroundColor: '#000', fontSize: '0.9em' }}>
        <caption className="t1" style={{ display: 'table-caption', marginTop: '5px', backgroundColor: '#2c2c2c', color: '#fff', padding: '5px', fontWeight: 'normal' }}>
          Your Personalized Timetable by Unfugly
        </caption>
        <thead>
          <tr>
            {parsedData.headers.map((headerText: string, index: number) => {
              return (
                <th key={index} style={{
                  padding: '8px 5px',
                  backgroundColor: '#F1948A',
                  color: '#000',
                  fontWeight: 'normal',
                  fontSize: '10px',
                  borderRadius: '3px',
                  width: index === 0 ? '1%' : '8.25%',
                  whiteSpace: index === 0 ? 'nowrap' : 'normal'
                }}>
                  {headerText}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {(parsedData.days || []).map((day: any, dIndex: number) => {
             const rowDayOrderMatch = (day?.dayName || '').trim().match(/^(?:Day[\s\-]*)?(\d+)/i);
             const rowDayOrder = rowDayOrderMatch ? rowDayOrderMatch[1] : null;
             const isCurrentActiveDay = Boolean(activeDayOrder && String(rowDayOrder) === String(activeDayOrder));
             const isDull = Boolean(activeDayOrder && String(rowDayOrder) !== String(activeDayOrder));

             return (
               <tr key={dIndex} style={{
                 opacity: isDull ? 0.65 : 1,
                 filter: isDull ? 'grayscale(30%)' : 'none',
                 transition: 'all 0.3s ease'
               }}>
                 <td style={{
                   padding: '8px 5px',
                   width: '1%',
                   whiteSpace: 'nowrap',
                   backgroundColor: isCurrentActiveDay ? '#10B981' : '#F8C471',
                   color: isCurrentActiveDay ? '#FFFFFF' : '#000',
                   fontWeight: isCurrentActiveDay ? '700' : '600',
                   boxShadow: isCurrentActiveDay ? '0 0 12px rgba(16, 185, 129, 0.5)' : 'none',
                   fontSize: '10px',
                   borderRadius: '3px'
                 }}>
                   {day?.dayName || `Day ${dIndex + 1}`}
                 </td>
                 {(day?.slots || []).map((slot: any, sIndex: number) => {
                    const slotId = `slot-${dIndex * day.slots.length + sIndex + 1}`;
                    const edit = editedSlots[slotId];

                    const slotCode = (slot.slot || slot.active_slot || slot.title || '').replace(/^Slot:\s*/i, '').trim();
                    const rawSlotTitle: string = (slot.title || '').replace(/^Slot:\s*/i, '').trim();

                    // Strip any trailing slot brackets (e.g. "Computer Networks (A)" -> "Computer Networks")
                    let cleanTitle = rawSlotTitle.replace(/\s*\([^)]*\)$/, '').trim();

                    const actualCourseData: Record<string, any> = courseData || {};
                    const slotTokens = String(slotCode).split(/[/+\s,]+/).map((t: string) => t.trim().toUpperCase()).filter(Boolean);
                    const mappedCourse = slotTokens.map((tk: string) => actualCourseData[tk]).find(Boolean)
                        || (slot.courseCode ? actualCourseData[String(slot.courseCode).toUpperCase()] : null)
                        || actualCourseData[cleanTitle.toUpperCase()]
                        || null;

                    const hasExplicitClass = slot.hasClass === true;
                    const hasRoom = Boolean(slot.classroom && slot.classroom.trim() !== '' && slot.classroom !== 'TBA');
                    const isKnownCourse = Boolean(mappedCourse) || (cleanTitle !== '' && !cleanTitle.match(/^(?:P\d+|L\d+|E)(?:\/[A-Z0-9]+)?$/i));
                    let isActiveClass = hasExplicitClass || (hasRoom && isKnownCourse) || Boolean(mappedCourse);

                    let displayTitle = cleanTitle || slotCode;
                    let displayRoom = slot.classroom || (isActiveClass ? 'TBA / Online' : '');
                    let displayBg = '#585b5b';
                    let isGrey = !isActiveClass;
                    let isReplaced = false;

                    if (edit && viewState !== 'hide') {
                        displayTitle = edit.editedTitle;
                        displayRoom = edit.editedClassroom;
                        displayBg = '#F59E0B';
                        isActiveClass = true;
                        isGrey = false;
                        isReplaced = true;
                    } else if (isActiveClass) {
                        if (mappedCourse) {
                            displayTitle = mappedCourse['Course Title'] || mappedCourse.title || displayTitle;
                            const mappedRoom = mappedCourse['Room No.'] || mappedCourse.classroom || mappedCourse.classRoom;
                            if (!displayRoom || displayRoom === 'TBA / Online' || displayRoom.trim() === '') {
                                displayRoom = mappedRoom || displayRoom;
                            }
                        }

                        if (!displayRoom || displayRoom.trim() === '' || displayRoom.toLowerCase() === 'to be alloted' || displayRoom.toLowerCase() === 'tba' || displayRoom.toLowerCase() === 'null') {
                            displayRoom = 'TBA / Online';
                        }

                        // Truncate title: limit 50, if longer 47 + '...'
                        if (displayTitle.length > 50) {
                            displayTitle = displayTitle.substring(0, 47) + '...';
                        }

                        // Cell color directly from the unified batch timetable
                        displayBg = (slot.bgColor && slot.bgColor !== '#585b5b' && slot.bgColor !== 'transparent') 
                            ? slot.bgColor 
                            : (slot.cellColor && slot.cellColor !== 'transparent' ? slot.cellColor : 'rgb(249, 231, 159)');
                    } else {
                        // Empty slot
                        displayTitle = slotCode || rawSlotTitle;
                        displayBg = '#585b5b';
                        isGrey = true;
                    }

                    if (!displayTitle && slotCode === '') {
                        return <td key={sIndex} className="empty-slot-mask empty-slot" style={{ padding: '8px 5px', borderRadius: '3px', backgroundColor: '#585b5b' }}></td>;
                    }

                    // Hover shows clean slot name without brackets (a,b,c,d)
                    const tooltipSlot = (slotCode || cleanTitle).replace(/\s*\([^)]*\)/g, '').trim();
                    const rawFacultyName = mappedCourse ? (mappedCourse['Faculty Name'] || mappedCourse.facultyName || mappedCourse.faculty) : null;
                    const facultyName = rawFacultyName ? formatFacultyName(rawFacultyName) : null;
                    const staffUrl = convertFacultyNameToUrl(rawFacultyName);
                    const tooltipText = `${tooltipSlot}${displayTitle ? ` • ${displayTitle}` : ''}${facultyName ? ` • Faculty: ${facultyName}` : ''}${displayRoom ? ` • ${displayRoom}` : ''}`;

                    return (
                        <td 
                           key={sIndex}
                           id={slotId}
                           title={tooltipText}
                           className={isReplaced ? 'replaced-slot' : ''}
                           onClick={() => {
                               if (isEditMode) {
                                   handleSlotClick(slotId, displayTitle, displayRoom);
                               } else if (isActiveClass) {
                                   setSelectedSlotDetails({
                                       slotCode: tooltipSlot,
                                       courseTitle: displayTitle,
                                       room: displayRoom,
                                       facultyName,
                                       staffUrl,
                                       courseCode: mappedCourse?.['Course Code'] || mappedCourse?.courseCode
                                   });
                               }
                           }}
                           style={{
                              backgroundColor: displayBg,
                              padding: '8px 5px',
                              overflowWrap: 'anywhere',
                              wordBreak: 'normal',
                              whiteSpace: 'normal',
                              borderRadius: '3px',
                              position: 'relative',
                              cursor: isEditMode || isActiveClass ? 'pointer' : 'default',
                              transition: 'all 0.2s ease-in-out',
                              color: isGrey ? 'rgb(170,170,170)' : 'inherit'
                           }}
                        >
                           {isEditMode && edit && viewState !== 'hide' && (
                               <button 
                                 className="removeEditButton"
                                 onClick={(e) => removeEdit(e, slotId)}
                                 style={{ position:'absolute', top:'2px', right:'2px', background:'#E53935', color:'white', border:'none', borderRadius:'50%', width:'18px', height:'18px', fontSize:'12px', cursor:'pointer', display:'flex', justifyContent:'center', alignItems:'center', zIndex:10 }}
                               >
                                 ×
                               </button>
                           )}
                           
                           <span style={{ 
                               display: 'block', 
                               fontWeight: isGrey ? '400' : '600',
                               fontSize: '11px',
                               color: isGrey ? 'rgb(170,170,170)' : '#111827'
                           }}>
                               {displayTitle}
                           </span>
                           
                           {!isGrey && displayRoom && (
                               <span style={{
                                   display: 'block',
                                   fontWeight: '600',
                                   fontSize: '9px',
                                   color: '#374151'
                               }}>
                                   {displayRoom.startsWith('Room:') ? displayRoom : `Room: ${displayRoom}`}
                               </span>
                           )}
                        </td>
                    );
                 })}
               </tr>
             );
          })}
        </tbody>
      </table>
    );
  };

  const renderMobileTable = () => {
     if (!parsedData || !parsedData.days || parsedData.days.length === 0) return null;
     
     const currentDayOrderObj = getDayOrderForDate(new Date(), calendarData);
     const isActiveDay = String(mobileDayIndex + 1) === currentDayOrderObj;

     const handleTouchStart = (e: React.TouchEvent) => setTouchStartXY({ x: e.targetTouches[0].clientX, y: e.targetTouches[0].clientY });
     const handleTouchEnd = (e: React.TouchEvent) => {
       if (!touchStartXY) return;
       const touchEndX = e.changedTouches[0].clientX;
       const touchEndY = e.changedTouches[0].clientY;
       const distX = touchStartXY.x - touchEndX;
       const distY = touchStartXY.y - touchEndY;
       
       if (Math.abs(distX) > Math.abs(distY) && Math.abs(distX) > 50) {
           if (distX > 50) handleDayIndexChange(mobileDayIndex === parsedData.days.length - 1 ? 0 : mobileDayIndex + 1);
           if (distX < -50) handleDayIndexChange(mobileDayIndex === 0 ? parsedData.days.length - 1 : mobileDayIndex - 1);
       }
       setTouchStartXY(null);
     };

     return (
          <div data-tour="tt-mobile-dayorder" className="lg:hidden" onTouchStart={handleTouchStart} onTouchEnd={handleTouchEnd}>
              <div className="flex items-center justify-between bg-[#1e1e1e] border border-[#333] rounded-t-xl p-3 shadow-lg">
                   <button 
                     onClick={() => handleDayIndexChange(mobileDayIndex === 0 ? parsedData.days.length - 1 : mobileDayIndex - 1)}
                     className="p-2 rounded-full bg-[#333] text-white transition-opacity hover:bg-[#444]"
                  >
                     <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                  </button>
                  <div className="text-center flex items-center justify-center gap-3">
                     <div className="text-xl font-black text-white uppercase tracking-widest">
                        Day Order {String(parsedData.days[mobileDayIndex]?.dayName || (mobileDayIndex + 1)).replace(/day\s*/i, '')}
                     </div>
                     <button
                        onClick={downloadTimetable}
                        data-tour="tt-download"
                        className="bg-[#333] hover:bg-[#444] text-white p-1.5 rounded-lg transition-colors flex items-center justify-center cursor-pointer select-none"
                        title="Download Timetable"
                     >
                        <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                            <polyline points="7 10 12 15 17 10"></polyline>
                            <line x1="12" y1="15" x2="12" y2="3"></line>
                        </svg>
                     </button>
                  </div>
                  <button 
                     onClick={() => handleDayIndexChange(mobileDayIndex === parsedData.days.length - 1 ? 0 : mobileDayIndex + 1)}
                     className="p-2 rounded-full bg-[#333] text-white transition-opacity hover:bg-[#444]"
                  >
                     <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                  </button>
              </div>

              <div className={`bg-[#121212] border border-t-0 border-[#333] rounded-b-xl p-4 space-y-3 shadow-lg transition-opacity duration-300 ${!isActiveDay ? 'opacity-50 grayscale-[0.3]' : 'opacity-100'}`}>
                  {parsedData.days[mobileDayIndex]?.slots?.map((slot: any, idx: number) => {
                      if (!hasExtraSlots && idx >= parsedData.days[mobileDayIndex].slots.length - 2) return null;
                      const timeHeader = parsedData.headers[idx + 1] || ''; 
                      
                      const totalSlotsBefore = parsedData.days.slice(0, mobileDayIndex).reduce((acc: number, d: any) => acc + d.slots.length, 0);
                      const slotId = `slot-${totalSlotsBefore + idx + 1}`;

                      const rawSlotText = (slot.slot || slot.active_slot || slot.title || '').replace(/^Slot:\s*/i, '').trim();
                      const rawSlotTitle: string = (slot.title || '').replace(/^Slot:\s*/i, '').trim();

                      // Strip any trailing slot brackets
                      let cleanTitle = rawSlotTitle.replace(/\s*\([^)]*\)$/, '').trim();
                      const cleanSlotText = rawSlotText.split('/')[0].trim().toUpperCase();

                      const actualCourseData: Record<string, any> = courseData || {};
                      const slotTokens = String(rawSlotText).split(/[/+\s,]+/).map((t: string) => t.trim().toUpperCase()).filter(Boolean);
                      const mappedCourse = slotTokens.map((tk: string) => actualCourseData[tk]).find(Boolean)
                          || (slot.courseCode ? actualCourseData[String(slot.courseCode).toUpperCase()] : null)
                          || actualCourseData[cleanTitle.toUpperCase()]
                          || null;

                      const hasExplicitClass = slot.hasClass === true;
                      const hasRoom = Boolean(slot.classroom && slot.classroom.trim() !== '' && slot.classroom !== 'TBA');
                      const isKnownCourse = Boolean(mappedCourse) || (cleanTitle !== '' && !cleanTitle.match(/^(?:P\d+|L\d+|E)(?:\/[A-Z0-9]+)?$/i));
                      const isActiveClass = hasExplicitClass || (hasRoom && isKnownCourse) || Boolean(mappedCourse);

                      let displayTitle = cleanTitle || rawSlotText;
                      let displayRoom = slot.classroom || (isActiveClass ? 'TBA / Online' : '');
                      let displayBg = '#585b5b';
                      let isReplaced = false;

                      const edit = editedSlots[slotId];

                      if (edit && viewState !== 'hide') {
                          displayTitle = edit.editedTitle;
                          displayRoom = edit.editedClassroom;
                          displayBg = '#F59E0B';
                          isReplaced = true;
                      } else if (isActiveClass) {
                          if (mappedCourse) {
                              displayTitle = mappedCourse['Course Title'] || mappedCourse.title || displayTitle;
                              const mappedRoom = mappedCourse['Room No.'] || mappedCourse.classroom || mappedCourse.classRoom;
                              if (!displayRoom || displayRoom === 'TBA / Online' || displayRoom.trim() === '') {
                                  displayRoom = mappedRoom || displayRoom;
                              }
                          }
                          if (!displayRoom || displayRoom.trim() === '' || displayRoom.toLowerCase() === 'to be alloted' || displayRoom.toLowerCase() === 'tba' || displayRoom.toLowerCase() === 'null') {
                              displayRoom = 'TBA / Online';
                          }
                          if (displayTitle.length > 50) {
                              displayTitle = displayTitle.substring(0, 47) + '...';
                          }

                          // Cell color directly from the unified batch timetable
                          displayBg = (slot.bgColor && slot.bgColor !== '#585b5b' && slot.bgColor !== 'transparent') 
                              ? slot.bgColor 
                              : (slot.cellColor && slot.cellColor !== 'transparent' ? slot.cellColor : 'rgb(249, 231, 159)');
                      } else {
                          displayTitle = rawSlotText;
                          displayBg = '#555555';
                      }

                      if (!isActiveClass && !edit) {
                          return (
                              <div 
                                 key={idx} 
                                 className={`bg-[#1c1c1e]/60 border border-[#2e2e2e] rounded-xl p-3 flex flex-col relative overflow-hidden transition-all ${isEditMode ? 'cursor-pointer ring-1 ring-white/20 hover:bg-[#252525]' : ''}`}
                                 style={{ borderLeftColor: '#474b4e', borderLeftWidth: '4px' }}
                                 onClick={() => {
                                     if (isEditMode) {
                                         handleSlotClick(slotId, '', '');
                                     }
                                 }}
                              >
                                 <div className="flex justify-between items-center mb-1">
                                     <div className="font-semibold text-gray-400 text-[0.95em]">
                                         {cleanSlotText || rawSlotText || slotId}
                                     </div>
                                     <div className="text-[11px] font-medium px-2 py-0.5 bg-[#252528] rounded-md text-gray-400 shrink-0">
                                         {timeHeader}
                                     </div>
                                 </div>
                                 <div className="text-xs text-gray-500 font-normal mt-0.5">
                                     Free Slot
                                 </div>
                              </div>
                          );
                      }

                      const rawMobileFacultyName = mappedCourse ? (mappedCourse['Faculty Name'] || mappedCourse.facultyName || mappedCourse.faculty) : null;
                      const mobileFacultyName = rawMobileFacultyName ? formatFacultyName(rawMobileFacultyName) : null;
                      const mobileStaffUrl = convertFacultyNameToUrl(rawMobileFacultyName);

                      return (
                          <div 
                             key={idx} 
                             className={`bg-[#1e1e1e] border border-[#333] rounded-lg p-3 flex flex-col relative overflow-hidden ${isEditMode ? 'cursor-pointer ring-1 ring-brand hover:bg-[#2a2a2a]' : ''}`}
                             style={{ borderLeftColor: displayBg, borderLeftWidth: '4px' }}
                             onClick={() => {
                                 if (isEditMode) {
                                     handleSlotClick(slotId, displayTitle, displayRoom);
                                 }
                             }}
                          >
                             {isEditMode && edit && viewState !== 'hide' && (
                                 <button 
                                     onClick={(e) => removeEdit(e, slotId)}
                                     className="absolute top-2 right-2 bg-red-500 text-white rounded-full w-5 h-5 flex items-center justify-center text-xs hover:bg-red-600 transition"
                                 >
                                     ×
                                 </button>
                             )}
                             <div className="flex justify-between items-start mb-1">
                                 <div className="font-bold text-white text-[0.95em] pr-6">{displayTitle}</div>
                                 <div className="text-xs font-medium px-2 py-1 bg-[#333] rounded text-gray-300 shrink-0">{timeHeader}</div>
                             </div>
                             
                             <div className="flex flex-wrap items-center gap-2 mt-auto pt-2">
                                 <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ backgroundColor: `${displayBg}22`, color: displayBg }}>
                                     {cleanSlotText || rawSlotText || slotId}
                                 </span>
                                 {displayRoom && (
                                     <span className="text-xs text-gray-400 flex items-center gap-1">
                                         <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
                                         {String(displayRoom).replace('Room:', '').trim()}
                                     </span>
                                 )}
                                 {mobileFacultyName && mobileStaffUrl ? (
                                     <a 
                                         href={mobileStaffUrl}
                                         target="_blank"
                                         rel="noopener noreferrer"
                                         className="text-xs text-brand-light hover:text-brand-light/75 hover:underline flex items-center gap-1 ml-auto"
                                         title={`Look up ${mobileFacultyName} on SRM Staff Finder`}
                                         onClick={(e) => e.stopPropagation()}
                                     >
                                         <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                                         <span className="truncate max-w-[130px]">{mobileFacultyName}</span>
                                         <svg xmlns="http://www.w3.org/2000/svg" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                                     </a>
                                 ) : mobileFacultyName ? (
                                     <span className="text-xs text-gray-400 flex items-center gap-1 ml-auto">
                                         <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                                         <span className="truncate max-w-[130px]">{mobileFacultyName}</span>
                                     </span>
                                 ) : null}
                             </div>
                          </div>
                      );
                  })}
              </div>
          </div>
     );
  };

  return (
    <div className="space-y-4">
      {/* Desktop Header */}
      <div className="hidden lg:flex items-center mb-4 relative">
        <h2 className="text-xl font-bold text-white mr-4">Timetable</h2>
        {renderEditToolbar(false)}
        
        <button
           onClick={downloadTimetable}
           data-tour="tt-download"
           className="bg-[#1e1e1e] border border-[#333] hover:bg-[#2a2a2a] text-white p-2 rounded-full shadow-lg transition-colors ml-auto flex items-center justify-center w-9 h-9"
           title="Download Timetable"
        >
           <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
               <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
               <polyline points="7 10 12 15 17 10"></polyline>
               <line x1="12" y1="15" x2="12" y2="3"></line>
           </svg>
        </button>
      </div>

      {/* Mobile Portal — header div is hidden on desktop via lg:hidden CSS */}
      {portalNode
        ? createPortal(
            <div className="flex items-center gap-2 pb-2 overflow-x-auto w-full hide-scrollbar">
                {renderEditToolbar(true)}
            </div>, 
            portalNode!
          ) 
        : null}
      
      {viewState === 'modify' && (
         <div className="p-3 bg-yellow-500/10 border border-yellow-500/20 rounded-lg text-sm text-yellow-400 mb-4 animate-pulse">
            Click on any active slot below to override the class name and room. Set the name to blank to revert your changes.
         </div>
      )}

      <div 
        ref={containerRef}
        className="timetable-container overflow-x-auto rounded-xl bg-[#1e1e1e] border border-[#333] shadow-[0_4px_20px_rgba(0,0,0,0.5)] transition-all duration-300 hidden lg:block"
      >
         {renderDesktopTable()}
      </div>

      {renderMobileTable()}

      {selectedSlotDetails && (
        <div 
           className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
           onClick={() => setSelectedSlotDetails(null)}
        >
           <div 
              className="bg-[#1a1d24] border border-white/10 rounded-2xl p-5 max-w-sm w-full shadow-2xl space-y-4 animate-in zoom-in-95 duration-150"
              onClick={(e) => e.stopPropagation()}
           >
              <div className="flex justify-between items-start gap-3">
                 <div>
                    <span className="px-2.5 py-1 text-xs font-bold rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                       Slot {selectedSlotDetails.slotCode}
                    </span>
                    <h3 className="text-base font-bold text-white mt-2 leading-snug">
                       {selectedSlotDetails.courseTitle}
                    </h3>
                    {selectedSlotDetails.courseCode && (
                       <p className="text-xs text-gray-400 font-mono mt-0.5">
                          {selectedSlotDetails.courseCode}
                       </p>
                    )}
                 </div>
                 <button 
                    onClick={() => setSelectedSlotDetails(null)}
                    className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition"
                 >
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                 </button>
              </div>

              <div className="space-y-2 pt-2 border-t border-white/5 text-sm">
                 {selectedSlotDetails.room && (
                    <div className="flex justify-between py-1 border-b border-white/5 text-gray-300">
                       <span className="text-gray-400 text-xs">Classroom</span>
                       <span className="font-semibold text-white text-xs">{selectedSlotDetails.room}</span>
                    </div>
                 )}
                 {selectedSlotDetails.facultyName && (
                    <div className="flex flex-col gap-1.5 py-1 text-gray-300">
                       <div className="flex justify-between items-center">
                          <span className="text-gray-400 text-xs">Faculty</span>
                          <span className="font-semibold text-white text-xs">{selectedSlotDetails.facultyName}</span>
                       </div>
                       {selectedSlotDetails.staffUrl && (
                          <a 
                             href={selectedSlotDetails.staffUrl}
                             target="_blank"
                             rel="noopener noreferrer"
                             className="mt-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-blue-600/15 hover:bg-blue-600/25 border border-blue-500/30 text-blue-400 text-xs font-semibold transition"
                          >
                             <svg xmlns="http://www.w3.org/2000/svg" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
                             <span>Look up on SRM Staff Finder</span>
                             <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-70"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                          </a>
                       )}
                    </div>
                 )}
              </div>
           </div>
        </div>
      )}

      {editModal && (
        <div
          className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
          onClick={() => setEditModal(null)}
        >
          <div
            ref={editDialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Edit slot"
            className="bg-[#1a1d24] border border-white/10 rounded-t-2xl sm:rounded-2xl p-5 w-full sm:max-w-sm shadow-2xl space-y-4 animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-150 outline-none"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start gap-3">
              <div>
                <h3 className="text-base font-bold text-white">Edit slot</h3>
                <p className="text-xs text-gray-400 mt-0.5">Override the class name and room for this period.</p>
              </div>
              <button
                onClick={() => setEditModal(null)}
                className="text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition shrink-0"
                aria-label="Close"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-[11px] font-bold uppercase text-gray-400 mb-1.5 tracking-wider">Class name</label>
                <input
                  autoFocus
                  type="text"
                  value={editModal.title}
                  maxLength={60}
                  onChange={(e) => setEditModal((m) => (m ? { ...m, title: e.target.value } : m))}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveSlotEdit(); if (e.key === 'Escape') setEditModal(null); }}
                  placeholder="e.g. Extra Lab"
                  className="w-full bg-[#111318] border border-[#2e2e2e] focus:border-brand rounded-lg px-3 py-2.5 text-sm text-white outline-none transition-colors"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold uppercase text-gray-400 mb-1.5 tracking-wider">Room <span className="text-gray-500 normal-case font-normal">(optional)</span></label>
                <input
                  type="text"
                  value={editModal.room}
                  maxLength={40}
                  onChange={(e) => setEditModal((m) => (m ? { ...m, room: e.target.value } : m))}
                  onKeyDown={(e) => { if (e.key === 'Enter') saveSlotEdit(); if (e.key === 'Escape') setEditModal(null); }}
                  placeholder="e.g. LH819"
                  className="w-full bg-[#111318] border border-[#2e2e2e] focus:border-brand rounded-lg px-3 py-2.5 text-sm text-white outline-none transition-colors"
                />
              </div>
              <p className="text-[11px] text-gray-500">Leave the name blank and save to revert this slot to its original value.</p>
            </div>

            <div className="flex flex-col-reverse sm:flex-row gap-2 pt-1">
              {editedSlots[editModal.slotId] && (
                <button
                  onClick={() => { clearEdit(editModal.slotId); setEditModal(null); }}
                  className="w-full sm:w-auto px-3 py-2.5 rounded-lg text-sm font-semibold text-[#ff6b6b] bg-[#ff6b6b]/10 hover:bg-[#ff6b6b]/20 border border-[#ff6b6b]/20 transition-colors"
                >
                  Remove
                </button>
              )}
              <button
                onClick={() => setEditModal(null)}
                className="flex-1 px-3 py-2.5 rounded-lg text-sm font-semibold text-gray-300 bg-white/5 hover:bg-white/10 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={saveSlotEdit}
                className="flex-1 px-3 py-2.5 rounded-lg text-sm font-bold text-white bg-brand hover:bg-brand-dark transition-colors"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
