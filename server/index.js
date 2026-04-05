const express = require('express');
const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const socketIo = require('socket.io');
const http = require('http');
const qrcode = require('qrcode');
const cors = require('cors');
const fileUpload = require('express-fileupload');
const csvParser = require('csv-parser');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
require('dotenv').config({ path: path.join(process.cwd(), 'data', '.env') });
if (!process.env.MONGO_URI && !process.env.MONGODB_URI) {
    require('dotenv').config({ path: path.join(process.cwd(), '.env') }); // Fallback to root
}

const app = express();
const server = http.createServer(app);
const io = socketIo(server, { cors: { origin: "*" } });

const LOG_FILE = path.join(process.cwd(), 'server.log');
// if (fs.existsSync(LOG_FILE)) fs.unlinkSync(LOG_FILE);
fs.appendFileSync(LOG_FILE, `\n--- NEW SERVER START: ${new Date().toISOString()} ---\n`);

function logInfo(msg) {
    const timestamp = new Date().toISOString();
    const fullMsg = `[${timestamp}] ${msg}`;
    console.log(fullMsg);
    try { fs.appendFileSync(LOG_FILE, fullMsg + '\n'); } catch(e) {}
}

app.use(cors());
app.use(express.json());
app.use(fileUpload());

process.on('uncaughtException', (err) => {
    logInfo(`CRITICAL UNCAUGHT EXCEPTION: ${err.message}\n${err.stack}`);
});

process.on('unhandledRejection', (reason, p) => {
    logInfo(`CRITICAL UNHANDLED REJECTION: ${reason}`);
});

const PORT = 5000;
const DATA_DIR = path.join(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR);

const STATE_FILE = path.join(DATA_DIR, 'state.json');

const UserSchema = new mongoose.Schema({
    email: { type: String, required: true, unique: true },
    password: { type: String, required: true },
    expiresAt: { type: Date, default: null },
    isAdmin: { type: Boolean, default: false },
    createdAt: { type: Date, default: Date.now },
    lastLogin: { type: Date, default: null } // NEW FIELD
}, { bufferCommands: false });
const User = mongoose.model('User', UserSchema);

// MONGODB CONFIGURATION & VALIDATION
const MONGO_URI = (process.env.MONGO_URI || process.env.MONGODB_URI || 'YOUR_MONGODB_URI_HERE').trim();
const IS_VALID_URI = MONGO_URI !== 'YOUR_MONGODB_URI_HERE' && !MONGO_URI.includes('<username>');

if (IS_VALID_URI) {
    mongoose.connect(MONGO_URI, { 
        serverSelectionTimeoutMS: 5000,
        bufferCommands: false 
    })
      .then(async () => {
          logInfo('✅ Connected to Online MongoDB');
          // Seed SuperAdmin
          try {
              const adminExists = await User.findOne({ email: 'superadmin@gmail.com' });
              if (!adminExists) {
                  const superAdmin = new User({
                      email: 'superadmin@gmail.com',
                      password: '123456',
                      isAdmin: true,
                      expiresAt: null
                  });
                  await superAdmin.save();
                  logInfo('✅ SuperAdmin (superadmin@gmail.com) seeded successfully');
              }
          } catch(e) { console.error('Seeding error:', e); }
      })
      .catch(err => logInfo(`❌ MongoDB error: ${err.message}`));
} else {
    logInfo('⚠️  MONGODB WARNING: Using MOCK MODE because no valid MONGO_URI found.');
    logInfo('Please update your .env file with a real MongoDB Atlas URI.');
}

let appState = {
  contacts: [],
  currentIndex: 0,
  dailyLimit: 150,
  sentToday: 0,
  failedContacts: [],
  successfulContacts: [], // Added for success tracking
  lastSentDate: null,
  isPaused: false,
  isSending: false,
  campaigns: [], 
  logsHistory: [], // Added for cross-session log persistence
  slots: {
    morning: { limit: 50, sent: 0 },
    lunch: { limit: 100, sent: 0 },
    break: { limit: 50, sent: 0 },
    evening: { limit: 100, sent: 0 },
    night: { limit: 300, sent: 0 }
  },
  globalSent: [], // Track every number ever successfully messaged
  hourlySent: 0,
  currentHour: new Date().getHours(),
  currentCampaignId: null, // Keep track of active campaign
  currentMessage: '', // PERSISTENT MESSAGE TEXT
  currentImagePath: null, // PERSISTENT IMAGE PATH
  datasets: [] // Master Library: Immutable contact sets
};

