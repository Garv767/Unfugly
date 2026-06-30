const fs = require('fs');
const logPath = 'C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl';
const lines = fs.readFileSync(logPath, 'utf8').split('\n');

let out = '';
for(let l of lines) {
    if(l.includes('TimetableView.tsx') && l.includes('mobileDayIndex')) {
        const matchStep = l.match(/"step_index":(\d+)/);
        if (matchStep) {
            out += `\n\n=== STEP ${matchStep[1]} ===\n`;
            let searchIdx = 0;
            while (true) {
                const start = l.indexOf('\\"ReplacementContent\\":\\"', searchIdx);
                if (start === -1) break;
                const end = l.indexOf('\\",\\"StartLine\\":', start);
                if (end !== -1) {
                    let chunk = l.substring(start + 25, end);
                    chunk = chunk.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
                    out += chunk + '\n\n=======================\n\n';
                    searchIdx = end;
                } else {
                    break;
                }
            }
            if (l.includes('"CodeContent":"')) {
                const start = l.indexOf('"CodeContent":"');
                const end = l.indexOf('","Description"');
                if (end !== -1) {
                    let chunk = l.substring(start + 15, end);
                    chunk = chunk.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
                    out += chunk + '\n\n=======================\n\n';
                }
            }
        }
    }
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\mobile_timetable.txt', out);
console.log('Saved mobile_timetable.txt');
