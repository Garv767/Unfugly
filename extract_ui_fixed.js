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

        // We only care about steps before the big crash (around 800) where I wrote the code.
        // Actually we care about ALL of them so we can see the progression.

        let codeContent = '';
        if (line.includes('"CodeContent":"')) {
            const start = line.indexOf('"CodeContent":"') + 15;
            let end = line.indexOf('","Description"');
            if (end === -1) end = line.indexOf('","IsArtifact"');
            if (end !== -1) {
                codeContent = line.substring(start, end);
            }
        }

        let replacements = '';
        if (line.includes('"ReplacementContent":"')) {
            // there could be multiple chunks
            let searchIdx = 0;
            while (true) {
                const start = line.indexOf('"ReplacementContent":"', searchIdx);
                if (start === -1) break;
                const end = line.indexOf('","StartLine"', start);
                if (end !== -1) {
                    replacements += line.substring(start + 22, end) + '\n---\n';
                    searchIdx = end;
                } else {
                    break;
                }
            }
        }

        let targetContent = '';
        if (line.includes('"TargetContent":"')) {
            let searchIdx = 0;
            while (true) {
                const start = line.indexOf('"TargetContent":"', searchIdx);
                if (start === -1) break;
                const end = line.indexOf('","TargetFile"', start) !== -1 ? line.indexOf('","TargetFile"', start) : line.indexOf('"}', start);
                // Actually TargetContent is followed by ReplacementContent or something.
                const end2 = line.indexOf('"', start + 17);
                searchIdx = start + 17;
            }
        }

        if (codeContent || replacements) {
            let filename = line.includes('page.tsx') ? 'page.tsx' : 'TimetableView.tsx';
            out += `\n\n=== STEP ${step} | FILE: ${filename} ===\n`;
            if (codeContent) {
                out += codeContent.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\') + '\n';
            }
            if (replacements) {
                out += replacements.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\') + '\n';
            }
        }
    }
}
fs.writeFileSync('ui_history_fixed.txt', out);
console.log('Done');
