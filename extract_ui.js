const fs = require('fs');
const path = require('path');

const logPath = 'C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl';
const lines = fs.readFileSync(logPath, 'utf-8').split('\n');

for (const line of lines) {
    if (!line.trim()) continue;
    try {
        const entry = JSON.parse(line);
        if (entry.tool_calls) {
            for (const tool of entry.tool_calls) {
                if (tool.name === 'write_to_file' || tool.name === 'replace_file_content' || tool.name === 'multi_replace_file_content') {
                    const args = tool.args;
                    let targetFile = args.TargetFile || args.TargetFile;
                    if (targetFile) {
                        targetFile = targetFile.replace(/"/g, ''); // strip literal quotes
                        if (targetFile.includes('page.tsx') || targetFile.includes('layout.tsx') || targetFile.includes('TimetableView.tsx')) {
                            const filename = path.basename(targetFile);
                            console.log(`Found edit for ${filename} at step ${entry.step_index}`);
                            
                            let code = '';
                            if (tool.name === 'write_to_file') {
                                code = args.CodeContent;
                            } else if (tool.name === 'replace_file_content') {
                                code = `/* TARGET:\n${args.TargetContent}\n---\nREPLACEMENT:\n${args.ReplacementContent}\n*/`;
                            } else if (tool.name === 'multi_replace_file_content') {
                                let chunks = args.ReplacementChunks;
                                if (typeof chunks === 'string') chunks = JSON.parse(chunks);
                                code = chunks.map((c, i) => `/* TARGET ${i}:\n${c.TargetContent}\n---\nREPLACEMENT ${i}:\n${c.ReplacementContent}\n*/`).join('\n\n');
                            }
                            
                            fs.writeFileSync(`extracted_ui_${filename}_${entry.step_index}.txt`, code);
                        }
                    }
                }
            }
        }
    } catch(e) {
        console.error('Error at step ' + (JSON.parse(line).step_index || '?') + ':', e);
    }
}
console.log('Done');
