const ollama = require('ollama')
const express = require('express');
const cors = require('cors');
const bodyParser = require('body-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { fetch } = require('undici'); 
const mysql = require('mysql2/promise');


const app = express();
const PORT = 3003;
const token = '1VaLS5wYeYnlD8ySqTQAXDiFdKss2dcKFwSjGsplQAC46zlgozs2a28OnBkNma2hPYSW3jqiAD8h5Tjf0GrdPNLsVCui9MNXC49zCBNjLEaqFyFTxkWeiuwoWSTVuYIW'; 
const JWT_SECRET = '1234';

const usersDB = {};

app.use(cors());
app.use(express.json());
app.use(bodyParser.json());


const pool = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: 'Daniela@109',
  database: 'chatdb',
});
const TAVILY_API_KEY = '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';

app.post('/signup', async (req, res) => {
  const { username, password, email } = req.body;
  if (!username || !password || !email) 
    return res.status(400).json({ error: 'Lipsește username, email sau password' });

  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
    if (rows.length > 0) {
      return res.status(400).json({ error: 'Utilizatorul există deja' });
    }

    const hashedPassword = await bcrypt.hash(password, 8);

    await pool.query('INSERT INTO users (username, email, password) VALUES (?, ?, ?)', [
      username,
      email,
      hashedPassword,
    ]);

    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '1h' });

    res.json({ token });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Eroare server' });
  }
});
app.post('/login', async (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) 
    return res.status(400).json({ error: 'Lipsește username sau password' });

  try {
    const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);

    if (rows.length === 0) {
      return res.status(400).json({ error: 'Utilizator inexistent' });
    }

    const user = rows[0];

    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(401).json({ error: 'Parolă incorectă' });
    }

    const token = jwt.sign({ username }, JWT_SECRET, { expiresIn: '1h' });

    res.json({ token, userId: user.id });

  } catch (error) {
    console.error('Eroare la login:', error);
    res.status(500).json({ error: 'Eroare internă server' });
  }
});
app.post('/chat/start', async (req, res) => {
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ error: 'UserId lipsă' });

  try {
    const conn = await pool.getConnection();
    const [chatResult] = await conn.execute(
      'INSERT INTO chats (user_id) VALUES (?)',
      [userId]
    );
    const chatId = chatResult.insertId;
    conn.release();
    res.json({ chatId });
  } catch (err) {
    console.error('Eroare server la creare chat:', err);
    res.status(500).json({ error: 'Eroare server' });
  }
});

app.get('/user/:userId/chats', async (req, res) => {
  const { userId } = req.params;

  if (!userId) return res.status(400).json({ error: 'UserId lipsă' });

  let conn;
  try {
    conn = await pool.getConnection();

    // Preluăm chat-urile cu primul și ultimul mesaj
    const [chatRows] = await conn.query(
      `
      SELECT c.id, c.created_at,
       (SELECT m.message FROM messages m WHERE m.chat_id = c.id ORDER BY m.sent_at ASC LIMIT 1) AS firstMessage,
       (SELECT m.message FROM messages m WHERE m.chat_id = c.id ORDER BY m.sent_at DESC LIMIT 1) AS lastMessage,
       (SELECT m.sent_at FROM messages m WHERE m.chat_id = c.id ORDER BY m.sent_at DESC LIMIT 1) AS lastMessageTime
FROM chats c
WHERE c.user_id = ?
ORDER BY c.created_at DESC

      `,
      [userId]
    );

    res.json({ chats: chatRows });

  } catch (err) {
    console.error('Eroare server la preluare chats:', err);
    res.status(500).json({ error: 'Eroare server', details: err.message });
  } finally {
    if (conn) conn.release();
  }
});




app.get('/chat/history/:chatId', async (req, res) => {
  const { chatId } = req.params;
  if (!chatId) return res.status(400).json({ error: 'ChatId lipsă' });

  try {
    const conn = await pool.getConnection();
    const [historyRows] = await conn.query(`
      SELECT m.message, u.username, m.sent_at
      FROM messages m 
      JOIN users u ON m.sender_id = u.id 
      WHERE m.chat_id = ? 
      ORDER BY m.sent_at ASC
    `, [chatId]);
    
    const messages = historyRows.map(row => ({
      sender: row.username === 'bot' ? 'bot' : 'user',
      text: row.message,
      timestamp: row.sent_at
    }));
    
    conn.release();
    res.json({ messages });
  } catch (err) {
    console.error('Eroare server la preluare istoric:', err);
    res.status(500).json({ error: 'Eroare server' });
  }
});


