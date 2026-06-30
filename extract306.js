const fs = require('fs');
let text = fs.readFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step306_raw.txt', 'utf8');

const searchPrefix = '"ReplacementContent":"';
let out = '';
let searchIdx = 0;
while (true) {
    const start = text.indexOf(searchPrefix, searchIdx);
    if (start === -1) break;
    const end = text.indexOf('","StartLine"', start);
    if (end !== -1) {
        let chunk = text.substring(start + searchPrefix.length, end);
        chunk = chunk.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
        out += chunk + '\n\n=====\n\n';
        searchIdx = end;
    } else {
        break;
    }
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\TimetableView_306_extracted.txt', out);
console.log('Saved to TimetableView_306_extracted.txt');
