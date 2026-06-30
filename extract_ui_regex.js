const fs = require('fs');

const logPath = 'C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl';
const data = fs.readFileSync(logPath, 'utf-8');
const lines = data.split('\n');

let out = '';
for (const line of lines) {
    if (!line.trim()) continue;
    if (line.includes('page.tsx') || line.includes('TimetableView.tsx')) {
        const matchStep = line.match(/"step_index":(\d+)/);
        if (!matchStep) continue;
        const step = matchStep[1];

        // extract everything after CodeContent, ReplacementContent
        const edits = [...line.matchAll(/"(?:ReplacementContent|CodeContent)":"(.*?)"(?:,|})/g)];
        if (edits.length > 0) {
            let filename = 'unknown';
            if (line.includes('page.tsx')) filename = 'page.tsx';
            if (line.includes('TimetableView.tsx')) filename = 'TimetableView.tsx';

            out += `\n\n=== STEP ${step} | FILE: ${filename} ===\n`;
            for (const edit of edits) {
                // simple unescape for preview
                let code = edit[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
                out += code + '\n---\n';
            }
        }
    }
}
fs.writeFileSync('ui_history_dump.txt', out);
console.log('Done');
