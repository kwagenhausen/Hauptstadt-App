import fs from 'fs';
import https from 'https';

console.log("🌍 Lade Länderdaten herunter...");

https.get('https://restcountries.com/v3.1/all', (res) => {
  let data = '';
  
  // Daten kommen in kleinen Paketen (Chunks) an, wir sammeln sie
  res.on('data', (chunk) => {
    data += chunk;
  });

  // Wenn der Download fertig ist
  res.on('end', () => {
    const parsedData = JSON.parse(data);
    
    // Daten filtern und übersetzen
    const countries = parsedData
      .filter(c => c.independent && c.capital && c.cca3)
      .map(c => ({
        id: c.cca2,
        iso3: c.cca3,
        name: c.translations?.deu?.common || c.name.common, // Deutscher Name
        capital: c.capital[0],
        continent: c.region,
        flag: c.flags.svg // Scharfes SVG-Format
      }))
      .sort((a, b) => a.name.localeCompare(b.name)); // Alphabetisch sortieren
    
    // In die JSON Datei schreiben
    fs.writeFileSync('./src/countries.json', JSON.stringify(countries, null, 2));
    
    console.log(`✅ Fertig! Es wurden ${countries.length} Länder erfolgreich in src/countries.json gespeichert.`);
  });

}).on('error', (err) => {
  console.error("❌ Fehler beim Laden:", err.message);
});