import React, { useState, useRef, useEffect } from 'react';
import './App.css';
import { usePorcupine } from "@picovoice/porcupine-react";

const accessKey = "4FRDc4HAdtRGL3D1/rhfOD2qnHvwI4iyx3zwsIkHAKgwTtlE6q6L3Q=="; 
const keyword = [{ publicPath: "hey-barbie_en_wasm_v3_0_0.ppn", label: "hey barbie" }];
const porcupineModel = { publicPath: "porcupine_params.pv" };

function App({ token, userId, onLogout }) {
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [selectedConvId, setSelectedConvId] = useState(null);
  const [wakeWordDetected, setWakeWordDetected] = useState(false);
  const [isBotTyping, setIsBotTyping] = useState(false);
  const [micReady, setMicReady] = useState(false);
  const [chatId, setChatId] = useState(localStorage.getItem("chatId") || null);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  const recognitionRef = useRef(null);
  const messagesEndRef = useRef(null);

  const { keywordDetection, isLoaded, isListening, error: porcupineError, init, start } = usePorcupine();

  useEffect(() => {
    const initializePorcupine = async () => {
      try {
        await init(accessKey, keyword, porcupineModel);
        console.log('Porcupine initialized.');
        setMicReady(true);
      } catch (err) {
        console.error('Porcupine failed to initialize:', err);
      }
    };
    initializePorcupine();
  }, [init]);

  useEffect(() => {
    if (keywordDetection !== null) setWakeWordDetected(true);
  }, [keywordDetection]);

  const startListening = async () => {
    try {
      if (!isLoaded) return;
      if (!isListening) await start();
    } catch (err) {
      console.error("Error starting Porcupine:", err);
    }
  };

  // Speech recognition triggered by wake word
  useEffect(() => {
    if (!wakeWordDetected) return;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) { alert("Browser does not support Speech Recognition."); setWakeWordDetected(false); return; }

    const recognition = new SpeechRecognition();
    recognitionRef.current = recognition;
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event) => {
      const transcript = event.results[event.results.length - 1][0].transcript;
      setPrompt(transcript);
      sendPromptToServer(transcript);
    };

    recognition.onerror = () => {
      setWakeWordDetected(false);
      if (!isListening) startListening();
    };

    recognition.onend = () => {
      setWakeWordDetected(false);
      if (!isListening) startListening();
    };

    try { recognition.start(); } catch { setWakeWordDetected(false); if (!isListening) startListening(); }
    return () => recognition.stop();
  }, [wakeWordDetected, isListening]);

  const scrollToBottom = () => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  useEffect(() => scrollToBottom(), [messages, isBotTyping]);

  const getUserChats = async () => {
    try {
      const res = await fetch(`http://localhost:3003/user/${userId}/chats`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await res.json();
      setConversations(data.chats || []);
      console.log(conversations);
    } catch { setConversations([]); }
  };

  const loadConversation = async (convId) => {
    setSelectedConvId(convId);
    setIsLoadingHistory(true);
    try {
      const res = await fetch(`http://localhost:3003/chat/history/${convId}`, {
        headers: { 'Authorization': `Bearer ${token}` },
      });
      const data = await res.json();
      setMessages(data.messages || []);
      setChatId(convId);
      localStorage.setItem("chatId", convId);
    } catch (err) { console.error('Failed to load conversation history:', err); }
    finally { setIsLoadingHistory(false); }
  };

  useEffect(() => { if (userId) getUserChats(); }, [userId]);

  const sendPromptToServer = async (text) => {
    if (!text.trim()) return;
    const newMsgs = [...messages, { sender: "user", text }];
    setMessages(newMsgs);
    setPrompt("");
    setIsBotTyping(true);

    try {
      const res = await fetch("http://localhost:3003/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ prompt: text, message: text, userId, chatId }),
      });

  if (!res.ok) throw new Error("Server error");

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let botText = "";

  // Adăugăm un mesaj gol inițial pentru bot
  const updatedMsgs = [...newMsgs, { sender: "bot", text: "" }];
  setMessages(updatedMsgs);
  setIsBotTyping(true);

  let firstCharReceived = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    // Decodăm chunk-ul primit
    const chunk = decoder.decode(value, { stream: true });

    for (const char of chunk) {
      if (!firstCharReceived) {
        setIsBotTyping(false); // primul caracter primit, încetăm să afișăm "typing..."
        firstCharReceived = true;
      }

      botText += char;

      // Actualizăm textul mesajului botului în timp real
      updatedMsgs[updatedMsgs.length - 1].text = botText;
      setMessages([...updatedMsgs]);

      // Pauză mică pentru animație fluentă
      await new Promise((r) => setTimeout(r, 10));
    }
  }
} catch (err) {
  console.error(err);
  setMessages([...newMsgs, { sender: "bot", text: "Network error." }]);
} finally {
  setIsBotTyping(false);
}

  };

  if (porcupineError) return <div>Porcupine error: {porcupineError.message}</div>;

  return (
    <div className="App">
      <div style={{ position: 'relative', width: '100%', marginBottom: '20px' }}>
        <h1 style={{ textAlign: 'center' }}>Chat cu Ollama</h1>
        <button 
          onClick={onLogout}
          style={{ position: 'absolute', right: 0, top: '50%', transform: 'translateY(-50%)', backgroundColor: '#6c757d', color: 'white', padding: '8px 16px', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >Logout</button>
      </div>

      {!micReady && <button onClick={startListening}>Activate Microphone</button>}
      {micReady && !isListening && <button onClick={startListening}>Start Wake Word Listening</button>}

      <div className="chat-container" style={{ display: 'flex', height: '80vh' }}>
        <div style={{ width: "250px", borderRight: "1px solid gray", overflowY: 'auto' }}>
          <h3>Previous Conversations</h3>
          {conversations.map(conv => (
            <div key={conv.id} onClick={() => loadConversation(conv.id)} style={{ padding: "10px", borderBottom: "1px solid #ccc", cursor: "pointer", backgroundColor: conv.id === selectedConvId ? "#eee" : "white" }}>
              <div style={{ fontSize: "12px", color: "gray" }}><strong>First message:</strong> {conv.firstMessage} ({conv.lastMessageTime})</div>
              
            </div>
          ))}
        </div>

        <div className="chat-main" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
          <div className="chat-box" style={{ flex: 1, overflowY: 'auto', padding: '10px' }}>
            {isLoadingHistory && <div style={{ textAlign: 'center', padding: '20px', color: '#888' }}>Loading conversation history...</div>}
            {messages.map((msg, i) => (
              <div key={i} className={`msg ${msg.sender}`} style={{ margin: '5px 0' }}>
                <strong>{msg.sender === 'user' ? 'You' : 'Bot'}:</strong> {msg.text}
              </div>
            ))}
            {isBotTyping && (
          <div className="loader">
            <span className="dot">.</span>
            <span className="dot">.</span>
            <span className="dot">.</span>
          </div>
        )}
        <div ref={messagesEndRef} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); sendPromptToServer(prompt); }} style={{ display: 'flex', padding: '10px', borderTop: '1px solid #ccc' }}>
            <input type="text" value={prompt} onChange={(e) => setPrompt(e.target.value)} style={{ flex: 1, padding: '8px' }} placeholder="Type a message..." />
            <button type="submit" style={{ marginLeft: '10px', padding: '8px 16px' }}>Send</button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default App;
