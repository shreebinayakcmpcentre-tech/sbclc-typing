// A tiny, dependency-free JSON-file "database". No native compilation required —
// this is the whole reason it exists: better-sqlite3 needs a C++ compiler and
// Python on the machine running `npm install`, which most people don't have.
// This app is small (one learning centre), so a JSON file is more than enough.
const fs = require('fs');
const path = require('path');

const DB_FILE = path.join(__dirname, 'data.json');

function defaultData() {
  return {
    users: [],       // { id, name, email, passwordHash, createdAt }
    progress: [],     // { userId, category, unlockedLevel, bestWpm, bestAcc, updatedAt }
    levelConfig: [],  // { category, sublevel, enabled }
    events: [],       // { key, name, enabled }
    notices: [],       // { id, text, active, createdAt }
    _seq: { users: 1, notices: 1 },
  };
}

function load() {
  if (!fs.existsSync(DB_FILE)) {
    const data = defaultData();
    fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
    return data;
  }
  try {
    return JSON.parse(fs.readFileSync(DB_FILE, 'utf8'));
  } catch (e) {
    console.error('Could not read data.json, starting fresh:', e.message);
    return defaultData();
  }
}

function save(data) {
  fs.writeFileSync(DB_FILE, JSON.stringify(data, null, 2));
}

module.exports = { load, save };
