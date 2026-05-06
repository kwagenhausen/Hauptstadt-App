import React, { useState, useEffect } from 'react';
import { Play, Plus, Users, Trophy, CheckCircle, XCircle, ArrowRight, LogOut } from 'lucide-react';
import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously, onAuthStateChanged } from 'firebase/auth';
import { getFirestore, collection, doc, setDoc, onSnapshot, deleteDoc, updateDoc } from 'firebase/firestore';

// --- DEINE FIREBASE KONFIGURATION ---
const firebaseConfig = {
  apiKey: "AIzaSyDS7Dq6toxf3v3ymtMhHkzfxRLA5xgv-g0",
  authDomain: "quizkopp-app.firebaseapp.com",
  projectId: "quizkopp-app",
  storageBucket: "quizkopp-app.firebasestorage.app",
  messagingSenderId: "844811366664",
  appId: "1:844811366664:web:c7a0e7ddf1666e19257cbd"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// --- HILFSFUNKTIONEN ---
const generateRoomCode = () => {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let result = '';
  for (let i = 0; i < 4; i++) {
    result += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return result;
};

// --- HAUPT-APP ---
export default function App() {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState(null); // 'host' | 'player' | 'host_setup'
  const [loading, setLoading] = useState(true);

  const [allRooms, setAllRooms] = useState([]);
  const [allPlayers, setAllPlayers] = useState([]);
  const [currentRoomCode, setCurrentRoomCode] = useState('');
  const [playerName, setPlayerName] = useState('');

  // 1. Anmeldung initialisieren
  useEffect(() => {
    const initAuth = async () => {
      try {
        await signInAnonymously(auth);
      } catch (err) {
        console.error("Auth Error:", err);
      }
    };
    initAuth();

    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  // 2. Echtzeit-Daten abrufen
  useEffect(() => {
    if (!user) return;

    const unsubRooms = onSnapshot(collection(db, 'rooms'), (snapshot) => {
      const rooms = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAllRooms(rooms);
    });

    const unsubPlayers = onSnapshot(collection(db, 'players'), (snapshot) => {
      const players = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setAllPlayers(players);
    });

    return () => {
      unsubRooms();
      unsubPlayers();
    };
  }, [user]);

  const activeRoom = allRooms.find(r => r.id === currentRoomCode);
  const playersInRoom = allPlayers.filter(p => p.roomCode === currentRoomCode).sort((a, b) => b.score - a.score);
  const myPlayerProfile = allPlayers.find(p => p.id === user?.uid);

  // --- HOST FUNKTIONEN ---
  const createRoom = async (questions) => {
    if (!user) return;
    const code = generateRoomCode();
    await setDoc(doc(db, 'rooms', code), {
      hostId: user.uid,
      status: 'lobby', // lobby, active, revealed, finished
      currentQuestionIndex: 0,
      questions: questions,
      createdAt: Date.now()
    });
    setCurrentRoomCode(code);
    setRole('host');
  };

  const startQuiz = async () => {
    if (!activeRoom) return;
    await updateDoc(doc(db, 'rooms', currentRoomCode), { status: 'active' });
  };

  const revealAnswer = async () => {
    if (!activeRoom) return;
    const currentQ = activeRoom.questions[activeRoom.currentQuestionIndex];
    
    for (const player of playersInRoom) {
      if (player.currentAnswer === currentQ.correctIndex) {
        await updateDoc(doc(db, 'players', player.id), { score: player.score + 1 });
      }
    }
    await updateDoc(doc(db, 'rooms', currentRoomCode), { status: 'revealed' });
  };

  const nextQuestion = async () => {
    if (!activeRoom) return;
    const isLastQuestion = activeRoom.currentQuestionIndex >= activeRoom.questions.length - 1;
    
    for (const player of playersInRoom) {
      await updateDoc(doc(db, 'players', player.id), { currentAnswer: null });
    }

    if (isLastQuestion) {
      await updateDoc(doc(db, 'rooms', currentRoomCode), { status: 'finished' });
    } else {
      await updateDoc(doc(db, 'rooms', currentRoomCode), { 
        status: 'active',
        currentQuestionIndex: activeRoom.currentQuestionIndex + 1 
      });
    }
  };

  const closeRoom = async () => {
    if (!activeRoom) return;
    await deleteDoc(doc(db, 'rooms', currentRoomCode));
    // Optional: Alle Spieler aus der DB löschen
    for (const player of playersInRoom) {
      await deleteDoc(doc(db, 'players', player.id));
    }
    setCurrentRoomCode('');
    setRole(null);
  };

  // --- SPIELER FUNKTIONEN ---
  const joinRoom = async (code, name) => {
    if (!user) return;
    const roomExists = allRooms.some(r => r.id === code.toUpperCase());
    if (!roomExists) {
      alert("Raum existiert nicht!");
      return;
    }
    
    await setDoc(doc(db, 'players', user.uid), {
      name: name,
      roomCode: code.toUpperCase(),
      score: 0,
      currentAnswer: null
    });
    
    setCurrentRoomCode(code.toUpperCase());
    setPlayerName(name);
    setRole('player');
  };

  const submitAnswer = async (optionIndex) => {
    if (!user || !activeRoom || activeRoom.status !== 'active') return;
    await updateDoc(doc(db, 'players', user.uid), { currentAnswer: optionIndex });
  };

  const leaveRoom = async () => {
    if (user && role === 'player') {
       await deleteDoc(doc(db, 'players', user.uid));
    }
    setCurrentRoomCode('');
    setRole(null);
  };

  if (loading) return <div className="min-h-screen bg-slate-900 text-white flex items-center justify-center">Lade PubQuiz...</div>;

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 font-sans selection:bg-indigo-500/30">
      <header className="bg-slate-800 border-b border-slate-700 p-4 shadow-md sticky top-0 z-10">
        <div className="max-w-4xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Trophy className="text-yellow-400" size={24} />
            <h1 className="text-xl font-bold bg-gradient-to-r from-yellow-400 to-amber-200 bg-clip-text text-transparent">
              QuizKopp Master
            </h1>
          </div>
          {role && (
            <button 
              onClick={role === 'host' ? closeRoom : leaveRoom}
              className="text-slate-400 hover:text-white flex items-center gap-1 text-sm bg-slate-700/50 px-3 py-1.5 rounded-md transition-colors"
            >
              {role === 'host' ? <XCircle size={16}/> : <LogOut size={16}/>}
              <span>{role === 'host' ? 'Quiz beenden' : 'Verlassen'}</span>
            </button>
          )}
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 py-8">
        {!role && <RoleSelection onHost={() => setRole('host_setup')} onJoin={joinRoom} />}
        {role === 'host_setup' && <HostSetup onCreate={createRoom} onCancel={() => setRole(null)} />}
        {role === 'host' && activeRoom && (
          <HostDashboard 
            room={activeRoom} 
            players={playersInRoom} 
            onStart={startQuiz} 
            onReveal={revealAnswer} 
            onNext={nextQuestion} 
          />
        )}
        {role === 'player' && activeRoom && (
          <PlayerDashboard 
            room={activeRoom} 
            player={myPlayerProfile} 
            onAnswer={submitAnswer} 
          />
        )}
        {role === 'player' && !activeRoom && currentRoomCode && (
          <div className="text-center py-20">
            <h2 className="text-2xl font-bold mb-4">Quiz wurde beendet</h2>
            <p className="text-slate-400 mb-8">Der Quizmaster hat den Raum geschlossen.</p>
            <button onClick={leaveRoom} className="bg-indigo-600 hover:bg-indigo-500 px-6 py-2 rounded-lg font-semibold transition-colors">
              Zurück zum Start
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

// --- KOMPONENTEN ---
function RoleSelection({ onHost, onJoin }) {
  const [code, setCode] = useState('');
  const [name, setName] = useState('');

  return (
    <div className="grid md:grid-cols-2 gap-8 max-w-3xl mx-auto mt-10">
      <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 shadow-xl">
        <h2 className="text-2xl font-bold mb-2 flex items-center gap-2">
          <Users className="text-indigo-400" /> Teilnehmer
        </h2>
        <p className="text-slate-400 mb-6 text-sm">Tritt einem bestehenden Pubquiz bei.</p>
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Raum-Code</label>
            <input type="text" maxLength={4} value={code} onChange={e => setCode(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-white uppercase focus:ring-2 focus:ring-indigo-500 font-mono text-lg tracking-widest" placeholder="z.B. A1B2"/>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Teamname</label>
            <input type="text" value={name} onChange={e => setName(e.target.value)} className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-indigo-500" placeholder="Dein Teamname"/>
          </div>
          <button onClick={() => onJoin(code, name)} disabled={!code || !name} className="w-full mt-4 bg-indigo-600 hover:bg-indigo-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-bold py-3 px-4 rounded-lg flex justify-center items-center gap-2">
            Beitreten <ArrowRight size={18} />
          </button>
        </div>
      </div>
      <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 shadow-xl flex flex-col justify-between">
        <div>
          <h2 className="text-2xl font-bold mb-2 flex items-center gap-2">
            <Play className="text-emerald-400" /> Quizmaster
          </h2>
          <p className="text-slate-400 mb-6 text-sm">Erstelle ein neues Quiz und lade deine Freunde ein.</p>
        </div>
        <button onClick={onHost} className="w-full mt-auto bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-3 px-4 rounded-lg flex justify-center items-center gap-2">
          Neues Quiz starten <Plus size={18} />
        </button>
      </div>
    </div>
  );
}

function HostSetup({ onCreate, onCancel }) {
  const [questions, setQuestions] = useState([
    { q: 'In welchem Jahr fiel die Berliner Mauer?', options: ['1987', '1988', '1989', '1990'], correctIndex: 2 }
  ]);

  const addQuestion = () => setQuestions([...questions, { q: '', options: ['', '', '', ''], correctIndex: 0 }]);
  const updateQuestion = (index, field, value) => { const newQ = [...questions]; newQ[index][field] = value; setQuestions(newQ); };
  const updateOption = (qIndex, optIndex, value) => { const newQ = [...questions]; newQ[qIndex].options[optIndex] = value; setQuestions(newQ); };
  const removeQuestion = (index) => setQuestions(questions.filter((_, i) => i !== index));
  const isFormValid = questions.length > 0 && questions.every(q => q.q.trim() !== '' && q.options.every(o => o.trim() !== ''));

  return (
    <div className="max-w-2xl mx-auto">
      <div className="flex justify-between items-center mb-6">
        <h2 className="text-2xl font-bold">Quiz Erstellen</h2>
        <button onClick={onCancel} className="text-slate-400 hover:text-white underline text-sm">Abbrechen</button>
      </div>
      <div className="space-y-8">
        {questions.map((q, qIndex) => (
          <div key={qIndex} className="bg-slate-800 p-6 rounded-xl border border-slate-700 relative">
            <button onClick={() => removeQuestion(qIndex)} className="absolute top-4 right-4 text-slate-500 hover:text-red-400"><XCircle size={20} /></button>
            <div className="mb-4 pr-8">
              <label className="block text-xs font-semibold text-slate-400 uppercase tracking-wider mb-1">Frage {qIndex + 1}</label>
              <input type="text" value={q.q} onChange={(e) => updateQuestion(qIndex, 'q', e.target.value)} placeholder="Wie lautet die Frage?" className="w-full bg-slate-900 border border-slate-700 rounded-lg p-3 text-white focus:outline-none focus:border-emerald-500"/>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {q.options.map((opt, optIndex) => (
                <div key={optIndex} className={`border rounded-lg p-1 flex items-center gap-2 ${q.correctIndex === optIndex ? 'border-emerald-500 bg-emerald-500/10' : 'border-slate-700 bg-slate-900'}`}>
                  <input type="radio" checked={q.correctIndex === optIndex} onChange={() => updateQuestion(qIndex, 'correctIndex', optIndex)} className="ml-3 cursor-pointer w-4 h-4 text-emerald-500 bg-slate-800 border-slate-600 focus:ring-emerald-500"/>
                  <input type="text" value={opt} onChange={(e) => updateOption(qIndex, optIndex, e.target.value)} placeholder={`Antwort ${optIndex + 1}`} className="bg-transparent border-none w-full text-sm p-2 focus:outline-none text-white"/>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-8 flex gap-4">
        <button onClick={addQuestion} className="flex-1 bg-slate-800 border border-slate-700 hover:bg-slate-700 text-white font-semibold py-3 px-4 rounded-lg flex justify-center items-center gap-2"><Plus size={18} /> Weitere Frage</button>
        <button onClick={() => onCreate(questions)} disabled={!isFormValid} className="flex-1 bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-bold py-3 px-4 rounded-lg">Raum eröffnen</button>
      </div>
    </div>
  );
}

function HostDashboard({ room, players, onStart, onReveal, onNext }) {
  const currentQ = room.questions[room.currentQuestionIndex];
  const totalQuestions = room.questions.length;
  const answeredCount = players.filter(p => p.currentAnswer !== null).length;

  if (room.status === 'lobby') {
    return (
      <div className="text-center py-10">
        <h2 className="text-3xl font-bold mb-2">Raum ist offen!</h2>
        <p className="text-slate-400 mb-8">Lass deine Gäste den Code auf ihrem Handy eingeben:</p>
        <div className="inline-block bg-slate-800 border-2 border-indigo-500 rounded-2xl p-8 mb-12 shadow-[0_0_30px_rgba(99,102,241,0.2)]">
          <span className="text-6xl font-mono font-bold tracking-[0.2em] text-white ml-4">{room.id}</span>
        </div>
        <div className="max-w-md mx-auto bg-slate-800 rounded-xl border border-slate-700 p-6 mb-8">
          <h3 className="text-lg font-semibold mb-4 flex items-center justify-center gap-2"><Users size={20} className="text-indigo-400"/> Wartende Teams ({players.length})</h3>
          <div className="flex flex-wrap justify-center gap-2">
            {players.length === 0 ? <span className="text-slate-500 text-sm">Warte auf Teilnehmer...</span> : players.map(p => <span key={p.id} className="bg-slate-700 text-sm px-3 py-1 rounded-full">{p.name}</span>)}
          </div>
        </div>
        <button onClick={onStart} disabled={players.length === 0} className="bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-700 text-white font-bold py-4 px-12 rounded-full text-xl shadow-lg">Quiz Starten</button>
      </div>
    );
  }

  if (room.status === 'finished') {
    return (
      <div className="max-w-2xl mx-auto py-10">
        <h2 className="text-4xl font-bold text-center mb-10 text-yellow-400 flex justify-center items-center gap-3"><Trophy size={40} /> Endstand <Trophy size={40} /></h2>
        <div className="space-y-3">
          {players.map((p, index) => (
            <div key={p.id} className={`flex items-center justify-between p-4 rounded-xl border ${index === 0 ? 'bg-yellow-500/10 border-yellow-500/50' : 'bg-slate-800 border-slate-700'}`}>
              <div className="flex items-center gap-4"><span className="text-2xl font-bold w-8 text-center text-slate-400">{index + 1}.</span><span className="text-xl font-semibold">{p.name}</span></div>
              <span className="text-2xl font-mono font-bold bg-slate-900 px-4 py-1 rounded-lg">{p.score} <span className="text-sm text-slate-400">Pkt.</span></span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid md:grid-cols-3 gap-8">
      <div className="md:col-span-2 space-y-6">
        <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 relative overflow-hidden">
          <p className="text-indigo-400 font-semibold mb-2 text-sm uppercase">Frage {room.currentQuestionIndex + 1} von {totalQuestions}</p>
          <h2 className="text-3xl font-bold mb-8">{currentQ.q}</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            {currentQ.options.map((opt, i) => {
              const isCorrect = room.status === 'revealed' && i === currentQ.correctIndex;
              const isWrong = room.status === 'revealed' && i !== currentQ.correctIndex;
              let bgClass = "bg-slate-700 border-slate-600";
              if (isCorrect) bgClass = "bg-emerald-500/20 border-emerald-500 text-emerald-100";
              if (isWrong) bgClass = "opacity-40 bg-slate-800 border-slate-700";
              const pickCount = players.filter(p => p.currentAnswer === i).length;
              return (
                <div key={i} className={`p-4 rounded-xl border-2 ${bgClass} flex justify-between items-center`}>
                  <span className="font-medium text-lg">{opt}</span>
                  {room.status === 'revealed' && pickCount > 0 && <span className="bg-slate-900/50 px-2 py-1 rounded-md text-sm font-mono">{pickCount}x</span>}
                  {isCorrect && <CheckCircle className="text-emerald-500" />}
                </div>
              );
            })}
          </div>
        </div>
        <div className="flex gap-4">
          {room.status === 'active' ? (
             <button onClick={onReveal} className="flex-1 bg-indigo-600 hover:bg-indigo-500 text-white font-bold py-4 rounded-xl text-lg shadow-lg">Auflösen & Auswerten</button>
          ) : (
            <button onClick={onNext} className="flex-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-4 rounded-xl text-lg flex justify-center items-center gap-2">{room.currentQuestionIndex >= totalQuestions - 1 ? 'Ergebnis anzeigen' : 'Nächste Frage'} <ArrowRight size={20}/></button>
          )}
        </div>
      </div>
      <div className="bg-slate-800 p-6 rounded-2xl border border-slate-700 h-fit">
        <h3 className="text-lg font-bold mb-4 border-b border-slate-700 pb-2">Status ({answeredCount}/{players.length})</h3>
        <div className="space-y-3">
          {players.map(p => (
            <div key={p.id} className="flex justify-between items-center text-sm">
              <span className="font-medium">{p.name}</span>
              <div className="flex items-center gap-3">
                {room.status === 'active' ? (p.currentAnswer !== null ? <CheckCircle size={16} className="text-emerald-400" /> : <span className="w-4 h-4 rounded-full border-2 border-slate-600 animate-pulse" />) : (p.currentAnswer === currentQ.correctIndex ? <span className="text-emerald-400 font-bold">+1</span> : <span className="text-slate-500">0</span>)}
                <span className="font-mono bg-slate-900 px-2 py-0.5 rounded text-slate-300">{p.score}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function PlayerDashboard({ room, player, onAnswer }) {
  if (!player) return <div>Lade Spielerdaten...</div>;
  if (room.status === 'lobby') {
    return (
      <div className="text-center py-20 max-w-md mx-auto">
        <div className="bg-slate-800 p-8 rounded-2xl border border-slate-700 shadow-xl">
          <div className="w-16 h-16 bg-indigo-500/20 text-indigo-400 rounded-full flex items-center justify-center mx-auto mb-6"><CheckCircle size={32} /></div>
          <h2 className="text-2xl font-bold mb-2">Erfolgreich beigetreten!</h2>
          <p className="text-slate-300">Warte darauf, dass der Quizmaster das Spiel startet...</p>
        </div>
      </div>
    );
  }
  if (room.status === 'finished') {
    return (
      <div className="text-center py-20 max-w-md mx-auto">
         <Trophy size={64} className="mx-auto text-yellow-400 mb-6" />
         <h2 className="text-3xl font-bold mb-2">Quiz Beendet!</h2>
         <p className="text-xl text-slate-300">Dein Score: <strong className="text-white text-3xl ml-2">{player.score}</strong></p>
      </div>
    );
  }

  const currentQ = room.questions[room.currentQuestionIndex];
  const hasAnswered = player.currentAnswer !== null;

  return (
    <div className="max-w-md mx-auto">
       <div className="flex justify-between items-end mb-6">
         <span className="text-indigo-400 font-semibold text-sm uppercase tracking-wide">Frage {room.currentQuestionIndex + 1}</span>
         <span className="bg-slate-800 border border-slate-700 px-3 py-1 rounded-lg text-sm font-mono">Score: {player.score}</span>
       </div>
       <h2 className="text-2xl font-bold mb-8">{currentQ.q}</h2>
       {room.status === 'active' && !hasAnswered && (
         <div className="grid gap-3">
           {currentQ.options.map((opt, i) => (
             <button key={i} onClick={() => onAnswer(i)} className="w-full text-left bg-slate-800 hover:bg-indigo-600 border border-slate-700 hover:border-indigo-500 p-5 rounded-xl text-lg font-medium shadow-md">
               {opt}
             </button>
           ))}
         </div>
       )}
       {room.status === 'active' && hasAnswered && (
         <div className="bg-slate-800 border border-slate-700 p-8 rounded-2xl text-center"><CheckCircle size={48} className="mx-auto text-emerald-400 mb-4" /><h3 className="text-xl font-bold">Antwort eingeloggt!</h3></div>
       )}
       {room.status === 'revealed' && (
         <div className={`p-8 rounded-2xl text-center border-2 ${player.currentAnswer === currentQ.correctIndex ? 'bg-emerald-500/10 border-emerald-500' : 'bg-red-500/10 border-red-500'}`}>
           {player.currentAnswer === currentQ.correctIndex ? (
             <><CheckCircle size={48} className="mx-auto text-emerald-400 mb-4" /><h3 className="text-2xl font-bold text-emerald-400">Richtig!</h3></>
           ) : (
             <><XCircle size={48} className="mx-auto text-red-400 mb-4" /><h3 className="text-2xl font-bold text-red-400 mb-2">Leider falsch.</h3><p className="text-red-200/70">Richtige Antwort: <strong>{currentQ.options[currentQ.correctIndex]}</strong></p></>
           )}
         </div>
       )}
    </div>
  );
}