if (fs.existsSync(STATE_FILE)) { 
    try {
        const LoadedState = JSON.parse(fs.readFileSync(STATE_FILE));
        appState = { ...appState, ...LoadedState }; // Merge safely
    } catch(e) { logInfo('Error loading state from file'); }
}
function saveState() { fs.writeFileSync(STATE_FILE, JSON.stringify(appState, null, 2)); }

io.on('connection', (socket) => {
    logInfo('Frontend client connected to socket');
    // Send current progress
    socket.emit('progress', { 
        current: appState.currentIndex, 
        total: appState.contacts.length,
        sentToday: appState.sentToday,
        failedCount: appState.failedContacts.length,
        dailyLimit: appState.dailyLimit,
        hourlySent: appState.hourlySent,
        slots: appState.slots
    });
    // Send persistent log history
    socket.emit('logs_history', appState.logsHistory || []);

    // IF WhatsApp is already ready, tell this client immediately
    if (client.info && client.info.wid) {
        socket.emit('ready', 'WhatsApp is connected');
        socket.emit('status', 'Connected');
    }
});

// Smart browser detection for packaged/standalone environment
function getBrowserPath() {
  if (typeof process.pkg === 'undefined') return undefined; // Let puppeteer use its own in dev

  const paths = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
  ];

  for (const p of paths) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

const client = new Client({
  authStrategy: new LocalAuth({
      dataPath: path.join(process.cwd(), '.wwebjs_auth') // Keep auth data outside EXE
  }),
  puppeteer: {
    headless: true,
    executablePath: getBrowserPath(),
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  }
});

function emitLog(msg) {
    if (!appState.logsHistory) appState.logsHistory = [];
    appState.logsHistory.unshift(msg);
    if (appState.logsHistory.length > 200) appState.logsHistory.pop();
    io.emit('log', msg);
    saveState();
}

logInfo('Initializing WhatsApp Client...');

client.on('qr', (qr) => {
  logInfo('QR Received! Generating Image...');
  qrcode.toDataURL(qr, (err, url) => {
    io.emit('qr', url);
    io.emit('status', 'Waiting for scan...');
  });
});

client.on('ready', () => {
  logInfo('WhatsApp Client is Ready!');
  io.emit('ready', 'WhatsApp is connected');
  io.emit('status', 'WhatsApp Connected');
});

client.on('authenticated', () => {
  logInfo('WhatsApp Authenticated');
  io.emit('authenticated', 'Authenticated');
});

client.on('auth_failure', (msg) => {
  logInfo(`Auth failure: ${msg}`);
  io.emit('error', 'Auth failure, restarting...');
});

client.on('disconnected', (reason) => {
  logInfo(`WhatsApp Disconnected: ${reason}`);
  io.emit('disconnected', 'WhatsApp Disconnected');
});

client.initialize()
  .then(() => {
    logInfo('Initialize call completed. Heartbeat active.');
    // Check state every 30 seconds to keep connection 'live'
    setInterval(async () => {
        try {
            const state = await client.getState();
            logInfo(`Live State Check: ${state}`);
            io.emit('status', state === 'CONNECTED' ? 'Connected' : `Status: ${state}`);
        } catch (e) {
            // State check might fail if not fully ready, ignore
        }
    }, 30000);

    // AUTO-RESUME LOGIC: If a campaign was running, restart it
    setTimeout(() => {
        if (appState.isSending && appState.contacts.length > 0) {
            logInfo('🔄 Auto-Resuming previous campaign on startup...');
            emitLog('🔄 [AUTO-RESUME] System restarted. Resuming your campaign automatically...');
            const imagePath = path.join(DATA_DIR, 'upload.jpg');
            processQueue(appState.currentMessage, imagePath);
        }
    }, 15000); // Wait 15s for WhatsApp to settle
  })
  .catch(err => logInfo(`Initialize Error: ${err}`));

