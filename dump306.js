const fs = require('fs');
const logPath = 'C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl';
const lines = fs.readFileSync(logPath, 'utf8').split('\n');

for(let l of lines) {
    if(l.includes('"step_index":306')) {
        fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step306_raw.txt', l);
        console.log('Saved step306_raw.txt');
    }
}
