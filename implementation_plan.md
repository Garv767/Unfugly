# Student Portal (SP) Migration Implementation Plan

This plan details the changes required to adapt the Unfugly extension and webapp to the new SRM Student Portal (`sp.srmist.edu.in`), while maintaining compatibility for older students on Academia.

Based on feedback, the work is split into an immediate phase (Extension) and a future phase (Backend & Webapp).

## Phase 1: Immediate Extension Updates (Current Goal)

We will implement this first so a new release of the extension can be published. This work will be done on the `development` branch.

### 1. `sp_content.js` (New File)
- Create a new content script that runs on `https://sp.srmist.edu.in/*`.
- Parse the student portal attendance table to read "Max. hours" and "Att. hours".
- Calculate the inline attendance margin (e.g., "Can still skip X" or "Need Y more to reach 75%").
- Inject these margin calculations directly into the table cells on the page, matching the aesthetic of the portal.

### 2. `manifest.json` (Modify)
- Add host permission for `https://sp.srmist.edu.in/*`.
- Add `sp_content.js` to the `content_scripts` section to execute on the new portal.

---

## Phase 2: Future Backend & Webapp Updates (Deferred)

This phase will be tackled later. The following technical details have been resolved and documented for when this phase begins:

### Auth & Batch Identification Strategy
- **Authentication**: `sp.srmist.edu.in` has completely different authentication from Academia and can have a different password. The backend login flow will need to be updated to capture or handle SP credentials.
- **Batch Identification**: We will use the Zoho lookup endpoint. If the student's email exists on Academia, they are an "older" student (data split across Academia & SP). If not, they are a new "2030 batch" student (all data on SP).

### Scraper Logic Updates
- **Older Students**:
  - Scrape profile and course allotment (timetable) from Academia.
  - Scrape attendance and marks from `sp.srmist.edu.in`.
- **2030 Batch (New Students)**:
  - Scrape everything (course allotment, attendance, marks) from `sp.srmist.edu.in`.

### Documentation 
- Added the reference cURL command for fetching attendance data from the Student Portal to the backend docs (see below). Marks are on a different page and will be documented similarly when implemented.

```bash
# SP Attendance Endpoint Reference
curl --url 'https://sp.srmist.edu.in/srmiststudentportal/students/report/studentAttendanceDetails.jsp' \
  -H 'Accept: text/html, */*; q=0.01' \
  -H 'Accept-Language: en-GB,en;q=0.9,en-US;q=0.8' \
  -H 'Connection: keep-alive' \
  -H 'Content-Type: application/x-www-form-urlencoded; charset=UTF-8' \
  -b 'JSESSIONID=A15F5FC522E9FE4BBC0AA62A40701CBA.worker2' \
  -H 'Origin: https://sp.srmist.edu.in' \
  -H 'Referer: https://sp.srmist.edu.in/srmiststudentportal/students/template/HRDSystem.jsp' \
  -H 'X-Requested-With: XMLHttpRequest' \
  --data-raw 'iden=9&filter=&hdnFormDetails=1&csrfPreventionSalt='
```

## User Review Required

Please review the updated plan. If the Phase 1 extension changes look good, let me know, and I will proceed with writing `sp_content.js` and updating the `manifest.json`.
