const fs = require('fs');

const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl', 'utf8').split('\n');

let out = '';
let captureMode = false;

for (const line of lines) {
    if (line.includes('TimetableView.tsx')) {
        const match = line.match(/"step_index":(\d+)/);
        if (match) {
            const step = parseInt(match[1]);
            // I know the mobile changes happened around step 306, or between 250 and 500
            if (step >= 250 && step <= 500) {
                out += `\n\n=== STEP ${step} ===\n`;
                // Extract ReplacementChunks or CodeContent
                const regex = /\\"ReplacementContent\\":\\"(.*?)(?=\\",\\"StartLine\\":|\\"\\})|\\"CodeContent\\":\\"(.*?)(?=\\",\\"Description\\":|\\"\\})/g;
                let m;
                let found = false;
                while ((m = regex.exec(line)) !== null) {
                    found = true;
                    let content = m[1] || m[2];
                    if (content) {
                        content = content.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
                        out += content + '\n\n-----------------\n\n';
                    }
                }
                
                // fallback if stringified
                if (!found) {
                    const regex2 = /"ReplacementContent":"(.*?)(?=","StartLine":|"\}|","EndLine":)|"CodeContent":"(.*?)(?=","Description":|"\})/g;
                    while ((m = regex2.exec(line)) !== null) {
                        let content = m[1] || m[2];
                        if (content) {
                            content = content.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
                            out += content + '\n\n-----------------\n\n';
                        }
                    }
                }
            }
        }
    }
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\timetable_all_chunks.md', out);
console.log('Saved to timetable_all_chunks.md');
