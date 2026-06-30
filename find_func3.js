const fs = require('fs');
const path = require('path');

const dir = 'c:/Users/DELL/Cooking/Unfugly/extension';
const files = fs.readdirSync(dir);
files.forEach(file => {
    if (file.endsWith('.js')) {
        const code = fs.readFileSync(path.join(dir, file), 'utf8');
        const lines = code.split('\n');
        lines.forEach((l, i) => {
            if (l.toLowerCase().includes('color')) {
                // If the line defines a function or has an arrow function
                if (l.includes('function') || l.includes('=>')) {
                    console.log(`[${file}:${i+1}] ${l.trim()}`);
                }
            }
        });
    }
});
