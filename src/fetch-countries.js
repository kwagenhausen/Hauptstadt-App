import fs from 'fs';

console.log("🌍 Lade Länderdaten herunter...");

fetch('https://restcountries.com/v3.1/all')
  .then(res => res.json())
  .then(data => {
    // Wir filtern nach unabhängigen Staaten, die eine Hauptstadt haben
    const countries = data
      .filter(c => c.independent && c.capital && c.cca3)
      .map(c => ({
        id: c.cca2,
        iso3: c.cca3,
        name: c.translations?.deu?.common || c.name.common, // Deutscher Name
        capital: c.capital[0],
        continent: c.region,
        flag: c.flags.svg // SVG-Format für gestochen scharfe Flaggen
      }))
      .sort((a, b) => a.name.localeCompare(b.name)); // Alphabetisch sortieren
    
    // Daten in die JSON-Datei schreiben
    fs.writeFileSync('./src/countries.json', JSON.stringify(countries, null, 2));
    
    console.log(`✅ Fertig! Es wurden ${countries.length} Länder erfolgreich in src/countries.json gespeichert.`);
  })
  .catch(err => console.error("❌ Fehler beim Laden:", err));