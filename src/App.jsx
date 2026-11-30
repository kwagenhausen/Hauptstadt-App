import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ComposableMap, Geographies, Geography, Marker } from 'react-simple-maps';
import { feature } from 'topojson-client';
import { geoArea, geoBounds, geoCentroid } from 'd3-geo';
import countries, { CONTINENTS } from './countries';

// ------------------------------------------------------------------
// Konstanten
// ------------------------------------------------------------------

// 50m-Auflösung: enthält auch Kleinstaaten wie Malta, Singapur oder Monaco
const GEO_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2/countries-50m.json';
const STORAGE_KEY = 'geo-lern-app-v1';
const DAY = 24 * 60 * 60 * 1000;

// Lernkarteikasten (Leitner): Fach 0 = gerade falsch, Fach 5 = sitzt
// Wert = Tage bis zur nächsten Wiederholung
const INTERVALS = [0, 1, 3, 7, 14, 30];
const MASTERED_BOX = 4;
const MAX_NEW_PER_ROUND = 6;
const DAILY_GOAL = 20;

const MODES = {
  capital: { label: 'Hauptstädte', icon: '🏛️' },
  reverse: { label: 'Hauptstadt → Land', icon: '🔁' },
  flag: { label: 'Flaggen', icon: '🚩' },
  map: { label: 'Karte', icon: '🗺️' },
};
const MODE_KEYS = Object.keys(MODES);

const ANSWER_STYLES = [
  { value: 'choice', label: '👆 Auswählen' },
  { value: 'type', label: '⌨️ Eintippen' },
  { value: 'auto', label: '✨ Automatisch' },
];
// "Automatisch": neue/wackelige Karten = Auswählen, ab diesem Fach = Eintippen
const AUTO_TYPE_FROM_BOX = 2;

// Alternative Schreibweisen, die beim Eintippen auch als richtig gelten
const ALT_NAMES = {
  US: ['USA', 'Vereinigte Staaten von Amerika', 'Amerika'],
  GB: ['Großbritannien', 'UK'],
  CZ: ['Tschechische Republik'],
  CI: ['Côte d’Ivoire'],
  BY: ['Weißrussland'],
  MD: ['Moldawien', 'Republik Moldau'],
  MK: ['Mazedonien'],
  SZ: ['Swasiland'],
  TL: ['Timor-Leste'],
  MM: ['Burma', 'Birma'],
  CD: ['DR Kongo', 'Kongo-Kinshasa'],
  CG: ['Kongo', 'Kongo-Brazzaville'],
  NL: ['Holland'],
  AE: ['VAE', 'Emirate'],
  CV: ['Kapverden', 'Cabo Verde'],
  FJ: ['Fiji'],
  VA: ['Vatikan'],
  CF: ['ZAR'],
  BA: ['Bosnien'],
  TR: ['Türkiye'],
  SB: ['Salomoninseln'],
  RU: ['Russische Föderation'],
  SA: ['Saudiarabien'],
  DO: ['Dom. Rep.'],
};
const ALT_CAPITALS = {
  UA: ['Kiew'], MD: ['Kischinau'], MN: ['Ulan-Bator'], CN: ['Beijing'], JP: ['Tokyo'],
  IN: ['Delhi', 'New Delhi'], KW: ['Kuwait'], GT: ['Guatemala'], MX: ['Mexico City'],
  PA: ['Panama'], US: ['Washington'], CL: ['Santiago'], CM: ['Yaoundé'], TD: ['Ndjamena'],
  GE: ['Tbilisi'], AM: ['Eriwan', 'Yerevan'], SA: ['Riyadh'], OM: ['Muscat'], YE: ['Sana’a'],
  ET: ['Addis Ababa'], SO: ['Mogadishu'], SD: ['Khartoum'], LY: ['Tripoli'], DZ: ['Algiers'],
  GR: ['Athens'], BE: ['Brussel', 'Bruxelles'], DK: ['København'], CZ: ['Praha'], PL: ['Warszawa'],
  PT: ['Lisboa'], RS: ['Beograd'], TW: ['Taipei'], KP: ['Pyongyang'], NP: ['Katmandu'],
  MM: ['Naypyitaw', 'Nay Pyi Taw'], LK: ['Kotte'], KI: ['Tarawa', 'Süd-Tarawa'], VA: ['Vatikan'],
};

const COLORS = {
  land: '#D5DAE3',
  landStroke: '#FFFFFF',
  target: '#FF5722',
};

// ------------------------------------------------------------------
// Hilfsfunktionen
// ------------------------------------------------------------------

const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

const dayKey = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const DEFAULT_DATA = {
  cards: {}, // "capital:DE" -> { box, due, seen, right, wrong }
  stats: { day: null, streak: 0, dayAnswered: 0, dayCorrect: 0 },
  settings: { mode: 'mix', region: 'Alle', length: 10, answer: 'choice' },
};

const loadData = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_DATA;
    const parsed = JSON.parse(raw);
    return {
      cards: parsed.cards || {},
      stats: { ...DEFAULT_DATA.stats, ...parsed.stats },
      settings: { ...DEFAULT_DATA.settings, ...parsed.settings },
    };
  } catch {
    return DEFAULT_DATA;
  }
};

const saveData = (data) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
    /* Speicher voll oder gesperrt – dann eben ohne Speichern */
  }
};

// ---- Eintippen: Vergleich ohne Groß/Klein, Akzente, Leer- & Sonderzeichen ----
const isLetter = (ch) => /\p{L}/u.test(ch) && !/\p{Lm}/u.test(ch);

