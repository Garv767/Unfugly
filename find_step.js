const fs = require('fs');
const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl','utf8').split('\n');

for(let l of lines) {
    if(l.includes('TimetableView.tsx') && (l.includes('isMobile') || l.includes('Vertical Mobile Timetable'))) {
        const match = l.match(/"step_index":(\d+)/);
        if (match) {
            console.log('FOUND AT STEP:', match[1]);
        }
    }
}
