const fs = require('fs');

const lines = fs.readFileSync('C:\\Users\\DELL\\.gemini\\antigravity-ide\\brain\\cfd6a155-78db-4b30-a506-a6a23d0cf185\\.system_generated\\logs\\transcript.jsonl', 'utf8').split('\n');

for (const line of lines) {
    if (line.includes('parsedData.days[mobileDayIndex]')) {
        const matchStep = line.match(/"step_index":(\d+)/);
        if (matchStep) {
            console.log('FOUND IN STEP: ' + matchStep[1]);
            
            // just print the whole string
            let regex = /"ReplacementContent":"(.*?)(?=","StartLine"|"CodeContent":)/g;
            let m;
            while ((m = regex.exec(line)) !== null) {
                if (m[1].includes('parsedData.days[mobileDayIndex]')) {
                    console.log(m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').substring(0, 500) + '...');
                }
            }
            // stringified
            regex = /\\"ReplacementContent\\":\\"(.*?)(?=\\",\\"StartLine\\")/g;
            while ((m = regex.exec(line)) !== null) {
                if (m[1].includes('parsedData.days[mobileDayIndex]')) {
                    console.log(m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\').substring(0, 500) + '...');
                }
            }
            // write_to_file
            regex = /"CodeContent":"(.*?)(?=","Description")/g;
            while ((m = regex.exec(line)) !== null) {
                if (m[1].includes('parsedData.days[mobileDayIndex]')) {
                    console.log('WRITE TO FILE!');
                    // output the whole file just to be sure!
                    fs.writeFileSync('C:\\Users\\DELL\\Cooking\\Unfugly\\found_write_to_file.txt', m[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\'));
                }
            }
        }
    }
}
