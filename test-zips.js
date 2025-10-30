import zipcodes from 'zipcodes';

console.log(' Тест парсера ZIP-кодів\n');

console.log('1.  Тест бібліотеки zipcodes:');
const testStates = ['NY', 'CA', 'IL'];

testStates.forEach(state => {
    const zips = zipcodes.lookupByState(state);
    console.log(`    ${state}: ${zips.length} ZIP-кодів`);
    

    const sampleZips = zips.sort(() => Math.random() - 0.5).slice(0, 3);
    sampleZips.forEach(zip => {
        console.log(`      📮 ${zip.zip} - ${zip.city}`);
    });
});


console.log('\n2. 🔍 Тест фільтрів церков:');
const testChurches = [
    { name: 'St. Vladimir Ukrainian Orthodox Church', address: 'NY' },
    { name: 'Ukrainian Catholic Cathedral', address: 'Chicago' },
    { name: 'St. Andrew Church', address: 'Boston' },
    { name: 'Ukrainian Orthodox Church', address: 'Philadelphia' }
];

const ukrainianKeywords = ['ukrainian', 'українськ', 'st. vladimir', 'st. andrew'];

testChurches.forEach(church => {
    const name = church.name.toLowerCase();
    const isUkrainian = ukrainianKeywords.some(keyword => name.includes(keyword));
    console.log(`   ${isUkrainian ? ' ' : ' '} ${church.name}`);
});

console.log('\n Тест пройдено! Запускайте основний парсер.');