const norm = (s) =>
  s
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/&/g, 'und')
    .replace(/\b(saint|sankt)\b/g, 'st')
    .replace(/[^\p{L}]|\p{Lm}/gu, '');

const levenshtein = (a, b) => {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
};

const answerOf = (card) => (card.mode === 'capital' ? card.country.capital : card.country.name);
const altsOf = (card) =>
  (card.mode === 'capital' ? ALT_CAPITALS : ALT_NAMES)[card.country.iso2] || [];

// Ergebnis: 'exact' | 'close' (kleiner Tippfehler) | 'wrong'
const checkTyped = (input, target, alts, prefix) => {
  const n = norm(input);
  if (!n) return 'wrong';
  const tries = [n];
  if (prefix && !n.startsWith(prefix)) tries.push(prefix + n); // nur der Rest wurde getippt
  let best = 'wrong';
  for (const cand of [target, ...alts]) {
    const c = norm(cand);
    const tolerance = c.length >= 9 ? 2 : c.length >= 5 ? 1 : 0;
    for (const t of tries) {
      if (t === c) return 'exact';
      if (levenshtein(t, c) <= tolerance) best = 'close';
    }
  }
  return best;
};

// Stadtstaaten wie Monaco oder Kuwait-Stadt verraten sich bei "Hauptstadt → Land" selbst
const isGiveaway = (c) =>
  norm(c.capital).includes(norm(c.name).slice(0, 5)) || norm(c.name).includes(norm(c.capital));

const currentStreak = (stats) =>
  stats.day === dayKey() || stats.day === dayKey(-1) ? stats.streak : 0;

const boxClass = (st) => {
  if (!st) return 'none';
  if (st.box >= MASTERED_BOX) return 'good';
  if (st.box >= 2) return 'mid';
  return 'bad';
};

// ------------------------------------------------------------------
// Weltkarte laden & Länder finden
// ------------------------------------------------------------------

function useWorld() {
  const [world, setWorld] = useState(null);
  useEffect(() => {
    let alive = true;
    fetch(GEO_URL)
      .then((r) => r.json())
      .then((topo) => {
        const fc = feature(topo, topo.objects.countries);
        const byKey = {};
        fc.features.forEach((f) => {
          if (f.id != null) byKey[String(f.id)] = f;
          if (f.properties?.name) byKey[`name:${f.properties.name}`] = f;
        });
        if (alive) setWorld({ topo, byKey, focusCache: {} });
      })
      .catch(() => alive && setWorld({ error: true }));
    return () => {
      alive = false;
    };
  }, []);
  return world;
}

const geoReady = (world) => !!world && !world.error;

const findFeature = (world, country) => {
  if (!geoReady(world)) return null;
  if (country.numeric) return world.byKey[country.numeric] || null;
  return world.byKey[`name:${country.name}`] || null; // z. B. Kosovo (hat keinen ISO-Code)
};

// Mittelpunkt + Zoom berechnen (bei mehreren Teilen: größtes Teil, z. B. Festland-Frankreich)
const focusFor = (world, country, feat) => {
  if (world.focusCache[country.iso2]) return world.focusCache[country.iso2];
  let shape = feat.geometry;
  if (shape.type === 'MultiPolygon') {
    let best = null;
    let bestArea = -1;
    shape.coordinates.forEach((coords) => {
      const poly = { type: 'Polygon', coordinates: coords };
      let a = geoArea(poly);
      if (a > 2 * Math.PI) a = 4 * Math.PI - a; // falsche Umlaufrichtung abfangen
      if (a > bestArea) {
        bestArea = a;
        best = poly;
      }
    });
    shape = best;
  }
  const [lon, lat] = geoCentroid(shape);
  const [[w, s], [e, n]] = geoBounds(shape);
  let dx = e - w;
  if (dx < 0) dx += 360;
  const size = Math.max(dx, (n - s) * 1.3, 0.1);
  const focus = { lon, lat, zoom: clamp(45 / size, 1, 8), small: size < 2.5 };
  world.focusCache[country.iso2] = focus;
  return focus;
};

// ------------------------------------------------------------------
// Lernlogik
// ------------------------------------------------------------------

const getCandidates = (settings, world, cards) => {
  const modes = settings.mode === 'mix' ? MODE_KEYS : [settings.mode];
  const list = [];
  countries.forEach((country) => {
    if (settings.region !== 'Alle' && country.continent !== settings.region) return;
    modes.forEach((mode) => {
      if (mode === 'map' && !findFeature(world, country)) return;
      if (mode === 'reverse' && isGiveaway(country)) return;
      const key = `${mode}:${country.iso2}`;
      list.push({ key, mode, country, st: cards[key] });
    });
  });
  return list;
};

const buildRound = (cands, length) => {
  const now = Date.now();
  const due = cands
    .filter((c) => c.st && c.st.due <= now)
    .sort((a, b) => a.st.box - b.st.box || a.st.due - b.st.due);
  const fresh = shuffle(cands.filter((c) => !c.st));
  const later = cands.filter((c) => c.st && c.st.due > now).sort((a, b) => a.st.due - b.st.due);

  const picked = [];
  const usedCountries = new Set();
  const add = (list, max) => {
    let left = max;
    for (const c of list) {
      if (picked.length >= length || left <= 0) break;
      if (usedCountries.has(c.country.iso2)) continue;
      picked.push(c);
      usedCountries.add(c.country.iso2);
      left--;
    }
  };

  add(due, length); // 1. Fällige Wiederholungen
  add(fresh, MAX_NEW_PER_ROUND); // 2. Ein paar neue Länder
  add(later, length); // 3. Auffüllen mit bald Fälligem
  add(fresh, length); // 4. Notfalls mehr Neue
  return shuffle(picked);
};

