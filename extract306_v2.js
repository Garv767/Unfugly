const fs = require('fs');

const line = fs.readFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step306_raw.txt', 'utf8');

// Match all ReplacementContent strings.
const regex = /"ReplacementContent":"((?:[^"\\]|\\.)*)"/g;

let out = '';
let match;
while ((match = regex.exec(line)) !== null) {
    let unescaped = match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
    out += unescaped + '\n\n=======================\n\n';
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step306_extracted.txt', out);
console.log('Saved to step306_extracted.txt');
