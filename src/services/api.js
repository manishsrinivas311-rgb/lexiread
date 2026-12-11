// LexiRead — API Service Layer
// All backend API calls centralised here

const API_BASE = "http://localhost:8000";

// ─── Auth ────────────────────────────────────────────────────────────────────

export async function loginUser(email, password) {
  const res = await fetch(`${API_BASE}/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Login failed");
  return data;
}

export async function registerUser(email, password, displayName) {
  const res = await fetch(`${API_BASE}/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, display_name: displayName }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.detail || "Registration failed");
  return data;
}

// ─── User Data ───────────────────────────────────────────────────────────────

export async function fetchWordBank(token) {
  const res = await fetch(`${API_BASE}/user/wordbank`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { words: [] };
  return res.json();
}

export async function saveWord(token, word, definition) {
  await fetch(`${API_BASE}/user/wordbank`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ word, definition }),
  });
}

export async function fetchUserSettings(token) {
  const res = await fetch(`${API_BASE}/user/settings`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { settings: {} };
  return res.json();
}

export async function saveUserSettings(token, settings) {
  await fetch(`${API_BASE}/user/settings`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ settings }),
  });
}

export async function fetchUserHistory(token) {
  const res = await fetch(`${API_BASE}/user/history`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return { sessions: [] };
  return res.json();
}

export async function saveHistoryEntry(token, entry) {
  await fetch(`${API_BASE}/user/history`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ entry_json: entry }),
  });
}

export async function clearUserHistory(token) {
  await fetch(`${API_BASE}/user/history`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

// ─── AI Features ─────────────────────────────────────────────────────────────

export async function simplifyText(text, targetLevel, signal) {
  const res = await fetch(`${API_BASE}/simplify`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, target_level: targetLevel }),
    signal,
  });
  return res.json();
}

export async function simplifySentence(sentence, targetLevel) {
  const res = await fetch(`${API_BASE}/simplify-sentence`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sentence, target_level: targetLevel }),
  });
  return res.json();
}

export async function simplifyMultiLevel(text) {
  const res = await fetch(`${API_BASE}/simplify-multi`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: text.substring(0, 3000) }),
  });
  return res.json();
}

export async function summariseText(text, targetLevel) {
  const res = await fetch(`${API_BASE}/summarise`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, target_level: targetLevel }),
  });
  return res.json();
}

export async function askQuestion(question, documentText) {
  const res = await fetch(`${API_BASE}/ask`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question, document_text: documentText }),
  });
  return res.json();
}

export async function defineWord(word) {
  const res = await fetch(`${API_BASE}/define`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ word }),
  });
  return res.json();
}

export async function generateQuiz(text, numQuestions = 5) {
  const res = await fetch(`${API_BASE}/generate-quiz`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: text.substring(0, 3000), num_questions: numQuestions }),
  });
  return res.json();
}

export async function generateMindMap(text) {
  const res = await fetch(`${API_BASE}/mindmap`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  return res.json();
}

export async function uploadFile(file) {
  const formData = new FormData();
  formData.append("file", file);
  const res = await fetch(`${API_BASE}/upload-file`, {
    method: "POST",
    body: formData,
  });
  return res.json();
}