const buildWeakRound = (cands, length) =>
  shuffle(
    cands
      .filter((c) => c.st && c.st.box <= 1)
      .sort((a, b) => b.st.wrong - a.st.wrong)
      .slice(0, length)
  );

const makeQuestion = (card, cards) => {
  const { country, mode } = card;
  const sameContinent = countries.filter(
    (c) => c.iso2 !== country.iso2 && c.continent === country.continent
  );
  const others = countries.filter(
    (c) => c.iso2 !== country.iso2 && c.continent !== country.continent
  );
  const pool = [...shuffle(sameContinent), ...shuffle(others)];

  const wrong = [];
  for (const c of pool) {
    if (wrong.length >= 3) break;
    if (mode === 'capital' && c.capital === country.capital) continue;
    wrong.push(c);
  }
  const label = (c) => (mode === 'capital' ? c.capital : c.name);
  const options = shuffle([country, ...wrong]).map((c) => ({ iso2: c.iso2, label: label(c) }));
  return { card, options, isNew: !cards[card.key] };
};

// ------------------------------------------------------------------
// Bausteine
// ------------------------------------------------------------------

function CountryMap({ world, country }) {
  if (!world) return <div className="map-box placeholder">Karte lädt …</div>;
  if (world.error) return <div className="map-box placeholder">Karte konnte nicht geladen werden.</div>;
  const feat = findFeature(world, country);
  if (!feat) return <div className="map-box placeholder">Für dieses Land gibt es keine Kartenform.</div>;

  const f = focusFor(world, country, feat);
  const isTarget = (geo) =>
    feat.id != null ? geo.id === feat.id : geo.properties?.name === feat.properties?.name;

  return (
    <div className="map-box">
      <ComposableMap
        key={country.iso2}
        projection="geoEqualEarth"
        width={800}
        height={460}
        projectionConfig={{ rotate: [-f.lon, 0, 0], center: [0, f.lat], scale: 155 * f.zoom }}
        style={{ width: '100%', height: 'auto', display: 'block' }}
      >
        <Geographies geography={world.topo}>
          {({ geographies }) =>
            [...geographies]
              .sort((a, b) => (isTarget(a) ? 1 : 0) - (isTarget(b) ? 1 : 0)) // Zielland zuletzt = obenauf
              .map((geo) => {
                const t = isTarget(geo);
                const fill = t ? COLORS.target : COLORS.land;
                return (
                  <Geography
                    key={geo.rsmKey}
                    geography={geo}
                    stroke={COLORS.landStroke}
                    strokeWidth={0.6}
                    style={{
                      default: { fill, outline: 'none' },
                      hover: { fill, outline: 'none' },
                      pressed: { fill, outline: 'none' },
                    }}
                  />
                );
              })
          }
        </Geographies>
        {f.small && (
          <Marker coordinates={[f.lon, f.lat]}>
            <circle r={16} fill="none" stroke={COLORS.target} strokeWidth={3} />
            <circle r={4} fill={COLORS.target} />
          </Marker>
        )}
      </ComposableMap>
    </div>
  );
}

function InfoCard({ country }) {
  return (
    <div className="info">
      <img src={country.flag} alt={`Flagge von ${country.name}`} className="info-flag" />
      <div>
        <div className="info-name">{country.name}</div>
        <div className="info-capital">
          Hauptstadt: <b>{country.capital}</b>
        </div>
        <div className="info-sub">{country.continent}</div>
        {country.note && <div className="info-note">💡 {country.note}</div>}
      </div>
    </div>
  );
}

function Chips({ value, options, onChange }) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button
          key={o.value}
          className={`chip ${value === o.value ? 'active' : ''}`}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const MODE_OPTIONS = [
  { value: 'mix', label: '🔀 Mix' },
  ...MODE_KEYS.map((k) => ({ value: k, label: `${MODES[k].icon} ${MODES[k].label}` })),
];
const REGION_OPTIONS = [{ value: 'Alle', label: 'Alle' }, ...CONTINENTS.map((c) => ({ value: c, label: c }))];
const LENGTH_OPTIONS = [5, 10, 20].map((n) => ({ value: n, label: `${n} Fragen` }));

// ------------------------------------------------------------------
// Startseite
// ------------------------------------------------------------------

