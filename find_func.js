const fs = require('fs');
const code = fs.readFileSync('c:/Users/DELL/Cooking/Unfugly/extension/content.js', 'utf8');
const lines = code.split('\n');
lines.forEach((l, i) => {
    if (l.toLowerCase().includes('color') || l.toLowerCase().includes('marks') || l.toLowerCase().includes('function')) {
        // do nothing
    }
});
const matches = lines.filter(l => l.toLowerCase().includes('function') && l.toLowerCase().includes('color'));
console.log(matches);
