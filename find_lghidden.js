const fs = require('fs');

const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl', 'utf8').split('\n');

let out = '';
for (const line of lines) {
    if (line.includes('TimetableView') && line.includes('lg:hidden')) {
        out += line + '\n\n=======================\n\n';
    }
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\lg_hidden_lines.txt', out);
console.log('Saved to lg_hidden_lines.txt');