// WAKE LOCK LOGIC: Prevent Windows from sleeping
function preventSleep() {
    try {
        const { exec } = require('child_process');
        // This PowerShell command keeps the system awake by simulating 'System' and 'Display' activity
        // It's a non-destructive way to prevent sleep.
        exec('powershell -Command "$w=New-Object -ComObject WScript.Shell; while($true){$w.SendKeys(\'{SCROLLLOCK}\');$w.SendKeys(\'{SCROLLLOCK}\');Start-Sleep -Seconds 60}"', (err) => {
            if (err) logInfo(`Wake lock error: ${err.message}`);
        });
        logInfo('🚀 Wake Lock engaged: System will not sleep while app is running.');
    } catch (e) {
        logInfo(`Wake lock failed: ${e.message}`);
    }
}
preventSleep();

// Send message logic
async function sendMessage(contact, text, mediaPath) {
  try {
    let num = String(contact.number).replace(/\D/g, '');
    // Auto-prefix Indian country code if missing (10 digits)
    if (num.length === 10) num = '91' + num;
    
    const chatId = num.includes('@c.us') ? num : `${num}@c.us`;
    
    // First check if number is on WhatsApp
    const isRegistered = await client.isRegisteredUser(chatId);
    if (!isRegistered) {
        logInfo(`Not a WhatsApp number: ${contact.number}`);
        return false;
    }

    const message = text.replace(/{name}/g, contact.name);
    if (mediaPath && fs.existsSync(mediaPath)) {
      const media = MessageMedia.fromFilePath(mediaPath);
      await client.sendMessage(chatId, media, { caption: message });
    } else {
      await client.sendMessage(chatId, message);
    }
    return true;
  } catch (error) {
    if (error.message.includes('detached Frame')) {
        logInfo('CRITICAL: Browser connection lost (Detached Frame). Stopping.');
        stopRequested = true;
        io.emit('log', '❌ CRITICAL ERROR: Browser connection lost. Please use START_SYSTEM.bat to restart.');
    }
    logInfo(`Error sending message to ${contact.number}: ${error}`);
    return false;
  }
}

let stopRequested = false;

function getCurrentSlot() {
  const hour = new Date().getHours();
  if (hour >= 6 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 14) return 'lunch';
  if (hour >= 14 && hour < 16) return 'break';
  if (hour >= 16 && hour < 19) return 'evening';
  if (hour >= 19 && hour < 24) return 'night';
  return null;
}

