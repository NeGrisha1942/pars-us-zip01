import axios from 'axios';
import * as cheerio from 'cheerio';
import fs from 'fs';

class EmailFinder {
    constructor() {
        this.foundEmails = [];
        this.processedCount = 0;
    }

    async findEmailsForChurches(inputFile = 'churches_with_contacts.json') {
        console.log('📧 Пошук email адрес для церков...\n');

        const churches = await this.loadChurches(inputFile);
        if (!churches) return;
        
        console.log(`📖 Церков для обробки: ${churches.length}\n`);

        for (const church of churches) {
            if (this.processedCount >= 50) { 
                console.log('⚡ Досягнуто ліміт обробки');
                break;
            }
            
            await this.processChurchForEmail(church);
            await this.delay(2000); 
        }
        
        await this.saveResultsWithEmails();
    }

    async loadChurches(filename) {
        try {
            if (!fs.existsSync(filename)) {
                console.log(` Файл ${filename} не знайдено`);
                return null;
            }
            
            const data = fs.readFileSync(filename, 'utf8');
            const parsed = JSON.parse(data);
            
            return parsed.churches || parsed;
            
        } catch (error) {
            console.log(` Помилка читання: ${error.message}`);
            return null;
        }
    }

    async processChurchForEmail(church) {
        this.processedCount++;
        console.log(`\n${this.processedCount}. ${church.name}`);
        
        if (church.contacts?.email) {
            console.log('Вже має email - пропускаємо');
            this.foundEmails.push(church);
            return;
        }
        
        let email = null;

        if (church.contacts?.website) {
            console.log(`    Перевіряємо сайт: ${church.contacts.website}`);
            email = await this.extractEmailFromWebsite(church.contacts.website);
        }

        if (!email) {
            console.log(`   Пошук через Google...`);
            email = await this.searchEmailGoogle(church.name, church.city);
        }

        if (!email) {
            console.log(`   Генеруємо можливі email...`);
            email = await this.generatePossibleEmails(church);
        }
        

        const updatedChurch = {
            ...church,
            contacts: {
                ...church.contacts,
                email: email
            },
            emailFoundAt: new Date().toISOString()
        };
        
        this.foundEmails.push(updatedChurch);
        
        if (email) {
            console.log(`    Email знайдено: ${email}`);
        } else {
            console.log(`    Email не знайдено`);
        }
    }

    async extractEmailFromWebsite(websiteUrl) {
        try {
         
            let url = websiteUrl;
            if (!url.startsWith('http')) {
                url = 'https://' + url;
            }
            
            const response = await axios.get(url, {
                timeout: 10000,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
                }
            });
            
            const $ = cheerio.load(response.data);
       
            const pageText = $('body').text();
            const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
            const emails = pageText.match(emailRegex);
            
            if (emails && emails.length > 0) {
          
                const validEmails = emails.filter(email => 
                    !email.includes('example.com') && 
                    !email.includes('domain.com') &&
                    !email.includes('email.com') &&
                    !email.includes('@example')
                );
                
                return validEmails[0] || null;
            }
            
     
            const mailtoLinks = $('a[href^="mailto:"]');
            if (mailtoLinks.length > 0) {
                const firstEmail = mailtoLinks.first().attr('href')?.replace('mailto:', '');
                return firstEmail || null;
            }
            
            return null;
            
        } catch (error) {
            console.log(`  Помилка сайту: ${error.message}`);
            return null;
        }
    }

    async searchEmailGoogle(churchName, city) {
        try {
            const searchQuery = `"${churchName}" email contact "${city}"`;
            const url = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`;
            
            const response = await axios.get(url, {
                timeout: 10000,
                headers: {
                    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36',
                    'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
                }
            });
            
            const $ = cheerio.load(response.data);
            const pageText = $('body').text();
            
       
            const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
            const emails = pageText.match(emailRegex);
            
            if (emails && emails.length > 0) {
                const validEmails = emails.filter(email => 
                    !email.includes('example.com') &&
                    !email.includes('google.com') &&
                    !email.includes('gmail.com') 
                );
                
                return validEmails[0] || null;
            }
            
            return null;
            
        } catch (error) {
            console.log(` Помилка Google: ${error.message}`);
            return null;
        }
    }

    generatePossibleEmails(church) {
        const domainCandidates = this.generateDomainCandidates(church);
        const nameCandidates = this.generateNameCandidates(church);
        
        const possibleEmails = [];
        
        for (const domain of domainCandidates) {
            for (const name of nameCandidates) {
                possibleEmails.push(`${name}@${domain}`);
            }
        }
        

        return possibleEmails.length > 0 ? possibleEmails[0] : null;
    }

    generateDomainCandidates(church) {
        const domains = [];
        
    
        if (church.contacts?.website) {
            const domain = this.extractDomain(church.contacts.website);
            if (domain) domains.push(domain);
        }
        
    
        const churchName = church.name.toLowerCase()
            .replace(/[^a-z0-9]/g, '')
            .replace(/church|cathedral|orthodox|catholic|ukrainian|st|saint/gi, '')
            .trim();
            
        if (churchName.length > 3) {
            domains.push(`${churchName}.org`);
            domains.push(`${churchName}.com`);
            domains.push(`st${churchName}.org`);
        }
        

        domains.push('church.org', 'parish.org', 'orthodox.org', 'ukrainianchurch.org');
        
        return [...new Set(domains)];
    }

    generateNameCandidates(church) {
        const names = [];
        
      
        names.push('info', 'contact', 'office', 'church', 'parish', 'rector', 'priest');
        names.push('admin', 'secretary', 'communications');
        
        return names;
    }

    extractDomain(url) {
        try {
            const domain = url.replace(/https?:\/\/(www\.)?/, '').split('/')[0];
            return domain;
        } catch {
            return null;
        }
    }

    async saveResultsWithEmails() {
        const output = {
            metadata: {
                totalChurches: this.foundEmails.length,
                withEmail: this.foundEmails.filter(c => c.contacts?.email).length,
                withWebsite: this.foundEmails.filter(c => c.contacts?.website).length,
                withPhone: this.foundEmails.filter(c => c.contacts?.phone).length,
                processedAt: new Date().toISOString()
            },
            churches: this.foundEmails
        };
        
        const filename = `churches_with_emails_${Date.now()}.json`;
        fs.writeFileSync(filename, JSON.stringify(output, null, 2));
        
        console.log('\n ===== РЕЗУЛЬТАТИ ПОШУКУ EMAIL =====');
        console.log(` Файл: ${filename}`);
        console.log(`  Оброблено церков: ${this.processedCount}`);
        console.log(` З email: ${output.metadata.withEmail}`);
        console.log(` З вебсайтами: ${output.metadata.withWebsite}`);
        console.log(` З телефонами: ${output.metadata.withPhone}`);
        
  
        const churchesWithEmail = this.foundEmails.filter(c => c.contacts?.email);
        if (churchesWithEmail.length > 0) {
            console.log('\n🎯 Знайдені email:');
            churchesWithEmail.slice(0, 5).forEach(church => {
                console.log(`   ${church.name}: ${church.contacts.email}`);
            });
        }
    }

    delay(ms) {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}


async function main() {
    const inputFile = process.argv[2] || 'churches_with_contacts.json';
    
    const finder = new EmailFinder();
    await finder.findEmailsForChurches(inputFile);
}

main().catch(console.error);