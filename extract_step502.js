const fs = require('fs');
const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl','utf8').split('\n');

for(let l of lines) {
    if(l.includes('"step_index":502')) {
        const match = l.match(/"CodeContent":"(.*?)","Description"/);
        if (match) {
            const code = match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
            fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\recovered_TimetableView.tsx', code);
            console.log('Saved to recovered_TimetableView.tsx');
        } else {
            console.log('Could not match CodeContent in step 502');
        }
    }
}