async function processQueue(messageText, imagePath) {
  appState.isSending = true;
  stopRequested = false;
  const isTesting = appState.isTestingMode || false;
  
  // Find current campaign object
  const currentCampaign = appState.campaigns && appState.campaigns.find(c => c.id === appState.currentCampaignId);

  io.emit('sending_status', { isSending: true });
  const today = new Date().toDateString();
  if (appState.lastSentDate !== today) {
    appState.sentToday = 0;
    appState.lastSentDate = today;
    Object.keys(appState.slots).forEach(k => appState.slots[k].sent = 0);
  }
  while (appState.contacts.length > 0 && !stopRequested) {
    // 🛡️ HOURLY LIMIT CHECK (40 per hour)
    const now = new Date();
    const currentHour = now.getHours();
    
    if (appState.currentHour !== currentHour) {
        appState.currentHour = currentHour;
        appState.hourlySent = 0;
        saveState();
    }

    if (appState.hourlySent >= 30) {
        const nextHour = new Date(now.getFullYear(), now.getMonth(), now.getDate(), currentHour + 1, 0, 5);
        const waitMs = nextHour.getTime() - now.getTime();
        emitLog(`🕒 Hourly limit (30) reached. Cooling down until next hour (${currentHour + 1}:00)...`);
        
        io.emit('progress', { 
            hourlySent: appState.hourlySent,
            isWaiting: true,
            nextSlotTime: nextHour.toISOString()
        });

        await new Promise(resolve => setTimeout(resolve, waitMs));
        continue; // Re-check after waiting
    }

    const contact = appState.contacts[0];
    
    // 🛡️ DEDUPLICATION CHECK (Campaign-specific & Global)
    const alreadySentInThisCampaign = currentCampaign && currentCampaign.sentNumbers && currentCampaign.sentNumbers.includes(contact.number);
    
    if (alreadySentInThisCampaign) {
        emitLog(`⏭️ Skipping ${contact.name} (${contact.number}) - Already sent in this campaign.`);
        appState.contacts.shift();
        continue;
    }

    if (appState.sentToday >= appState.dailyLimit) {
      logInfo('Daily limit reached.');
      appState.isSending = false;
      saveState();
      io.emit('sending_status', { isSending: false });
      return;
    }
    const slot = getCurrentSlot();
    if (slot && appState.slots[slot].sent >= appState.slots[slot].limit) {
      emitLog(`Slot ${slot} limit reached. Waiting...`);
      await new Promise(resolve => setTimeout(resolve, 60000)); 
      continue;
    }
    
    // Always take the first contact (index 0)
    // contact is already defined above
    logInfo(`Sending to ${contact.name} (${contact.number})...`);
    
    // LAYER 1: UNPREDICTABLE INDIVIDUAL DELAY
    // Testing Mode: 1-3 seconds | Human Mode: 10-35 seconds
    let preDelay = isTesting ? (500 + Math.random() * 2000) : (10000 + Math.random() * 25000); 
    const totalPreDelay = preDelay;
    emitLog(`🕒 ${isTesting ? '⚡ Fast-Track Wait' : '🕒 Random safety wait'}: ${Math.round(totalPreDelay/1000)}s...`);
    while (preDelay > 0 && !stopRequested) {
        const step = Math.min(preDelay, isTesting ? 1000 : 5000);
        await new Promise(resolve => setTimeout(resolve, step));
        preDelay -= step;
        if (preDelay > 0 && !isTesting) emitLog(`⏳ (Wait: ${Math.round(preDelay/1000)}s remaining...)`);
    }
    if (stopRequested) return;

    const success = await sendMessage(contact, messageText, imagePath);
    
    if (success) {
      appState.sentToday++;
      if (slot) appState.slots[slot].sent++;
      appState.successfulContacts.push(contact);
      
      // Update Campaign Persistence
      if (currentCampaign) {
          if (!currentCampaign.sentNumbers) currentCampaign.sentNumbers = [];
          currentCampaign.sentNumbers.push(contact.number);
      }

      if (!appState.globalSent) appState.globalSent = [];
      appState.globalSent.push(contact.number); // Record globally
      appState.hourlySent++; // Increment hourly count
      emitLog(`✅ Successfully sent to ${contact.name} (${contact.number})`);
    } else {
      logInfo(`Failed to send to ${contact.number}. Adding to failed list.`);
      appState.failedContacts.push(contact);
      
      // Update Campaign Persistence
      if (currentCampaign) {
          if (!currentCampaign.failedNumbers) currentCampaign.failedNumbers = [];
          currentCampaign.failedNumbers.push(contact.number);
      }
      
      emitLog(`⚠️ Failed to send to ${contact.name} (${contact.number}) - Skipped`);
    }

    // REMOVE the contact we just processed from the queue
    appState.contacts.shift();
    appState.currentIndex = 0; 
    
    io.emit('progress', { 
        current: 0,
        total: appState.contacts.length,
        sentToday: appState.sentToday,
        failedCount: appState.failedContacts.length,
        dailyLimit: appState.dailyLimit,
        hourlySent: appState.hourlySent,
        slots: appState.slots
    });
    io.emit('contacts_loaded', appState.contacts);
    
    saveState();

    // LAYER 2 & 3: SMART BATCHING WITH VARYING BREAKS
    // Skip batching in Testing Mode
    const nextBatchTarget = Math.floor(5 + Math.random() * 8); 
    if (!isTesting && appState.sentToday % nextBatchTarget === 0 && appState.contacts.length > 0) {
        // Randomized break duration (1-4 minutes)
        let bigBreak = Math.floor(60000 + Math.random() * 180000); 
        emitLog(`☕ Safety Break: Waiting ${Math.round(bigBreak/60000)}m ${Math.round((bigBreak%60000)/1000)}s to stay undetectable...`);
        while (bigBreak > 0 && !stopRequested) {
            const step = Math.min(bigBreak, 10000); // 10s steps for big breaks
            await new Promise(resolve => setTimeout(resolve, step));
            bigBreak -= step;
            if (bigBreak > 0) emitLog(`⏳ (Break: ${Math.round(bigBreak/60000)}m ${Math.round((bigBreak%60000)/1000)}s remaining...)`);
        }
    } else if (appState.contacts.length > 0 && !stopRequested) {
        // Small buffer delay between messages
        const postDelay = isTesting ? 1000 : (2000 + Math.random() * 3000);
        await new Promise(resolve => setTimeout(resolve, postDelay));
    }
  }
  appState.isSending = false;
  io.emit('sending_status', { isSending: false });
  if (stopRequested) {
    emitLog('⏹️ Automation Halted (Paused)');
  } else {
    emitLog('🎉 Bulk Automation Campaign Completed!');
  }
}

