const fs = require('fs');
const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl','utf8').split('\n');

for(let l of lines) {
    if(l.includes('"step_index":502')) {
        const start = l.indexOf('"tool_calls":');
        const end = l.indexOf('}],"content":');
        if (start !== -1 && end !== -1) {
            fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step502_raw.txt', l.substring(start, end + 2));
            console.log('Saved to step502_raw.txt');
        } else {
            console.log('Could not find tool_calls bounds');
        }
    }
}
