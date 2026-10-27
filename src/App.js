// ============================================================================
// LexiRead — AI-Powered Reading Assistant for Dyslexic Students
// ============================================================================
// This is the main React frontend file. It contains ALL the UI components
// and logic for the app in a single file (App.js).
//
// KEY FEATURES:
//   - Text simplification (full-text and sentence-level)
//   - Kokoro TTS (text-to-speech via WebAssembly, runs in browser)
//   - Lexi AI Voice Companion (guides users with spoken messages)
//   - Reading Ruler (highlights one line at a time)
//   - Mind Map (visual concept maps)
//   - Quiz Generator (comprehension questions)
//   - Word Bank (save difficult words with definitions)
//   - Multi-Level Simplification (mild/moderate/maximum)
//   - Chunked Reading (breaks text into small pieces)
//   - BDA Style Controls (dyslexia-friendly background colors)
//   - Onboarding Wizard (first-time user setup)
//   - Session History (saved in browser localStorage)
//   - OpenDyslexic Font toggle
//   - File Upload (PDF, DOCX, TXT, Markdown)
//
// ARCHITECTURE:
//   Frontend: React with inline styles (no CSS framework)
//   Backend:  FastAPI server at localhost:8000 (see backend/main.py)
//   AI:       OpenRouter API with free LLM models
//   TTS:      Kokoro (WASM, in-browser) + Web Speech API (for Lexi)
// ============================================================================

import React, { useState, useRef, useEffect, useCallback } from "react";
import { KokoroTTS } from "kokoro-js";

// ── KOKORO TTS ENGINE (SINGLETON) ──────────────────────────────────────────
// Kokoro is a neural text-to-speech engine that runs entirely in the browser
// using WebAssembly. We load it ONCE and reuse it for all "Read Aloud" calls.
// This is different from Lexi's voice which uses the simpler Web Speech API.
let kokoroInstance = null;    // Holds the loaded Kokoro TTS engine
let kokoroLoading = false;    // True while the engine is downloading/initialising
let kokoroLoadPromise = null; // Shared promise so multiple callers wait for the same load

/**
 * getKokoro() — Returns the Kokoro TTS engine, loading it if needed.
 * Uses a singleton pattern: first call downloads the model (~82MB),
 * subsequent calls return the cached instance instantly.
 */
async function getKokoro() {
  if (kokoroInstance) return kokoroInstance;
  if (kokoroLoadPromise) return kokoroLoadPromise;
  kokoroLoading = true;
  kokoroLoadPromise = KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
    dtype: "q8",
    device: "wasm",
  }).then((tts) => {
    kokoroInstance = tts;
    kokoroLoading = false;
    return tts;
  }).catch((err) => {
    console.error("Kokoro TTS failed to load:", err);
    kokoroLoading = false;
    kokoroLoadPromise = null;
    throw err;
  });
  return kokoroLoadPromise;
}

// ── CONSTANTS ──────────────────────────────────────────────────────────────

// Reading levels — these match the backend's READING_LEVELS dictionary.
// Each level maps to a Flesch-Kincaid readability score range.
// Grade 5 = simplest (short words, short sentences), College = most complex.
const READING_LEVELS = [
  { value: "grade5", label: "Very Easy (Grade 5)" },
  { value: "grade6", label: "Easy (Grade 6)" },
  { value: "grade7", label: "Fairly Easy (Grade 7)" },
  { value: "grade8", label: "Standard (Grade 8-9)" },
  { value: "grade10", label: "Fairly Difficult (Grade 10-12)" },
  { value: "college", label: "Difficult (College)" },
];

// Colour themes — dyslexia-friendly backgrounds reduce visual stress.
// Each theme sets: background colour, text colour, and card colour.
// "Dark" mode is included for night reading / reduced eye strain.
const THEMES = [
  { name: "Cream", bg: "#FDF6E3", text: "#3D3200", card: "#FFFDF5" },
  { name: "Soft Blue", bg: "#E8F0FE", text: "#1A3A4A", card: "#F0F6FF" },
  { name: "Mint", bg: "#E8F5E9", text: "#1B3A1B", card: "#F1F8F1" },
  { name: "Peach", bg: "#FFF0E5", text: "#3D2200", card: "#FFF7F0" },
  { name: "Lavender", bg: "#F3E8FF", text: "#3B1F6E", card: "#FAF5FF" },
  { name: "Dark", bg: "#1E1E2E", text: "#E0E0E0", card: "#2A2A3C" },
];

// Onboarding reading-problem options — presented during first-time setup.
// User selections auto-configure accessibility features (e.g. ticking
// "I lose my place" turns on the Reading Ruler automatically).
const READING_PROBLEMS = [
  { id: "losing_place", label: "I lose my place while reading" },
  { id: "long_words", label: "Long words are hard to read" },
  { id: "too_much_text", label: "Too much text overwhelms me" },
  { id: "remembering", label: "I forget what I just read" },
  { id: "understanding", label: "I don't understand hard words" },
];

// ============================================================================
// MAIN APP COMPONENT
// ============================================================================
// This is the single React component that renders the entire LexiRead app.
// All state variables are defined here using React's useState hook.
// ============================================================================

