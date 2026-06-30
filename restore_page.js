const fs = require('fs');

const file = 'C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\e320c909-39e3-47e7-aa02-6ef6e79077d6\\.system_generated\\logs\\transcript.jsonl';
const lines = fs.readFileSync(file, 'utf8').split('\n');

for (const line of lines) {
    if (line.includes('"step_index":918') && line.includes('function AttendanceCard')) {
        const obj = JSON.parse(line);
        let content = obj.content;
        // The content string contains:
        // "Created At: ... \nCompleted At: ... \nFile Path: ... \nTotal Lines: 449\nTotal Bytes: ...\nShowing lines 1 to 449\nThe following code has been modified... \n1: 'use client';\r\n2: ..."
        
        // We just need to extract everything after "leading space.\n"
        const splitIdx = content.indexOf('leading space.\n');
        if (splitIdx !== -1) {
            let code = content.substring(splitIdx + 'leading space.\n'.length);
            // remove the footer "The above content shows the entire..."
            const footerIdx = code.indexOf('\nThe above content shows');
            if (footerIdx !== -1) {
                code = code.substring(0, footerIdx);
            }
            
            // Now strip out the line numbers like "1: "
            const cleanedCode = code.split('\n').map(l => {
                const match = l.match(/^\d+:\s(.*)/);
                if (match) return match[1];
                return l;
            }).join('\n');
            
            fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\webapp\\src\\app\\dashboard\\page.tsx', cleanedCode);
            console.log('Successfully restored page.tsx from conversation e320c909-39e3-47e7-aa02-6ef6e79077d6');
            return;
        }
    }
}
console.log('Could not find step 918 or parse it.');
