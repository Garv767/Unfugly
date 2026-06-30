const fs = require('fs');
let text = fs.readFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step306_raw.txt', 'utf8');

let out = '';
let searchIdx = 0;
while (true) {
    const start = text.indexOf('\\"ReplacementContent\\":\\"', searchIdx);
    if (start === -1) break;
    const end = text.indexOf('\\",\\"StartLine\\":', start);
    if (end !== -1) {
        let chunk = text.substring(start + 25, end);
        chunk = chunk.replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').replace(/\\t/g, '\t');
        out += chunk + '\n\n=======================\n\n';
        searchIdx = end;
    } else {
        break;
    }
}

fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\step306_extracted_v2.txt', out);
console.log('Saved to step306_extracted_v2.txt');