app.post('/upload-csv', (req, res) => {
  logInfo('Received CSV/TSV upload request');
  if (!req.files || !req.files.csvFile) {
    logInfo('Upload failed: No file');
    return res.status(400).send('No file uploaded');
  }
  const file = req.files.csvFile;
  const contacts = [];
  const stream = require('stream');
  const bufferStream = new stream.PassThrough();
  bufferStream.end(file.data);

  // Read first few bytes to check for tabs
  const content = file.data.toString().slice(0, 1000);
  const separator = content.includes('\t') && !content.includes(',') ? '\t' : ',';
  logInfo(`Using separator: ${separator === '\t' ? 'TAB' : 'COMMA'}`);

  bufferStream.pipe(csvParser({ separator })).on('data', (row) => {
      const keys = Object.keys(row);
      if (keys.length === 0) return;
      
      const nameKey = keys.find(k => k.toLowerCase().includes('name')) || keys[0];
      const numKey = keys.find(k => k.toLowerCase().includes('number') || k.toLowerCase().includes('contact') || k.toLowerCase().includes('phone')) || keys[1];
      
      let name = String(row[nameKey] || '').trim();
      let number = String(row[numKey] || '').replace(/\D/g, '');
      if (number) contacts.push({ name, number });
  }).on('end', () => {
      logInfo(`Parsing finished. Found ${contacts.length} valid contacts.`);
      
      // 💾 SAVE TO MASTER LIBRARY (Datasets)
      const fileName = req.files.csvFile.name || `Dataset ${new Date().toLocaleDateString()}`;
      const newDataset = {
          id: Date.now().toString(),
          name: fileName,
          contacts: [...contacts],
          count: contacts.length,
          createdAt: new Date().toISOString()
      };
      if (!appState.datasets) appState.datasets = [];
      appState.datasets.push(newDataset);

      appState.contacts = contacts;
      appState.currentIndex = 0;
      saveState();
      
      res.json({ count: contacts.length, dataset: newDataset });
      io.emit('contacts_loaded', contacts);
      io.emit('datasets_updated', appState.datasets); // Notify UI
  });
});

app.post('/upload-image', (req, res) => {
    logInfo('Received Image upload request');
    if (!req.files || !req.files.image) return res.status(400).send('No image uploaded');
    const image = req.files.image;
    const uploadPath = path.join(DATA_DIR, 'upload.jpg');
    image.mv(uploadPath, (err) => {
        if (err) {
            logInfo(`Image save error: ${err}`);
            return res.status(500).send(err);
        }
        res.json({ path: uploadPath });
    });
});

app.post('/start', (req, res) => {
  logInfo('Received START request');
  const { text, dailyLimit, quotas, name, testingMode } = req.body;
  if (quotas) appState.slots = quotas;
  appState.dailyLimit = dailyLimit || 300;
  appState.isTestingMode = !!testingMode;
  appState.currentMessage = text || '';
  logInfo(`Daily limit set to: ${appState.dailyLimit} | Testing: ${appState.isTestingMode}`);

  // AUTO-SAVE or RESUME Campaign
  let activeCampaign = appState.campaigns && appState.campaigns.find(c => c.name === name);
  
  if (!activeCampaign) {
    const newId = Date.now().toString();
    activeCampaign = {
        id: newId,
        name: name || `Campaign ${new Date().toLocaleString()}`,
        text,
        contactCount: appState.contacts.length,
        contacts: [...appState.contacts],
        sentNumbers: [],
        failedNumbers: [],
        hasImage: fs.existsSync(path.join(DATA_DIR, 'upload.jpg')),
        createdAt: new Date().toISOString()
    };
    if (!appState.campaigns) appState.campaigns = [];
    appState.campaigns.push(activeCampaign);
  }

  appState.currentCampaignId = activeCampaign.id;
  saveState();
  
  const imagePath = path.join(DATA_DIR, 'upload.jpg');
  processQueue(text, imagePath);
  res.json({ status: 'started', campaign: activeCampaign });
});