function Home({ data, world, setSettings, onStart, onProgress }) {
  const { settings, stats, cards } = data;
  const cands = useMemo(() => getCandidates(settings, world, cards), [settings, world, cards]);
  const now = Date.now();
  const dueCount = cands.filter((c) => c.st && c.st.due <= now).length;
  const newCount = cands.filter((c) => !c.st).length;
  const weakCount = cands.filter((c) => c.st && c.st.box <= 1).length;
  const masteredHere = cands.filter((c) => c.st && c.st.box >= MASTERED_BOX).length;

  const allCands = useMemo(
    () => getCandidates({ mode: 'mix', region: 'Alle' }, world, cards),
    [world, cards]
  );
  const masteredAll = allCands.filter((c) => c.st && c.st.box >= MASTERED_BOX).length;

  const today = stats.day === dayKey() ? stats.dayAnswered : 0;
  const needsMap = settings.mode === 'map';
  const mapLoading = needsMap && !geoReady(world);

  return (
    <div className="screen">
      <header className="hero">
        <h1>🌍 Geo-Lern-App</h1>
        <div className="stats">
          <div className="stat">
            <span className="stat-num">🔥 {currentStreak(stats)}</span>
            <span className="stat-label">Tage am Stück</span>
          </div>
          <div className="stat">
            <span className="stat-num">
              {today}/{DAILY_GOAL}
            </span>
            <span className="stat-label">Heute</span>
          </div>
          <div className="stat">
            <span className="stat-num">
              {Math.round((masteredAll / Math.max(allCands.length, 1)) * 100)} %
            </span>
            <span className="stat-label">gemeistert</span>
          </div>
        </div>
        <div className="bar">
          <div style={{ width: `${Math.min(100, (today / DAILY_GOAL) * 100)}%` }} />
        </div>
      </header>

      <section className="panel">
        <h3>Was möchtest du üben?</h3>
        <Chips value={settings.mode} options={MODE_OPTIONS} onChange={(mode) => setSettings({ mode })} />
        <h3>Region</h3>
        <Chips value={settings.region} options={REGION_OPTIONS} onChange={(region) => setSettings({ region })} />
        <h3>Antworten</h3>
        <Chips value={settings.answer} options={ANSWER_STYLES} onChange={(answer) => setSettings({ answer })} />
        {settings.answer === 'auto' && (
          <p className="chip-hint">Neue Länder per Auswahl – sobald sie sitzen, musst du sie eintippen.</p>
        )}
        <h3>Rundenlänge</h3>
        <Chips value={settings.length} options={LENGTH_OPTIONS} onChange={(length) => setSettings({ length })} />
      </section>

      <button className="primary big" disabled={mapLoading || cands.length === 0} onClick={() => onStart('normal')}>
        {mapLoading ? 'Karte lädt …' : `▶ Runde starten`}
      </button>
      <p className="hint">
        {dueCount} fällig · {newCount} neu · {masteredHere} von {cands.length} gemeistert
      </p>

      {weakCount > 0 && (
        <button className="secondary" onClick={() => onStart('weak')}>
          🎯 Schwächen üben ({weakCount})
        </button>
      )}
      <button className="secondary" onClick={onProgress}>
        📊 Fortschritt & Lexikon
      </button>
    </div>
  );
}

// ------------------------------------------------------------------
// Quiz
// ------------------------------------------------------------------

function TypeAnswer({ card, answered, onSubmit }) {
  const target = answerOf(card);
  const letters = useMemo(() => [...target].filter(isLetter), [target]);
  const baseHint = Math.max(1, Math.min(4, Math.round(letters.length * 0.3)));
  const [extra, setExtra] = useState(0);
  const [value, setValue] = useState('');
  const inputRef = useRef(null);
  const given = Math.min(baseHint + extra, letters.length - 1);
  const prefix = norm(letters.slice(0, given).join(''));

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  // Getippte Buchstaben in die Kästchen einsortieren
  const raw = [...value].filter(isLetter);
  const typedFull = raw.length >= given && norm(raw.join('')).startsWith(prefix);
  const filled = typedFull ? raw : [...letters.slice(0, given), ...raw];

  const submit = (e) => {
    e?.preventDefault();
    if (answered) return;
    const status = checkTyped(value, target, altsOf(card), prefix);
    onSubmit({ status, typed: value.trim(), assisted: extra > 0 });
  };

  let li = 0;
  const words = target.split(' ');
  return (
    <form className="type-answer" onSubmit={submit}>
      <div className="slots" aria-label={`${letters.length} Buchstaben`}>
        {words.map((word, wi) => (
          <span key={wi} className="slot-word">
            {[...word].map((ch, ci) => {
              if (!isLetter(ch)) {
                return (
                  <span key={ci} className="slot-sep">
                    {ch}
                  </span>
                );
              }
              const i = li++;
              let cls = 'slot';
              let shown = '';
              if (i < given) {
                cls += ' given';
                shown = letters[i];
              } else if (answered) {
                cls += answered.correct ? ' right' : ' reveal';
                shown = letters[i];
              } else if (filled[i]) {
                cls += ' typed';
                shown = filled[i];
              }
              return (
                <span key={ci} className={cls}>
                  {shown}
                </span>
              );
            })}
          </span>
        ))}
      </div>
      <div className="slot-count">{letters.length} Buchstaben</div>

      <input
        ref={inputRef}
        className="type-input"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        disabled={!!answered}
        placeholder="Antwort eintippen …"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="words"
        spellCheck={false}
        enterKeyHint="done"
      />
      {!answered && (
        <div className="type-buttons">
          <button
            type="button"
            className="secondary"
            onClick={() => setExtra((x) => x + 1)}
            disabled={given >= letters.length - 1}
          >
            💡 Buchstabe
          </button>
          <button type="submit" className="primary">
            {value.trim() ? 'Prüfen' : 'Weiß ich nicht'}
          </button>
        </div>
      )}
      {extra > 0 && !answered && (
        <p className="hint">Mit Tipp richtig zählt als „noch üben“ – die Karte steigt dann nicht auf.</p>
      )}
    </form>
  );
}

