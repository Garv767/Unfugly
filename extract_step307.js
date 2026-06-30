const fs = require('fs');

const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl', 'utf8').split('\n');

for (const line of lines) {
    if (line.includes('"step_index":307') && line.includes('multi_replace_file_content')) {
        let out = '';
        const searchPrefix = '\\"ReplacementContent\\":\\"';
        let searchIdx = 0;
        while (true) {
            const start = line.indexOf(searchPrefix, searchIdx);
            if (start === -1) break;
            const end = line.indexOf('\\",\\"StartLine\\":', start);
            if (end !== -1) {
                let chunk = line.substring(start + searchPrefix.length, end);
                chunk = chunk.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
                out += chunk + '\n\n=======================\n\n';
                searchIdx = end;
            } else {
                break;
            }
        }
        fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step307_chunks.txt', out);
        console.log('Saved step307_chunks.txt');
    }
}
