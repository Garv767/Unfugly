const fs = require('fs');

const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl', 'utf8').split('\n');

let out = '';
for (const line of lines) {
    if (line.includes('rounded-t-xl p-3 shadow-lg')) {
        const matchStep = line.match(/"step_index":(\d+)/);
        if (matchStep) {
            out += `=== STEP ${matchStep[1]} ===\n`;
            // extract the whole content block that contains this text
            let regex = /\\"ReplacementContent\\":\\"(.*?)\\"/g;
            let m;
            while ((m = regex.exec(line)) !== null) {
                if (m[1].includes('rounded-t-xl')) {
                    out += m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\') + '\n\n';
                }
            }
            regex = /"ReplacementContent":"(.*?)"/g;
            while ((m = regex.exec(line)) !== null) {
                if (m[1].includes('rounded-t-xl')) {
                    out += m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\') + '\n\n';
                }
            }
            regex = /"CodeContent":"(.*?)"/g;
            while ((m = regex.exec(line)) !== null) {
                if (m[1].includes('rounded-t-xl')) {
                    out += m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\') + '\n\n';
                }
            }
        }
    }
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\find_cards.txt', out);
console.log('Saved find_cards.txt');