app.post('/stop', (req, res) => {
    logInfo('Received STOP request');
    stopRequested = true;
    appState.isSending = false;
    saveState();
    res.json({ success: true, status: 'stopping' });
});

app.post('/reset', (req, res) => {
    logInfo('Received RESET request');
    stopRequested = true;
    appState.isSending = false;
    appState.currentIndex = 0;
    appState.failedContacts = [];
    saveState();
    res.json({ success: true });
});
app.post('/clear-contacts', (req, res) => {
    logInfo('CLEAR CONTACTS requested');
    appState.contacts = [];
    appState.currentIndex = 0;
    appState.failedContacts = [];
    appState.successfulContacts = [];
    saveState();
    res.json({ success: true });
    io.emit('contacts_loaded', []);
});

app.get('/download-success', (req, res) => {
    const contacts = appState.successfulContacts || [];
    let csv = 'name,number\n';
    contacts.forEach(c => {
        csv += `${c.name},${c.number}\n`;
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=successful_numbers.csv');
    res.send(csv);
});
app.post('/register', async (req, res) => {
  if (!IS_VALID_URI) return res.status(503).json({ error: 'Database not connected. Please set up MONGO_URI in .env file.' });
  const { email, password, isAdmin, months } = req.body;
  if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
  
  try {
    let expiresAt = null;
    if (months) {
        expiresAt = new Date();
        expiresAt.setMonth(expiresAt.getMonth() + parseInt(months));
    }

    const newUser = new User({ 
        email, 
        password, 
        isAdmin: !!isAdmin,
        expiresAt: expiresAt
    });
    await newUser.save();
    res.json({ success: true });
  } catch (err) {
    if (err.code === 11000) return res.status(400).json({ error: 'User already exists' });
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/login', async (req, res) => {
  const { email, password } = req.body;
  
  // MOCK LOGIN FOR TESTING (Simplified for you)
  const isMock = (
    (email === 'superadmin@gmail.com' && password === '123456') ||
    (email === 'admin@skillspot.in' && password === 'admin123') ||
    (email === 'admin' && password === 'admin') ||
    (email === 'haris' && password === 'haris')
  );

  if (isMock) {
    if (IS_VALID_URI) {
        // Update lastLogin in DB even for mock if it exists
        try { await User.findOneAndUpdate({ email }, { lastLogin: new Date() }); } catch(e) {}
    }
    return res.json({ success: true, email: email, isAdmin: true, expiresAt: null });
  }

  if (!IS_VALID_URI) return res.status(503).json({ error: 'Database not connected. Only mock accounts work.' });

  try {
    const user = await User.findOne({ email, password });
    if (!user) return res.status(400).json({ error: 'Invalid credentials' });
    
    // Update lastLogin
    user.lastLogin = new Date();
    await user.save();
    // Check for expiration
    if (!user.isAdmin && user.expiresAt && new Date() > new Date(user.expiresAt)) {
        return res.status(403).json({ error: 'Your account has expired. Please contact support to renew +91 9074854599.' });
    }

    res.json({ 
        success: true, 
        email: user.email, 
        isAdmin: user.isAdmin,
        expiresAt: user.expiresAt 
    });
  } catch (err) {
    res.status(500).json({ error: 'Login failed' });
  }
});

// ADMIN ROUTES
app.get('/admin/users', async (req, res) => {
    // In a real app, verify superadmin token here
    try {
        const users = await User.find({}, '-password').sort({ createdAt: -1 });
        res.json(users);
    } catch (err) {
        res.status(500).json({ error: 'Failed to fetch users' });
    }
});

app.post('/admin/update-user', async (req, res) => {
    const { email, password, months, isAdmin, action } = req.body;
    
    try {
        if (action === 'create') {
            let expiresAt = null;
            if (months) {
                expiresAt = new Date();
                expiresAt.setMonth(expiresAt.getMonth() + parseInt(months));
            }
            const newUser = new User({ email, password, expiresAt, isAdmin: !!isAdmin });
            await newUser.save();
            return res.json({ success: true, message: 'User created' });
        } else if (action === 'update') {
            const user = await User.findOne({ email });
            if (!user) return res.status(404).json({ error: 'User not found' });
            
            if (password) user.password = password;
            if (months) {
                let currentExpiry = user.expiresAt ? new Date(user.expiresAt) : new Date();
                if (currentExpiry < new Date()) currentExpiry = new Date(); // Start from now if already expired
                currentExpiry.setMonth(currentExpiry.getMonth() + parseInt(months));
                user.expiresAt = currentExpiry;
            }
            if (isAdmin !== undefined) user.isAdmin = isAdmin;
            
            await user.save();
            return res.json({ success: true, message: 'User updated' });
        }
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.delete('/admin/user/:id', async (req, res) => {
    try {
        await User.findByIdAndDelete(req.params.id);
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: 'Failed to delete user' });
    }
});

app.get('/download-active', (req, res) => {
    const contacts = appState.contacts || [];
    let csv = 'name,number\n';
    contacts.forEach(c => {
        csv += `${c.name},${c.number}\n`;
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=remaining_contacts.csv');
    res.send(csv);
});

app.post('/save-active-as-dataset', (req, res) => {
    const { name } = req.body;
    if (!appState.contacts || appState.contacts.length === 0) {
        return res.status(400).json({ error: 'No contacts to save' });
    }
    const newDataset = {
        id: Date.now().toString(),
        name: name || `Saved List ${new Date().toLocaleDateString()}`,
        contacts: [...appState.contacts],
        count: appState.contacts.length,
        createdAt: new Date().toISOString()
    };
    if (!appState.datasets) appState.datasets = [];
    appState.datasets.push(newDataset);
    saveState();
    res.json(newDataset);
    io.emit('datasets_updated', appState.datasets);
});

app.post('/merge-datasets', (req, res) => {
    const { ids } = req.body;
    if (!ids || !Array.isArray(ids)) return res.status(400).json({ error: 'IDs array required' });
    
    let mergedContacts = [];
    ids.forEach(id => {
        const ds = appState.datasets.find(d => d.id === id);
        if (ds) mergedContacts = [...mergedContacts, ...ds.contacts];
    });
    
    // Deduplicate by number
    const seen = new Set();
    const finalContacts = mergedContacts.filter(c => {
        if (seen.has(c.number)) return false;
        seen.add(c.number);
        return true;
    });
    
    appState.contacts = finalContacts;
    saveState();
    
    io.emit('contacts_loaded', appState.contacts);
    io.emit('log', `🔀 Merged ${ids.length} datasets. Total unique contacts: ${finalContacts.length}`);
    res.json({ success: true, count: finalContacts.length });
});

app.post('/filter-sent-contacts', (req, res) => {
    const beforeCount = appState.contacts.length;
    const globalSent = appState.globalSent || [];
    
    appState.contacts = appState.contacts.filter(c => !globalSent.includes(c.number));
    const afterCount = appState.contacts.length;
    const removedCount = beforeCount - afterCount;
    
    saveState();
    io.emit('contacts_loaded', appState.contacts);
    io.emit('log', `🧹 Filtering complete: Removed ${removedCount} numbers that were already messaged in the past.`);
    res.json({ success: true, removedCount });
});

app.post('/add-contact', (req, res) => {
    const { name, number } = req.body;
    if (!number) return res.status(400).json({ error: 'Number is required' });
    
    const newContact = { 
        name: name || 'Manual Entry', 
        number: String(number).replace(/\D/g, '') 
    };
    
    appState.contacts.push(newContact);
    saveState();
    
    io.emit('contacts_loaded', appState.contacts);
    res.json({ success: true, contact: newContact });
});

app.use(express.static(path.join(__dirname, 'dist')));

app.get('/state', (req, res) => { res.json(appState); });

app.get('/datasets', (req, res) => {
    res.json(appState.datasets || []);
});

app.post('/load-dataset', (req, res) => {
    const { id } = req.body;
    const dataset = appState.datasets.find(d => d.id === id);
    if (!dataset) return res.status(404).json({ error: 'Dataset not found' });
    
    appState.contacts = [...dataset.contacts]; // COPY from master
    saveState();
    
    io.emit('contacts_loaded', appState.contacts);
    io.emit('log', `📂 Loaded ${appState.contacts.length} contacts from Library: ${dataset.name}`);
    res.json({ success: true, contacts: appState.contacts });
});

app.delete('/dataset/:id', (req, res) => {
    const { id } = req.params;
    if (!appState.datasets) return res.status(404).json({ error: 'No datasets' });
    appState.datasets = appState.datasets.filter(d => d.id !== id);
    saveState();
    res.json({ success: true });
});

app.post('/load-campaign', (req, res) => {
    const { id } = req.body;
    const campaign = appState.campaigns.find(c => c.id === id);
    if (!campaign) return res.status(404).json({ error: 'Campaign not found' });
    
    appState.contacts = [...campaign.contacts];
    appState.currentCampaignId = campaign.id;
    appState.successfulContacts = [];
    appState.failedContacts = [];
    
    // Filter out contacts already sent to in this campaign
    if (campaign.sentNumbers) {
        appState.contacts = appState.contacts.filter(contact => !campaign.sentNumbers.includes(contact.number));
    }
    
    saveState();
    res.json({ success: true, text: campaign.text, contacts: appState.contacts });
    io.emit('contacts_loaded', appState.contacts);
    io.emit('log', `📂 Loaded campaign: ${campaign.name}. Already sent: ${campaign.sentNumbers ? campaign.sentNumbers.length : 0} contacts.`);
});

app.post('/campaign', (req, res) => {
    const { name, text, contacts, hasImage } = req.body;
    const newCampaign = {
        id: Date.now().toString(),
        name: name || `Campaign ${new Date().toLocaleDateString()}`,
        text,
        contactCount: contacts ? contacts.length : appState.contacts.length,
        contacts: contacts || [...appState.contacts],
        hasImage: hasImage || false,
        createdAt: new Date().toISOString()
    };
    if (!appState.campaigns) appState.campaigns = [];
    appState.campaigns.push(newCampaign);
    saveState();
    logInfo(`Campaign saved: ${newCampaign.name}`);
    res.json(newCampaign);
});

app.delete('/campaign/:id', (req, res) => {
    const { id } = req.params;
    const index = appState.campaigns.findIndex(c => c.id === id);
    if (index !== -1) {
        const removed = appState.campaigns.splice(index, 1);
        saveState();
        logInfo(`Campaign deleted: ${removed[0].name}`);
        res.json({ success: true });
    } else {
        res.status(404).json({ error: 'Campaign not found' });
    }
});

app.delete('/contact/:index', (req, res) => {
    const idx = parseInt(req.params.index);
    if (!isNaN(idx) && appState.contacts[idx]) {
        const removed = appState.contacts.splice(idx, 1);
        if (idx < appState.currentIndex) appState.currentIndex--;
        saveState();
        res.json({ success: true, removed: removed[0] });
    } else {
        res.status(404).json({ error: 'Contact not found' });
    }
});

app.get('/download-failed', (req, res) => {
    let csv = "name,number\n";
    appState.failedContacts.forEach(c => {
        csv += `${c.name},${c.number}\n`;
    });
    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=failed_contacts.csv');
    res.send(csv);
});

app.use((req, res) => {
    if (fs.existsSync(path.join(__dirname, 'dist', 'index.html'))) {
        res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    } else {
        res.status(404).send('Frontend not built yet. Run npm run build in client.');
    }
});

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    logInfo(`Error: Port ${PORT} is already in use. Please check for zombie node processes.`);
    process.exit(1);
  } else {
    logInfo(`Server error: ${e}`);
  }
});

server.listen(PORT, () => {
    logInfo(`Server is listening on http://localhost:${PORT}`);
});
