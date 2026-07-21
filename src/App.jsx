import React, { useState, useEffect } from 'react';
import countriesData from './countries.json';

export default function App() {
  const [currentCountry, setCurrentCountry] = useState(null);
  const [options, setOptions] = useState([]);
  const [message, setMessage] = useState("");

  // Funktion: Ein neues Level starten
  const startNewRound = () => {
    setMessage("");
    
    // 1. Zufälliges Land auswählen
    const randomIndex = Math.floor(Math.random() * countriesData.length);
    const selected = countriesData[randomIndex];
    setCurrentCountry(selected);

    // 2. Drei falsche Antworten suchen
    let wrongOptions = countriesData
      .filter((c) => c.id !== selected.id)
      .sort(() => 0.5 - Math.random()) // Liste mischen
      .slice(0, 3)                     // Die ersten 3 nehmen
      .map(c => c.capital);

    // 3. Richtige Antwort hinzufügen und Optionen mischen
    const allOptions = [...wrongOptions, selected.capital].sort(() => 0.5 - Math.random());
    setOptions(allOptions);
  };

  // Beim ersten Laden direkt eine Runde starten
  useEffect(() => {
    startNewRound();
  }, []);

  // Antwort prüfen
  const handleGuess = (guess) => {
    if (guess === currentCountry.capital) {
      setMessage("🎉 Richtig!");
      setTimeout(startNewRound, 1500); // Nach 1.5 Sekunden nächstes Land
    } else {
      setMessage(`❌ Falsch! Die Hauptstadt von ${currentCountry.name} ist ${currentCountry.capital}.`);
    }
  };

  if (!currentCountry) return <div>Lädt...</div>;

  return (
    <div style={{ maxWidth: '600px', margin: '0 auto', textAlign: 'center', fontFamily: 'sans-serif', padding: '20px' }}>
      <h1>🌍 Geo-Lern-App</h1>
      
      <div style={{ margin: '20px 0' }}>
        <h2>Wie heißt die Hauptstadt von {currentCountry.name}?</h2>
        <img 
          src={currentCountry.flag} 
          alt={`Flagge von ${currentCountry.name}`} 
          style={{ width: '250px', border: '1px solid #ccc', borderRadius: '8px', boxShadow: '0 4px 8px rgba(0,0,0,0.1)' }} 
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
        {options.map((option, index) => (
          <button 
            key={index} 
            onClick={() => handleGuess(option)}
            style={{ padding: '15px', fontSize: '16px', cursor: 'pointer', borderRadius: '5px', border: 'none', backgroundColor: '#f0f0f0' }}
          >
            {option}
          </button>
        ))}
      </div>

      {message && (
        <div style={{ marginTop: '20px', fontSize: '18px', fontWeight: 'bold' }}>
          {message}
        </div>
      )}
    </div>
  );
}