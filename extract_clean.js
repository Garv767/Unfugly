const fs = require('fs');

const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl', 'utf8').split('\n');

let out = '';

for (const line of lines) {
    if (!line.trim()) continue;
    if (!line.includes('TimetableView.tsx') && !line.includes('page.tsx')) continue;

    // Remove raw control characters before parsing
    const cleanLine = line.replace(/[\x00-\x1F\x7F-\x9F]/g, '');
    
    let step;
    try {
        step = JSON.parse(cleanLine);
    } catch (e) {
        continue;
    }

    if (!step.tool_calls) continue;

    for (const tool of step.tool_calls) {
        const args = tool.args;
        if (!args) continue;
        const target = args.TargetFile;
        if (target && (target.includes('TimetableView.tsx') || target.includes('page.tsx'))) {
            out += `\n\n# STEP ${step.step_index} | TOOL: ${tool.name} | FILE: ${target}\n`;
            if (tool.name === 'write_to_file') {
                out += '```tsx\n' + args.CodeContent + '\n```\n';
            } else if (tool.name === 'replace_file_content') {
                out += '```tsx\n// TARGET\n' + args.TargetContent + '\n// REPLACEMENT\n' + args.ReplacementContent + '\n```\n';
            } else if (tool.name === 'multi_replace_file_content') {
                let chunks = args.ReplacementChunks;
                if (typeof chunks === 'string') {
                    try { chunks = JSON.parse(chunks); } catch(e) {}
                }
                if (Array.isArray(chunks)) {
                    for (const c of chunks) {
                        out += '```tsx\n// TARGET\n' + c.TargetContent + '\n// REPLACEMENT\n' + c.ReplacementContent + '\n```\n';
                    }
                }
            }
        }
    }
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\clean_ui_history.md', out);
console.log('Saved to clean_ui_history.md');
