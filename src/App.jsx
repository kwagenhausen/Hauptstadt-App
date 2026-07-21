import React, { useState, useEffect } from 'react';
import { ComposableMap, Geographies, Geography } from 'react-simple-maps';
import countriesData from './countries.json';

// Das ist die TopoJSON-Datei, die die Formen aller Länder der Welt enthält
const geoUrl = "https://cdn.jsdelivr.net/npm/world-atlas@2/countries-110m.json";

export default function App() {
  const [currentCountry, setCurrentCountry] = useState(null);
  const [options, setOptions] = useState([]);
  const [message, setMessage] = useState("");

  const startNewRound = () => {
    setMessage("");
    
    // 1. Zufälliges Land auswählen
    const randomIndex = Math.floor(Math.random() * countriesData.length);
    const selected = countriesData[randomIndex];
    setCurrentCountry(selected);

    // 2. Drei falsche Antworten suchen
    let wrongOptions = countriesData
      .filter((c) => c.id !== selected.id)
      .sort(() => 0.5 - Math.random())
      .slice(0, 3)
      .map(c => c.capital);

    // 3. Richtige Antwort hinzufügen und mischen
    const allOptions = [...wrongOptions, selected.capital].sort(() => 0.5 - Math.random());
    setOptions(allOptions);
  };

  useEffect(() => {
    startNewRound();
  }, []);

  const handleGuess = (guess) => {
    if (guess === currentCountry.capital) {
      setMessage("🎉 Richtig!");
      setTimeout(startNewRound, 1500);
    } else {
      setMessage(`❌ Falsch! Die Hauptstadt von ${currentCountry.name} ist ${currentCountry.capital}.`);
    }
  };

  if (!currentCountry) return <div>Lädt...</div>;

  return (
    <div style={{ maxWidth: '800px', margin: '0 auto', textAlign: 'center', fontFamily: 'sans-serif', padding: '20px' }}>
      <h1>🌍 Geo-Lern-App</h1>
      
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '20px', justifyContent: 'center', margin: '20px 0' }}>
        
        {/* Linke Spalte: Flagge & Infos */}
        <div style={{ flex: '1 1 300px', padding: '20px', backgroundColor: '#f9f9f9', borderRadius: '12px' }}>
          <h2>Wie heißt die Hauptstadt von {currentCountry.name}?</h2>
          <p style={{ color: '#666', fontWeight: 'bold' }}>Kontinent: {currentCountry.continent}</p>
          <img 
            src={currentCountry.flag} 
            alt={`Flagge von ${currentCountry.name}`} 
            style={{ width: '100%', maxWidth: '250px', border: '1px solid #ddd', borderRadius: '8px', marginTop: '10px' }} 
          />
        </div>

        {/* Rechte Spalte: Die SVG-Weltkarte */}
        <div style={{ flex: '1 1 400px', backgroundColor: '#eefcfd', borderRadius: '12px', padding: '10px', overflow: 'hidden' }}>
          <ComposableMap projectionConfig={{ scale: 140 }}>
            <Geographies geography={geoUrl}>
              {({ geographies }) =>
                geographies.map((geo) => {
                  // Prüfen, ob das aktuell gerenderte Land unser gesuchtes Land ist
                  const isTarget = geo.id === currentCountry.iso3;
                  return (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      fill={isTarget ? "#FF5722" : "#D6D6DA"}
                      stroke="#FFFFFF"
                      strokeWidth={0.5}
                      style={{
                        default: { outline: "none" },
                        hover: { outline: "none", fill: isTarget ? "#FF5722" : "#C5C5C5" },
                        pressed: { outline: "none" },
                      }}
                    />
                  );
                })
              }
            </Geographies>
          </ComposableMap>
        </div>
      </div>

      {/* Multiple-Choice-Buttons */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '15px', marginTop: '20px' }}>
        {options.map((option, index) => (
          <button 
            key={index} 
            onClick={() => handleGuess(option)}
            style={{ padding: '15px', fontSize: '18px', cursor: 'pointer', borderRadius: '8px', border: 'none', backgroundColor: '#007BFF', color: 'white', fontWeight: 'bold' }}
          >
            {option}
          </button>
        ))}
      </div>

      {/* Ergebnis-Nachricht */}
      {message && (
        <div style={{ marginTop: '20px', fontSize: '20px', fontWeight: 'bold', color: message.includes("Richtig") ? "green" : "red" }}>
          {message}
        </div>
      )}
    </div>
  );
}