function App() {

  // ── AUTHENTICATION STATE (login/register system) ───────────────────────
  const [authToken, setAuthToken] = useState(localStorage.getItem("lexiread_token") || null); // JWT token from login
  const [authUser, setAuthUser] = useState(() => {
    // Try to restore the logged-in user from localStorage
    try {
      const saved = localStorage.getItem("lexiread_user");
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });
  const [authView, setAuthView] = useState("login");    // "login" or "register" — which auth form to show
  const [authLoading, setAuthLoading] = useState(false); // True while login/register is in progress
  const [authError, setAuthError] = useState("");        // Error message from login/register

  // ── CORE STATE (text input, simplification result, loading) ─────────────
  const [inputText, setInputText] = useState("");       // The original text the user pastes or uploads
  const [result, setResult] = useState(null);           // The simplification result from the backend
  const [loading, setLoading] = useState(false);        // True while waiting for simplification
  const [speaking, setSpeaking] = useState(false);      // True while Kokoro TTS is playing audio
  const [ttsLoading, setTtsLoading] = useState(false);  // True while Kokoro model is loading
  const currentAudioRef = useRef(null);                 // Reference to the currently playing audio element
  const [targetLevel, setTargetLevel] = useState("grade6"); // Selected reading level for simplification

  // ── SIMPLIFY TIMER (shows elapsed time and ETA during simplification) ───
  const [elapsedMs, setElapsedMs] = useState(0);        // Milliseconds since simplify started
  const [lastDurationMs, setLastDurationMs] = useState(null); // How long the last simplify took
  const [etaMs, setEtaMs] = useState(0);                // Estimated time for current simplify
  const timerRef = useRef(null);                        // setInterval reference for the timer
  const startTimeRef = useRef(0);                       // Timestamp when simplify started

  // ── ACCESSIBILITY SETTINGS (BDA-recommended reading customisation) ──────
  const [fontSize, setFontSize] = useState(20);         // Text size in pixels (14-32)
  const [letterSpacing, setLetterSpacing] = useState(0.08);  // Space between letters in em units
  const [wordSpacing, setWordSpacing] = useState(0.16);      // Space between words in em units
  const [lineHeight, setLineHeight] = useState(2.0);         // Space between lines (1.2-3.0)
  const [useDyslexicFont, setUseDyslexicFont] = useState(false); // Toggle OpenDyslexic font
  const [readingBgColor, setReadingBgColor] = useState("#FFFFFF"); // BDA background colour (cream, blue, etc.)
  const [themeIndex, setThemeIndex] = useState(0);      // Which colour theme is active (0-5)
  const [showSettings, setShowSettings] = useState(false); // Whether settings panel is visible

  // ── SENTENCE-LEVEL SIMPLIFICATION (click a sentence to simplify it) ─────
  const [selectedSentence, setSelectedSentence] = useState(null); // Currently selected sentence { text, index, simplified, loading, scores }
  const [sentencePopupPos, setSentencePopupPos] = useState({ top: 0, left: 0 }); // Position of the popup tooltip

  // ── Q&A CHAT (ask questions about the loaded text) ──────────────────────
  const [chatMessages, setChatMessages] = useState([]); // Array of { role: "user"|"assistant", content: "..." }
  const [chatInput, setChatInput] = useState("");        // Current text in the chat input box
  const [chatLoading, setChatLoading] = useState(false); // True while waiting for AI answer
  const chatEndRef = useRef(null);                       // Auto-scroll to latest message

  // ── SUMMARY (AI-generated summary of the loaded text) ───────────────────
  const [summary, setSummary] = useState(null);          // The summary text from the backend
  const [summaryLoading, setSummaryLoading] = useState(false); // True while generating summary

  // ── BULK SIMPLIFICATION (for large documents, simplifies in sections) ───
  const [bulkProgress, setBulkProgress] = useState(null); // { current, total, percent } progress tracker

  // ── READING RULER (highlights one line at a time to help track reading) ─
  const [rulerEnabled, setRulerEnabled] = useState(false); // Whether the ruler is turned on
  const [rulerY, setRulerY] = useState(0);               // Y position of the ruler highlight band
  const simplifiedRef = useRef(null);                    // Reference to the simplified text container
  const [rulerVisible, setRulerVisible] = useState(false); // Whether mouse is over the text area

  // ── WORD BANK (save and define difficult words) ─────────────────────────
  const [wordBank, setWordBank] = useState([]);          // Array of { word, definition, timestamp }
  const [showWordBank, setShowWordBank] = useState(false); // Whether word bank panel is visible
  const [definingWord, setDefiningWord] = useState(null);  // Word currently being defined

  // ── MIND MAP (visual concept map of the text's main ideas) ──────────────
  const [mindMap, setMindMap] = useState(null);           // { nodes: [...], edges: [...] } from backend
  const [mindMapLoading, setMindMapLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState(null); // ID of the clicked node
  const [mindMapFullscreen, setMindMapFullscreen] = useState(false); // Fullscreen mode toggle
  const [nodePositions, setNodePositions] = useState({}); // { nodeId: { x, y } } for each node
  const [dragNode, setDragNode] = useState(null);         // Node being dragged
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 }); // Offset for smooth dragging
  const [showMindMap, setShowMindMap] = useState(false);  // Whether mind map tab is active
  const svgRef = useRef(null);                            // Reference to the SVG element

  // ── LEXI AI VOICE COMPANION (speaks encouragement and guidance) ─────────
  // Lexi uses Web Speech API (lightweight) — NOT Kokoro (which is heavier).
  const [lexiEnabled, setLexiEnabled] = useState(true);   // Whether Lexi is turned on
  const [lexiMessage, setLexiMessage] = useState("");     // Current message shown in Lexi's bubble
  const [lexiSpeaking, setLexiSpeaking] = useState(false); // True while Lexi is speaking
  const lexiTimeoutRef = useRef(null);                    // Timeout for delayed Lexi messages

  // ── ONBOARDING WIZARD (first-time user setup) ──────────────────────────
  const [showOnboarding, setShowOnboarding] = useState(false); // Show/hide the wizard
  const [onboardingStep, setOnboardingStep] = useState(0);     // Current step (0-4)
  const [userProfile, setUserProfile] = useState(null);        // Saved user profile { name, age, problems, ... }
  const [onboardingData, setOnboardingData] = useState({       // Data being collected during onboarding
    name: "",
    age: "",
    studyLevel: "",
    subject: "",
    problems: [],  // Array of reading problem IDs (e.g. "losing_place")
  });

  // ── CHUNKED READING MODE (break text into small pieces) ─────────────────
  const [chunkedMode, setChunkedMode] = useState(false);  // Whether chunked mode is enabled
  const [chunks, setChunks] = useState([]);               // Array of sentence chunks
  const [currentChunk, setCurrentChunk] = useState(0);    // Index of the chunk being read
  const [chunkUnderstood, setChunkUnderstood] = useState(false); // User clicked "I Understand"

  // ── SPACED REPETITION (remind key concepts every few chunks) ────────────
  const [keyConcepts, setKeyConcepts] = useState([]);     // Key concepts extracted during simplification
  const [conceptReminders, setConceptReminders] = useState(0); // Counter for which concept to remind next

  // ── QUIZ GENERATOR (comprehension questions from the text) ──────────────
  const [quizQuestions, setQuizQuestions] = useState([]); // Array of question objects from backend
  const [quizLoading, setQuizLoading] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState({});     // { questionIndex: selectedOptionIndex }
  const [quizSubmitted, setQuizSubmitted] = useState(false); // True after clicking Submit
  const [quizScore, setQuizScore] = useState(0);          // Number of correct answers

  // ── MULTI-LEVEL SIMPLIFICATION (mild/moderate/maximum versions) ─────────
  const [multiLevelData, setMultiLevelData] = useState(null); // Response from /simplify-multi endpoint
  const [multiLevelLoading, setMultiLevelLoading] = useState(false);
  const [showMultiLevel, setShowMultiLevel] = useState(false);
  const [activeSimplifyLevel, setActiveSimplifyLevel] = useState("moderate"); // Which tab is active

  // ── COPY ICON STATE (tracks "Copied!" feedback for each panel) ──────────
  const [copiedSimplified, setCopiedSimplified] = useState(false); // True briefly after copying simplified text
  const [copiedOriginal, setCopiedOriginal] = useState(false);     // True briefly after copying original text

  // ── EDIT MODE for simplified text ──────────────────────────────────────
  const [editingSimplified, setEditingSimplified] = useState(false); // True when user is editing the simplified text
  const [editedText, setEditedText] = useState("");                  // The text being edited

  // ── TUTORIAL WALKTHROUGH (step-by-step feature guide) ───────────────────
  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);

  const tutorialSteps = [
    {
      title: "Welcome to LexiRead!",
      description: "Hi there! I'm Lexi, your reading assistant. LexiRead is built specifically for people with dyslexia — it uses AI to make difficult text easier to read. Let me walk you through every feature so you know exactly how to use it.",
      icon: "👋",
      lexiSays: "Welcome! I'm Lexi, and I'll walk you through every feature of LexiRead. Let's go!",
    },
    {
      title: "Paste Your Text",
      description: "On the left side of the screen, you'll see a big text box. This is where you paste the text you want to simplify. You can copy text from a textbook, an article, a website, an email — anything that feels hard to read. Just paste it in there and LexiRead will do the rest.",
      icon: "📝",
      lexiSays: "See the big text box on the left? Paste any difficult text in there. It could be from a textbook, a website, or anything you're struggling to read.",
    },
    {
      title: "Upload a File",
      description: "If you have a document saved on your computer, you don't need to copy and paste. Click the grey 'Upload File' button below the text box. You can upload PDF documents, Word documents (.docx), plain text files (.txt), and Markdown files (.md). LexiRead will automatically pull the text out of the file for you.",
      icon: "📄",
      lexiSays: "You can also upload a file instead of pasting. Click the Upload File button — it works with PDFs, Word documents, and text files.",
    },
    {
      title: "Simplify Your Text",
      description: "Once your text is in the box, click the big blue 'Simplify Text' button. The AI will rewrite the text using simpler words and shorter sentences — but the meaning stays the same. Before you click, you can choose a target reading level from the dropdown menu. For example, 'Very Easy (Grade 5)' will give you the simplest version possible.",
      icon: "✨",
      lexiSays: "Now click the blue Simplify Text button. The AI rewrites everything in simpler words. You can pick your target reading level from the dropdown — Grade 5 is the easiest.",
    },
    {
      title: "Read Aloud",
      description: "After the text is simplified, a green 'Read Aloud' button appears below it. Click it and your computer will read the simplified text out loud to you. This is really helpful if you find it easier to listen than to read, or if you want to follow along with the audio while reading. Click again to stop.",
      icon: "🔊",
      lexiSays: "The green Read Aloud button reads the text out loud for you. It's great when you want to listen instead of reading, or follow along with the audio.",
    },
    {
      title: "Chunked Reading Mode",
      description: "Long texts can feel overwhelming. Turn on 'Chunked Mode' using the toggle button, and LexiRead will break the text into small pieces — just 2 or 3 sentences at a time. You read one chunk, click 'I Understand' when you're ready, and then the next chunk appears. There's a progress bar at the top so you always know how far you've come.",
      icon: "📖",
      lexiSays: "Chunked Mode breaks long text into small pieces. You read one bit at a time, press I Understand, and the next bit appears. No more feeling overwhelmed by walls of text!",
    },
    {
      title: "Reading Ruler",
      description: "The Reading Ruler is a tool that follows your mouse and highlights just one line at a time. It darkens everything above and below the line you're reading, so your eyes don't jump to the wrong line. Click the 'Ruler: OFF' button to turn it on, then move your mouse over the simplified text to use it.",
      icon: "📏",
      lexiSays: "The Reading Ruler highlights one line at a time so your eyes don't jump around. Turn it on with the Ruler button and move your mouse over the text.",
    },
    {
      title: "Get a Summary",
      description: "Click the purple 'Summarise' button and the AI will create a short summary of your text — usually just a few sentences that capture the main idea. This is useful when you need to quickly understand what a long passage is about before diving into the details.",
      icon: "📋",
      lexiSays: "The Summarise button gives you a short version of the whole text — just the main points in a few sentences. Great for getting the big picture quickly.",
    },
    {
      title: "Mind Map",
      description: "Click the pink 'Mind Map' button and LexiRead creates a visual diagram of the main ideas in your text. The central topic goes in the middle, and related concepts branch out from it. You can click on any bubble to highlight it, and drag bubbles around to rearrange the map. It's a great way to see how ideas connect.",
      icon: "🧠",
      lexiSays: "The Mind Map turns your text into a visual diagram. The main topic is in the centre, with related ideas branching out. You can drag the bubbles around!",
    },
    {
      title: "Word Bank",
      description: "When you're reading the simplified text, double-click any word you don't know. It gets saved to your Word Bank — a personal vocabulary list. LexiRead will look up the definition for you automatically. Click the 'Word Bank' button to see all the words you've saved, along with their meanings.",
      icon: "📖",
      lexiSays: "Double-click any word you don't understand in the simplified text. It gets saved to your Word Bank with its definition. Build your own personal dictionary!",
    },
    {
      title: "Quiz Yourself",
      description: "After reading, click the orange 'Quiz' button. The AI will create 5 multiple-choice questions to test whether you understood the text. Pick your answers, then click Submit to see your score. Every question shows the correct answer and an explanation so you can learn from any mistakes. You can retake the quiz as many times as you like.",
      icon: "📝",
      lexiSays: "The Quiz button creates 5 questions about your text. Answer them, submit, and see your score with explanations. You can retake it as many times as you want!",
    },
    {
      title: "Multi-Level Simplification",
      description: "Click the purple 'Multi-Level' button and the AI creates three versions of your text at different difficulty levels: Mild (slightly easier, good for a quick clean-up), Moderate (much simpler, good for most users), and Maximum (the simplest possible version, using very basic words a 10-year-old would know). Each version shows its reading score so you can compare. Use the tabs to switch between them.",
      icon: "🔄",
      lexiSays: "Multi-Level gives you three versions of your text: Mild, Moderate, and Maximum simplification. Switch between them using the tabs to find the level that works best for you.",
    },
    {
      title: "Ask Questions",
      description: "At the bottom of the page, you'll find a Q&A chat box. Type any question about the text you've loaded — like 'What is the main idea?' or 'What does this word mean?' — and the AI will answer based on the text. It's like having a tutor who's read the same passage as you.",
      icon: "💬",
      lexiSays: "The Q&A chat at the bottom lets you ask any question about the text. Type your question and I'll answer based on what you're reading. It's like having a personal tutor!",
    },
    {
      title: "History",
      description: "Every file you upload and every text you simplify is automatically saved in your History. Click the grey 'History' button to see all your past texts. Click on any entry to reload it instantly — your previous results come back too. History is saved on your browser, so it's there even if you close the page and come back later.",
      icon: "📚",
      lexiSays: "Your History saves everything automatically. Click the History button anytime to go back to a previous text. It even survives closing the browser!",
    },
    {
      title: "Accessibility Settings",
      description: "Click 'Settings' in the blue bar at the top. You can: change the font size (make text bigger or smaller), adjust letter spacing and word spacing (more space between letters helps some dyslexic readers), change line height (more space between lines), turn on the OpenDyslexic font (a special font designed for dyslexia), and switch colour themes (try Cream or Peach for less eye strain, or Dark mode for night reading).",
      icon: "⚙️",
      lexiSays: "In Settings you can change the font size, spacing, line height, turn on a dyslexia-friendly font, and pick a colour theme. Try Cream or Peach — many people find those easier on the eyes.",
    },
    {
      title: "You're Ready!",
      description: "That's everything! Here's a quick summary: paste text or upload a file, click Simplify, then explore with Quiz, Multi-Level, Summary, Mind Map, Read Aloud, and the Q&A chat. I'll be floating in the bottom-right corner to guide you. If you ever need this tour again, click the 'Tutorial' button in the top bar. Let's get started!",
      icon: "🎊",
      lexiSays: "You're all set! Paste some text or upload a file to get started. I'll be right here in the corner if you need me. You've got this!",
    },
  ];

  // Session History
  const [sessionHistory, setSessionHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  // Navigation (redesigned: top nav instead of sidebar)
  const [currentView, setCurrentView] = useState("reader");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // ── NAVIGATION & UI PANELS ──────────────────────────────────────────────
  const [rightPanelTab, setRightPanelTab] = useState("summary"); // Active tab in the bottom panel (summary/quiz/mindmap/concepts)

  // ============================================================================
  // SIDE EFFECTS (useEffect hooks)
  // ============================================================================
  // useEffect runs code when the component mounts or when dependencies change.
  // These load/save data to localStorage so it persists between sessions.
  // ============================================================================

  // History is now loaded from the server per-user (see loadUserHistory below).
  // localStorage is no longer used for history — each user gets their own.

  /**
   * addToHistory — saves a reading session entry (upload, simplification, etc.)
   * to the history array, keeping only the 20 most recent entries.
   */
  const addToHistory = useCallback((entry) => {
    setSessionHistory((prev) => {
      const updated = [entry, ...prev].slice(0, 20); // keep last 20
      return updated;
    });
    // Also save to server so history persists across logins/devices
    saveHistoryEntryToServer(entry);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  /**
   * loadFromHistory — restores a previous session from the history panel.
   * Puts the original text back, restores the simplification result, and
   * switches to the reader view.
   */
  const loadFromHistory = (entry) => {
    setInputText(entry.text);
    if (entry.result) setResult(entry.result);
    if (entry.summary) setSummary(entry.summary);
    setShowHistory(false);
    setCurrentView("reader");
    lexiSpeak(`Loaded "${entry.title}" from your history, ${userName}!`);
  };

  /** clearHistory — deletes all session history from the server and local state */
  const clearHistory = async () => {
    setSessionHistory([]);
    // Clear from server too
    if (authToken) {
      try {
        await fetch("http://localhost:8000/user/history", {
          method: "DELETE",
          headers: { "Authorization": `Bearer ${authToken}` },
        });
      } catch (e) { /* ignore */ }
    }
    lexiSpeak("History cleared!");
  };

  // ============================================================================
  // AUTHENTICATION FUNCTIONS — Login, Register, Logout
  // ============================================================================
  // These functions handle user authentication with the backend.
  // JWT tokens are stored in localStorage to persist across page refreshes.
  // ============================================================================

  /**
   * handleLogin — sends email + password to /login, stores the JWT token.
   */
  const handleLogin = async (email, password) => {
    setAuthLoading(true);
    setAuthError("");
    try {
      const res = await fetch("http://localhost:8000/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Login failed");

      // Store token and user info
      localStorage.setItem("lexiread_token", data.token);
      localStorage.setItem("lexiread_user", JSON.stringify({
        user_id: data.user_id,
        display_name: data.display_name,
        email: data.email,
      }));
      setAuthToken(data.token);
      setAuthUser({ user_id: data.user_id, display_name: data.display_name, email: data.email });
      setAuthError("");

      // Load user's word bank, settings, and history from the server
      loadUserWordBank(data.token);
      loadUserSettings(data.token);
      loadUserHistory(data.token);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  /**
   * handleRegister — sends email + password + name to /register, stores the JWT.
   */
  const handleRegister = async (email, password, displayName) => {
    setAuthLoading(true);
    setAuthError("");
    try {
      const res = await fetch("http://localhost:8000/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, display_name: displayName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Registration failed");

      // Store token and user info
      localStorage.setItem("lexiread_token", data.token);
      localStorage.setItem("lexiread_user", JSON.stringify({
        user_id: data.user_id,
        display_name: data.display_name,
        email: data.email,
      }));
      setAuthToken(data.token);
      setAuthUser({ user_id: data.user_id, display_name: data.display_name, email: data.email });
      setAuthError("");
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  /**
   * handleLogout — clears the JWT and user data, returns to login screen.
   */
  const handleLogout = () => {
    localStorage.removeItem("lexiread_token");
    localStorage.removeItem("lexiread_user");
    setAuthToken(null);
    setAuthUser(null);
    setResult(null);
    setInputText("");
    setSummary(null);
    setSessionHistory([]);  // Clear history so next user starts fresh
    setWordBank([]);        // Clear word bank too
  };

  /**
   * loadUserWordBank — fetches the user's saved word bank from the backend.
   */
  const loadUserWordBank = async (token) => {
    try {
      const res = await fetch("http://localhost:8000/user/wordbank", {
        headers: { "Authorization": `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setWordBank(data.words || []);
      }
    } catch (e) { /* ignore — word bank will start empty */ }
  };

  /**
   * loadUserSettings — fetches the user's saved settings from the backend.
   */
  const loadUserSettings = async (token) => {
    try {
      const res = await fetch("http://localhost:8000/user/settings", {
        headers: { "Authorization": `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const s = data.settings || {};
        // Apply saved settings
        if (s.fontSize) setFontSize(s.fontSize);
        if (s.letterSpacing !== undefined) setLetterSpacing(s.letterSpacing);
        if (s.wordSpacing !== undefined) setWordSpacing(s.wordSpacing);
        if (s.lineHeight) setLineHeight(s.lineHeight);
        if (s.useDyslexicFont !== undefined) setUseDyslexicFont(s.useDyslexicFont);
        if (s.themeIndex !== undefined) setThemeIndex(s.themeIndex);
        if (s.targetLevel) setTargetLevel(s.targetLevel);
      }
    } catch (e) { /* ignore */ }
  };

  /**
   * saveWordToServer — saves a word to the user's server-side word bank.
   * Called whenever a word is added to the local word bank.
   */
  const saveWordToServer = async (word, definition) => {
    if (!authToken) return; // Not logged in — skip server save
    try {
      await fetch("http://localhost:8000/user/wordbank", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`,
        },
        body: JSON.stringify({ word, definition }),
      });
    } catch (e) { /* ignore */ }
  };

  /**
   * loadUserHistory — fetches the user's Library (session history) from the server.
   * Each user gets their own history, so switching accounts loads different data.
   */
  const loadUserHistory = async (token) => {
    try {
      const res = await fetch("http://localhost:8000/user/history", {
        headers: { "Authorization": `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        setSessionHistory(data.sessions || []);
      }
    } catch (e) { /* ignore — history will start empty */ }
  };

  /**
   * saveHistoryEntryToServer — saves a single history entry to the server.
   * Called whenever addToHistory adds a new entry.
   */
  const saveHistoryEntryToServer = async (entry) => {
    if (!authToken) return;
    try {
      await fetch("http://localhost:8000/user/history", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`,
        },
        body: JSON.stringify({ entry_json: entry }),
      });
    } catch (e) { /* ignore */ }
  };

  /**
   * saveSettingsToServer — saves the user's current settings to the backend.
   * Called periodically when settings change.
   */
  const saveSettingsToServer = async () => {
    if (!authToken) return;
    try {
      await fetch("http://localhost:8000/user/settings", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          settings: {
            fontSize, letterSpacing, wordSpacing, lineHeight,
            useDyslexicFont, themeIndex, targetLevel,
          }
        }),
      });
    } catch (e) { /* ignore */ }
  };

  // Load user data when app starts (if already logged in)
  useEffect(() => {
    if (authToken) {
      loadUserWordBank(authToken);
      loadUserSettings(authToken);
      loadUserHistory(authToken);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save settings to server when they change (debounced by 2 seconds)
  useEffect(() => {
    if (!authToken) return;
    const timer = setTimeout(() => saveSettingsToServer(), 2000);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontSize, letterSpacing, wordSpacing, lineHeight, useDyslexicFont, themeIndex, targetLevel]);


  // ============================================================================
  // LEXI AI VOICE COMPANION
  // ============================================================================
  // Lexi is the friendly AI assistant that speaks encouragement and guidance.
  // IMPORTANT: Lexi uses the lightweight Web Speech API (built into browsers),
  // NOT the Kokoro TTS engine. Kokoro is heavy (~50MB WASM model) and is
  // reserved only for the main "Read Aloud" button (speakText function below).
  // ============================================================================

  const lexiAudioRef = useRef(null);   // Reference to Lexi's audio element
  const lexiUrlRef = useRef(null);     // Blob URL for Lexi audio (for cleanup)

  /**
   * lexiSpeak — makes Lexi say a message using the Web Speech API.
   * @param {string} message - What Lexi says (shown in bubble + spoken aloud)
   * @param {number} delay  - Milliseconds to wait before speaking (default 0)
   *
   * Uses Web Speech API (lightweight, instant) — NOT Kokoro.
   * Cancels any previous Lexi speech before starting a new one.
   */
  const lexiSpeak = useCallback((message, delay = 0) => {
    if (!lexiEnabled) return;
    if (lexiTimeoutRef.current) clearTimeout(lexiTimeoutRef.current);
    lexiTimeoutRef.current = setTimeout(() => {
      // Stop any playing lexi audio
      if (lexiAudioRef.current) {
        lexiAudioRef.current.pause();
        lexiAudioRef.current = null;
      }
      if (lexiUrlRef.current) {
        URL.revokeObjectURL(lexiUrlRef.current);
        lexiUrlRef.current = null;
      }
      window.speechSynthesis.cancel();
      setLexiMessage(message);
      setLexiSpeaking(true);
      try {
        const utterance = new SpeechSynthesisUtterance(message);
        utterance.rate = 0.75;
        utterance.onend = () => setLexiSpeaking(false);
        utterance.onerror = () => setLexiSpeaking(false);
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        setLexiSpeaking(false);
      }
    }, delay);
  }, [lexiEnabled]);

  /** lexiStop — immediately stops Lexi speaking and clears the message bubble */
  const lexiStop = useCallback(() => {
    if (lexiAudioRef.current) {
      lexiAudioRef.current.pause();
      lexiAudioRef.current = null;
    }
    if (lexiUrlRef.current) {
      URL.revokeObjectURL(lexiUrlRef.current);
      lexiUrlRef.current = null;
    }
    window.speechSynthesis.cancel();
    setLexiSpeaking(false);
    setLexiMessage("");
    if (lexiTimeoutRef.current) clearTimeout(lexiTimeoutRef.current);
  }, []);

  // Get user's name for personalised messages (falls back to "friend")
  const userName = userProfile?.name || authUser?.display_name || "friend";

  // ============================================================================
  // ONBOARDING: Load saved user profile on first render
  // ============================================================================
  // If the user has visited before, their profile is in localStorage.
  // If not, the onboarding wizard opens to collect their name, age, and
  // reading difficulties so the app can auto-configure settings.
  // ============================================================================

  useEffect(() => {
    // Load voices (Chrome needs a kick)
    window.speechSynthesis.getVoices();

    const saved = localStorage.getItem("lexiread_profile");
    if (saved) {
      const profile = JSON.parse(saved);
      setUserProfile(profile);
      // Auto-configure based on saved problems
      applyAutoConfig(profile.problems || []);
      // Greet returning user
      setTimeout(() => {
        lexiSpeak(`Welcome back, ${profile.name}! I'm Lexi, your reading buddy. I'm here to help you today. Paste some text or upload a PDF whenever you're ready. No rush!`);
      }, 1500);
    } else {
      // First-time user — show onboarding
      setShowOnboarding(true);
      setTimeout(() => {
        lexiSpeak("Hello! Welcome to LexiRead! I'm Lexi, your reading helper. Let's set things up so I can help you better. Don't worry, it's really quick!");
      }, 1000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * applyAutoConfig — automatically adjusts app settings based on the user's
   * reported reading problems (selected during onboarding).
   *
   * For example:
   * - "losing_place" → turns on the reading ruler
   * - "long_words"   → enables OpenDyslexic font + wider letter spacing
   * - "too_much_text" → enables chunked mode + larger text + taller lines
   */
  const applyAutoConfig = (problems) => {
    if (problems.includes("losing_place")) {
      setRulerEnabled(true);
    }
    if (problems.includes("long_words")) {
      setUseDyslexicFont(true);
      setLetterSpacing(0.12);
    }
    if (problems.includes("too_much_text")) {
      setChunkedMode(true);
      setFontSize(20);
      setLineHeight(2.2);
    }
    if (problems.includes("remembering")) {
      setChunkedMode(true);
    }
    if (problems.includes("understanding")) {
      setFontSize(20);
    }
  };

  // ============================================================================
  // ONBOARDING WIZARD — Step definitions and handlers
  // ============================================================================
  // The wizard collects: name → age → study level → subject → reading problems.
  // Each step has a Lexi voiceover and an input type (text, select, checklist).
  // ============================================================================

  const onboardingSteps = [
    {
      question: "What's your name?",
      lexiSays: "First, what's your name? I'd love to know who I'm helping today!",
      type: "text",
      field: "name",
      placeholder: "Type your name here...",
    },
    {
      question: "How old are you?",
      lexiSays: `Nice to meet you! How old are you?`,
      type: "text",
      field: "age",
      placeholder: "Type your age...",
    },
    {
      question: "What level are you studying at?",
      lexiSays: "What level are you studying at? Pick the one that fits you best.",
      type: "select",
      field: "studyLevel",
      options: ["Secondary School", "Sixth Form / College", "Undergraduate", "Master's", "PhD"],
    },
    {
      question: "What subject are you studying?",
      lexiSays: "Great! And what subject are you studying?",
      type: "text",
      field: "subject",
      placeholder: "e.g. Psychology, Computer Science, Biology...",
    },
    {
      question: "What reading problems do you face?",
      lexiSays: "Last one! Tick any reading problems you face. This helps me set things up just right for you.",
      type: "checklist",
      field: "problems",
    },
  ];

  /**
   * handleOnboardingNext — advances the wizard to the next step.
   * Validates the current step's input before proceeding.
   * On the final step, saves the profile to localStorage and opens the tutorial.
   */
  const handleOnboardingNext = () => {
    const step = onboardingSteps[onboardingStep];
    // Validate current step
    if (step.type === "text" && !onboardingData[step.field].trim()) return;
    if (step.type === "select" && !onboardingData[step.field]) return;

    if (onboardingStep < onboardingSteps.length - 1) {
      const nextStep = onboardingStep + 1;
      setOnboardingStep(nextStep);
      // Lexi speaks the next question
      const next = onboardingSteps[nextStep];
      lexiSpeak(next.lexiSays, 300);
    } else {
      // Save profile
      const profile = { ...onboardingData };
      localStorage.setItem("lexiread_profile", JSON.stringify(profile));
      setUserProfile(profile);
      setShowOnboarding(false);
      applyAutoConfig(profile.problems);
      setShowTutorial(true);
      setTutorialStep(0);
      lexiSpeak(`All set, ${profile.name}! Let me give you a quick tour of how everything works.`, 300);
    }
  };

  /** handleOnboardingProblemToggle — toggles a reading problem checkbox on/off */
  const handleOnboardingProblemToggle = (problemId) => {
    setOnboardingData(prev => ({
      ...prev,
      problems: prev.problems.includes(problemId)
        ? prev.problems.filter(p => p !== problemId)
        : [...prev.problems, problemId],
    }));
  };

  // ============================================================================
  // CHUNKED READING MODE
  // ============================================================================
  // Breaks simplified text into individual sentences so the user reads one
  // small piece at a time. After reading each chunk, they click "I Understand"
  // before the next chunk appears. Every 3 chunks, a key concept is reminded
  // (spaced repetition).
  // ============================================================================

  /**
   * splitIntoChunks — splits text into individual sentences using regex.
   * Each sentence becomes one "chunk" the user reads one at a time.
   */
  const splitIntoChunks = (text) => {
    if (!text) return [];
    const sentences = text.match(/[^.!?]+[.!?]+/g) || [text];
    return sentences.map(s => s.trim()).filter(s => s.length > 0);
  };

  /**
   * handleNextChunk — moves to the next sentence chunk.
   * Also triggers spaced repetition reminders every 3 chunks.
   */
  const handleNextChunk = () => {
    setChunkUnderstood(false);
    if (currentChunk < chunks.length - 1) {
      const nextIdx = currentChunk + 1;
      setCurrentChunk(nextIdx);

      // Spaced repetition: every 3 chunks, remind a key concept
      if (keyConcepts.length > 0 && (nextIdx + 1) % 3 === 0) {
        const conceptIdx = conceptReminders % keyConcepts.length;
        const concept = keyConcepts[conceptIdx];
        setConceptReminders(prev => prev + 1);
        lexiSpeak(`Before we continue, ${userName}, remember this key idea: ${concept}. Got it? Alright, here's the next part.`, 200);
      } else {
        // Reassurance checkpoint
        lexiSpeak(`Great job, ${userName}! Here's the next part. Take your time reading it.`, 200);
      }
    } else {
      // Finished all chunks
      lexiSpeak(`Amazing, ${userName}! You've read the whole text! I'm really proud of you. You can ask me questions about it now, or try the mind map to see how the ideas connect!`, 300);
    }
  };

  /** handleChunkUnderstood — called when user clicks "I Understand" on a chunk */
  const handleChunkUnderstood = () => {
    setChunkUnderstood(true);
    const encouragements = [
      `Well done, ${userName}! You understood that part. Ready for the next one?`,
      `Brilliant, ${userName}! Let's keep going when you're ready.`,
      `That's the spirit, ${userName}! Click Next when you want to continue.`,
      `You're doing so well, ${userName}! Take a moment, then move on when you're ready.`,
      `Fantastic, ${userName}! You're getting through this like a champion!`,
    ];
    const msg = encouragements[currentChunk % encouragements.length];
    lexiSpeak(msg, 200);
  };

  // ============================================================================
  // DERIVED VALUES & UTILITY EFFECTS
  // ============================================================================

  const theme = THEMES[themeIndex];  // Current colour theme object { bg, text, ... }
  // Font: OpenDyslexic (dyslexia-friendly) or system default
  const fontFamily = useDyslexicFont ? "'OpenDyslexic', sans-serif" : "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";

  // Auto-scroll the Q&A chat to the latest message whenever messages change
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  // ── READING RULER — tracks the mouse position to highlight one line ────
  /**
   * handleRulerMouseMove — updates the ruler's Y position as the mouse moves
   * over the simplified text area, creating a highlight band that follows
   * the cursor to help the reader track which line they're on.
   */
  const handleRulerMouseMove = useCallback((e) => {
    if (!rulerEnabled || !simplifiedRef.current) return;
    const rect = simplifiedRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top + simplifiedRef.current.scrollTop;
    setRulerY(y);
    setRulerVisible(true);
  }, [rulerEnabled]);

  /** handleRulerMouseLeave — hides the ruler when mouse leaves the text area */
  const handleRulerMouseLeave = useCallback(() => {
    setRulerVisible(false);
  }, []);

  // ── SENTENCE-LEVEL SIMPLIFICATION ─────────────────────────────────────
  /**
   * handleSentenceClick — called when user clicks a single sentence in the
   * original text panel (after full-text simplification is complete).
   *
   * How it works:
   * 1. User clicks a sentence in the original text (left panel)
   * 2. A popup appears near the clicked sentence
   * 3. The sentence is sent to /simplify-sentence backend endpoint
   * 4. Popup shows: original vs simplified + Flesch-Kincaid grade comparison
   *
   * Sentences shorter than 10 characters are ignored (too short to simplify).
   */
  const handleSentenceClick = useCallback(async (sentenceText, sentenceIndex, event) => {
    if (!sentenceText || sentenceText.trim().length < 10) return;

    const rect = event.target.getBoundingClientRect();
    setSentencePopupPos({ top: rect.bottom + 8, left: Math.min(rect.left, window.innerWidth - 380) });
    setSelectedSentence({ text: sentenceText, index: sentenceIndex, simplified: null, loading: true, scores: null });

    try {
      const resp = await fetch("http://localhost:8000/simplify-sentence", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sentence: sentenceText, target_level: targetLevel }),
      });
      const data = await resp.json();
      setSelectedSentence((prev) =>
        prev && prev.index === sentenceIndex
          ? { ...prev, simplified: data.simplified, loading: false, scores: { originalScore: data.original_score, simplifiedScore: data.simplified_score, originalGrade: data.original_grade, simplifiedGrade: data.simplified_grade } }
          : prev
      );
    } catch (err) {
      setSelectedSentence((prev) =>
        prev && prev.index === sentenceIndex
          ? { ...prev, simplified: "Failed to simplify. Please try again.", loading: false }
          : prev
      );
    }
  }, [targetLevel]);

  // ── WORD BANK — double-click a word to save it and get its definition ──
  /**
   * handleWordDoubleClick — when user double-clicks a word in the text:
   * 1. Gets the selected word from the browser selection
   * 2. Adds it to the word bank with "Loading..." as placeholder definition
   * 3. Sends the word to /define backend endpoint
   * 4. Updates the word bank entry with the real definition
   *
   * Skips multi-word selections and words already in the bank.
   */
  const handleWordDoubleClick = useCallback(async (e) => {
    const selection = window.getSelection();
    const word = selection.toString().trim();
    if (!word || word.includes(" ")) return;

    if (wordBank.some((w) => w.word.toLowerCase() === word.toLowerCase())) return;

    const newEntry = { word, definition: "Loading...", timestamp: Date.now() };
    setWordBank((prev) => [newEntry, ...prev]);
    setDefiningWord(word);

    try {
      const response = await fetch("http://localhost:8000/define", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ word }),
      });
      const data = await response.json();
      const definition = data.definition || "No definition available.";
      setWordBank((prev) =>
        prev.map((w) => (w.word.toLowerCase() === word.toLowerCase() ? { ...w, definition } : w))
      );
      // Also save to server-side word bank (per-user storage)
      saveWordToServer(word, definition);
    } catch {
      setWordBank((prev) =>
        prev.map((w) =>
          w.word.toLowerCase() === word.toLowerCase()
            ? { ...w, definition: "Could not load definition." }
            : w
        )
      );
    }
    setDefiningWord(null);
  }, [wordBank]);

  /** removeFromWordBank — deletes a word from the saved word bank */
  const removeFromWordBank = (word) => {
    setWordBank((prev) => prev.filter((w) => w.word !== word));
  };

  // ============================================================================
  // MIND MAP — visual concept map of the text's main ideas
  // ============================================================================
  // The backend extracts key concepts (nodes) and relationships (edges) from
  // the text. Nodes are positioned in a radial layout around a central concept.
  // Users can drag nodes, click them for details, and view in fullscreen.
  // ============================================================================

  // Colour palette for mind map node groups (up to 4 groups)
  const GROUP_COLORS = [
    { fill: "#DBEAFE", stroke: "#4A6FA5", text: "#1E40AF" },
    { fill: "#D1FAE5", stroke: "#059669", text: "#065F46" },
    { fill: "#FEF3C7", stroke: "#D97706", text: "#92400E" },
    { fill: "#EDE9FE", stroke: "#7C3AED", text: "#5B21B6" },
  ];

  /**
   * handleGenerateMindMap — sends the input text to the /mindmap backend
   * endpoint and arranges the returned nodes in a radial layout.
   * The first node is centred; all others orbit around it.
   */
  const handleGenerateMindMap = async () => {
    if (!inputText.trim()) return;
    setMindMapLoading(true);
    setMindMap(null);
    setSelectedNode(null);
    setShowMindMap(true);
    setRightPanelTab("mindmap");
    lexiSpeak(`Let me create a mind map for you, ${userName}. This will show how the ideas connect!`, 0);
    try {
      const response = await fetch("http://localhost:8000/mindmap", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: inputText }),
      });
      const data = await response.json();
      if (data.nodes && data.nodes.length > 0) {
        setMindMap(data);
        // Radial layout: center node in middle, children around it
        const cx = 450, cy = 250;
        const positions = {};
        if (data.nodes.length === 1) {
          positions[data.nodes[0].id] = { x: cx, y: cy };
        } else {
          // First node = center
          positions[data.nodes[0].id] = { x: cx, y: cy };
          const childNodes = data.nodes.slice(1);
          const radius = Math.min(180, 80 + childNodes.length * 18);
          childNodes.forEach((node, i) => {
            const angle = (2 * Math.PI * i) / childNodes.length - Math.PI / 2;
            positions[node.id] = {
              x: cx + radius * Math.cos(angle),
              y: cy + radius * Math.sin(angle),
            };
          });
        }
        setNodePositions(positions);
        lexiSpeak(`Here's your mind map, ${userName}! You can drag the bubbles around and click on them to learn more. Take your time exploring!`, 500);
      } else {
        setMindMap({ nodes: [], edges: [] });
        lexiSpeak("Hmm, I couldn't find enough ideas to make a map. Try with a longer text!", 500);
      }
    } catch {
      setMindMap({ nodes: [], edges: [] });
      lexiSpeak("Something went wrong making the mind map. Let's try again!", 500);
    }
    setMindMapLoading(false);
  };

  /**
   * svgToViewBox — converts a mouse event's screen coordinates (pixels)
   * into SVG viewBox coordinates (the mind map's internal coordinate system).
   * This is needed because the SVG may be scaled/transformed on screen.
   */
  const svgToViewBox = useCallback((e) => {
    if (!svgRef.current) return { x: 0, y: 0 };
    const svg = svgRef.current;
    const rect = svg.getBoundingClientRect();
    const vb = svg.viewBox.baseVal;
    const scaleX = vb.width / rect.width;
    const scaleY = vb.height / rect.height;
    return {
      x: (e.clientX - rect.left) * scaleX + vb.x,
      y: (e.clientY - rect.top) * scaleY + vb.y,
    };
  }, []);

  /** handleSvgMouseMove — updates a dragged node's position as mouse moves */
  const handleSvgMouseMove = useCallback((e) => {
    if (!dragNode || !svgRef.current) return;
    const pt = svgToViewBox(e);
    setNodePositions((prev) => ({ ...prev, [dragNode]: { x: pt.x - dragOffset.x, y: pt.y - dragOffset.y } }));
  }, [dragNode, dragOffset, svgToViewBox]);

  /** handleSvgMouseUp — ends the drag operation when mouse button is released */
  const handleSvgMouseUp = useCallback(() => {
    setDragNode(null);
  }, []);

  /** handleNodeMouseDown — starts dragging a mind map node */
  const handleNodeMouseDown = useCallback((e, nodeId) => {
    e.stopPropagation();
    const pt = svgToViewBox(e);
    const pos = nodePositions[nodeId];
    setDragOffset({
      x: pt.x - pos.x,
      y: pt.y - pos.y,
    });
    setDragNode(nodeId);
  }, [nodePositions, svgToViewBox]);

  // ============================================================================
  // SIMPLIFY TIMER — shows elapsed time and ETA during simplification
  // ============================================================================
  // Tracks how long each simplification takes and uses past runs to estimate
  // how long the next one will take (stored in localStorage as ms-per-character).
  // ============================================================================

  /** stopTimer — clears the interval that updates the elapsed time display */
  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  /**
   * estimateMs — estimates how long a simplification will take (in milliseconds).
   * Uses past timing samples (ms per character) stored in localStorage.
   * Falls back to a rough default (~25ms/char) on the first run.
   */
  const TIMES_KEY = "lexiread_simplify_times";
  const estimateMs = (chars) => {
    try {
      const samples = JSON.parse(localStorage.getItem(TIMES_KEY) || "[]");
      if (samples.length > 0) {
        const avg = samples.reduce((a, b) => a + b, 0) / samples.length;
        return Math.min(20000, Math.max(2000, Math.round(avg * chars)));
      }
    } catch {}
    return Math.min(20000, 4000 + chars * 25);
  };

  /** recordSample — saves a timing sample after a successful simplification */
  const recordSample = (chars, ms) => {
    if (!chars) return;
    try {
      const samples = JSON.parse(localStorage.getItem(TIMES_KEY) || "[]");
      samples.push(ms / chars);
      localStorage.setItem(TIMES_KEY, JSON.stringify(samples.slice(-5)));
    } catch {}
  };

  /** startTimer — begins the elapsed-time counter when simplification starts */
  const startTimer = (eta) => {
    stopTimer();
    startTimeRef.current = Date.now();
    setEtaMs(eta);
    setElapsedMs(0);
    setLastDurationMs(null);
    timerRef.current = setInterval(() => {
      setElapsedMs(Date.now() - startTimeRef.current);
    }, 100);
  };

  /** formatSeconds — converts milliseconds to a human-readable string like "3.2s" */
  const formatSeconds = (ms) => `${(ms / 1000).toFixed(1)}s`;

  // Clean up the timer interval if the component unmounts while a request is in-flight
  useEffect(() => stopTimer, []);

  // ============================================================================
  // CORE ACTION HANDLERS
  // ============================================================================

  /**
   * handleClear — resets the entire app to its initial state.
   * Stops any playing audio, clears all text, results, summaries,
   * chunks, mind maps, and quiz data.
   */
  const handleClear = () => {
    stopKokoroAudio();
    window.speechSynthesis.cancel();
    setInputText("");
    setResult(null);
    setSummary(null);
    setChatMessages([]);
    setChunks([]);
    setCurrentChunk(0);
    setChunkUnderstood(false);
    setKeyConcepts([]);
    setConceptReminders(0);
    setMindMap(null);
    setSelectedNode(null);
    setShowMindMap(false);
    setElapsedMs(0);
    setLastDurationMs(null);
  };

  /**
   * handleSimplify — THE MAIN SIMPLIFICATION FUNCTION.
   *
   * This is the core feature of LexiRead. When the user clicks "Simplify Text":
   * 1. Starts the elapsed-time timer
   * 2. Sends the input text + target reading level to /simplify endpoint
   * 3. Receives simplified text, reading grades, and key concepts
   * 4. Updates the result state (triggers the right panel to show simplified text)
   * 5. Splits simplified text into chunks for chunked reading mode
   * 6. Saves the session to history
   * 7. Records timing sample for future ETA estimates
   *
   * Has a 25-second timeout — if the backend takes longer, it aborts.
   */
  const handleSimplify = async () => {
    if (!inputText.trim()) return;
    setLoading(true);
    startTimer(estimateMs(inputText.length));
    let succeeded = false;
    const controller = new AbortController();
    const abortTimer = setTimeout(() => controller.abort(), 25000); // backend answers within ~20s
    setResult(null);
    setSummary(null);
    setChatMessages([]);
    setChunks([]);
    setCurrentChunk(0);
    setChunkUnderstood(false);
    setConceptReminders(0);
    lexiSpeak(`Great choice, ${userName}! Let me simplify this for you. Just a moment...`);
    try {
      const response = await fetch("http://localhost:8000/simplify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: inputText, target_level: targetLevel }),
        signal: controller.signal,
      });
      const data = await response.json();
      setResult(data);
      succeeded = response.ok && !!data.simplified_text && !data.note;

      // Save simplification to history
      if (data.simplified_text) {
        addToHistory({
          id: Date.now(),
          title: inputText.substring(0, 40).trim() + (inputText.length > 40 ? "..." : ""),
          text: inputText,
          wordCount: inputText.split(/\s+/).length,
          grade: data.grade || "",
          readingScore: data.reading_level || 0,
          type: "simplify",
          timestamp: new Date().toISOString(),
          result: data,
          summary: null,
        });
      }

      // Store key concepts for spaced repetition
      if (data.key_concepts && data.key_concepts.length > 0) {
        setKeyConcepts(data.key_concepts);
      }

      // Split into chunks for chunked reading
      if (data.simplified_text) {
        const newChunks = splitIntoChunks(data.simplified_text);
        setChunks(newChunks);
        setCurrentChunk(0);
        setChunkUnderstood(false);
      }

      if (data.target_hit) {
        if (chunkedMode) {
          lexiSpeak(`All done, ${userName}! I've broken the text into small parts for you. Read the first part below, and tell me when you understand it. We'll go one step at a time!`, 500);
        } else {
          lexiSpeak(`All done, ${userName}! I've made the text much easier to read. You can double-click any tricky word to save it, or I can read it aloud for you. You're doing great!`, 500);
        }
      } else {
        lexiSpeak(`Here's the simplified version, ${userName}! It might still have some tricky parts, but don't worry. Double-click any hard word and I'll explain it for you.`, 500);
      }
    } catch (error) {
      setResult({
        simplified_text: error.name === "AbortError"
          ? "This took longer than 20 seconds. Please try again, or try a shorter piece of text."
          : "Error: Could not connect to the server.",
        original_grade: "N/A",
        simplified_grade: "N/A",
        key_concepts: [],
        target_hit: false,
        attempts: 0,
      });
      lexiSpeak("Oops, something went wrong. Don't worry, let's try again!", 500);
    }
    clearTimeout(abortTimer);
    const finalMs = Date.now() - startTimeRef.current;
    if (succeeded) recordSample(inputText.length, finalMs);
    stopTimer();
    setElapsedMs(finalMs);
    setLastDurationMs(finalMs);
    setLoading(false);
  };

  /**
   * handleSimplifyAll — BULK SIMPLIFICATION for large documents/textbooks.
   *
   * When the text is too long for a single API call (~2500+ chars):
   * 1. Splits the text into ~2500-character chunks at paragraph/sentence breaks
   * 2. Sends each chunk to /simplify one at a time
   * 3. Shows a progress bar (e.g. "3 of 8 sections")
   * 4. Combines all simplified chunks back into one result
   * 5. If a chunk fails, keeps the original text for that section
   *
   * If the text is small enough, falls back to regular handleSimplify().
   */
  const handleSimplifyAll = async () => {
    if (!inputText.trim()) return;
    setLoading(true);
    setResult(null);
    setSummary(null);
    setChatMessages([]);
    setChunks([]);
    setCurrentChunk(0);
    setChunkUnderstood(false);

    // Split text into chunks at paragraph/sentence boundaries (~2500 chars each)
    const rawChunks = [];
    const maxChunkSize = 2500;
    let remaining = inputText;
    while (remaining.length > 0) {
      if (remaining.length <= maxChunkSize) {
        rawChunks.push(remaining);
        break;
      }
      // Try to split at paragraph break
      let splitAt = remaining.lastIndexOf("\n\n", maxChunkSize);
      if (splitAt < maxChunkSize * 0.4) {
        // Try sentence break
        splitAt = remaining.lastIndexOf(". ", maxChunkSize);
        if (splitAt < maxChunkSize * 0.4) {
          // Try any newline
          splitAt = remaining.lastIndexOf("\n", maxChunkSize);
          if (splitAt < maxChunkSize * 0.4) {
            splitAt = maxChunkSize; // hard split
          }
        }
        if (splitAt > 0 && remaining[splitAt] === ".") splitAt += 1; // include the period
      }
      rawChunks.push(remaining.substring(0, splitAt).trim());
      remaining = remaining.substring(splitAt).trim();
    }

    const total = rawChunks.length;
    if (total <= 1) {
      // Small enough for single simplify
      setLoading(false);
      handleSimplify();
      return;
    }

    setBulkProgress({ current: 0, total, percent: 0 });
    lexiSpeak(`This is a big text — ${total} sections to simplify. I'll work through them one by one. Sit tight, ${userName}!`);

    const simplifiedParts = [];
    const allConcepts = [];
    let failed = 0;

    for (let i = 0; i < total; i++) {
      setBulkProgress({ current: i + 1, total, percent: Math.round(((i + 1) / total) * 100) });
      try {
        const controller = new AbortController();
        const abortTimer = setTimeout(() => controller.abort(), 30000);
        const response = await fetch("http://localhost:8000/simplify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: rawChunks[i], target_level: targetLevel }),
          signal: controller.signal,
        });
        clearTimeout(abortTimer);
        const data = await response.json();
        if (data.simplified_text) {
          simplifiedParts.push(data.simplified_text);
        } else {
          simplifiedParts.push(rawChunks[i]); // keep original if simplification fails
          failed++;
        }
        if (data.key_concepts) {
          allConcepts.push(...data.key_concepts);
        }
      } catch (err) {
        console.error(`Chunk ${i + 1} failed:`, err);
        simplifiedParts.push(rawChunks[i]); // keep original on error
        failed++;
      }
    }

    // Combine all simplified sections
    const fullSimplified = simplifiedParts.join("\n\n");
    // Deduplicate concepts
    const uniqueConcepts = [...new Set(allConcepts)].slice(0, 10);

    const combinedResult = {
      simplified_text: fullSimplified,
      original_grade: "N/A",
      simplified_grade: "N/A",
      key_concepts: uniqueConcepts,
      target_hit: failed === 0,
      attempts: total,
      note: failed > 0 ? `${failed} of ${total} sections could not be simplified and were kept as-is.` : null,
    };

    setResult(combinedResult);
    setKeyConcepts(uniqueConcepts);

    // Split into reading chunks
    const newChunks = splitIntoChunks(fullSimplified);
    setChunks(newChunks);
    setCurrentChunk(0);
    setChunkUnderstood(false);

    // Save to history
    addToHistory({
      id: Date.now(),
      title: inputText.substring(0, 40).trim() + (inputText.length > 40 ? "..." : ""),
      text: inputText,
      wordCount: inputText.split(/\s+/).length,
      grade: "",
      readingScore: 0,
      type: "simplify",
      timestamp: new Date().toISOString(),
      result: combinedResult,
      summary: null,
    });

    setBulkProgress(null);
    setLoading(false);
    lexiSpeak(`All done, ${userName}! I've simplified all ${total} sections. ${failed > 0 ? `${failed} sections couldn't be simplified, so I kept the original text for those.` : "Everything went smoothly!"} Go ahead and read through it!`, 500);
  };

  /**
   * handleFileUpload — handles file uploads (PDF, DOCX, TXT, MD).
   *
   * For Markdown (.md) files:
   *   - Reads the file client-side using file.text()
   *   - Strips Markdown formatting (headings, bold, links, etc.) to plain text
   *
   * For PDF/DOCX/TXT files:
   *   - Sends to /upload-file backend endpoint
   *   - Backend extracts text and returns it with word count and reading grade
   *
   * After loading, the text appears in the input area ready for simplification.
   */
  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    if (!["pdf", "docx", "txt", "md"].includes(ext)) {
      lexiSpeak("Sorry, I can only read PDF, Word, text, or Markdown files. Please try one of those!");
      return;
    }

    // Handle Markdown files client-side — strip formatting to plain text
    if (ext === "md") {
      lexiSpeak(`Reading your Markdown file, ${userName}. Just a moment...`);
      try {
        const rawText = await file.text();
        // Strip common Markdown syntax to extract readable text
        const plainText = rawText
          .replace(/^#{1,6}\s+/gm, "")           // headings
          .replace(/(\*\*|__)(.*?)\1/g, "$2")     // bold
          .replace(/(\*|_)(.*?)\1/g, "$2")        // italic
          .replace(/~~(.*?)~~/g, "$1")            // strikethrough
          .replace(/`{1,3}[^`]*`{1,3}/g, (m) => m.replace(/`/g, "")) // inline code
          .replace(/```[\s\S]*?```/g, "")         // code blocks
          .replace(/^\s*[-*+]\s+/gm, "")          // unordered lists
          .replace(/^\s*\d+\.\s+/gm, "")          // ordered lists
          .replace(/^\s*>\s+/gm, "")              // blockquotes
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")// links — keep text
          .replace(/!\[([^\]]*)\]\([^)]+\)/g, "") // images — remove
          .replace(/^\s*---+\s*$/gm, "")          // horizontal rules
          .replace(/\|.*\|/g, "")                 // table rows
          .replace(/^\s*[-:]+\s*$/gm, "")         // table separators
          .replace(/\n{3,}/g, "\n\n")             // collapse blank lines
          .trim();
        const wordCount = plainText.split(/\s+/).filter(Boolean).length;
        setInputText(plainText);
        addToHistory({
          id: Date.now(),
          title: file.name,
          text: plainText,
          wordCount: wordCount,
          grade: null,
          readingScore: null,
          type: "upload",
          timestamp: new Date().toISOString(),
          result: null,
          summary: null,
        });
        lexiSpeak(`Got it, ${userName}! I've loaded your Markdown file — ${wordCount} words. Now click Simplify Text and I'll make it easier to read!`, 500);
      } catch (error) {
        lexiSpeak("Oops, I couldn't read that Markdown file. Can you try again?", 0);
      }
      return;
    }

    lexiSpeak(`Uploading your ${ext.toUpperCase()} file, ${userName}. Just a moment...`);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const response = await fetch("http://localhost:8000/upload-file", {
        method: "POST",
        body: formData,
      });
      const data = await response.json();
      if (data.error) {
        lexiSpeak(data.error);
        return;
      }
      setInputText(data.text);
      addToHistory({
        id: Date.now(),
        title: data.filename || file.name,
        text: data.text,
        wordCount: data.word_count,
        grade: data.grade,
        readingScore: data.reading_score,
        type: "upload",
        timestamp: new Date().toISOString(),
        result: null,
        summary: null,
      });
      lexiSpeak(`Got it, ${userName}! I've loaded your file — ${data.word_count} words, reading level: ${data.grade}. Now click Simplify Text and I'll make it easier to read!`, 500);
    } catch (error) {
      lexiSpeak("Oops, I couldn't upload that file. Can you try again?", 0);
    }
  };

  // ── QUIZ GENERATOR — comprehension questions from the text ────────────
  /**
   * handleGenerateQuiz — sends text to /generate-quiz endpoint to create
   * multiple-choice comprehension questions.
   * Uses simplified text if available, otherwise the original input.
   * Limits text to 3000 chars and generates 5 questions.
   */
  const handleGenerateQuiz = async () => {
    const text = result?.simplified_text || inputText;
    if (!text.trim()) {
      lexiSpeak("Please add some text first so I can create a quiz!");
      return;
    }
    setQuizLoading(true);
    setShowQuiz(true);
    setQuizSubmitted(false);
    setQuizAnswers({});
    setQuizScore(0);
    setRightPanelTab("quiz");
    lexiSpeak(`Creating a quiz for you, ${userName}! Let's test your understanding.`);
    try {
      const response = await fetch("http://localhost:8000/generate-quiz", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.substring(0, 3000), num_questions: 5 }),
      });
      const data = await response.json();
      setQuizQuestions(data.questions || []);
      if (data.questions?.length > 0) {
        lexiSpeak(`Here are ${data.questions.length} questions. Take your time!`);
      } else {
        lexiSpeak("Hmm, I couldn't create questions from that text. Try with different content!");
      }
    } catch (error) {
      lexiSpeak("Sorry, I had trouble creating the quiz. Please try again!");
      setQuizQuestions([]);
    }
    setQuizLoading(false);
  };

  /** handleQuizAnswer — records which option the user selected for a question */
  const handleQuizAnswer = (questionIndex, optionIndex) => {
    if (quizSubmitted) return;
    setQuizAnswers((prev) => ({ ...prev, [questionIndex]: optionIndex }));
  };

  /**
   * handleSubmitQuiz — grades the quiz by comparing user answers to correct ones.
   * Shows score and Lexi gives feedback based on percentage correct.
   */
  const handleSubmitQuiz = () => {
    let correct = 0;
    quizQuestions.forEach((q, i) => {
      if (quizAnswers[i] === q.correct_index) correct++;
    });
    setQuizScore(correct);
    setQuizSubmitted(true);
    const pct = Math.round((correct / quizQuestions.length) * 100);
    if (pct === 100) lexiSpeak(`Perfect score, ${userName}! You got all ${correct} right! Amazing!`);
    else if (pct >= 70) lexiSpeak(`Great job, ${userName}! You got ${correct} out of ${quizQuestions.length}. Keep it up!`);
    else if (pct >= 40) lexiSpeak(`You got ${correct} out of ${quizQuestions.length}. Not bad! Review the explanations to learn more.`);
    else lexiSpeak(`You got ${correct} out of ${quizQuestions.length}. That's okay, ${userName}! Read through the explanations and try again.`);
  };

  // ── MULTI-LEVEL SIMPLIFICATION — mild/moderate/maximum versions ───────
  /**
   * handleMultiLevelSimplify — sends text to /simplify-multi endpoint which
   * returns three versions: mild (minor changes), moderate (clear simplification),
   * and maximum (very simple language). User can switch between tabs to compare.
   */
  const handleMultiLevelSimplify = async () => {
    const text = inputText.trim();
    if (!text) {
      lexiSpeak("Please add some text first so I can simplify it at different levels!");
      return;
    }
    setMultiLevelLoading(true);
    setShowMultiLevel(true);
    setRightPanelTab("concepts");
    lexiSpeak(`Simplifying at three levels for you, ${userName}...`);
    try {
      const response = await fetch("http://localhost:8000/simplify-multi", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.substring(0, 3000) }),
      });
      const data = await response.json();
      setMultiLevelData(data);
      setActiveSimplifyLevel("moderate");
      if (data.levels?.length > 0) {
        lexiSpeak(`Done! I've created ${data.levels.length} versions. Use the tabs to switch between them.`);
      } else {
        lexiSpeak("I had trouble simplifying. Try again with different text!");
      }
    } catch (error) {
      lexiSpeak("Sorry, something went wrong with simplification. Try again!");
      setMultiLevelData(null);
    }
    setMultiLevelLoading(false);
  };

  // ============================================================================
  // KOKORO TTS — Text-to-Speech using the Kokoro WASM engine
  // ============================================================================
  // Kokoro is a high-quality TTS engine (~50MB WASM model) that runs entirely
  // in the browser. It is used ONLY for the "Read Aloud" button (speakText).
  // Lexi's voice uses the lightweight Web Speech API instead.
  // ============================================================================

  /** stopKokoroAudio — stops any currently playing Kokoro audio and cleans up */
  const stopKokoroAudio = () => {
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.currentTime = 0;
      currentAudioRef.current = null;
    }
    if (currentUrlRef.current) {
      URL.revokeObjectURL(currentUrlRef.current);
      currentUrlRef.current = null;
    }
    setSpeaking(false);
  };

  const currentUrlRef = useRef(null); // Blob URL for main TTS audio (for cleanup)

  /**
   * speakText — THE MAIN "READ ALOUD" FUNCTION (uses Kokoro TTS).
   *
   * This is the high-quality text-to-speech function triggered by the green
   * "Read Aloud" button. It:
   * 1. Stops any currently playing audio
   * 2. Loads the Kokoro WASM model (first call takes a few seconds)
   * 3. Generates audio using the "bf_emma" British English voice
   * 4. Creates a Blob URL and plays it through an Audio element
   * 5. Cleans up the Blob URL when playback finishes
   *
   * @param {string} text - The text to speak aloud
   */
  const speakText = async (text) => {
    if (!text) return;
    stopKokoroAudio();
    setTtsLoading(true);
    try {
      const tts = await getKokoro();
      const audio = await tts.generate(text, { voice: "bf_emma" });
      const blob = audio.toBlob();
      const url = URL.createObjectURL(blob);
      currentUrlRef.current = url;
      const audioEl = new Audio(url);
      currentAudioRef.current = audioEl;
      audioEl.onended = () => {
        URL.revokeObjectURL(url);
        currentUrlRef.current = null;
        currentAudioRef.current = null;
        setSpeaking(false);
      };
      audioEl.onerror = () => {
        URL.revokeObjectURL(url);
        currentUrlRef.current = null;
        currentAudioRef.current = null;
        setSpeaking(false);
      };
      setTtsLoading(false);
      setSpeaking(true);
      await audioEl.play().catch(() => {
        URL.revokeObjectURL(url);
        currentUrlRef.current = null;
        currentAudioRef.current = null;
        setSpeaking(false);
      });
    } catch (err) {
      console.error("Kokoro TTS error:", err);
      setTtsLoading(false);
      // Fallback to Web Speech API
      window.speechSynthesis.cancel();
      try {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.rate = 0.9;
        window.speechSynthesis.speak(utterance);
      } catch (e) {
        setSpeaking(false);
      }
    }
  };

  /**
   * handleSpeak — toggles the "Read Aloud" button.
   * If already speaking, stops playback. Otherwise, reads the simplified text
   * (or current chunk in chunked mode) aloud using Kokoro TTS.
   */
  const handleSpeak = () => {
    if (!result || !result.simplified_text) return;
    if (speaking) {
      stopKokoroAudio();
      return;
    }
    const textToSpeak = chunkedMode && chunks.length > 0 ? chunks[currentChunk] : result.simplified_text;
    speakText(textToSpeak);
  };

  // ── Q&A CHAT — ask questions about the loaded text ──────────────────────
  /**
   * handleAskQuestion — sends the user's question + original text to /ask
   * endpoint. The AI answers based on the document content, and Lexi reads
   * the answer aloud.
   */
  const handleAskQuestion = async () => {
    if (!chatInput.trim() || !inputText.trim()) return;
    const question = chatInput.trim();
    setChatInput("");
    setChatMessages((prev) => [...prev, { role: "user", text: question }]);
    setChatLoading(true);
    lexiSpeak(`Good question, ${userName}! Let me find the answer for you.`, 0);

    try {
      const response = await fetch("http://localhost:8000/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, document_text: inputText }),
      });
      const data = await response.json();
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", text: data.answer, source: data.source_excerpt },
      ]);
      lexiSpeak(data.answer, 300);
    } catch (error) {
      setChatMessages((prev) => [
        ...prev,
        { role: "assistant", text: "Error: Could not connect to the server." },
      ]);
    }
    setChatLoading(false);
  };

  /** handleChatKeyDown — sends the question when user presses Enter */
  const handleChatKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAskQuestion();
    }
  };

  // ── SUMMARY — AI-generated summary of the loaded text ────────────────
  /**
   * handleSummarise — sends the input text to /summarise endpoint.
   * Returns a condensed summary with reading level information.
   */
  const handleSummarise = async () => {
    if (!inputText.trim()) return;
    setSummaryLoading(true);
    setSummary(null);
    setRightPanelTab("summary");
    lexiSpeak(`Let me create a short summary for you, ${userName}!`, 0);
    try {
      const response = await fetch("http://localhost:8000/summarise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: inputText, target_level: targetLevel }),
      });
      const data = await response.json();
      setSummary(data);
      lexiSpeak(`Here's a quick summary, ${userName}. This captures the main ideas in just a few sentences!`, 500);
    } catch (error) {
      setSummary({ summary: "Error: Could not connect to the server.", reading_level: 0, grade: "N/A" });
    }
    setSummaryLoading(false);
  };

  // ============================================================================
  // COMPUTED STYLES
  // ============================================================================
  // These style objects are applied to reading areas throughout the app.
  // They change dynamically based on the user's accessibility settings.
  // ============================================================================

  /** readableStyle — the main text style applied to all reading areas */
  const readableStyle = {
    fontSize: `${fontSize}px`,
    letterSpacing: `${letterSpacing}em`,
    wordSpacing: `${wordSpacing}em`,
    lineHeight: lineHeight,
    fontFamily: fontFamily,
    maxWidth: "70ch",
  };

  const rulerBandHeight = fontSize * lineHeight * 2; // Height of the reading ruler highlight band

  /** handleResetProfile — clears saved profile and restarts the onboarding wizard */
  const handleResetProfile = () => {
    localStorage.removeItem("lexiread_profile");
    setUserProfile(null);
    setOnboardingData({ name: "", age: "", studyLevel: "", subject: "", problems: [] });
    setOnboardingStep(0);
    setShowOnboarding(true);
    lexiSpeak("No worries! Let's set things up again. What's your name?", 500);
  };

  /**
   * highlightConcepts — wraps key concept words in the text with coloured
   * highlight spans so they visually stand out in the simplified text.
   * Used to show the user which words are important key concepts.
   */
  const highlightConcepts = (text, concepts) => {
    if (!concepts || concepts.length === 0 || !text) return [text];
    // Build a regex matching any concept (case-insensitive, whole word)
    const escaped = concepts.map(c => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const regex = new RegExp(`\\b(${escaped.join('|')})\\b`, 'gi');
    const parts = [];
    let lastIndex = 0;
    let match;
    while ((match = regex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push(text.slice(lastIndex, match.index));
      }
      parts.push(
        <span key={match.index} style={{
          backgroundColor: "#FDE8E8", color: "#C53030",
          padding: "1px 6px", borderRadius: "4px", fontWeight: "500",
          fontSize: "inherit",
        }}>
          {match[0]}
        </span>
      );
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < text.length) {
      parts.push(text.slice(lastIndex));
    }
    return parts.length > 0 ? parts : [text];
  };

  // Word count (memoized so it doesn't recalculate on every render)
  const wordCount = React.useMemo(() => inputText ? inputText.split(/\s+/).filter(Boolean).length : 0, [inputText]);
  const subjectLabel = userProfile?.subject || "General"; // User's subject from onboarding

  const fileInputRef = useRef(null); // Hidden file input element for the Upload button

  // ============================================================================
  // JSX RENDER — The visual layout of the entire app
  // ============================================================================
  // The app is structured as:
  //   1. CSS Animations (keyframes for pulse, slide effects)
  //   2. Top Navigation Bar (logo, view tabs, action buttons)
  //   3. Main Content Area (changes based on currentView):
  //      - "reader" → Left panel (original text) + Right panel (simplified text)
  //                    + Bottom panel (tabs: summary, quiz, mind map, concepts)
  //      - "settings" → Accessibility controls (font size, spacing, colours, etc.)
  //      - "history" → List of past reading sessions
  //   4. Lexi AI Companion (floating bubble in bottom-left corner)
  //   5. Overlays: Onboarding wizard, tutorial walkthrough, word bank,
  //                 mind map fullscreen, sentence simplification popup
  // ============================================================================

  return (
    <div style={{ minHeight: "100vh", backgroundColor: theme.bg, color: theme.text, transition: "background-color 0.3s ease, color 0.3s ease", fontFamily }}>

      {/* ================================================================== */}
      {/* LOGIN / REGISTER PAGE — shown when user is not authenticated       */}
      {/* ================================================================== */}
      {!authUser && (
        <div style={{
          minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
          background: "linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 50%, #C7D2FE 100%)",
          padding: "20px",
        }}>
          <div style={{
            width: "100%", maxWidth: "420px", backgroundColor: "#FFFFFF",
            borderRadius: "20px", padding: "40px 36px",
            boxShadow: "0 20px 60px rgba(74,111,165,0.15), 0 4px 16px rgba(0,0,0,0.06)",
          }}>
            {/* Logo and title */}
            <div style={{ textAlign: "center", marginBottom: "32px" }}>
              <div style={{ fontSize: "42px", marginBottom: "8px" }}>📖</div>
              <h1 style={{ fontSize: "28px", fontWeight: "700", color: "#1E293B", margin: "0 0 4px 0" }}>LexiRead</h1>
              <p style={{ fontSize: "14px", color: "#64748B", margin: 0 }}>AI-Powered Reading Assistant for Dyslexia</p>
            </div>

            {/* Tab toggle — Login / Register */}
            <div style={{
              display: "flex", borderRadius: "10px", backgroundColor: "#F1F5F9",
              padding: "4px", marginBottom: "24px",
            }}>
              {["login", "register"].map((tab) => (
                <button key={tab} onClick={() => { setAuthView(tab); setAuthError(""); }} style={{
                  flex: 1, padding: "10px", borderRadius: "8px", border: "none",
                  fontSize: "14px", fontWeight: "600", cursor: "pointer",
                  backgroundColor: authView === tab ? "#FFFFFF" : "transparent",
                  color: authView === tab ? "#4A6FA5" : "#94A3B8",
                  boxShadow: authView === tab ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
                  transition: "all 0.2s ease",
                }}>
                  {tab === "login" ? "Sign In" : "Create Account"}
                </button>
              ))}
            </div>

            {/* Auth form */}
            <form onSubmit={(e) => {
              e.preventDefault();
              const formData = new FormData(e.target);
              const email = formData.get("email");
              const password = formData.get("password");
              if (authView === "register") {
                const name = formData.get("displayName");
                handleRegister(email, password, name);
              } else {
                handleLogin(email, password);
              }
            }}>
              {/* Name field — only for registration */}
              {authView === "register" && (
                <div style={{ marginBottom: "16px" }}>
                  <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
                    Your Name
                  </label>
                  <input name="displayName" type="text" required placeholder="e.g. Manish" style={{
                    width: "100%", padding: "12px 14px", borderRadius: "10px",
                    border: "1.5px solid #E2E8F0", fontSize: "15px", outline: "none",
                    transition: "border-color 0.2s", boxSizing: "border-box",
                  }} onFocus={(e) => e.target.style.borderColor = "#4A6FA5"}
                     onBlur={(e) => e.target.style.borderColor = "#E2E8F0"} />
                </div>
              )}

              {/* Email field */}
              <div style={{ marginBottom: "16px" }}>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
                  Email Address
                </label>
                <input name="email" type="email" required placeholder="you@example.com" style={{
                  width: "100%", padding: "12px 14px", borderRadius: "10px",
                  border: "1.5px solid #E2E8F0", fontSize: "15px", outline: "none",
                  transition: "border-color 0.2s", boxSizing: "border-box",
                }} onFocus={(e) => e.target.style.borderColor = "#4A6FA5"}
                   onBlur={(e) => e.target.style.borderColor = "#E2E8F0"} />
              </div>

              {/* Password field */}
              <div style={{ marginBottom: "20px" }}>
                <label style={{ display: "block", fontSize: "13px", fontWeight: "600", color: "#475569", marginBottom: "6px" }}>
                  Password
                </label>
                <input name="password" type="password" required placeholder={authView === "register" ? "At least 6 characters" : "Enter your password"} minLength={authView === "register" ? 6 : 1} style={{
                  width: "100%", padding: "12px 14px", borderRadius: "10px",
                  border: "1.5px solid #E2E8F0", fontSize: "15px", outline: "none",
                  transition: "border-color 0.2s", boxSizing: "border-box",
                }} onFocus={(e) => e.target.style.borderColor = "#4A6FA5"}
                   onBlur={(e) => e.target.style.borderColor = "#E2E8F0"} />
              </div>

              {/* Error message */}
              {authError && (
                <div style={{
                  padding: "10px 14px", borderRadius: "8px", marginBottom: "16px",
                  backgroundColor: "#FEF2F2", color: "#DC2626", fontSize: "13px",
                  border: "1px solid #FECACA",
                }}>
                  {authError}
                </div>
              )}

              {/* Submit button */}
              <button type="submit" disabled={authLoading} style={{
                width: "100%", padding: "14px", borderRadius: "10px", border: "none",
                fontSize: "15px", fontWeight: "600", cursor: authLoading ? "wait" : "pointer",
                backgroundColor: "#4A6FA5", color: "#FFFFFF",
                opacity: authLoading ? 0.7 : 1, transition: "opacity 0.2s",
              }}>
                {authLoading ? "Please wait..." : (authView === "login" ? "Sign In" : "Create Account")}
              </button>
            </form>

            {/* Footer text */}
            <p style={{ textAlign: "center", fontSize: "12px", color: "#94A3B8", marginTop: "20px" }}>
              {authView === "login"
                ? "Your word bank, settings, and history are saved to your account."
                : "Create an account to save your progress across devices."}
            </p>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MAIN APP — shown only when user IS authenticated                   */}
      {/* ================================================================== */}
      {authUser && (<>

      {/* OpenDyslexic font is loaded in public/index.html via CDN */}

      {/* CSS Animations — keyframes used by various UI elements */}
      <style>{`
        @keyframes pulse {
          0%, 100% { transform: scale(1); }
          50% { transform: scale(1.08); }
        }
        @keyframes slideUp {
          from { transform: translateY(20px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        input[type="range"] {
          -webkit-appearance: none;
          height: 4px;
          border-radius: 2px;
          background: #E2E8F0;
          outline: none;
        }
        input[type="range"]::-webkit-slider-thumb {
          -webkit-appearance: none;
          width: 16px;
          height: 16px;
          border-radius: 50%;
          background: #4A6FA5;
          cursor: pointer;
        }
        .toggle-switch {
          position: relative;
          width: 40px;
          height: 22px;
          background: #CBD5E1;
          border-radius: 11px;
          cursor: pointer;
          transition: background 0.2s;
          border: none;
          padding: 0;
        }
        .toggle-switch.active {
          background: #4A6FA5;
        }
        .toggle-switch::after {
          content: '';
          position: absolute;
          top: 2px;
          left: 2px;
          width: 18px;
          height: 18px;
          border-radius: 50%;
          background: white;
          transition: transform 0.2s;
          box-shadow: 0 1px 3px rgba(0,0,0,0.15);
        }
        .toggle-switch.active::after {
          transform: translateX(18px);
        }
        .nav-link {
          background: none;
          border: none;
          padding: 8px 16px;
          font-size: 14px;
          font-weight: 500;
          color: #64748B;
          cursor: pointer;
          position: relative;
          transition: color 0.15s;
        }
        .nav-link:hover {
          color: #334155;
        }
        .nav-link.active {
          color: #1E293B;
          font-weight: 600;
        }
        .nav-link.active::after {
          content: '';
          position: absolute;
          bottom: -2px;
          left: 50%;
          transform: translateX(-50%);
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #4A6FA5;
        }
        .right-tab {
          background: none;
          border: none;
          padding: 10px 16px;
          font-size: 13px;
          font-weight: 500;
          color: #94A3B8;
          cursor: pointer;
          border-bottom: 2px solid transparent;
          transition: all 0.15s;
          white-space: nowrap;
        }
        .right-tab:hover {
          color: #64748B;
        }
        .right-tab.active {
          color: #1E293B;
          font-weight: 600;
          border-bottom-color: #4A6FA5;
        }
      `}</style>

      {/* Hidden file input */}
      <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt,.md" onChange={handleFileUpload} style={{ display: "none" }} />

      {/* ==================== ONBOARDING WIZARD ==================== */}
      {/* First-time user setup — collects name, age, study level, subject, and reading problems.
          Appears as a full-screen overlay on the user's very first visit. */}
      {showOnboarding && (
        <div style={{
          position: "fixed", inset: 0, backgroundColor: "rgba(15,23,42,0.6)",
          backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
          display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000,
        }}>
          <div style={{
            backgroundColor: "#FFFFFF", borderRadius: "20px", padding: "48px",
            maxWidth: "480px", width: "90%", boxShadow: "0 24px 48px -12px rgba(0,0,0,0.25)",
            textAlign: "center",
          }}>
            {/* Progress dots */}
            <div style={{ display: "flex", justifyContent: "center", gap: "6px", marginBottom: "32px" }}>
              {onboardingSteps.map((_, i) => (
                <div key={i} style={{
                  width: i <= onboardingStep ? "20px" : "8px", height: "8px", borderRadius: "4px",
                  backgroundColor: i <= onboardingStep ? "#4A6FA5" : "#E5E7EB",
                  transition: "all 0.3s ease",
                }} />
              ))}
            </div>

            {/* Lexi avatar */}
            <div style={{
              width: "64px", height: "64px", borderRadius: "16px",
              background: "linear-gradient(135deg, #4A6FA5, #6B8FBF)", margin: "0 auto 24px",
              display: "flex", alignItems: "center", justifyContent: "center",
              fontSize: "32px",
              boxShadow: "0 4px 12px rgba(74,111,165,0.3)",
              animation: lexiSpeaking ? "pulse 1.5s infinite" : "none",
            }}>
              {lexiSpeaking ? "🗣️" : "📖"}
            </div>

            <h2 style={{ fontSize: "22px", fontWeight: "700", color: "#0F172A", marginBottom: "8px", letterSpacing: "-0.02em" }}>
              {onboardingSteps[onboardingStep].question}
            </h2>
            <p style={{ fontSize: "14px", color: "#94A3B8", marginBottom: "24px" }}>
              Step {onboardingStep + 1} of {onboardingSteps.length}
            </p>

            {/* Input based on type */}
            {onboardingSteps[onboardingStep].type === "text" && (
              <input
                type="text"
                value={onboardingData[onboardingSteps[onboardingStep].field]}
                onChange={(e) => setOnboardingData(prev => ({
                  ...prev,
                  [onboardingSteps[onboardingStep].field]: e.target.value,
                }))}
                onKeyDown={(e) => e.key === "Enter" && handleOnboardingNext()}
                placeholder={onboardingSteps[onboardingStep].placeholder}
                autoFocus
                style={{
                  width: "100%", padding: "14px 16px", fontSize: "16px", border: "1.5px solid #E2E8F0",
                  borderRadius: "10px", textAlign: "center", outline: "none",
                  boxSizing: "border-box", transition: "border-color 0.2s",
                  backgroundColor: "#F8FAFC",
                }}
              />
            )}

            {onboardingSteps[onboardingStep].type === "select" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {onboardingSteps[onboardingStep].options.map((opt) => (
                  <button key={opt} onClick={() => setOnboardingData(prev => ({ ...prev, studyLevel: opt }))} style={{
                    padding: "12px 16px", borderRadius: "10px", fontSize: "15px", fontWeight: "500",
                    border: onboardingData.studyLevel === opt ? "1.5px solid #4A6FA5" : "1.5px solid #E2E8F0",
                    backgroundColor: onboardingData.studyLevel === opt ? "#EFF6FF" : "#FFFFFF",
                    color: onboardingData.studyLevel === opt ? "#1E40AF" : "#475569",
                    cursor: "pointer", transition: "all 0.15s ease",
                  }}>
                    {opt}
                  </button>
                ))}
              </div>
            )}

            {onboardingSteps[onboardingStep].type === "checklist" && (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px", textAlign: "left" }}>
                {READING_PROBLEMS.map((prob) => (
                  <label key={prob.id} onClick={() => handleOnboardingProblemToggle(prob.id)} style={{
                    padding: "12px 16px", borderRadius: "10px", fontSize: "15px",
                    border: onboardingData.problems.includes(prob.id) ? "1.5px solid #4A6FA5" : "1.5px solid #E2E8F0",
                    backgroundColor: onboardingData.problems.includes(prob.id) ? "#EFF6FF" : "#FFFFFF",
                    cursor: "pointer", display: "flex", alignItems: "center", gap: "12px",
                    transition: "all 0.15s ease",
                  }}>
                    <div style={{
                      width: "20px", height: "20px", borderRadius: "6px", flexShrink: 0,
                      border: onboardingData.problems.includes(prob.id) ? "none" : "1.5px solid #CBD5E1",
                      backgroundColor: onboardingData.problems.includes(prob.id) ? "#4A6FA5" : "transparent",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      color: "white", fontSize: "12px", fontWeight: "bold",
                      transition: "all 0.15s ease",
                    }}>
                      {onboardingData.problems.includes(prob.id) ? "✓" : ""}
                    </div>
                    <span style={{ color: "#475569" }}>{prob.label}</span>
                  </label>
                ))}
              </div>
            )}

            {/* Next button */}
            <button onClick={handleOnboardingNext} style={{
              marginTop: "24px", padding: "12px 40px", borderRadius: "10px",
              backgroundColor: "#4A6FA5", color: "white", fontSize: "15px",
              fontWeight: "600", border: "none", cursor: "pointer",
              opacity: (onboardingSteps[onboardingStep].type === "text" && !onboardingData[onboardingSteps[onboardingStep].field].trim()) ? 0.4 : 1,
              transition: "all 0.2s ease",
              boxShadow: "0 2px 8px rgba(74,111,165,0.3)",
            }}>
              {onboardingStep === onboardingSteps.length - 1 ? "Get Started" : "Continue"}
            </button>
          </div>
        </div>
      )}

      {/* ==================== TUTORIAL OVERLAY ==================== */}
      {/* Step-by-step feature walkthrough — shown after onboarding completes.
          Each step explains one feature with Lexi voiceover. Can be replayed
          from Settings by clicking the "Tutorial" button. */}
      {showTutorial && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: "rgba(15,23,42,0.6)", zIndex: 9999,
          backdropFilter: "blur(8px)", WebkitBackdropFilter: "blur(8px)",
          display: "flex", alignItems: "center", justifyContent: "center",
          padding: "20px",
        }}>
          <div style={{
            backgroundColor: "#FFFFFF", borderRadius: "20px", padding: "40px",
            maxWidth: "480px", width: "100%", textAlign: "center",
            boxShadow: "0 24px 48px -12px rgba(0,0,0,0.25)",
            animation: "slideUp 0.3s ease-out",
          }}>
            {/* Progress dots */}
            <div style={{ display: "flex", justifyContent: "center", gap: "6px", marginBottom: "24px" }}>
              {tutorialSteps.map((_, i) => (
                <div key={i} style={{
                  width: i === tutorialStep ? "24px" : "8px", height: "8px",
                  borderRadius: "4px", transition: "all 0.3s",
                  backgroundColor: i <= tutorialStep ? "#4A6FA5" : "#E5E7EB",
                }} />
              ))}
            </div>

            {/* Icon */}
            <div style={{ fontSize: "56px", marginBottom: "16px" }}>
              {tutorialSteps[tutorialStep].icon}
            </div>

            {/* Title */}
            <h2 style={{ fontSize: "20px", fontWeight: "700", color: "#0F172A", margin: "0 0 12px 0", letterSpacing: "-0.02em" }}>
              {tutorialSteps[tutorialStep].title}
            </h2>

            {/* Description */}
            <p style={{ fontSize: "15px", color: "#64748B", lineHeight: "1.7", margin: "0 0 28px 0" }}>
              {tutorialSteps[tutorialStep].description}
            </p>

            {/* Step counter */}
            <p style={{ fontSize: "13px", color: "#94A3B8", marginBottom: "20px" }}>
              {tutorialStep + 1} of {tutorialSteps.length}
            </p>

            {/* Buttons */}
            <div style={{ display: "flex", justifyContent: "center", gap: "12px" }}>
              {tutorialStep > 0 && (
                <button onClick={() => { const s = tutorialStep - 1; setTutorialStep(s); if (tutorialSteps[s].lexiSays) lexiSpeak(tutorialSteps[s].lexiSays); }} style={{
                  padding: "10px 24px", borderRadius: "8px",
                  backgroundColor: "#F1F5F9", color: "#475569", fontSize: "14px",
                  fontWeight: "600", border: "none", cursor: "pointer",
                }}>
                  ← Back
                </button>
              )}
              {tutorialStep < tutorialSteps.length - 1 ? (
                <button onClick={() => { const s = tutorialStep + 1; setTutorialStep(s); if (tutorialSteps[s].lexiSays) lexiSpeak(tutorialSteps[s].lexiSays); }} style={{
                  padding: "10px 28px", borderRadius: "8px",
                  backgroundColor: "#4A6FA5", color: "white", fontSize: "14px",
                  fontWeight: "600", border: "none", cursor: "pointer",
                  boxShadow: "0 2px 8px rgba(74,111,165,0.3)",
                }}>
                  Next →
                </button>
              ) : (
                <button onClick={() => { setShowTutorial(false); lexiSpeak(`Let's go! Paste some text or upload a file to get started.`); }} style={{
                  padding: "10px 28px", borderRadius: "8px",
                  backgroundColor: "#4A6FA5", color: "white", fontSize: "14px",
                  fontWeight: "600", border: "none", cursor: "pointer",
                  boxShadow: "0 2px 8px rgba(74,111,165,0.3)",
                }}>
                  Start Using LexiRead
                </button>
              )}
            </div>

            {/* Skip link */}
            {tutorialStep < tutorialSteps.length - 1 && (
              <button onClick={() => { setShowTutorial(false); lexiSpeak(`No problem! Start by pasting some text or uploading a file.`); }}
                style={{
                  marginTop: "16px", background: "none", border: "none",
                  color: "#9CA3AF", fontSize: "14px", cursor: "pointer",
                  textDecoration: "underline",
                }}>
                Skip tutorial
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== LEXI FLOATING BUBBLE ==================== */}
      {/* The Lexi AI companion appears as a speech bubble in the bottom-right
          corner. Shows Lexi's current message with a close button.
          Hidden during onboarding and tutorial overlays. */}
      {lexiMessage && !showOnboarding && !showTutorial && (
        <div style={{
          position: "fixed", bottom: "70px", right: "24px", zIndex: 999,
          maxWidth: "340px", animation: "slideUp 0.3s ease-out",
        }}>
          <div style={{
            backgroundColor: "#FFFFFF", borderRadius: "16px", padding: "16px 20px",
            boxShadow: "0 8px 24px rgba(0,0,0,0.12), 0 0 0 1px rgba(0,0,0,0.05)",
            position: "relative",
          }}>
            <button onClick={lexiStop} style={{
              position: "absolute", top: "8px", right: "12px",
              background: "none", border: "none", fontSize: "16px",
              color: "#94A3B8", cursor: "pointer",
            }}>{"✕"}</button>

            <div style={{ display: "flex", alignItems: "flex-start", gap: "12px" }}>
              <div style={{
                width: "36px", height: "36px", borderRadius: "10px",
                background: "linear-gradient(135deg, #4A6FA5, #6B8FBF)",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: "18px", flexShrink: 0,
                animation: lexiSpeaking ? "pulse 1.5s infinite" : "none",
              }}>
                📖
              </div>
              <div style={{ paddingRight: "16px" }}>
                <p style={{ fontWeight: "600", fontSize: "13px", color: "#4A6FA5", margin: "0 0 4px 0", letterSpacing: "0.02em" }}>Lexi</p>
                <p style={{ fontSize: "14px", color: "#475569", margin: 0, lineHeight: 1.6 }}>
                  {lexiMessage}
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================== TOP NAVIGATION BAR ==================== */}
      {/* Horizontal nav bar with: LexiRead logo (left), view tabs - Reader/Settings/History (centre),
          action buttons - Upload, Tutorial, Clear, Word Bank (right) */}
      <header style={{
        borderBottom: "1px solid #E2E8F0",
        position: "sticky", top: 0, zIndex: 100,
        backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)",
        backgroundColor: themeIndex === 5 ? "rgba(30,30,46,0.97)" : "rgba(255,255,255,0.97)",
      }}>
        <div style={{
          maxWidth: "1400px", margin: "0 auto", padding: "0 24px",
          display: "flex", justifyContent: "space-between", alignItems: "center", height: "56px",
        }}>
          {/* Left: Logo */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <div style={{
              width: "30px", height: "30px", borderRadius: "8px",
              background: "linear-gradient(135deg, #4A6FA5, #6B8FBF)",
              display: "flex", alignItems: "center", justifyContent: "center",
            }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
              </svg>
            </div>
            <span style={{ fontSize: "17px", fontWeight: "700", color: themeIndex === 5 ? "#E0E0E0" : "#0F172A", letterSpacing: "-0.02em" }}>
              LexiRead
            </span>
          </div>

          {/* Center: Nav Links */}
          <nav style={{ display: "flex", alignItems: "center", gap: "4px" }}>
            <button className={`nav-link ${currentView === "reader" ? "active" : ""}`}
              onClick={() => setCurrentView("reader")}
              style={{ color: currentView === "reader" ? (themeIndex === 5 ? "#E0E0E0" : "#1E293B") : (themeIndex === 5 ? "#A0A0B0" : "#64748B") }}>
              Reader
            </button>
            <button className={`nav-link ${currentView === "library" ? "active" : ""}`}
              onClick={() => setCurrentView("library")}
              style={{ color: currentView === "library" ? (themeIndex === 5 ? "#E0E0E0" : "#1E293B") : (themeIndex === 5 ? "#A0A0B0" : "#64748B") }}>
              Library{sessionHistory.length > 0 ? ` (${sessionHistory.length})` : ""}
            </button>
            <button className={`nav-link ${currentView === "settings" ? "active" : ""}`}
              onClick={() => setCurrentView("settings")}
              style={{ color: currentView === "settings" ? (themeIndex === 5 ? "#E0E0E0" : "#1E293B") : (themeIndex === 5 ? "#A0A0B0" : "#64748B") }}>
              Settings
            </button>
          </nav>

          {/* Right: Upload + Read Aloud */}
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            <button onClick={() => fileInputRef.current?.click()} style={{
              display: "flex", alignItems: "center", gap: "6px",
              padding: "7px 14px", borderRadius: "8px",
              backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
              color: themeIndex === 5 ? "#A0A0B0" : "#475569",
              border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
            }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="17 8 12 3 7 8" />
                <line x1="12" y1="3" x2="12" y2="15" />
              </svg>
              Upload
            </button>
            <button onClick={() => {
              if (result?.simplified_text) {
                handleSpeak();
              } else if (inputText.trim()) {
                speakText(inputText.substring(0, 500));
              }
            }} style={{
              display: "flex", alignItems: "center", gap: "6px",
              padding: "7px 16px", borderRadius: "8px",
              backgroundColor: speaking ? "#EF4444" : "#4A6FA5",
              color: "white",
              border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
              opacity: (ttsLoading || (!result?.simplified_text && !inputText.trim())) ? 0.5 : 1,
            }}>
              {ttsLoading ? (
                <span>Loading...</span>
              ) : speaking ? (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
                  Stop
                </>
              ) : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3" /></svg>
                  Read aloud
                </>
              )}
            </button>

            {/* User avatar & logout button */}
            <div style={{ display: "flex", alignItems: "center", gap: "8px", marginLeft: "8px", paddingLeft: "12px", borderLeft: "1px solid #E2E8F0" }}>
              <div style={{
                width: "30px", height: "30px", borderRadius: "50%",
                background: "linear-gradient(135deg, #4A6FA5, #7C3AED)",
                display: "flex", alignItems: "center", justifyContent: "center",
                color: "white", fontSize: "13px", fontWeight: "700",
              }}>
                {(authUser?.display_name || "U").charAt(0).toUpperCase()}
              </div>
              <span style={{ fontSize: "13px", fontWeight: "500", color: themeIndex === 5 ? "#A0A0B0" : "#475569", maxWidth: "100px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {authUser?.display_name || "User"}
              </span>
              <button onClick={handleLogout} title="Sign out" style={{
                display: "flex", alignItems: "center", justifyContent: "center",
                width: "28px", height: "28px", borderRadius: "6px", border: "none",
                backgroundColor: "transparent", color: "#94A3B8", cursor: "pointer",
              }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* ==================== MAIN CONTENT ==================== */}

      {/* ===== READER VIEW ===== */}
      {/* The main reading interface, split into three areas:
          - LEFT PANEL: Original text input (textarea before simplify, clickable sentences after)
          - RIGHT PANEL: Simplified text output (with reading ruler, chunked mode, Read Aloud)
          - BOTTOM PANEL: Tabbed area with Summary, Quiz, Mind Map, Multi-Level, Q&A Chat */}
      {currentView === "reader" && (
        <div style={{ maxWidth: "1400px", margin: "0 auto", height: "calc(100vh - 56px - 52px)", display: "flex", flexDirection: "column" }}>

          {/* TOP: Two-column text area (Original left, Simplified right) */}
          <div style={{ display: "flex", flex: 1, minHeight: 0 }}>

            {/* LEFT COLUMN: Original Text */}
            <div style={{
              flex: 1, overflowY: "auto", padding: "24px 16px 16px 32px",
              borderRight: (result || loading) ? "1px solid #E2E8F0" : "none",
            }}>
              {/* Header */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                  <h2 style={{ fontSize: "16px", fontWeight: "700", margin: 0, color: themeIndex === 5 ? "#E0E0E0" : "#0F172A" }}>
                    Your Text
                  </h2>
                  {/* Copy icon for original text — shown only after simplification */}
                  {inputText && result && (
                    <button onClick={() => {
                      navigator.clipboard.writeText(inputText).then(() => {
                        setCopiedOriginal(true);
                        setTimeout(() => setCopiedOriginal(false), 2000);
                      });
                    }} title="Copy original text" style={{
                      display: "flex", alignItems: "center", justifyContent: "center", gap: "5px",
                      padding: "5px 12px", borderRadius: "8px",
                      border: copiedOriginal ? "1.5px solid #22C55E" : (themeIndex === 5 ? "1.5px solid #3A3A4C" : "1.5px solid #CBD5E1"),
                      backgroundColor: copiedOriginal ? (themeIndex === 5 ? "#1a3a2a" : "#F0FDF4") : (themeIndex === 5 ? "#2A2A3C" : "#F8FAFC"),
                      color: copiedOriginal ? "#22C55E" : (themeIndex === 5 ? "#A0A0B0" : "#475569"),
                      cursor: "pointer", transition: "all 0.2s ease",
                      fontSize: "12px", fontWeight: "600",
                    }}>
                      {copiedOriginal ? (
                        <><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>Copied!</>
                      ) : (
                        <><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Copy</>
                      )}
                    </button>
                  )}
                </div>
                {inputText && (
                  <span style={{ fontSize: "11px", fontWeight: "600", color: "#94A3B8", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                    {subjectLabel} &middot; {wordCount.toLocaleString()} words
                    {result?.original_grade && <span> &middot; {result.original_grade}</span>}
                  </span>
                )}
              </div>

              {/* No text yet — show input area */}
              {!inputText && !loading && (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "300px", gap: "24px" }}>
                  <div style={{ textAlign: "center", marginBottom: "8px" }}>
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#CBD5E1" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ marginBottom: "16px" }}>
                      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
                      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
                    </svg>
                    <h2 style={{ fontSize: "20px", fontWeight: "600", color: themeIndex === 5 ? "#A0A0B0" : "#475569", margin: "0 0 8px 0" }}>
                      Paste or upload text to get started
                    </h2>
                    <p style={{ fontSize: "14px", color: "#94A3B8", margin: 0 }}>
                      LexiRead will simplify it for easier reading
                    </p>
                  </div>
                  <textarea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Paste your text here..."
                    style={{
                      width: "100%", maxWidth: "600px", minHeight: "180px",
                      padding: "16px 20px", fontSize: "15px",
                      border: "1.5px solid #E2E8F0", borderRadius: "12px",
                      backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                      color: theme.text, fontFamily,
                      outline: "none", resize: "vertical", lineHeight: 1.7,
                      transition: "border-color 0.2s",
                    }}
                    onFocus={(e) => e.target.style.borderColor = "#4A6FA5"}
                    onBlur={(e) => e.target.style.borderColor = "#E2E8F0"}
                  />
                  <div style={{ display: "flex", gap: "12px", alignItems: "center" }}>
                    <select value={targetLevel} onChange={(e) => setTargetLevel(e.target.value)} style={{
                      padding: "9px 12px", borderRadius: "8px",
                      border: "1px solid #E2E8F0", fontSize: "13px",
                      backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                      color: theme.text, cursor: "pointer",
                    }}>
                      {READING_LEVELS.map((l) => (
                        <option key={l.value} value={l.value}>{l.label}</option>
                      ))}
                    </select>
                    <button onClick={() => fileInputRef.current?.click()} style={{
                      padding: "9px 18px", borderRadius: "8px",
                      backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                      color: themeIndex === 5 ? "#A0A0B0" : "#475569",
                      border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
                    }}>
                      Upload file
                    </button>
                  </div>
                </div>
              )}

              {/* Text loaded — editable textarea (before simplify) or clickable sentences (after simplify) */}
              {inputText && !result && (
                <textarea
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  style={{
                    width: "100%", height: "calc(100% - 100px)", minHeight: "200px",
                    padding: "16px 20px", fontSize: `${fontSize}px`,
                    border: "1.5px solid #E2E8F0", borderRadius: "12px",
                    backgroundColor: themeIndex === 5 ? "#2A2A3C" : readingBgColor,
                    color: theme.text, fontFamily,
                    outline: "none", resize: "vertical",
                    lineHeight: lineHeight, letterSpacing: `${letterSpacing}em`,
                    wordSpacing: `${wordSpacing}em`,
                    boxSizing: "border-box",
                  }}
                />
              )}
              {inputText && result && (
                <div
                  style={{
                    width: "100%", height: "calc(100% - 100px)", minHeight: "200px",
                    padding: "16px 20px", fontSize: `${fontSize}px`,
                    border: "1.5px solid #E2E8F0", borderRadius: "12px",
                    backgroundColor: themeIndex === 5 ? "#2A2A3C" : readingBgColor,
                    color: theme.text, fontFamily,
                    overflowY: "auto",
                    lineHeight: lineHeight, letterSpacing: `${letterSpacing}em`,
                    wordSpacing: `${wordSpacing}em`,
                    boxSizing: "border-box",
                  }}
                >
                  <p style={{ fontSize: "11px", color: "#94A3B8", marginTop: 0, marginBottom: "12px", fontStyle: "italic" }}>
                    Click any sentence to simplify it individually
                  </p>
                  {inputText.split(/(?<=[.!?])\s+/).map((sentence, idx) => (
                    <span
                      key={idx}
                      onClick={(e) => handleSentenceClick(sentence, idx, e)}
                      style={{
                        cursor: "pointer",
                        borderRadius: "4px",
                        padding: "1px 2px",
                        transition: "background-color 0.15s ease",
                        backgroundColor: selectedSentence && selectedSentence.index === idx
                          ? (themeIndex === 5 ? "rgba(74,111,165,0.3)" : "rgba(74,111,165,0.12)")
                          : "transparent",
                      }}
                      onMouseEnter={(e) => { e.target.style.backgroundColor = themeIndex === 5 ? "rgba(74,111,165,0.2)" : "rgba(74,111,165,0.08)"; }}
                      onMouseLeave={(e) => { e.target.style.backgroundColor = selectedSentence && selectedSentence.index === idx ? (themeIndex === 5 ? "rgba(74,111,165,0.3)" : "rgba(74,111,165,0.12)") : "transparent"; }}
                    >
                      {sentence}
                    </span>
                  )).reduce((prev, curr, i) => i === 0 ? [curr] : [...prev, " ", curr], [])}
                </div>
              )}

              {/* Controls below textarea (only when not yet simplified) */}
              {inputText && !result && !loading && (
                <div style={{ display: "flex", gap: "10px", marginTop: "12px", alignItems: "center", flexWrap: "wrap" }}>
                  <select value={targetLevel} onChange={(e) => setTargetLevel(e.target.value)} style={{
                    padding: "9px 12px", borderRadius: "8px",
                    border: "1px solid #E2E8F0", fontSize: "13px",
                    backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                    color: theme.text,
                  }}>
                    {READING_LEVELS.map((l) => (
                      <option key={l.value} value={l.value}>{l.label}</option>
                    ))}
                  </select>
                  <button onClick={handleSimplify} style={{
                    padding: "10px 24px", borderRadius: "8px",
                    backgroundColor: "#4A6FA5", color: "white",
                    border: "none", cursor: "pointer", fontSize: "14px", fontWeight: "600",
                    boxShadow: "0 2px 8px rgba(74,111,165,0.3)",
                  }}>
                    Simplify Text
                  </button>
                  {inputText.length > 2500 && (
                    <button onClick={handleSimplifyAll} style={{
                      padding: "10px 20px", borderRadius: "8px",
                      backgroundColor: "#7C3AED", color: "white",
                      border: "none", cursor: "pointer", fontSize: "14px", fontWeight: "600",
                    }}>
                      Simplify All ({Math.ceil(inputText.length / 2500)} sections)
                    </button>
                  )}
                  <button onClick={handleClear} style={{
                    padding: "10px 16px", borderRadius: "8px",
                    backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                    color: "#64748B",
                    border: "none", cursor: "pointer", fontSize: "13px",
                  }}>
                    Clear
                  </button>
                </div>
              )}

              {/* Loading indicator */}
              {loading && (
                <div style={{
                  backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F8FAFC",
                  borderRadius: "12px", padding: "24px", marginTop: "12px",
                  border: "1px solid #E2E8F0",
                }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "12px", marginBottom: "12px" }}>
                    <div style={{
                      width: "24px", height: "24px", border: "3px solid #E2E8F0",
                      borderTopColor: "#4A6FA5", borderRadius: "50%",
                      animation: "pulse 1s linear infinite",
                    }} />
                    <span style={{ fontSize: "14px", fontWeight: "500", color: "#475569" }}>
                      {bulkProgress
                        ? `Simplifying section ${bulkProgress.current} of ${bulkProgress.total} (${bulkProgress.percent}%)`
                        : "Simplifying your text..."}
                    </span>
                  </div>
                  {bulkProgress && (
                    <div style={{ width: "100%", height: "4px", backgroundColor: "#E2E8F0", borderRadius: "2px", overflow: "hidden" }}>
                      <div style={{ width: `${bulkProgress.percent}%`, height: "100%", backgroundColor: "#4A6FA5", borderRadius: "2px", transition: "width 0.3s" }} />
                    </div>
                  )}
                  {!bulkProgress && etaMs > 0 && (
                    <p style={{ fontSize: "12px", color: "#94A3B8", margin: "8px 0 0 0" }}>
                      {formatSeconds(elapsedMs)} / ~{formatSeconds(etaMs)}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* RIGHT COLUMN: Simplified Text (only when result exists or loading) */}
            {(result || loading) && (
              <div style={{ flex: 1, overflowY: "auto", padding: "24px 32px 16px 16px" }}>
                {/* Header */}
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "12px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    <h2 style={{ fontSize: "16px", fontWeight: "700", margin: 0, color: themeIndex === 5 ? "#E0E0E0" : "#0F172A" }}>
                      {chunkedMode && chunks.length > 0
                        ? `Part ${currentChunk + 1} of ${chunks.length}`
                        : "Simplified Text"
                      }
                    </h2>
                    {/* Copy icon in the header — small clipboard icon next to title */}
                    {result && result.simplified_text && (
                      <button onClick={() => {
                        const text = chunkedMode && chunks.length > 0 ? chunks[currentChunk] : result.simplified_text;
                        navigator.clipboard.writeText(text).then(() => {
                          setCopiedSimplified(true);
                          setTimeout(() => setCopiedSimplified(false), 2000);
                        });
                      }} title="Copy simplified text" style={{
                        display: "flex", alignItems: "center", justifyContent: "center", gap: "5px",
                        padding: "5px 12px", borderRadius: "8px",
                        border: copiedSimplified ? "1.5px solid #22C55E" : (themeIndex === 5 ? "1.5px solid #3A3A4C" : "1.5px solid #CBD5E1"),
                        backgroundColor: copiedSimplified ? (themeIndex === 5 ? "#1a3a2a" : "#F0FDF4") : (themeIndex === 5 ? "#2A2A3C" : "#F8FAFC"),
                        color: copiedSimplified ? "#22C55E" : (themeIndex === 5 ? "#A0A0B0" : "#475569"),
                        cursor: "pointer", transition: "all 0.2s ease",
                        fontSize: "12px", fontWeight: "600",
                      }}>
                        {copiedSimplified ? (
                          <><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>Copied!</>
                        ) : (
                          <><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>Copy</>
                        )}
                      </button>
                    )}
                    {/* Edit toggle button — lets user edit simplified text */}
                    {result && result.simplified_text && (
                      <button onClick={() => {
                        if (editingSimplified) {
                          setEditingSimplified(false);
                        } else {
                          setEditedText(result.simplified_text);
                          setEditingSimplified(true);
                        }
                      }} title={editingSimplified ? "Cancel editing" : "Edit simplified text"} style={{
                        display: "flex", alignItems: "center", justifyContent: "center", gap: "5px",
                        padding: "5px 12px", borderRadius: "8px",
                        border: editingSimplified ? "1.5px solid #4A6FA5" : (themeIndex === 5 ? "1.5px solid #3A3A4C" : "1.5px solid #CBD5E1"),
                        backgroundColor: editingSimplified ? (themeIndex === 5 ? "#1a2a4a" : "#EFF6FF") : (themeIndex === 5 ? "#2A2A3C" : "#F8FAFC"),
                        color: editingSimplified ? "#4A6FA5" : (themeIndex === 5 ? "#A0A0B0" : "#475569"),
                        cursor: "pointer", transition: "all 0.2s ease",
                        fontSize: "12px", fontWeight: "600",
                      }}>
                        {editingSimplified ? (
                          <><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>Cancel</>
                        ) : (
                          <><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>Edit</>
                        )}
                      </button>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                    {result?.simplified_grade && (
                      <span style={{ fontSize: "11px", fontWeight: "600", color: "#94A3B8", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                        Grade: {result.simplified_grade}
                      </span>
                    )}
                    {lastDurationMs && (
                      <span style={{ fontSize: "11px", color: "#22C55E" }}>
                        {formatSeconds(lastDurationMs)}
                      </span>
                    )}
                  </div>
                </div>

                {/* Loading state for right column */}
                {loading && !result && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "200px", color: "#94A3B8" }}>
                    <p style={{ fontSize: "14px" }}>Simplified text will appear here...</p>
                  </div>
                )}

                {result && result.simplified_text && !loading && (
                  <div>
                    {result.note && (
                      <p style={{ fontSize: "12px", color: "#D97706", marginBottom: "8px" }}>{result.note}</p>
                    )}

                    {/* Chunked reading mode */}
                    {chunkedMode && chunks.length > 0 ? (
                      <div>
                        {/* Progress bar */}
                        <div style={{ marginBottom: "16px" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "6px" }}>
                            <span style={{ fontSize: "12px", color: "#94A3B8" }}>Chunk {currentChunk + 1} of {chunks.length}</span>
                            <span style={{ fontSize: "12px", color: "#94A3B8" }}>{Math.round(((currentChunk + 1) / chunks.length) * 100)}%</span>
                          </div>
                          <div style={{ width: "100%", height: "4px", backgroundColor: "#E2E8F0", borderRadius: "2px" }}>
                            <div style={{ width: `${((currentChunk + 1) / chunks.length) * 100}%`, height: "100%", backgroundColor: "#22C55E", borderRadius: "2px", transition: "width 0.3s" }} />
                          </div>
                        </div>

                        {/* Current chunk */}
                        <div
                          ref={simplifiedRef}
                          onMouseMove={handleRulerMouseMove}
                          onMouseLeave={handleRulerMouseLeave}
                          onDoubleClick={handleWordDoubleClick}
                          style={{ ...readableStyle, position: "relative", cursor: "text",
                            backgroundColor: themeIndex === 5 ? "#2A2A3C" : readingBgColor,
                            border: "1.5px solid #E2E8F0", borderRadius: "12px", padding: "20px",
                          }}
                        >
                          {rulerEnabled && rulerVisible && (
                            <>
                              <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: Math.max(0, rulerY - rulerBandHeight / 2), backgroundColor: "rgba(0,0,0,0.15)", pointerEvents: "none", transition: "height 0.05s ease" }} />
                              <div style={{ position: "absolute", top: rulerY + rulerBandHeight / 2, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.15)", pointerEvents: "none", transition: "top 0.05s ease" }} />
                            </>
                          )}
                          <p style={{ margin: 0 }}>
                            {highlightConcepts(chunks[currentChunk], result.key_concepts)}
                          </p>
                        </div>

                        {/* Chunk controls */}
                        <div style={{ display: "flex", gap: "10px", marginTop: "16px", alignItems: "center" }}>
                          {!chunkUnderstood && (
                            <button onClick={handleChunkUnderstood} style={{
                              padding: "10px 20px", borderRadius: "8px",
                              backgroundColor: "#059669", color: "white",
                              border: "none", cursor: "pointer", fontSize: "14px", fontWeight: "600",
                            }}>
                              I Understand
                            </button>
                          )}
                          {chunkUnderstood && currentChunk < chunks.length - 1 && (
                            <button onClick={handleNextChunk} style={{
                              padding: "10px 20px", borderRadius: "8px",
                              backgroundColor: "#4A6FA5", color: "white",
                              border: "none", cursor: "pointer", fontSize: "14px", fontWeight: "600",
                            }}>
                              Next Chunk
                            </button>
                          )}
                        </div>
                      </div>
                    ) : (
                      /* Full text display — with edit mode toggle */
                      editingSimplified ? (
                        /* EDIT MODE: editable textarea */
                        <div style={{ position: "relative" }}>
                          <textarea
                            value={editedText}
                            onChange={(e) => setEditedText(e.target.value)}
                            autoFocus
                            style={{
                              ...readableStyle, width: "100%", minHeight: "200px",
                              backgroundColor: themeIndex === 5 ? "#2A2A3C" : readingBgColor,
                              border: "1.5px solid #4A6FA5", borderRadius: "12px", padding: "20px",
                              outline: "none", resize: "vertical", boxSizing: "border-box",
                              color: theme.text, fontFamily,
                            }}
                          />
                          <div style={{ display: "flex", gap: "8px", marginTop: "10px" }}>
                            <button onClick={() => {
                              setResult((prev) => ({ ...prev, simplified_text: editedText }));
                              setEditingSimplified(false);
                            }} style={{
                              padding: "8px 18px", borderRadius: "8px", border: "none",
                              backgroundColor: "#4A6FA5", color: "white", fontSize: "13px",
                              fontWeight: "600", cursor: "pointer",
                            }}>
                              Save Changes
                            </button>
                            <button onClick={() => setEditingSimplified(false)} style={{
                              padding: "8px 18px", borderRadius: "8px",
                              border: "1.5px solid #CBD5E1", backgroundColor: "transparent",
                              color: themeIndex === 5 ? "#A0A0B0" : "#64748B", fontSize: "13px",
                              fontWeight: "600", cursor: "pointer",
                            }}>
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                      /* READ MODE: normal display */
                      <div
                        ref={simplifiedRef}
                        onMouseMove={handleRulerMouseMove}
                        onMouseLeave={handleRulerMouseLeave}
                        onDoubleClick={handleWordDoubleClick}
                        style={{ ...readableStyle, position: "relative", cursor: "text",
                          backgroundColor: themeIndex === 5 ? "#2A2A3C" : readingBgColor,
                          border: "1.5px solid #E2E8F0", borderRadius: "12px", padding: "20px",
                          minHeight: "100px",
                        }}
                      >
                        {rulerEnabled && rulerVisible && (
                          <>
                            <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: Math.max(0, rulerY - rulerBandHeight / 2), backgroundColor: "rgba(0,0,0,0.15)", pointerEvents: "none", transition: "height 0.05s ease" }} />
                            <div style={{ position: "absolute", top: rulerY + rulerBandHeight / 2, left: 0, right: 0, bottom: 0, backgroundColor: "rgba(0,0,0,0.15)", pointerEvents: "none", transition: "top 0.05s ease" }} />
                          </>
                        )}
                        {result.simplified_text.split("\n").map((para, i) => (
                          <p key={i} style={{ marginBottom: "16px" }}>
                            {highlightConcepts(para, result.key_concepts)}
                          </p>
                        ))}
                      </div>
                      )
                    )}

                    {/* Key Concepts inline */}
                    {result.key_concepts && result.key_concepts.length > 0 && (
                      <div style={{ marginTop: "16px" }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                          {result.key_concepts.map((c, i) => (
                            <span key={i} style={{
                              display: "inline-block", padding: "4px 10px", borderRadius: "6px",
                              backgroundColor: "#FDE8E8", color: "#C53030",
                              fontSize: "12px", fontWeight: "500",
                            }}>
                              {c}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Action buttons */}
                    <div style={{ display: "flex", gap: "8px", marginTop: "16px", flexWrap: "wrap", alignItems: "center" }}>
                      {/* Copy icon button — clipboard icon that turns into a checkmark when copied */}
                      <button onClick={() => {
                        const text = chunkedMode && chunks.length > 0 ? chunks[currentChunk] : result.simplified_text;
                        navigator.clipboard.writeText(text).then(() => {
                          setCopiedSimplified(true);
                          setTimeout(() => setCopiedSimplified(false), 2000);
                        });
                      }} title="Copy simplified text" style={{
                        display: "flex", alignItems: "center", gap: "6px",
                        padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "600",
                        backgroundColor: copiedSimplified ? (themeIndex === 5 ? "#1a3a2a" : "#F0FDF4") : (themeIndex === 5 ? "#2A2A3C" : "#F8FAFC"),
                        color: copiedSimplified ? "#22C55E" : (themeIndex === 5 ? "#A0A0B0" : "#475569"),
                        border: copiedSimplified ? "1.5px solid #22C55E" : (themeIndex === 5 ? "1.5px solid #3A3A4C" : "1.5px solid #CBD5E1"),
                        cursor: "pointer", transition: "all 0.2s ease",
                      }}>
                        {copiedSimplified ? (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                        ) : (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                        )}
                        {copiedSimplified ? "Copied!" : "Copy"}
                      </button>
                      {/* Re-simplify at different level */}
                      <select value={targetLevel} onChange={(e) => setTargetLevel(e.target.value)} style={{
                        padding: "7px 10px", borderRadius: "8px",
                        border: "1px solid #E2E8F0", fontSize: "12px",
                        backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                        color: theme.text, cursor: "pointer",
                      }}>
                        {READING_LEVELS.map((l) => (
                          <option key={l.value} value={l.value}>{l.label}</option>
                        ))}
                      </select>
                      <button onClick={handleSimplify} style={{
                        padding: "8px 14px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
                        backgroundColor: "#4A6FA5", color: "white",
                        border: "none", cursor: "pointer",
                      }}>
                        Re-simplify
                      </button>
                      <span style={{ width: "1px", height: "20px", backgroundColor: "#E2E8F0" }} />
                      <button onClick={handleSummarise} disabled={summaryLoading} style={{
                        padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
                        backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                        color: "#64748B", border: "none", cursor: "pointer",
                        opacity: summaryLoading ? 0.5 : 1,
                      }}>
                        {summaryLoading ? "Summarising..." : "Summarise"}
                      </button>
                      <button onClick={handleGenerateQuiz} disabled={quizLoading} style={{
                        padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
                        backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                        color: "#64748B", border: "none", cursor: "pointer",
                        opacity: quizLoading ? 0.5 : 1,
                      }}>
                        {quizLoading ? "Creating quiz..." : "Generate Quiz"}
                      </button>
                      <button onClick={handleMultiLevelSimplify} disabled={multiLevelLoading} style={{
                        padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
                        backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                        color: "#64748B", border: "none", cursor: "pointer",
                        opacity: multiLevelLoading ? 0.5 : 1,
                      }}>
                        {multiLevelLoading ? "Processing..." : "Multi-Level"}
                      </button>
                      <button onClick={handleGenerateMindMap} disabled={mindMapLoading} style={{
                        padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
                        backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                        color: "#64748B", border: "none", cursor: "pointer",
                        opacity: mindMapLoading ? 0.5 : 1,
                      }}>
                        {mindMapLoading ? "Generating..." : "Mind Map"}
                      </button>
                      <button onClick={handleClear} style={{
                        padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
                        backgroundColor: "transparent",
                        color: "#94A3B8", border: "none", cursor: "pointer",
                      }}>
                        Clear
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* BOTTOM: Tabbed Panel (Summary, Concepts, Ask, Quiz, Mind Map, Words) */}
          {(result || summary || quizQuestions.length > 0 || mindMap || wordBank.length > 0 || multiLevelData) && (
            <div style={{
              borderTop: "1px solid #E2E8F0",
              backgroundColor: themeIndex === 5 ? "#1A1A2E" : "#FFFFFF",
              maxHeight: "300px", display: "flex", flexDirection: "column",
              flexShrink: 0,
            }}>
              {/* Panel Tabs */}
              <div style={{
                display: "flex", borderBottom: "1px solid #E2E8F0",
                overflowX: "auto", flexShrink: 0,
              }}>
                {[
                  { id: "summary", label: "Summary" },
                  { id: "concepts", label: "Concepts" },
                  { id: "ask", label: "Ask" },
                  { id: "quiz", label: "Quiz" },
                  { id: "mindmap", label: "Mind Map" },
                  { id: "wordbank", label: `Words${wordBank.length > 0 ? ` (${wordBank.length})` : ""}` },
                ].map((tab) => (
                  <button key={tab.id}
                    className={`right-tab ${rightPanelTab === tab.id ? "active" : ""}`}
                    onClick={() => setRightPanelTab(tab.id)}
                    style={{
                      color: rightPanelTab === tab.id ? (themeIndex === 5 ? "#E0E0E0" : "#1E293B") : (themeIndex === 5 ? "#6B7280" : "#94A3B8"),
                      borderBottomColor: rightPanelTab === tab.id ? "#4A6FA5" : "transparent",
                    }}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {/* Panel Content */}
              <div style={{ flex: 1, overflowY: "auto", padding: "16px 24px" }}>

                {/* SUMMARY TAB */}
                {rightPanelTab === "summary" && (
                  <div>
                    {!inputText.trim() && (
                      <p style={{ fontSize: "13px", color: "#94A3B8", lineHeight: 1.6 }}>
                        Load some text to generate a summary.
                      </p>
                    )}
                    {inputText.trim() && !summary && !summaryLoading && (
                      <button onClick={handleSummarise} style={{
                        padding: "10px 20px", borderRadius: "8px",
                        backgroundColor: "#4A6FA5", color: "white",
                        border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "600",
                      }}>
                        Generate Summary
                      </button>
                    )}
                    {summaryLoading && (
                      <p style={{ fontSize: "13px", color: "#94A3B8", fontStyle: "italic" }}>Generating summary...</p>
                    )}
                    {summary && (
                      <div style={{ display: "flex", gap: "24px" }}>
                        <p style={{ flex: 1, fontSize: "14px", color: theme.text, lineHeight: 1.7, margin: 0 }}>
                          {summary.summary}
                        </p>
                        {result?.key_concepts && result.key_concepts.length > 0 && (
                          <div style={{ minWidth: "200px" }}>
                            <h4 style={{ fontSize: "12px", fontWeight: "600", color: "#64748B", marginBottom: "8px", marginTop: 0 }}>Key points:</h4>
                            <ul style={{ margin: 0, paddingLeft: "16px" }}>
                              {result.key_concepts.map((c, i) => (
                                <li key={i} style={{ fontSize: "13px", color: theme.text, lineHeight: 1.6, marginBottom: "4px" }}>{c}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* CONCEPTS TAB */}
                {rightPanelTab === "concepts" && (
                  <div>
                    {result?.key_concepts && result.key_concepts.length > 0 && (
                      <div style={{ marginBottom: "16px" }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                          {result.key_concepts.map((c, i) => (
                            <span key={i} style={{
                              display: "inline-block", padding: "4px 10px", borderRadius: "6px",
                              backgroundColor: "#FDE8E8", color: "#C53030",
                              fontSize: "12px", fontWeight: "500",
                            }}>
                              {c}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                    {!result?.key_concepts?.length && !multiLevelData && !multiLevelLoading && (
                      <p style={{ fontSize: "13px", color: "#94A3B8", lineHeight: 1.6 }}>
                        Simplify some text to see key concepts here.
                      </p>
                    )}
                    {inputText.trim() && !multiLevelData && !multiLevelLoading && (
                      <button onClick={handleMultiLevelSimplify} style={{
                        padding: "10px 20px", borderRadius: "8px",
                        backgroundColor: "#7C3AED", color: "white",
                        border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "600",
                        marginTop: "8px",
                      }}>
                        Generate Multi-Level Versions
                      </button>
                    )}
                    {multiLevelLoading && (
                      <p style={{ fontSize: "13px", color: "#94A3B8", fontStyle: "italic" }}>Creating multi-level versions...</p>
                    )}
                    {multiLevelData && multiLevelData.levels && (
                      <div style={{ marginTop: "12px" }}>
                        <div style={{ display: "flex", gap: "4px", marginBottom: "12px" }}>
                          {multiLevelData.levels.map((lvl) => (
                            <button key={lvl.level} onClick={() => setActiveSimplifyLevel(lvl.level)} style={{
                              padding: "6px 12px", borderRadius: "6px", fontSize: "12px", fontWeight: "500",
                              backgroundColor: activeSimplifyLevel === lvl.level ? "#7C3AED" : (themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"),
                              color: activeSimplifyLevel === lvl.level ? "white" : "#64748B",
                              border: "none", cursor: "pointer",
                            }}>
                              {lvl.level.charAt(0).toUpperCase() + lvl.level.slice(1)}
                            </button>
                          ))}
                        </div>
                        {multiLevelData.levels.filter(l => l.level === activeSimplifyLevel).map((lvl) => (
                          <div key={lvl.level}>
                            <p style={{ fontSize: "11px", color: "#94A3B8", marginBottom: "8px" }}>
                              Grade: {lvl.grade} &middot; Score: {lvl.reading_score}
                            </p>
                            <p style={{ fontSize: "13px", color: theme.text, lineHeight: 1.7 }}>
                              {lvl.text}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* ASK TAB */}
                {rightPanelTab === "ask" && (
                  <div style={{ display: "flex", flexDirection: "column", height: "100%" }}>
                    <div style={{ flex: 1, overflowY: "auto", marginBottom: "8px" }}>
                      {chatMessages.length === 0 && (
                        <p style={{ fontSize: "13px", color: "#94A3B8", lineHeight: 1.6 }}>
                          {inputText.trim() ? "Ask any question about the text." : "Load some text first, then ask questions about it."}
                        </p>
                      )}
                      {chatMessages.map((msg, i) => (
                        <div key={i} style={{
                          marginBottom: "8px",
                          textAlign: msg.role === "user" ? "right" : "left",
                        }}>
                          <div style={{
                            display: "inline-block", maxWidth: "80%",
                            padding: "8px 12px", borderRadius: "10px",
                            backgroundColor: msg.role === "user" ? "#4A6FA5" : (themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"),
                            color: msg.role === "user" ? "white" : theme.text,
                            fontSize: "13px", lineHeight: 1.5,
                            textAlign: "left",
                          }}>
                            {msg.text}
                            {msg.source && (
                              <p style={{ fontSize: "11px", color: msg.role === "user" ? "rgba(255,255,255,0.7)" : "#94A3B8", marginTop: "4px", fontStyle: "italic" }}>
                                Source: "{msg.source}"
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                      {chatLoading && <p style={{ fontSize: "13px", color: "#94A3B8", fontStyle: "italic" }}>Thinking...</p>}
                      <div ref={chatEndRef} />
                    </div>
                    <div style={{ display: "flex", gap: "8px" }}>
                      <input
                        type="text"
                        value={chatInput}
                        onChange={(e) => setChatInput(e.target.value)}
                        onKeyDown={handleChatKeyDown}
                        placeholder="Type your question..."
                        disabled={!inputText.trim()}
                        style={{
                          flex: 1, padding: "8px 12px", borderRadius: "8px",
                          border: "1px solid #E2E8F0", fontSize: "13px",
                          backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                          color: theme.text, outline: "none",
                        }}
                      />
                      <button onClick={handleAskQuestion} disabled={chatLoading || !chatInput.trim() || !inputText.trim()} style={{
                        padding: "8px 14px", borderRadius: "8px",
                        backgroundColor: "#4A6FA5", color: "white",
                        border: "none", cursor: "pointer", fontSize: "13px",
                        opacity: (chatLoading || !chatInput.trim() || !inputText.trim()) ? 0.5 : 1,
                      }}>
                        Ask
                      </button>
                    </div>
                  </div>
                )}

                {/* QUIZ TAB */}
                {rightPanelTab === "quiz" && (
                  <div>
                    {!quizQuestions.length && !quizLoading && (
                      <div>
                        <p style={{ fontSize: "13px", color: "#94A3B8", lineHeight: 1.6, marginBottom: "12px" }}>
                          Test your understanding with a quiz.
                        </p>
                        <button onClick={handleGenerateQuiz} disabled={!inputText.trim() && !result} style={{
                          padding: "10px 20px", borderRadius: "8px",
                          backgroundColor: "#D97706", color: "white",
                          border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "600",
                          opacity: (!inputText.trim() && !result) ? 0.5 : 1,
                        }}>
                          Generate Quiz
                        </button>
                      </div>
                    )}
                    {quizLoading && <p style={{ fontSize: "13px", color: "#94A3B8", fontStyle: "italic" }}>Creating quiz questions...</p>}

                    {quizQuestions.length > 0 && (
                      <div style={{ display: "flex", gap: "16px", flexWrap: "wrap" }}>
                        {quizQuestions.map((q, qi) => (
                          <div key={qi} style={{ flex: "1 1 300px", marginBottom: "12px" }}>
                            <p style={{ fontSize: "13px", fontWeight: "600", color: theme.text, marginBottom: "8px" }}>
                              {qi + 1}. {q.question}
                            </p>
                            {q.options.map((opt, oi) => {
                              const isSelected = quizAnswers[qi] === oi;
                              const isCorrect = quizSubmitted && oi === q.correct_index;
                              const isWrong = quizSubmitted && isSelected && oi !== q.correct_index;
                              return (
                                <button key={oi} onClick={() => handleQuizAnswer(qi, oi)} style={{
                                  display: "block", width: "100%", textAlign: "left",
                                  padding: "6px 10px", borderRadius: "6px", marginBottom: "4px",
                                  fontSize: "12px", border: "1px solid",
                                  borderColor: isCorrect ? "#059669" : isWrong ? "#EF4444" : isSelected ? "#4A6FA5" : "#E2E8F0",
                                  backgroundColor: isCorrect ? "#F0FDF4" : isWrong ? "#FEF2F2" : isSelected ? "#EFF6FF" : "transparent",
                                  color: theme.text, cursor: quizSubmitted ? "default" : "pointer",
                                }}>
                                  {opt}
                                </button>
                              );
                            })}
                            {quizSubmitted && q.explanation && (
                              <p style={{ fontSize: "11px", color: "#64748B", marginTop: "4px", fontStyle: "italic", lineHeight: 1.5 }}>
                                {q.explanation}
                              </p>
                            )}
                          </div>
                        ))}
                        {!quizSubmitted && (
                          <button onClick={handleSubmitQuiz} disabled={Object.keys(quizAnswers).length < quizQuestions.length} style={{
                            padding: "10px 20px", borderRadius: "8px",
                            backgroundColor: "#059669", color: "white",
                            border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "600",
                            opacity: Object.keys(quizAnswers).length < quizQuestions.length ? 0.5 : 1,
                          }}>
                            Submit Quiz
                          </button>
                        )}
                        {quizSubmitted && (
                          <div style={{
                            padding: "10px 16px", borderRadius: "8px",
                            backgroundColor: quizScore === quizQuestions.length ? "#F0FDF4" : "#FFF7ED",
                            display: "flex", alignItems: "center", gap: "12px",
                          }}>
                            <span style={{ fontSize: "16px", fontWeight: "700", color: quizScore === quizQuestions.length ? "#059669" : "#D97706" }}>
                              {quizScore} / {quizQuestions.length}
                            </span>
                            <span style={{ fontSize: "12px", color: "#64748B" }}>
                              {quizScore === quizQuestions.length ? "Perfect!" : "Review above"}
                            </span>
                            <button onClick={() => { setQuizQuestions([]); setQuizAnswers({}); setQuizSubmitted(false); setQuizScore(0); handleGenerateQuiz(); }} style={{
                              padding: "4px 12px", borderRadius: "6px",
                              backgroundColor: "transparent", color: "#4A6FA5",
                              border: "1px solid #4A6FA5", cursor: "pointer", fontSize: "12px",
                            }}>
                              Retake
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {/* MIND MAP TAB */}
                {rightPanelTab === "mindmap" && (
                  <div>
                    {!mindMap && !mindMapLoading && (
                      <div>
                        <p style={{ fontSize: "13px", color: "#94A3B8", lineHeight: 1.6, marginBottom: "12px" }}>
                          Visualise how ideas in your text connect.
                        </p>
                        <button onClick={handleGenerateMindMap} disabled={!inputText.trim()} style={{
                          padding: "10px 20px", borderRadius: "8px",
                          backgroundColor: "#EC4899", color: "white",
                          border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "600",
                          opacity: !inputText.trim() ? 0.5 : 1,
                        }}>
                          Generate Mind Map
                        </button>
                      </div>
                    )}
                    {mindMapLoading && <p style={{ fontSize: "13px", color: "#94A3B8", fontStyle: "italic" }}>Generating mind map...</p>}

                    {mindMap && mindMap.nodes && mindMap.nodes.length > 0 && (
                      <div>
                        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: "8px" }}>
                          <button onClick={() => setMindMapFullscreen(true)} style={{
                            padding: "8px 18px", borderRadius: "8px", fontSize: "13px", fontWeight: "600",
                            backgroundColor: "#4A6FA5", color: "white",
                            border: "none", cursor: "pointer",
                            boxShadow: "0 2px 6px rgba(74,111,165,0.3)",
                          }}>
                            ⛶ View Full Screen
                          </button>
                        </div>
                        <svg ref={svgRef} viewBox="0 0 900 500" style={{
                          width: "100%", height: "220px", cursor: dragNode ? "grabbing" : "default",
                          backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FAFBFC", borderRadius: "12px",
                          border: "1px solid #E2E8F0",
                        }}
                        onMouseMove={handleSvgMouseMove}
                        onMouseUp={handleSvgMouseUp}
                        onMouseLeave={handleSvgMouseUp}
                        >
                          {/* Curved edges */}
                          {mindMap.edges && mindMap.edges.map((edge, i) => {
                            const fromPos = nodePositions[edge.source || edge.from];
                            const toPos = nodePositions[edge.target || edge.to];
                            if (!fromPos || !toPos) return null;
                            const midX = (fromPos.x + toPos.x) / 2;
                            const midY = (fromPos.y + toPos.y) / 2;
                            const dx = toPos.x - fromPos.x;
                            const dy = toPos.y - fromPos.y;
                            const cx = midX - dy * 0.15;
                            const cy = midY + dx * 0.15;
                            return (
                              <path key={i}
                                d={`M ${fromPos.x} ${fromPos.y} Q ${cx} ${cy} ${toPos.x} ${toPos.y}`}
                                stroke="#4A6FA5" strokeWidth="3" fill="none" strokeLinecap="round"
                                opacity="0.8" />
                            );
                          })}
                          {/* Nodes as rounded pills */}
                          {mindMap.nodes.map((node, i) => {
                            const pos = nodePositions[node.id];
                            if (!pos) return null;
                            const groupColor = GROUP_COLORS[node.group % GROUP_COLORS.length];
                            const isSelected = selectedNode === node.id;
                            const isCenter = i === 0;
                            const labelText = node.label.length > 20 ? node.label.substring(0, 20) + "..." : node.label;
                            const pillW = isCenter ? 160 : Math.max(100, labelText.length * 7.5 + 24);
                            const pillH = isCenter ? 44 : 34;
                            return (
                              <g key={node.id}
                                onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
                                onClick={() => setSelectedNode(isSelected ? null : node.id)}
                                style={{ cursor: "grab" }}
                              >
                                {isSelected && (
                                  <rect x={pos.x - pillW/2 - 3} y={pos.y - pillH/2 - 3} width={pillW + 6} height={pillH + 6}
                                    rx={pillH/2 + 3} fill="none" stroke="#4A6FA5" strokeWidth="2" opacity="0.4" />
                                )}
                                <rect x={pos.x - pillW/2} y={pos.y - pillH/2} width={pillW} height={pillH}
                                  rx={pillH/2} fill={isCenter ? "#4A6FA5" : groupColor.fill}
                                  stroke={isSelected ? "#4A6FA5" : (isCenter ? "#3D5F8C" : groupColor.stroke)}
                                  strokeWidth={isCenter ? 2 : 1.5}
                                  filter={isCenter ? "url(#centerShadow)" : "none"} />
                                <text x={pos.x} y={pos.y + (isCenter ? 5 : 4)} textAnchor="middle"
                                  fontSize={isCenter ? "13" : "11"} fontWeight={isCenter ? "700" : "600"}
                                  fill={isCenter ? "#FFFFFF" : groupColor.text}
                                  style={{ pointerEvents: "none", userSelect: "none" }}>
                                  {labelText}
                                </text>
                              </g>
                            );
                          })}
                          <defs>
                            <filter id="centerShadow" x="-20%" y="-20%" width="140%" height="140%">
                              <feDropShadow dx="0" dy="2" stdDeviation="4" floodOpacity="0.15" />
                            </filter>
                          </defs>
                        </svg>
                        {selectedNode && mindMap.nodes.find(n => n.id === selectedNode) && (
                          <div style={{
                            marginTop: "10px", padding: "10px 14px", borderRadius: "8px",
                            backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F8FAFC",
                            border: "1px solid #E2E8F0",
                          }}>
                            <p style={{ fontWeight: "600", fontSize: "13px", margin: "0 0 4px 0", color: theme.text }}>
                              {mindMap.nodes.find(n => n.id === selectedNode).label}
                            </p>
                            <p style={{ fontSize: "12px", color: "#64748B", margin: 0, lineHeight: 1.5 }}>
                              {mindMap.nodes.find(n => n.id === selectedNode).description || "No description available."}
                            </p>
                          </div>
                        )}
                      </div>
                    )}

                    {mindMap && (!mindMap.nodes || mindMap.nodes.length === 0) && (
                      <p style={{ fontSize: "13px", color: "#94A3B8" }}>No mind map data available. Try with more text.</p>
                    )}
                  </div>
                )}

                {/* WORD BANK TAB — shows saved words and their definitions.
                    Words are added by double-clicking any word in the simplified text.
                    Each entry shows the word, its definition, and a remove button. */}
                {rightPanelTab === "wordbank" && (
                  <div>
                    <p style={{ fontSize: "12px", color: "#CBD5E1", marginBottom: "8px" }}>
                      Double-click any word in the text to save it
                    </p>
                    {wordBank.length === 0 ? (
                      <p style={{ fontSize: "13px", color: "#94A3B8" }}>No words saved yet</p>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                        {wordBank.map((entry, i) => (
                          <div key={entry.word + i} style={{
                            backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F8FAFC",
                            border: "1px solid #E2E8F0", borderRadius: "8px", padding: "10px 14px",
                            position: "relative", minWidth: "180px", flex: "1 1 200px", maxWidth: "300px",
                          }}>
                            <div style={{ position: "absolute", top: "6px", right: "6px", display: "flex", gap: "4px" }}>
                              <button onClick={() => speakText(`${entry.word}. ${entry.definition}`)} style={{
                                background: "none", border: "none", cursor: "pointer",
                                fontSize: "12px", color: "#94A3B8", padding: "2px",
                              }}>
                                🔊
                              </button>
                              <button onClick={() => removeFromWordBank(entry.word)} style={{
                                background: "none", border: "none", cursor: "pointer",
                                fontSize: "12px", color: "#CBD5E1", padding: "2px",
                              }}>
                                ✕
                              </button>
                            </div>
                            <p style={{ fontWeight: "600", fontSize: "14px", margin: "0 0 4px 0", color: theme.text }}>
                              {entry.word}
                            </p>
                            <p style={{
                              fontSize: "12px", margin: 0, color: "#64748B", lineHeight: 1.5,
                              fontStyle: entry.definition === "Loading..." ? "italic" : "normal",
                              opacity: entry.definition === "Loading..." ? 0.5 : 1,
                            }}>
                              {entry.definition}
                            </p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ===== LIBRARY VIEW ===== */}
      {currentView === "library" && (
        <div style={{ maxWidth: "800px", margin: "0 auto", padding: "32px 24px" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
            <h2 style={{ fontSize: "22px", fontWeight: "700", margin: 0, color: themeIndex === 5 ? "#E0E0E0" : "#0F172A" }}>Library</h2>
            {sessionHistory.length > 0 && (
              <button onClick={clearHistory} style={{
                padding: "8px 16px", borderRadius: "8px",
                backgroundColor: "#FEF2F2", color: "#EF4444",
                border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
              }}>
                Clear All
              </button>
            )}
          </div>

          {sessionHistory.length === 0 ? (
            <div style={{ textAlign: "center", padding: "48px 0", color: "#94A3B8" }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#CBD5E1" strokeWidth="1.5" style={{ marginBottom: "16px" }}>
                <path d="M12 8v4l3 3" />
                <circle cx="12" cy="12" r="10" />
              </svg>
              <p style={{ fontSize: "15px", fontWeight: "500", margin: "0 0 4px 0" }}>No history yet</p>
              <p style={{ fontSize: "13px", margin: 0 }}>Your simplified texts and uploads will appear here</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
              {sessionHistory.map((entry) => (
                <button key={entry.id} onClick={() => loadFromHistory(entry)} style={{
                  display: "flex", justifyContent: "space-between", alignItems: "center",
                  padding: "16px 20px", borderRadius: "10px",
                  backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                  border: "1px solid #E2E8F0",
                  cursor: "pointer", textAlign: "left", width: "100%",
                  transition: "box-shadow 0.15s",
                }}
                onMouseEnter={(e) => e.currentTarget.style.boxShadow = "0 2px 8px rgba(0,0,0,0.08)"}
                onMouseLeave={(e) => e.currentTarget.style.boxShadow = "none"}
                >
                  <div>
                    <p style={{ fontWeight: "600", fontSize: "14px", margin: "0 0 4px 0", color: theme.text }}>
                      {entry.title}
                    </p>
                    <p style={{ fontSize: "12px", color: "#94A3B8", margin: 0 }}>
                      {entry.wordCount} words &middot; {entry.type === "upload" ? "Uploaded" : "Simplified"} &middot; {new Date(entry.timestamp).toLocaleDateString()}
                    </p>
                  </div>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#94A3B8" strokeWidth="2"><polyline points="9 18 15 12 9 6" /></svg>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ===== SETTINGS VIEW ===== */}
      {/* Accessibility controls panel with:
          - Typography: font size, letter spacing, word spacing, line height sliders
          - OpenDyslexic font toggle
          - BDA background colour picker (cream, light blue, mint, etc.)
          - Theme selector (light/dark/pastel backgrounds)
          - Chunked Reading toggle
          - Reading Ruler toggle
          - Reading level dropdown
          - Lexi Voice Companion toggle
          - Tutorial replay button
          - Reset Profile button */}
      {currentView === "settings" && (
        <div style={{ maxWidth: "700px", margin: "0 auto", padding: "32px 24px" }}>
          <h2 style={{ fontSize: "22px", fontWeight: "700", margin: "0 0 24px 0", color: themeIndex === 5 ? "#E0E0E0" : "#0F172A" }}>Settings</h2>

          {/* Accessibility Settings */}
          <div style={{
            backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
            borderRadius: "12px", padding: "24px",
            border: "1px solid #E2E8F0", marginBottom: "16px",
          }}>
            <h3 style={{ fontSize: "15px", fontWeight: "600", marginTop: 0, marginBottom: "20px", color: theme.text }}>Accessibility</h3>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
              <div>
                <label style={{ fontWeight: "500", display: "block", marginBottom: "8px", fontSize: "13px", color: "#64748B" }}>Font Size: {fontSize}px</label>
                <input type="range" min="14" max="32" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
              <div>
                <label style={{ fontWeight: "500", display: "block", marginBottom: "8px", fontSize: "13px", color: "#64748B" }}>Letter Spacing: {letterSpacing.toFixed(2)}em</label>
                <input type="range" min="0" max="0.3" step="0.01" value={letterSpacing} onChange={(e) => setLetterSpacing(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
              <div>
                <label style={{ fontWeight: "500", display: "block", marginBottom: "8px", fontSize: "13px", color: "#64748B" }}>Word Spacing: {wordSpacing.toFixed(2)}em</label>
                <input type="range" min="0" max="0.5" step="0.02" value={wordSpacing} onChange={(e) => setWordSpacing(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
              <div>
                <label style={{ fontWeight: "500", display: "block", marginBottom: "8px", fontSize: "13px", color: "#64748B" }}>Line Height: {lineHeight.toFixed(1)}</label>
                <input type="range" min="1.2" max="3" step="0.1" value={lineHeight} onChange={(e) => setLineHeight(Number(e.target.value))} style={{ width: "100%" }} />
              </div>
            </div>

            {/* BDA Reading Background Color */}
            <div style={{ marginTop: "20px" }}>
              <label style={{ fontWeight: "500", display: "block", marginBottom: "10px", fontSize: "13px", color: "#64748B" }}>
                Reading Background (BDA Recommended)
              </label>
              <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
                {[
                  { color: "#FFFFFF", label: "White" },
                  { color: "#FDF6E3", label: "Cream" },
                  { color: "#E8F4FD", label: "Light Blue" },
                  { color: "#FFFDE7", label: "Light Yellow" },
                  { color: "#F0FFF0", label: "Mint" },
                  { color: "#FFF0F5", label: "Lavender" },
                ].map((opt) => (
                  <button
                    key={opt.color}
                    onClick={() => setReadingBgColor(opt.color)}
                    title={opt.label}
                    style={{
                      width: "48px", height: "48px", borderRadius: "10px",
                      backgroundColor: opt.color,
                      border: readingBgColor === opt.color ? "3px solid #4A6FA5" : "2px solid #CBD5E1",
                      cursor: "pointer", position: "relative",
                      boxShadow: readingBgColor === opt.color ? "0 0 0 2px rgba(74,111,165,0.3)" : "none",
                      transition: "all 0.15s ease",
                    }}
                  >
                    {readingBgColor === opt.color && (
                      <span style={{ position: "absolute", top: "50%", left: "50%", transform: "translate(-50%, -50%)", fontSize: "16px", color: "#4A6FA5" }}>✓</span>
                    )}
                  </button>
                ))}
              </div>
              <p style={{ fontSize: "11px", color: "#94A3B8", marginTop: "8px", marginBottom: 0 }}>
                Pastel backgrounds reduce visual stress — British Dyslexia Association
              </p>
            </div>
          </div>

          {/* Theme */}
          <div style={{
            backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
            borderRadius: "12px", padding: "24px",
            border: "1px solid #E2E8F0", marginBottom: "16px",
          }}>
            <h3 style={{ fontSize: "15px", fontWeight: "600", marginTop: 0, marginBottom: "16px", color: theme.text }}>Theme</h3>
            <div style={{ display: "flex", gap: "12px", flexWrap: "wrap" }}>
              {THEMES.map((t, i) => (
                <button key={t.name} onClick={() => setThemeIndex(i)} style={{
                  display: "flex", alignItems: "center", gap: "8px",
                  padding: "10px 16px", borderRadius: "8px",
                  border: themeIndex === i ? "2px solid #4A6FA5" : "1px solid #E2E8F0",
                  backgroundColor: t.bg, color: t.text,
                  cursor: "pointer", fontSize: "13px", fontWeight: themeIndex === i ? "600" : "400",
                }}>
                  <div style={{ width: "16px", height: "16px", borderRadius: "50%", backgroundColor: t.bg, border: "2px solid " + t.text }} />
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          {/* Reading Tools */}
          <div style={{
            backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
            borderRadius: "12px", padding: "24px",
            border: "1px solid #E2E8F0", marginBottom: "16px",
          }}>
            <h3 style={{ fontSize: "15px", fontWeight: "600", marginTop: 0, marginBottom: "16px", color: theme.text }}>Reading Tools</h3>
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <p style={{ fontWeight: "500", fontSize: "14px", margin: "0 0 2px 0", color: theme.text }}>Dyslexia Font</p>
                  <p style={{ fontSize: "12px", color: "#94A3B8", margin: 0 }}>Use OpenDyslexic font for easier reading</p>
                </div>
                <button className={`toggle-switch ${useDyslexicFont ? "active" : ""}`} onClick={() => setUseDyslexicFont(!useDyslexicFont)} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <p style={{ fontWeight: "500", fontSize: "14px", margin: "0 0 2px 0", color: theme.text }}>Lexi Voice Companion</p>
                  <p style={{ fontSize: "12px", color: "#94A3B8", margin: 0 }}>AI voice guide that reads and explains</p>
                </div>
                <button className={`toggle-switch ${lexiEnabled ? "active" : ""}`} onClick={() => { setLexiEnabled(!lexiEnabled); if (lexiEnabled) lexiStop(); }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <p style={{ fontWeight: "500", fontSize: "14px", margin: "0 0 2px 0", color: theme.text }}>Chunked Reading</p>
                  <p style={{ fontSize: "12px", color: "#94A3B8", margin: 0 }}>Break text into small, manageable pieces</p>
                </div>
                <button className={`toggle-switch ${chunkedMode ? "active" : ""}`} onClick={() => setChunkedMode(!chunkedMode)} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <div>
                  <p style={{ fontWeight: "500", fontSize: "14px", margin: "0 0 2px 0", color: theme.text }}>Reading Ruler</p>
                  <p style={{ fontSize: "12px", color: "#94A3B8", margin: 0 }}>Highlights one line at a time</p>
                </div>
                <button className={`toggle-switch ${rulerEnabled ? "active" : ""}`} onClick={() => setRulerEnabled(!rulerEnabled)} />
              </div>
            </div>
          </div>

          {/* Profile & Help */}
          <div style={{
            backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
            borderRadius: "12px", padding: "24px",
            border: "1px solid #E2E8F0",
          }}>
            <h3 style={{ fontSize: "15px", fontWeight: "600", marginTop: 0, marginBottom: "16px", color: theme.text }}>Profile & Help</h3>
            {userProfile && (
              <p style={{ fontSize: "13px", color: "#64748B", marginBottom: "16px" }}>
                Signed in as <strong>{userProfile.name}</strong>
                {userProfile.studyLevel && <span> &middot; {userProfile.studyLevel}</span>}
                {userProfile.subject && <span> &middot; {userProfile.subject}</span>}
              </p>
            )}
            <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
              <button onClick={() => { setShowTutorial(true); setTutorialStep(0); }} style={{
                padding: "10px 20px", borderRadius: "8px",
                backgroundColor: themeIndex === 5 ? "#3A3A4C" : "#F1F5F9",
                color: "#64748B", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
              }}>
                Tutorial
              </button>
              <button onClick={handleResetProfile} style={{
                padding: "10px 20px", borderRadius: "8px",
                backgroundColor: themeIndex === 5 ? "#3A3A4C" : "#F1F5F9",
                color: "#64748B", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
              }}>
                Reset Profile
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== BOTTOM TOOLBAR ==================== */}
      <div style={{
        position: "fixed", bottom: 0, left: 0, right: 0,
        height: "52px", borderTop: "1px solid #E2E8F0",
        backgroundColor: themeIndex === 5 ? "rgba(30,30,46,0.97)" : "rgba(255,255,255,0.97)",
        backdropFilter: "blur(12px)", WebkitBackdropFilter: "blur(12px)",
        display: "flex", alignItems: "center", justifyContent: "center",
        gap: "24px", padding: "0 24px",
        zIndex: 100,
      }}>
        {/* Font Size Controls */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <button onClick={() => setFontSize(Math.max(14, fontSize - 1))} style={{
            width: "30px", height: "30px", borderRadius: "6px",
            border: "1px solid #E2E8F0", backgroundColor: "transparent",
            cursor: "pointer", fontSize: "13px", fontWeight: "600",
            color: themeIndex === 5 ? "#A0A0B0" : "#64748B",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            A-
          </button>
          <span style={{ fontSize: "12px", color: "#94A3B8", minWidth: "32px", textAlign: "center" }}>{fontSize}px</span>
          <button onClick={() => setFontSize(Math.min(32, fontSize + 1))} style={{
            width: "30px", height: "30px", borderRadius: "6px",
            border: "1px solid #E2E8F0", backgroundColor: "transparent",
            cursor: "pointer", fontSize: "13px", fontWeight: "600",
            color: themeIndex === 5 ? "#A0A0B0" : "#64748B",
            display: "flex", alignItems: "center", justifyContent: "center",
          }}>
            A+
          </button>
        </div>

        {/* Divider */}
        <div style={{ width: "1px", height: "24px", backgroundColor: "#E2E8F0" }} />

        {/* Line Spacing */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "12px", color: "#94A3B8" }}>Line spacing</span>
          <input type="range" min="1.2" max="3.0" step="0.1" value={lineHeight}
            onChange={(e) => setLineHeight(Number(e.target.value))}
            style={{ width: "80px" }}
          />
          <span style={{ fontSize: "12px", color: "#64748B", fontWeight: "500", minWidth: "24px" }}>{lineHeight.toFixed(1)}</span>
        </div>

        {/* Divider */}
        <div style={{ width: "1px", height: "24px", backgroundColor: "#E2E8F0" }} />

        {/* Theme Dots */}
        <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
          {THEMES.map((t, i) => (
            <button key={t.name} onClick={() => setThemeIndex(i)} title={t.name} style={{
              width: "18px", height: "18px", borderRadius: "50%",
              backgroundColor: t.bg,
              border: themeIndex === i ? "2px solid #4A6FA5" : "2px solid #CBD5E1",
              cursor: "pointer", padding: 0,
              boxShadow: themeIndex === i ? "0 0 0 2px rgba(74,111,165,0.3)" : "none",
              transition: "all 0.15s",
            }} />
          ))}
        </div>

        {/* Divider */}
        <div style={{ width: "1px", height: "24px", backgroundColor: "#E2E8F0" }} />

        {/* Dyslexia Font Toggle */}
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span style={{ fontSize: "12px", color: "#94A3B8", fontWeight: "500" }}>T</span>
          <span style={{ fontSize: "12px", color: "#94A3B8" }}>Dyslexia font</span>
          <button className={`toggle-switch ${useDyslexicFont ? "active" : ""}`}
            onClick={() => setUseDyslexicFont(!useDyslexicFont)}
            style={{ transform: "scale(0.85)" }}
          />
        </div>

        {/* Divider */}
        <div style={{ width: "1px", height: "24px", backgroundColor: "#E2E8F0" }} />

        {/* Play Button */}
        <button onClick={() => {
          if (result?.simplified_text) {
            handleSpeak();
          } else if (inputText.trim()) {
            speakText(inputText.substring(0, 500));
          }
        }} style={{
          display: "flex", alignItems: "center", gap: "6px",
          padding: "6px 16px", borderRadius: "6px",
          backgroundColor: speaking ? "#EF4444" : "#4A6FA5",
          color: "white", border: "none", cursor: "pointer",
          fontSize: "12px", fontWeight: "500",
          opacity: (ttsLoading || (!result?.simplified_text && !inputText.trim())) ? 0.5 : 1,
        }}>
          {speaking ? (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" /><rect x="14" y="4" width="4" height="16" /></svg>
              Stop
            </>
          ) : (
            <>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3" /></svg>
              Play
            </>
          )}
        </button>
      </div>

      {/* FULLSCREEN MIND MAP OVERLAY */}
      {mindMapFullscreen && mindMap && mindMap.nodes && mindMap.nodes.length > 0 && (
        <div style={{
          position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
          backgroundColor: themeIndex === 5 ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.97)",
          zIndex: 9999, display: "flex", flexDirection: "column",
        }}>
          {/* Header */}
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            padding: "16px 24px", borderBottom: "1px solid #E2E8F0",
            backgroundColor: themeIndex === 5 ? "#1A1A2E" : "#FFFFFF",
          }}>
            <h2 style={{ fontSize: "18px", fontWeight: "700", margin: 0, color: themeIndex === 5 ? "#E0E0E0" : "#0F172A" }}>
              Mind Map
            </h2>
            <button onClick={() => setMindMapFullscreen(false)} style={{
              padding: "8px 16px", borderRadius: "8px",
              backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
              color: "#64748B", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
            }}>
              ✕ Close
            </button>
          </div>
          {/* SVG area */}
          <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
            <svg ref={svgRef} viewBox="0 0 1200 800" style={{
              width: "100%", height: "100%", cursor: dragNode ? "grabbing" : "default",
              backgroundColor: themeIndex === 5 ? "#1E1E30" : "#FAFBFC",
            }}
            onMouseMove={handleSvgMouseMove}
            onMouseUp={handleSvgMouseUp}
            onMouseLeave={handleSvgMouseUp}
            >
              {/* Curved edges */}
              {mindMap.edges && mindMap.edges.map((edge, i) => {
                const fromPos = nodePositions[edge.source || edge.from];
                const toPos = nodePositions[edge.target || edge.to];
                if (!fromPos || !toPos) return null;
                const midX = (fromPos.x + toPos.x) / 2;
                const midY = (fromPos.y + toPos.y) / 2;
                const dx = toPos.x - fromPos.x;
                const dy = toPos.y - fromPos.y;
                const cx = midX - dy * 0.2;
                const cy = midY + dx * 0.2;
                return (
                  <path key={i}
                    d={`M ${fromPos.x} ${fromPos.y} Q ${cx} ${cy} ${toPos.x} ${toPos.y}`}
                    stroke={themeIndex === 5 ? "#7B93B0" : "#4A6FA5"} strokeWidth="3" fill="none" strokeLinecap="round"
                    opacity="0.8" />
                );
              })}
              {/* Nodes */}
              {mindMap.nodes.map((node, i) => {
                const pos = nodePositions[node.id];
                if (!pos) return null;
                const groupColor = GROUP_COLORS[node.group % GROUP_COLORS.length];
                const isSelected = selectedNode === node.id;
                const isCenter = i === 0;
                const labelText = node.label;
                const pillW = isCenter ? 200 : Math.max(120, labelText.length * 8.5 + 32);
                const pillH = isCenter ? 52 : 40;
                return (
                  <g key={node.id}
                    onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
                    onClick={() => setSelectedNode(isSelected ? null : node.id)}
                    style={{ cursor: "grab" }}
                  >
                    {isSelected && (
                      <rect x={pos.x - pillW/2 - 4} y={pos.y - pillH/2 - 4} width={pillW + 8} height={pillH + 8}
                        rx={pillH/2 + 4} fill="none" stroke="#4A6FA5" strokeWidth="2.5" opacity="0.4" />
                    )}
                    <rect x={pos.x - pillW/2} y={pos.y - pillH/2} width={pillW} height={pillH}
                      rx={pillH/2} fill={isCenter ? "#4A6FA5" : groupColor.fill}
                      stroke={isSelected ? "#4A6FA5" : (isCenter ? "#3D5F8C" : groupColor.stroke)}
                      strokeWidth={isCenter ? 2.5 : 1.5}
                      filter={isCenter ? "url(#centerShadowFS)" : "none"} />
                    <text x={pos.x} y={pos.y + (isCenter ? 6 : 5)} textAnchor="middle"
                      fontSize={isCenter ? "15" : "13"} fontWeight={isCenter ? "700" : "600"}
                      fill={isCenter ? "#FFFFFF" : groupColor.text}
                      style={{ pointerEvents: "none", userSelect: "none" }}>
                      {labelText}
                    </text>
                  </g>
                );
              })}
              <defs>
                <filter id="centerShadowFS" x="-20%" y="-20%" width="140%" height="140%">
                  <feDropShadow dx="0" dy="3" stdDeviation="6" floodOpacity="0.2" />
                </filter>
              </defs>
            </svg>
            {/* Selected node detail panel */}
            {selectedNode && mindMap.nodes.find(n => n.id === selectedNode) && (
              <div style={{
                position: "absolute", bottom: "20px", left: "50%", transform: "translateX(-50%)",
                padding: "14px 20px", borderRadius: "12px", maxWidth: "500px",
                backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                border: "1px solid #E2E8F0",
                boxShadow: "0 4px 20px rgba(0,0,0,0.1)",
              }}>
                <p style={{ fontWeight: "700", fontSize: "15px", margin: "0 0 6px 0", color: theme.text }}>
                  {mindMap.nodes.find(n => n.id === selectedNode).label}
                </p>
                <p style={{ fontSize: "13px", color: "#64748B", margin: 0, lineHeight: 1.6 }}>
                  {mindMap.nodes.find(n => n.id === selectedNode).description || "No description available."}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ==================== SENTENCE SIMPLIFICATION POPUP ==================== */}
      {/* Appears when user clicks a sentence in the original text (left panel).
          Shows: original sentence vs simplified version, with Flesch-Kincaid
          readability grades for both. Fixed-position overlay with backdrop. */}
      {selectedSentence && (
        <>
          <div onClick={() => setSelectedSentence(null)} style={{
            position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
            backgroundColor: "rgba(0,0,0,0.15)", zIndex: 9998,
          }} />
          <div style={{
            position: "fixed",
            top: Math.min(sentencePopupPos.top, window.innerHeight - 260),
            left: Math.max(16, Math.min(sentencePopupPos.left, window.innerWidth - 400)),
            width: "380px", maxHeight: "240px",
            backgroundColor: themeIndex === 5 ? "#1E1E2E" : "#FFFFFF",
            borderRadius: "14px", padding: "18px 20px",
            boxShadow: "0 12px 40px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.08)",
            border: `1px solid ${themeIndex === 5 ? "#3A3A4C" : "#E2E8F0"}`,
            zIndex: 9999, overflowY: "auto",
            fontFamily: "'Nunito Sans', sans-serif",
          }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "10px" }}>
              <span style={{ fontSize: "12px", fontWeight: "700", color: "#4A6FA5", textTransform: "uppercase", letterSpacing: "0.06em" }}>
                Sentence Simplification
              </span>
              <button onClick={() => setSelectedSentence(null)} style={{
                background: "none", border: "none", cursor: "pointer", fontSize: "16px",
                color: "#94A3B8", padding: "2px 6px", borderRadius: "4px",
              }}>×</button>
            </div>

            {selectedSentence.loading ? (
              <div style={{ textAlign: "center", padding: "20px 0", color: "#94A3B8" }}>
                <div style={{ fontSize: "13px" }}>Simplifying sentence...</div>
              </div>
            ) : (
              <div>
                <div style={{ fontSize: "13px", color: themeIndex === 5 ? "#A0A0B0" : "#64748B", marginBottom: "10px", lineHeight: 1.5 }}>
                  <span style={{ fontWeight: "600", color: themeIndex === 5 ? "#C0C0D0" : "#475569" }}>Original: </span>
                  {selectedSentence.text}
                </div>
                <div style={{
                  fontSize: "14px", color: themeIndex === 5 ? "#E0E0F0" : "#1E293B",
                  backgroundColor: themeIndex === 5 ? "rgba(74,111,165,0.15)" : "rgba(74,111,165,0.06)",
                  padding: "12px 14px", borderRadius: "8px", lineHeight: 1.6, marginBottom: "10px",
                  borderLeft: "3px solid #4A6FA5",
                }}>
                  <span style={{ fontWeight: "600" }}>Simplified: </span>
                  {selectedSentence.simplified}
                </div>
                {selectedSentence.scores && (
                  <div style={{ display: "flex", gap: "16px", fontSize: "11px", color: "#94A3B8" }}>
                    <span>Original: {selectedSentence.scores.originalGrade}</span>
                    <span>→</span>
                    <span style={{ color: "#22C55E" }}>Simplified: {selectedSentence.scores.simplifiedGrade}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      </>)}
    </div>
  );
}

export default App;