function Quiz({ initialQueue, world, cards, onAnswer, onDone }) {
  const [queue, setQueue] = useState(initialQueue);
  const [idx, setIdx] = useState(0);
  const [q, setQ] = useState(() => makeQuestion(initialQueue[0], cards));
  // answered: { correct, pickedIso?, status?, typed? }
  const [answered, setAnswered] = useState(null);
  const results = useRef([]);
  const requeued = useRef(new Set());
  const feedbackRef = useRef(null);

  const { country, mode, input } = q.card;

  const next = () => {
    const ni = idx + 1;
    if (ni >= queue.length) {
      onDone(results.current);
      return;
    }
    setIdx(ni);
    setQ(makeQuestion(queue[ni], cards));
    setAnswered(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const finish = (correct, info) => {
    setAnswered({ correct, ...info });
    onAnswer(q.card, correct, { assisted: !!info.assisted });
    results.current.push({ card: q.card, correct, repeat: requeued.current.has(q.card.key) });
    if (!correct) {
      navigator.vibrate?.(80);
      // Falsche Antwort kommt in dieser Runde nochmal (ein paar Fragen später)
      if (!requeued.current.has(q.card.key)) {
        requeued.current.add(q.card.key);
        setQueue((old) => {
          const copy = [...old];
          copy.splice(Math.min(idx + 4, copy.length), 0, q.card);
          return copy;
        });
      }
    }
  };

  const pick = (opt) => {
    if (answered) return;
    finish(opt.iso2 === country.iso2, { pickedIso: opt.iso2 });
  };

  const submitTyped = ({ status, typed, assisted }) => {
    if (answered) return;
    finish(status !== 'wrong', { status, typed, assisted });
  };

  // Immer die aktuellste Version für die Tastatur
  const nextRef = useRef(next);
  const pickRef = useRef(pick);
  nextRef.current = next;
  pickRef.current = pick;

  useEffect(() => {
    if (answered) feedbackRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [answered]);

  // Tastatur (Desktop): 1–4 antworten, Enter/Leertaste = weiter
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (!answered && input !== 'type' && ['1', '2', '3', '4'].includes(e.key)) {
        const opt = q.options[Number(e.key) - 1];
        if (opt) pickRef.current(opt);
      } else if (answered && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        nextRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [answered, q, input]);

  const progress = ((idx + (answered ? 1 : 0)) / queue.length) * 100;
  const correct = answered?.correct;

  return (
    <div className="screen quiz">
      <div className="topbar">
        <button className="icon-btn" onClick={() => onDone(results.current)} aria-label="Runde beenden">
          ✕
        </button>
        <div className="bar">
          <div style={{ width: `${progress}%` }} />
        </div>
        <span className="counter">
          {idx + 1}/{queue.length}
        </span>
      </div>

      <div className="qcard">
        <div className="tags">
          <span className="tag">
            {MODES[mode].icon} {MODES[mode].label}
          </span>
          <span className="tag">{country.continent}</span>
          {q.isNew && <span className="tag new">Neu</span>}
        </div>

        {mode === 'capital' && (
          <>
            <h2>
              Was ist die Hauptstadt von <span className="accent">{country.name}</span>?
            </h2>
            <CountryMap world={world} country={country} />
          </>
        )}
        {mode === 'reverse' && (
          <h2>
            <span className="accent">{country.capital}</span> ist die Hauptstadt von …?
          </h2>
        )}
        {mode === 'flag' && (
          <>
            <h2>Zu welchem Land gehört diese Flagge?</h2>
            <img src={country.flag} alt="Gesuchte Flagge" className="big-flag" />
          </>
        )}
        {mode === 'map' && (
          <>
            <h2>Welches Land ist markiert?</h2>
            <CountryMap world={world} country={country} />
          </>
        )}
      </div>

      {input === 'type' ? (
        <TypeAnswer key={`${q.card.key}-${idx}`} card={q.card} answered={answered} onSubmit={submitTyped} />
      ) : (
        <div className="options">
          {q.options.map((opt, i) => {
            let cls = 'opt';
            if (answered) {
              if (opt.iso2 === country.iso2) cls += ' correct';
              else if (opt.iso2 === answered.pickedIso) cls += ' wrong';
              else cls += ' dim';
            }
            return (
              <button key={opt.iso2} className={cls} onClick={() => pick(opt)} disabled={!!answered}>
                <span className="opt-num">{i + 1}</span>
                {opt.label}
              </button>
            );
          })}
        </div>
      )}

      {answered && (
        <div ref={feedbackRef} className={`feedback ${correct ? 'ok' : 'bad'}`}>
          <div className="feedback-title">
            {!correct
              ? '❌ Leider falsch'
              : answered.status === 'close'
                ? '👍 Fast perfekt – richtig gezählt!'
                : '🎉 Richtig!'}
          </div>
          {answered.status === 'close' && (
            <p className="typo">
              Du: <s>{answered.typed}</s> · Richtig: <b>{answerOf(q.card)}</b>
            </p>
          )}
          {answered.status === 'wrong' && answered.typed && (
            <p className="typo">
              Du: <s>{answered.typed}</s> · Richtig: <b>{answerOf(q.card)}</b>
            </p>
          )}
          <InfoCard country={country} />
          {(mode === 'flag' || mode === 'reverse') && <CountryMap world={world} country={country} />}
          {!correct && <p className="hint">Diese Frage kommt in der Runde gleich nochmal.</p>}
          <button className="primary" onClick={next}>
            Weiter →
          </button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Ergebnis
// ------------------------------------------------------------------

function Result({ results, onAgain, onHome }) {
  const first = results.filter((r) => !r.repeat);
  const right = first.filter((r) => r.correct).length;
  const total = first.length;
  const pct = total ? Math.round((right / total) * 100) : 0;
  const mistakes = [];
  const seen = new Set();
  first.forEach((r) => {
    if (!r.correct && !seen.has(r.card.key)) {
      seen.add(r.card.key);
      mistakes.push(r.card);
    }
  });

  const msg =
    total === 0
      ? 'Keine Fragen beantwortet.'
      : pct === 100
        ? 'Perfekte Runde! 🏆'
        : pct >= 70
          ? 'Stark! Weiter so 💪'
          : 'Dranbleiben – Wiederholung macht den Meister 🌱';

  return (
    <div className="screen">
      <header className="hero center">
        <div className="result-num">
          {right}/{total}
        </div>
        <p>{msg}</p>
      </header>

      {mistakes.length > 0 && (
        <section className="panel">
          <h3>Das schauen wir uns nochmal an</h3>
          {mistakes.map((card) => (
            <div key={card.key} className="mistake">
              <span className="tag">{MODES[card.mode].icon}</span>
              <InfoCard country={card.country} />
            </div>
          ))}
        </section>
      )}

      <button className="primary big" onClick={onAgain}>
        ▶ Nächste Runde
      </button>
      <button className="secondary" onClick={onHome}>
        Zur Startseite
      </button>
    </div>
  );
}

// ------------------------------------------------------------------
// Fortschritt & Lexikon
// ------------------------------------------------------------------

function Progress({ data, world, onBack, onReset }) {
  const [region, setRegion] = useState('Alle');
  const [search, setSearch] = useState('');
  const [detail, setDetail] = useState(null);
  const { cards } = data;

  const list = countries
    .filter((c) => region === 'Alle' || c.continent === region)
    .filter((c) => {
      const s = search.trim().toLowerCase();
      return !s || c.name.toLowerCase().includes(s) || c.capital.toLowerCase().includes(s);
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'de'));

  const regionCountries = countries.filter((c) => region === 'Alle' || c.continent === region);
  const modeStats = MODE_KEYS.map((mode) => {
    const relevant = regionCountries.filter((c) => {
      if (mode === 'reverse') return !isGiveaway(c);
      return mode !== 'map' || findFeature(world, c) || !geoReady(world);
    });
    const mastered = relevant.filter((c) => (cards[`${mode}:${c.iso2}`]?.box ?? -1) >= MASTERED_BOX).length;
    return { mode, mastered, total: relevant.length };
  });

  return (
    <div className="screen">
      <div className="topbar">
        <button className="icon-btn" onClick={onBack} aria-label="Zurück">
          ←
        </button>
        <h2 className="topbar-title">Fortschritt & Lexikon</h2>
      </div>

      <Chips value={region} options={REGION_OPTIONS} onChange={setRegion} />

      <section className="panel">
        {modeStats.map((s) => (
          <div key={s.mode} className="mode-stat">
            <div className="mode-stat-head">
              <span>
                {MODES[s.mode].icon} {MODES[s.mode].label}
              </span>
              <span>
                {s.mastered}/{s.total}
              </span>
            </div>
            <div className="bar">
              <div style={{ width: `${(s.mastered / Math.max(s.total, 1)) * 100}%` }} />
            </div>
          </div>
        ))}
        <div className="legend">
          <span>
            <i className="dot good" /> sitzt
          </span>
          <span>
            <i className="dot mid" /> wird
          </span>
          <span>
            <i className="dot bad" /> üben
          </span>
          <span>
            <i className="dot none" /> neu
          </span>
        </div>
      </section>

      <input
        className="search"
        placeholder="Land oder Hauptstadt suchen …"
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />

      <div className="country-list">
        {list.map((c) => (
          <button key={c.iso2} className="country-row" onClick={() => setDetail(c)}>
            <img src={c.flag} alt="" loading="lazy" />
            <span className="row-text">
              <b>{c.name}</b>
              <small>{c.capital}</small>
            </span>
            <span className="dots">
              {MODE_KEYS.map((m) => (
                <i key={m} className={`dot ${boxClass(cards[`${m}:${c.iso2}`])}`} title={MODES[m].label} />
              ))}
            </span>
          </button>
        ))}
        {list.length === 0 && <p className="hint">Nichts gefunden.</p>}
      </div>

      <button className="link-btn" onClick={onReset}>
        Fortschritt zurücksetzen
      </button>

      {detail && (
        <div className="overlay" onClick={() => setDetail(null)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <InfoCard country={detail} />
            <CountryMap world={world} country={detail} />
            <button className="primary" onClick={() => setDetail(null)}>
              Schließen
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// App
// ------------------------------------------------------------------

export default function App() {
  const [data, setData] = useState(loadData);
  const [screen, setScreen] = useState('home'); // home | quiz | result | progress
  const [queue, setQueue] = useState([]);
  const [lastType, setLastType] = useState('normal');
  const [results, setResults] = useState([]);
  const [roundId, setRoundId] = useState(0);
  const world = useWorld();

  useEffect(() => saveData(data), [data]);

  const setSettings = (patch) => setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }));

  const start = (type) => {
    const cands = getCandidates(data.settings, world, data.cards);
    const length = data.settings.length;
    let q = type === 'weak' ? buildWeakRound(cands, length) : [];
    if (q.length === 0) {
      type = 'normal'; // keine Schwächen mehr? Dann normale Runde
      q = buildRound(cands, length);
    }
    if (q.length === 0) return;
    // Antwortart pro Frage festlegen
    const style = data.settings.answer;
    q = q.map((c) => ({
      ...c,
      input:
        style === 'type' || (style === 'auto' && c.st && c.st.box >= AUTO_TYPE_FROM_BOX) ? 'type' : 'choice',
    }));
    // Flaggen vorladen, damit's auch bei wackeligem Netz flüssig läuft
    q.forEach((c) => {
      const img = new Image();
      img.src = c.country.flag;
    });
    setLastType(type);
    setQueue(q);
    setRoundId((n) => n + 1);
    setScreen('quiz');
  };

  const onAnswer = (card, correct, { assisted = false } = {}) => {
    setData((d) => {
      const now = Date.now();
      const prev = d.cards[card.key];
      let box;
      if (!correct) box = 0;
      else if (assisted) box = prev ? Math.max(prev.box, 1) : 1; // mit Tipp: kein Aufstieg
      else box = prev ? Math.min(prev.box + 1, 5) : 2;
      const st = {
        box,
        due: now + INTERVALS[box] * DAY,
        seen: (prev?.seen || 0) + 1,
        right: (prev?.right || 0) + (correct ? 1 : 0),
        wrong: (prev?.wrong || 0) + (correct ? 0 : 1),
      };
      const stats = { ...d.stats };
      const today = dayKey();
      if (stats.day !== today) {
        stats.streak = stats.day === dayKey(-1) ? stats.streak + 1 : 1;
        stats.day = today;
        stats.dayAnswered = 0;
        stats.dayCorrect = 0;
      }
      stats.dayAnswered += 1;
      if (correct) stats.dayCorrect += 1;
      return { ...d, cards: { ...d.cards, [card.key]: st }, stats };
    });
  };

  const reset = () => {
    if (window.confirm('Wirklich den gesamten Lernfortschritt löschen?')) {
      setData((d) => ({ ...DEFAULT_DATA, settings: d.settings }));
    }
  };

  return (
    <div className="app">
      <style>{CSS}</style>
      {screen === 'home' && (
        <Home
          data={data}
          world={world}
          setSettings={setSettings}
          onStart={start}
          onProgress={() => setScreen('progress')}
        />
      )}
      {screen === 'quiz' && (
        <Quiz
          key={roundId}
          initialQueue={queue}
          world={world}
          cards={data.cards}
          onAnswer={onAnswer}
          onDone={(r) => {
            setResults(r);
            setScreen(r.length ? 'result' : 'home');
          }}
        />
      )}
      {screen === 'result' && (
        <Result results={results} onAgain={() => start(lastType)} onHome={() => setScreen('home')} />
      )}
      {screen === 'progress' && (
        <Progress data={data} world={world} onBack={() => setScreen('home')} onReset={reset} />
      )}
    </div>
  );
}

// ------------------------------------------------------------------
// Styles (mobil zuerst)
// ------------------------------------------------------------------

const CSS = `
* { box-sizing: border-box; }
body { margin: 0; background: #F3F5F9; }
.app {
  --navy: #1F2A44; --accent: #FF5722; --green: #2E9E5B; --red: #D64545;
  --amber: #E8A317; --muted: #6B7385; --card: #FFFFFF; --line: #E3E7EF;
  font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  color: var(--navy); max-width: 560px; margin: 0 auto; min-height: 100dvh;
  padding: 16px 16px 40px; -webkit-tap-highlight-color: transparent;
}
.screen { display: flex; flex-direction: column; gap: 14px; }
h1 { margin: 0 0 12px; font-size: 26px; }
h2 { margin: 0; font-size: 20px; line-height: 1.3; }
h3 { margin: 14px 0 8px; font-size: 13px; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
h3:first-child { margin-top: 0; }
.accent { color: var(--accent); }

.hero { background: var(--navy); color: #fff; border-radius: 18px; padding: 18px; }
.hero.center { text-align: center; }
.hero p { margin: 6px 0 0; opacity: .9; }
.stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 12px; }
.stat { background: rgba(255,255,255,.1); border-radius: 12px; padding: 10px 6px; text-align: center; }
.stat-num { display: block; font-size: 20px; font-weight: 700; }
.stat-label { font-size: 12px; opacity: .8; }
.result-num { font-size: 48px; font-weight: 800; }

.bar { flex: 1; height: 8px; border-radius: 99px; background: rgba(127,140,160,.25); overflow: hidden; }
.bar > div { height: 100%; background: var(--accent); border-radius: 99px; transition: width .3s; }

.panel { background: var(--card); border-radius: 18px; padding: 16px; border: 1px solid var(--line); }
.chips { display: flex; flex-wrap: wrap; gap: 8px; }
.chip { border: 1px solid var(--line); background: #fff; color: var(--navy); border-radius: 99px; padding: 8px 14px; font-size: 15px; cursor: pointer; }
.chip.active { background: var(--navy); color: #fff; border-color: var(--navy); }

button { font: inherit; }
.primary, .secondary { border: none; border-radius: 14px; padding: 15px; font-size: 17px; font-weight: 700; cursor: pointer; }
.primary { background: var(--accent); color: #fff; }
.primary:disabled { opacity: .5; cursor: default; }
.primary.big { font-size: 19px; padding: 18px; }
.secondary { background: #fff; color: var(--navy); border: 1px solid var(--line); }
.link-btn { background: none; border: none; color: var(--muted); text-decoration: underline; cursor: pointer; padding: 10px; }
.hint { margin: -6px 0 0; text-align: center; color: var(--muted); font-size: 14px; }
.feedback .hint { margin: 0; }

.topbar { display: flex; align-items: center; gap: 12px; }
.topbar-title { font-size: 18px; }
.icon-btn { width: 40px; height: 40px; flex: none; border-radius: 12px; border: 1px solid var(--line); background: #fff; font-size: 18px; cursor: pointer; color: var(--navy); }
.counter { font-weight: 700; color: var(--muted); min-width: 44px; text-align: right; }

.qcard { background: var(--card); border-radius: 18px; padding: 16px; border: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px; }
.tags { display: flex; gap: 6px; flex-wrap: wrap; }
.tag { font-size: 12px; font-weight: 600; background: #EEF1F6; color: var(--muted); border-radius: 99px; padding: 4px 10px; }
.tag.new { background: #FFE9E1; color: var(--accent); }
.big-flag { width: 100%; max-height: 220px; object-fit: contain; border-radius: 8px; }

.map-box { background: #DCEFF7; border-radius: 12px; overflow: hidden; }
.map-box.placeholder { padding: 40px 16px; text-align: center; color: var(--muted); font-size: 14px; }

.options { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.opt { position: relative; min-height: 64px; padding: 12px 10px 12px 30px; border-radius: 14px; border: 2px solid var(--line); background: #fff; color: var(--navy); font-size: 16px; font-weight: 600; cursor: pointer; text-align: left; line-height: 1.25; transition: transform .1s; }
.opt:active:not(:disabled) { transform: scale(.97); }
.opt-num { position: absolute; left: 10px; top: 10px; font-size: 11px; color: var(--muted); }
.opt.correct { background: var(--green); border-color: var(--green); color: #fff; }
.opt.correct .opt-num, .opt.wrong .opt-num { color: rgba(255,255,255,.8); }
.opt.wrong { background: var(--red); border-color: var(--red); color: #fff; }
.opt.dim { opacity: .45; }
.opt:disabled { cursor: default; }

.feedback { border-radius: 18px; padding: 16px; display: flex; flex-direction: column; gap: 12px; border: 2px solid; background: #fff; animation: pop .2s ease-out; }
.feedback.ok { border-color: var(--green); }
.feedback.bad { border-color: var(--red); }
.feedback-title { font-size: 20px; font-weight: 800; }
@keyframes pop { from { transform: translateY(8px); opacity: 0; } to { transform: none; opacity: 1; } }

.info { display: flex; gap: 12px; align-items: flex-start; }
.info-flag { width: 72px; flex: none; border-radius: 4px; border: 1px solid var(--line); }
.info-name { font-weight: 800; font-size: 17px; }
.info-capital { margin-top: 2px; }
.info-sub { color: var(--muted); font-size: 13px; margin-top: 2px; }
.info-note { margin-top: 6px; font-size: 14px; background: #FFF6E0; border-radius: 8px; padding: 6px 8px; }

.mistake { display: flex; gap: 8px; align-items: flex-start; padding: 10px 0; border-top: 1px solid var(--line); }
.mistake:first-of-type { border-top: none; }

.mode-stat { margin-bottom: 12px; }
.mode-stat-head { display: flex; justify-content: space-between; font-weight: 600; margin-bottom: 6px; }
.legend { display: flex; gap: 14px; flex-wrap: wrap; font-size: 13px; color: var(--muted); }
.legend span { display: inline-flex; align-items: center; gap: 5px; }

.search { width: 100%; padding: 13px 14px; border-radius: 12px; border: 1px solid var(--line); font-size: 16px; }
.country-list { display: flex; flex-direction: column; background: #fff; border-radius: 18px; border: 1px solid var(--line); overflow: hidden; }
.country-row { display: flex; align-items: center; gap: 12px; padding: 10px 14px; background: none; border: none; border-top: 1px solid var(--line); cursor: pointer; text-align: left; color: var(--navy); }
.country-row:first-child { border-top: none; }
.country-row img { width: 36px; border-radius: 3px; border: 1px solid var(--line); }
.row-text { flex: 1; display: flex; flex-direction: column; }
.row-text small { color: var(--muted); }
.dots { display: flex; gap: 4px; }
.dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; }
.dot.good { background: var(--green); }
.dot.mid { background: var(--amber); }
.dot.bad { background: var(--red); }
.dot.none { background: transparent; border: 1.5px solid #B9C0CE; }

.overlay { position: fixed; inset: 0; background: rgba(15,20,35,.55); display: flex; align-items: flex-end; justify-content: center; z-index: 10; }
.modal { background: #fff; width: 100%; max-width: 560px; border-radius: 20px 20px 0 0; padding: 18px 16px 24px; display: flex; flex-direction: column; gap: 14px; animation: pop .2s ease-out; }

.chip-hint { margin: 8px 0 0; font-size: 13px; color: var(--muted); }

.type-answer { background: var(--card); border-radius: 18px; padding: 16px; border: 1px solid var(--line); display: flex; flex-direction: column; gap: 12px; }
.slots { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 14px; }
.slot-word { display: inline-flex; gap: 3px; align-items: flex-end; }
.slot { width: 26px; height: 34px; border-bottom: 3px solid #B9C0CE; display: inline-flex; align-items: center; justify-content: center; font-size: 20px; font-weight: 700; text-transform: uppercase; }
.slot.given { color: var(--accent); border-color: var(--accent); }
.slot.typed { color: var(--navy); border-color: var(--navy); }
.slot.right { color: var(--green); border-color: var(--green); }
.slot.reveal { color: var(--red); border-color: var(--red); }
.slot-sep { font-size: 20px; font-weight: 700; padding: 0 1px 4px; color: var(--muted); }
.slot-count { text-align: center; font-size: 12px; color: var(--muted); margin-top: -4px; }
.type-input { width: 100%; padding: 14px; font-size: 18px; border-radius: 12px; border: 2px solid var(--line); }
.type-input:focus { outline: none; border-color: var(--navy); }
.type-input:disabled { background: #F3F5F9; }
.type-buttons { display: grid; grid-template-columns: 1fr 1.4fr; gap: 10px; }
.type-answer .hint { margin: 0; }
.typo { margin: 0; font-size: 15px; }
.typo s { color: var(--red); }

@media (max-width: 380px) {
  .slot { width: 21px; height: 30px; font-size: 17px; }
}

@media (min-width: 600px) {
  .app { padding-top: 32px; }
  .overlay { align-items: center; }
  .modal { border-radius: 20px; }
}
`;
