import axios from 'axios';
import zipcodes from 'zipcodes';
import fs from 'fs';
import { config } from 'dotenv';

config();

const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;

class ZipChurchParser {
    constructor() {
        this.results = [];
        this.requestCount = 0;
        this.processedZips = new Set();
        
      
        this.config = {
          
            states: ['NY', 'PA', 'NJ', 'IL', 'MI', 'OH', 'MA', 'CT', 'WA', 'CA'],
         
            zipsPerState: 10,
            
       
            delayBetweenZips: 1500,
            delayBetweenRequests: 800,
            
          
            maxRequests: 200,
            maxResults: 1000,
            
         
            churchFilters: {
                ukrainianKeywords: [
                    'ukrainian', 'українськ', 'ucra', 'ukraine',
                    'st. vladimir', 'st. andrew', 'st. nicholas',
                    'holy trinity', 'protection of the mother of god'
                ],
                churchKeywords: [
                    'church', 'cathedral', 'parish', 'chapel', 
                    'церква', 'храм', 'парафія'
                ]
            }
        };
    }

    async startParsing() {
        console.log(' Запуск парсингу церков по ZIP-кодам...\n');
        console.log(` API Key: ${GOOGLE_API_KEY ? ' ' : ' '}`);
        console.log(` Штатів: ${this.config.states.length}`);
        console.log(`ZIP-кодів на штат: ${this.config.zipsPerState}\n`);
        
        if (!GOOGLE_API_KEY) {
            console.log(' Додайте GOOGLE_API_KEY в .env файл');
            return;
        }

        const startTime = Date.now();
        
        try {
           
            for (const state of this.config.states) {
                if (this.requestCount >= this.config.maxRequests) {
                    console.log('⚡ Досягнуто ліміт запитів');
                    break;
                }
                
                await this.processState(state);
            }
            
          
            await this.saveResults();
            
           
            this.generateReport(startTime);
            
        } catch (error) {
            console.error(' Критична помилка:', error);
        }
    }

    async processState(stateCode) {
        console.log(`\n Штат: ${stateCode}`);
        
       
        const allZips = zipcodes.lookupByState(stateCode);
        console.log(`   📮 Доступно ZIP-кодів: ${allZips.length}`);
        
        if (allZips.length === 0) {
            console.log('   Немає ZIP-кодів для цього штату');
            return;
        }
        
        
        const selectedZips = this.selectRandomZips(allZips, this.config.zipsPerState);
        console.log(`    Обрано для пошуку: ${selectedZips.length}`);
        
        for (const zipData of selectedZips) {
            if (this.requestCount >= this.config.maxRequests) break;
            if (this.results.length >= this.config.maxResults) break;
            
            await this.searchInZipCode(zipData, stateCode);
            await this.delay(this.config.delayBetweenZips);
        }
    }

    async searchInZipCode(zipData, stateCode) {
        const zipCode = zipData.zip;
        const city = zipData.city;
        
        console.log(`\n    ZIP: ${zipCode} (${city})`);
        
        
        const searchQueries = this.generateSearchQueries();
        
        for (const query of searchQueries) {
            if (this.requestCount >= this.config.maxRequests) break;
            
            const fullQuery = `${query} ${zipCode}`;
            
            try {
                const churches = await this.searchGooglePlaces(fullQuery, zipCode, stateCode, city);
                
                if (churches.length > 0) {
                    console.log(`       "${query}": ${churches.length} церков`);
                    this.results.push(...churches);
                }
                
                await this.delay(this.config.delayBetweenRequests);
                
            } catch (error) {
                console.log(`       "${query}": ${error.message}`);
                
                if (error.response?.status === 403 || error.response?.status === 429) {
                    console.log('       Пропускаємо решту запитів для цього ZIP');
                    break;
                }
            }
        }
        
        this.processedZips.add(zipCode);
    }

    async searchGooglePlaces(query, zipCode, stateCode, city) {
        const url = `https://places.googleapis.com/v1/places:searchText`;
        const requestBody = {
            textQuery: query,
            languageCode: 'en',
            pageSize: 10
        };
        
        const headers = {
            'Content-Type': 'application/json',
            'X-Goog-Api-Key': GOOGLE_API_KEY,
            'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.location,places.id,places.types,places.rating'
        };
        
        this.requestCount++;
        
        const response = await axios.post(url, requestBody, { 
            headers, 
            timeout: 15000 
        });
        
        const data = response.data;
        const churches = [];
        
        if (data.places && data.places.length > 0) {
            data.places.forEach(place => {
                if (this.isUkrainianChurch(place)) {
                    const church = this.createChurchObject(place, zipCode, stateCode, city);
                    churches.push(church);
                }
            });
        }
        
        return churches;
    }