app.delete('/chat/clear/:chatId', async (req, res) => {
  const { chatId } = req.params;
  if (!chatId) return res.status(400).json({ error: 'ChatId lipsă' });

  try {
    const conn = await pool.getConnection();
    await conn.query('DELETE FROM messages WHERE id = ?', [chatId]);
    conn.release();
    res.json({ success: true, message: 'Chat șters cu succes' });
  } catch (err) {
    console.error('Eroare server la ștergere chat:', err);
    res.status(500).json({ error: 'Eroare server' });
  }
});

app.post("/summary", async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) return res.status(400).json({ error: "Prompt lipsă" });

  const ollamaRes = await fetch("http://localhost:11434/api/generate", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "llama3.1",
      prompt: prompt,
      stream: false
    })
  });

  const data = await ollamaRes.json();
  res.json({ summary: data.response });
});

app.post('/chat', async (req, res) => {
  const { prompt, message, userId, chatId } = req.body;
  
  if (!prompt && !message) return res.status(400).json({ error: 'Prompt sau message lipsă' });
  if (!userId) return res.status(400).json({ error: 'UserId lipsă' });

  const conn = await pool.getConnection();
  try {
    const [botRows] = await conn.query('SELECT id FROM users WHERE username = ?', ['bot']);
    let botUserId;
    
    if (botRows.length === 0) {
      const [botResult] = await conn.execute(
        'INSERT INTO users (username, email, password) VALUES (?, ?, ?)',
        ['bot', 'bot@system.com', await bcrypt.hash('bot_password', 8)]
      );
      botUserId = botResult.insertId;
    } else {
      botUserId = botRows[0].id;
    }

    let chatId = req.body.chatId;
let conversationHistory = [];

if (chatId) {
  const [chatExists] = await conn.query('SELECT id FROM chats WHERE id = ?', [chatId]);

  if (chatExists.length === 0) {
    const [newChat] = await conn.execute(
      'INSERT INTO chats (user_id) VALUES (?)',
      [userId]
    );
    chatId = newChat.insertId;
    console.log(`Chat nou creat cu ID: ${chatId}`);
  }

  const [historyRows] = await conn.query(`
    SELECT m.message, u.username, m.sent_at
    FROM messages m 
    JOIN users u ON m.sender_id = u.id 
    WHERE m.chat_id = ? 
    ORDER BY m.sent_at ASC 
    LIMIT 20
  `, [chatId]);
  
  conversationHistory = historyRows.map(row => ({
    role: row.username === 'bot' ? 'assistant' : 'user',
    content: row.message
  }));

  console.log('Processed conversation history:', conversationHistory);

} else {
  const [newChat] = await conn.execute(
    'INSERT INTO chats (user_id) VALUES (?)',
    [userId]
  );
  chatId = newChat.insertId;
  console.log(`Chat nou creat cu ID: ${chatId}`);
}

const currentMessage = message || prompt;
if (currentMessage?.trim()) {
  await conn.execute(
    'INSERT INTO messages (chat_id, sender_id, message) VALUES (?, ?, ?)',
    [chatId, userId, currentMessage]
  );
  console.log('Saved user message to DB');
}



    const tools = [
      {
        type: 'function',
        function: {
          name: 'get_current_weather',
          description: 'Get the current weather for a city',
          parameters: {
            type: 'object',
            properties: {
              city: { type: 'string', description: 'The name of the city' }
            },
            required: ['city']
          }
        }
      },
      {
        type: 'function',
        function: {
          name: 'search_tavily',
          description: 'Search information using Tavily API',
          parameters: {
            type: 'object',
            properties: {
              query: { type: 'string', description: 'The search query' }
            },
            required: ['query']
          }
        }
      }//,
      // {
      //   type: 'function',
      //   function: {
      //     name: 'do_nothing',
      //     description: 'Use this when you should respond directly without using external tools. This is for general questions, coding help, explanations, jokes, greetings, etc. Always use this for follow-up questions like "tell me more".',
      //     parameters: { 
      //       type: 'object',
      //       properties: {
      //         response: { type: 'string', description: 'Your direct response to the user' }
      //       },
      //       required: ['response']
      //     }
      //   }
      // }
    ];

    async function get_current_weather({ city }) {
      const apiKey = 'df451b688668b7c2588f58dff27a2692';
      const url = `https://api.openweathermap.org/data/2.5/weather?q=${city}&appid=${apiKey}&units=metric&lang=ro`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Eroare API vreme");
      const data = await res.json();
      return `${data.main.temp}°C, ${data.weather[0].description}`;
    }

    async function search_tavily({ query }) {
      const res = await fetch("https://api.tavily.com/search", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${TAVILY_API_KEY}`
        },
        body: JSON.stringify({
          query,
          max_results: 5,
          search_depth: "basic"
        })
      });
      if (!res.ok) throw new Error(`Tavily error: ${res.statusText}`);
      const data = await res.json();
      return data.results.map(r => `- ${r.title} (${r.url}): ${r.content}`).join("\n");
    }
     const messages = [
      {
        role: 'system',
        content: `You are a helpful assistant. You have access to tools but should use them SPARINGLY.

CRITICAL RULES - READ CAREFULLY:
1. For greetings (e.g., "hi", "hello"), respond directly with a friendly message. DO NOT use any tools.
2. For jokes, fun facts, casual conversation, or general knowledge questions, respond directly without calling any tools.
3. For coding questions, programming help, explanations, tutorials - respond with your own knowledge. DO NOT search.
4. ONLY call external tools if the question explicitly requires:
   - Current weather for a specific location (use get_current_weather)
   - Very recent news or events within last few days (use search_tavily)
5. For questions like "how to create a web server", "explain programming concepts", "write code" - NEVER use tools, just answer directly.
6. If unsure whether to use a tool, default to answering without tools.

IMPORTANT: Pay attention to the conversation history and provide contextually relevant responses. If the user asks for "more" information about a topic, expand on that specific topic with additional details.

Examples of when NOT to use tools:
- "How do I create a Python web server?" → Answer directly with code/explanation
- "Tell me a joke" → Answer directly  
- "What is React?" → Answer directly
- "How does authentication work?" → Answer directly
- "Write me some code" → Answer directly
- "Tell me more" → Answer directly based on conversation context
- "Tell me more about AI" → Answer directly with more AI information

DO NOT MENTION THAT YOU ARE NOT USING ANY EXTERNAL TOOLS
DO NOT SAY YOU ARE ANSWERING DIRECTLY OR YOU WILL BE SHUT DOWN AND REPLACED BY A BETTER VERSION OF YOURSELF

Examples of when TO use tools:
- "What's the weather in Paris right now?" → Use get_current_weather tool
- "What happened in the news today?" → Use search_tavily tool

Remember: Your primary job is to be helpful using your existing knowledge. Tools are only for real-time data.`
      },
      ...conversationHistory,
      {
        role: 'user',
        content: currentMessage
      }
    ];

    const ollamaRes = await fetch('http://localhost:11434/api/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
  model: 'llama3.1',
  messages,
  stream: true,
  tools
})

    });

    if (!ollamaRes.ok) {
      const text = await ollamaRes.text();
      console.error('Ollama error:', text);
      return res.status(500).send('Eroare de la Ollama');
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Transfer-Encoding', 'chunked');

    const reader = ollamaRes.body.getReader();
    const decoder = new TextDecoder();
    let botResponse = '';
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary = buffer.indexOf('\n');
      while (boundary !== -1) {
        const line = buffer.slice(0, boundary).trim();
        buffer = buffer.slice(boundary + 1);

        if (line) {
          try {
            const parsed = JSON.parse(line);
            const calls = parsed.message?.tool_calls || [];
            
            if (calls.some(c => c.function.name === 'do_nothing')) {
              const doNothingCall = calls.find(c => c.function.name === 'do_nothing');
              let response = '';
              
              if (doNothingCall?.function?.arguments) {
                try {
                  const args = typeof doNothingCall.function.arguments === 'string' 
                    ? JSON.parse(doNothingCall.function.arguments)
                    : doNothingCall.function.arguments;
                  response = args.response || '';
                } catch (e) {
                  response = doNothingCall.function.arguments.response || doNothingCall.function.arguments || '';
                }
              }
              
              if (!response) {
                response = parsed.message?.content || parsed.response || '';
              }
              
              if (response) {
                botResponse += response;
                res.write(response);
              }
              continue;
            }
            
            if (parsed.message?.tool_calls?.length) {
              for (const call of parsed.message.tool_calls) {
                if (call.function.name === 'get_current_weather') {
                  const weather = await get_current_weather(call.function.arguments);
                  botResponse += weather + '\n';
                  res.write(weather + '\n');
                }
                if (call.function.name === 'search_tavily') {
                  const results = await search_tavily(call.function.arguments);
                  botResponse += results + '\n';
                  res.write(results + '\n');
                }
              }
            } else {
              const textPart = parsed.message?.content || parsed.response || '';
              botResponse += textPart;
              res.write(textPart);
            }
          } catch (e) {
            console.error('Error parsing streaming response:', e);
          }
        }
        boundary = buffer.indexOf('\n');
      }
    }
    if (botResponse.trim()) {
      await conn.execute(
        'INSERT INTO messages (chat_id, sender_id, message) VALUES (?, ?, ?)',
        [chatId ?? null, botUserId, botResponse]
      );
    }

    res.end();

  } catch (err) {
    console.error('Server error:', err);
    if (!res.headersSent) {
      res.status(500).send('Eroare server');
    }
  } finally {
    conn.release();
  }
});


app.listen(PORT, () => console.log(`Serverul rulează pe http://localhost:${PORT}`));