    generateSearchQueries() {
        return [
            'Ukrainian Orthodox Church',
            'Ukrainian Catholic Church',
            'Ukrainian church',
            'Ukrainian Greek Catholic Church',
            'Українська церква',
            'St. Vladimir Ukrainian',
            'St. Andrew Ukrainian',
            'Holy Trinity Ukrainian',
            'St. Nicholas Ukrainian'
        ];
    }

    isUkrainianChurch(place) {
        const name = place.displayName?.text?.toLowerCase() || '';
        const address = place.formattedAddress?.toLowerCase() || '';
        const types = place.types || [];
        
       
        const isChurch = types.includes('church') || 
                        types.includes('place_of_worship') ||
                        this.config.churchFilters.churchKeywords.some(keyword => 
                            name.includes(keyword) || address.includes(keyword)
                        );
        
        
        const isUkrainian = this.config.churchFilters.ukrainianKeywords.some(keyword => 
            name.includes(keyword) || address.includes(keyword)
        );
        
        return isChurch && isUkrainian;
    }

    createChurchObject(place, zipCode, stateCode, city) {
        return {
            id: place.id,
            name: place.displayName?.text,
            address: place.formattedAddress,
            location: place.location,
            zipCode: zipCode,
            city: city,
            state: stateCode,
            types: place.types,
            rating: place.rating,
            source: 'google_places_api',
            searchQuery: place.searchQuery,
            timestamp: new Date().toISOString()
        };
    }

    selectRandomZips(zipsArray, count) {
        return [...zipsArray]
            .sort(() => Math.random() - 0.5)
            .slice(0, count)
            .map(zip => ({
                zip: zip.zip,
                city: zip.city,
                state: zip.state,
                latitude: zip.latitude,
                longitude: zip.longitude
            }));
    }

    async saveResults() {
        if (this.results.length === 0) {
            console.log('\ Не знайдено жодної церкви');
            return;
        }
        
        
        const uniqueResults = this.removeDuplicates(this.results);
        
        const timestamp = new Date().toISOString().split('T')[0];
        const filename = `churches_by_zip_${timestamp}.json`;
        
        const output = {
            metadata: {
                generatedAt: new Date().toISOString(),
                totalChurches: uniqueResults.length,
                uniqueChurches: uniqueResults.length,
                processedZips: this.processedZips.size,
                totalRequests: this.requestCount,
                states: this.config.states,
                zipsPerState: this.config.zipsPerState
            },
            churches: uniqueResults
        };
        
        fs.writeFileSync(filename, JSON.stringify(output, null, 2));
        console.log(`\n Результати збережено: ${filename}`);
        
        
        await this.saveAsCSV(uniqueResults, `churches_${timestamp}.csv`);
        
        return filename;
    }

    async saveAsCSV(churches, filename) {
        const headers = ['Name', 'Address', 'City', 'State', 'ZIP', 'Rating', 'Types'];
        
        const csvData = churches.map(church => [
            `"${church.name || ''}"`,
            `"${church.address || ''}"`,
            `"${church.city || ''}"`,
            `"${church.state || ''}"`,
            `"${church.zipCode || ''}"`,
            `"${church.rating || ''}"`,
            `"${(church.types || []).join(', ')}"`
        ].join(','));
        
        const csvContent = [headers.join(','), ...csvData].join('\n');
        fs.writeFileSync(filename, csvContent);
        console.log(` CSV файл: ${filename}`);
    }

    removeDuplicates(churches) {
        const seen = new Set();
        return churches.filter(church => {
            const key = church.id || (church.name + church.address).toLowerCase();
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
        });
    }

    generateReport(startTime) {
        const processingTime = ((Date.now() - startTime) / 1000).toFixed(1);
        
        console.log('\n ===== ЗВІТ ПАРСИНГУ =====');
        console.log(`⏱ Час виконання: ${processingTime}с`);
        console.log(`  Знайдено церков: ${this.results.length}`);
        console.log(`Виконано запитів: ${this.requestCount}`);
        console.log(` Оброблено ZIP-кодів: ${this.processedZips.size}`);
        
        
        const stateStats = {};
        this.results.forEach(church => {
            stateStats[church.state] = (stateStats[church.state] || 0) + 1;
        });
        
        console.log('\n Розподіл по штатах:');
        Object.entries(stateStats)
            .sort((a, b) => b[1] - a[1])
            .forEach(([state, count]) => {
                console.log(`   ${state}: ${count} церков`);
            });
        
        
        const topRated = [...this.results]
            .filter(c => c.rating)
            .sort((a, b) => (b.rating || 0) - (a.rating || 0))
            .slice(0, 5);
        
        if (topRated.length > 0) {
            console.log('\n Топ-5 церков за рейтингом:');
            topRated.forEach((church, index) => {
                console.log(`   ${index + 1}. ${church.name} -  ${church.rating}`);
            });
        }
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}

process.on('SIGINT', () => {
    console.log('\n Отримано сигнал зупинки...');
    process.exit(0);
});


async function main() {
    const parser = new ZipChurchParser();
    await parser.startParsing();
}

main().catch(console.error);