// LexiRead — AI-Powered Reading Assistant for Dyslexic Students

import React, { useState, useRef, useEffect, useCallback } from "react";
import { KokoroTTS } from "kokoro-js";

// Constants
import { READING_LEVELS, THEMES, READING_PROBLEMS, TUTORIAL_STEPS, ONBOARDING_STEPS } from "./constants";

// Services
import * as api from "./services/api";

// Utils
import { splitIntoChunks, estimateMs, recordSample, formatSeconds, highlightConcepts, getAutoConfig, splitForBulkSimplify, stripMarkdown } from "./utils";

// Pages (route-level views)
import LoginPage from "./pages/LoginPage";
import SettingsView from "./pages/SettingsView";
import LibraryView from "./pages/LibraryView";

// Components (reusable UI pieces)
import OnboardingWizard from "./components/OnboardingWizard";
import TutorialOverlay from "./components/TutorialOverlay";
import QuizOverlay from "./components/QuizOverlay";
import MindMapView from "./components/MindMapView";
import SentencePopup from "./components/SentencePopup";
import BottomToolbar from "./components/BottomToolbar";

let kokoroInstance = null;
let kokoroLoading = false;
let kokoroLoadPromise = null;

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

// Constants imported from ./constants

function App() {

  const [authToken, setAuthToken] = useState(localStorage.getItem("lexiread_token") || null);
  const [authUser, setAuthUser] = useState(() => {
    try {
      const saved = localStorage.getItem("lexiread_user");
      return saved ? JSON.parse(saved) : null;
    } catch { return null; }
  });
  const [authView, setAuthView] = useState("login");
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState("");

  const [inputText, setInputText] = useState("");
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const currentAudioRef = useRef(null);
  const [targetLevel, setTargetLevel] = useState("grade6");

  const [elapsedMs, setElapsedMs] = useState(0);
  const [lastDurationMs, setLastDurationMs] = useState(null);
  const [etaMs, setEtaMs] = useState(0);
  const timerRef = useRef(null);
  const startTimeRef = useRef(0);

  const [fontSize, setFontSize] = useState(20);
  const [letterSpacing, setLetterSpacing] = useState(0.08);
  const [wordSpacing, setWordSpacing] = useState(0.16);
  const [lineHeight, setLineHeight] = useState(2.0);
  const [useDyslexicFont, setUseDyslexicFont] = useState(false);
  const [readingBgColor, setReadingBgColor] = useState("#FFFFFF");
  const [themeIndex, setThemeIndex] = useState(0);
  const [showSettings, setShowSettings] = useState(false);

  const [selectedSentence, setSelectedSentence] = useState(null);
  const [sentencePopupPos, setSentencePopupPos] = useState({ top: 0, left: 0 });

  const [chatMessages, setChatMessages] = useState([]);
  const [chatInput, setChatInput] = useState("");
  const [chatLoading, setChatLoading] = useState(false);
  const chatEndRef = useRef(null);

  const [summary, setSummary] = useState(null);
  const [summaryLoading, setSummaryLoading] = useState(false);

  const [bulkProgress, setBulkProgress] = useState(null);

  const [rulerEnabled, setRulerEnabled] = useState(false);
  const [rulerY, setRulerY] = useState(0);
  const simplifiedRef = useRef(null);
  const [rulerVisible, setRulerVisible] = useState(false);

  const [wordBank, setWordBank] = useState([]);
  const [showWordBank, setShowWordBank] = useState(false);
  const [definingWord, setDefiningWord] = useState(null);

  const [mindMap, setMindMap] = useState(null);
  const [mindMapLoading, setMindMapLoading] = useState(false);
  const [selectedNode, setSelectedNode] = useState(null);
  const [mindMapFullscreen, setMindMapFullscreen] = useState(false);
  const [nodePositions, setNodePositions] = useState({});
  const [dragNode, setDragNode] = useState(null);
  const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });
  const [showMindMap, setShowMindMap] = useState(false);
  const svgRef = useRef(null);

  const [lexiEnabled, setLexiEnabled] = useState(true);
  const [lexiMessage, setLexiMessage] = useState("");
  const [lexiSpeaking, setLexiSpeaking] = useState(false);
  const lexiTimeoutRef = useRef(null);

  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [userProfile, setUserProfile] = useState(null);
  const [onboardingData, setOnboardingData] = useState({
    name: "",
    age: "",
    studyLevel: "",
    subject: "",
    problems: [],
  });

  const [chunkedMode, setChunkedMode] = useState(false);
  const [chunks, setChunks] = useState([]);
  const [currentChunk, setCurrentChunk] = useState(0);
  const [chunkUnderstood, setChunkUnderstood] = useState(false);

  const [keyConcepts, setKeyConcepts] = useState([]);
  const [conceptReminders, setConceptReminders] = useState(0);

  const [quizQuestions, setQuizQuestions] = useState([]);
  const [quizLoading, setQuizLoading] = useState(false);
  const [showQuiz, setShowQuiz] = useState(false);
  const [quizAnswers, setQuizAnswers] = useState({});
  const [quizSubmitted, setQuizSubmitted] = useState(false);
  const [quizScore, setQuizScore] = useState(0);
  const [showQuizOverlay, setShowQuizOverlay] = useState(false);
  const [showWordBankPanel, setShowWordBankPanel] = useState(false);

  const [wordTooltip, setWordTooltip] = useState(null);
  const [wordAddedToast, setWordAddedToast] = useState(null);

  const [multiLevelData, setMultiLevelData] = useState(null);
  const [multiLevelLoading, setMultiLevelLoading] = useState(false);
  const [showMultiLevel, setShowMultiLevel] = useState(false);
  const [activeSimplifyLevel, setActiveSimplifyLevel] = useState("moderate");

  const [copiedSimplified, setCopiedSimplified] = useState(false);
  const [copiedOriginal, setCopiedOriginal] = useState(false);

  const [editingSimplified, setEditingSimplified] = useState(false);
  const [editedText, setEditedText] = useState("");

  const [showTutorial, setShowTutorial] = useState(false);
  const [tutorialStep, setTutorialStep] = useState(0);

  const tutorialSteps = TUTORIAL_STEPS;

  const [sessionHistory, setSessionHistory] = useState([]);
  const [showHistory, setShowHistory] = useState(false);

  const [currentView, setCurrentView] = useState("reader");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [rightPanelTab, setRightPanelTab] = useState("summary");

  const addToHistory = useCallback((entry) => {
    setSessionHistory((prev) => {
      const updated = [entry, ...prev].slice(0, 20);
      return updated;
    });
    saveHistoryEntryToServer(entry);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  const loadFromHistory = (entry) => {
    setInputText(entry.text);
    if (entry.result) setResult(entry.result);
    if (entry.summary) setSummary(entry.summary);
    setShowHistory(false);
    setCurrentView("reader");
    lexiSpeak(`Loaded "${entry.title}" from your history, ${userName}!`);
  };

  const clearHistory = async () => {
    setSessionHistory([]);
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

      localStorage.setItem("lexiread_token", data.token);
      localStorage.setItem("lexiread_user", JSON.stringify({
        user_id: data.user_id,
        display_name: data.display_name,
        email: data.email,
      }));
      setAuthToken(data.token);
      setAuthUser({ user_id: data.user_id, display_name: data.display_name, email: data.email });
      setAuthError("");

      setSessionHistory([]);
      setWordBank([]);
      loadUserWordBank(data.token);
      loadUserSettings(data.token);
      loadUserHistory(data.token);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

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

      localStorage.setItem("lexiread_token", data.token);
      localStorage.setItem("lexiread_user", JSON.stringify({
        user_id: data.user_id,
        display_name: data.display_name,
        email: data.email,
      }));
      setAuthToken(data.token);
      setAuthUser({ user_id: data.user_id, display_name: data.display_name, email: data.email });
      setAuthError("");

      setSessionHistory([]);
      setWordBank([]);
    } catch (err) {
      setAuthError(err.message);
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = () => {
    localStorage.removeItem("lexiread_token");
    localStorage.removeItem("lexiread_user");
    setAuthToken(null);
    setAuthUser(null);
    setResult(null);
    setInputText("");
    setSummary(null);
    setSessionHistory([]);
    setWordBank([]);
  };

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

  const loadUserSettings = async (token) => {
    try {
      const res = await fetch("http://localhost:8000/user/settings", {
        headers: { "Authorization": `Bearer ${token}` },
      });
      if (res.ok) {
        const data = await res.json();
        const s = data.settings || {};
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

  const saveWordToServer = async (word, definition) => {
    if (!authToken) return;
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

  useEffect(() => {
    if (authToken) {
      loadUserWordBank(authToken);
      loadUserSettings(authToken);
      loadUserHistory(authToken);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!authToken) return;
    const timer = setTimeout(() => saveSettingsToServer(), 2000);
    return () => clearTimeout(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontSize, letterSpacing, wordSpacing, lineHeight, useDyslexicFont, themeIndex, targetLevel]);

  const lexiAudioRef = useRef(null);
  const lexiUrlRef = useRef(null);

  const lexiSpeak = useCallback((message, delay = 0) => {
    if (!lexiEnabled) return;
    if (lexiTimeoutRef.current) clearTimeout(lexiTimeoutRef.current);
    lexiTimeoutRef.current = setTimeout(() => {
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

  const userName = userProfile?.name || authUser?.display_name || "friend";

  useEffect(() => {
    window.speechSynthesis.getVoices();

    const saved = localStorage.getItem("lexiread_profile");
    if (saved) {
      const profile = JSON.parse(saved);
      setUserProfile(profile);
      applyAutoConfig(profile.problems || []);
      setTimeout(() => {
        lexiSpeak(`Welcome back, ${profile.name}! I'm Lexi, your reading buddy. I'm here to help you today. Paste some text or upload a PDF whenever you're ready. No rush!`);
      }, 1500);
    } else {
      setShowOnboarding(true);
      setTimeout(() => {
        lexiSpeak("Hello! Welcome to LexiRead! I'm Lexi, your reading helper. Let's set things up so I can help you better. Don't worry, it's really quick!");
      }, 1000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const applyAutoConfig = (problems) => {
    const config = getAutoConfig(problems);
    if (config.rulerEnabled) setRulerEnabled(true);
    if (config.useDyslexicFont) setUseDyslexicFont(true);
    if (config.letterSpacing !== undefined) setLetterSpacing(config.letterSpacing);
    if (config.chunkedMode) setChunkedMode(true);
    if (config.fontSize) setFontSize(config.fontSize);
    if (config.lineHeight) setLineHeight(config.lineHeight);
  };

  const onboardingSteps = ONBOARDING_STEPS;

  const handleOnboardingNext = () => {
    const step = onboardingSteps[onboardingStep];
    if (step.type === "text" && !onboardingData[step.field].trim()) return;
    if (step.type === "select" && !onboardingData[step.field]) return;

    if (onboardingStep < onboardingSteps.length - 1) {
      const nextStep = onboardingStep + 1;
      setOnboardingStep(nextStep);
      const next = onboardingSteps[nextStep];
      lexiSpeak(next.lexiSays, 300);
    } else {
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

  const handleOnboardingProblemToggle = (problemId) => {
    setOnboardingData(prev => ({
      ...prev,
      problems: prev.problems.includes(problemId)
        ? prev.problems.filter(p => p !== problemId)
        : [...prev.problems, problemId],
    }));
  };

  // splitIntoChunks imported from ./utils

  const handleNextChunk = () => {
    setChunkUnderstood(false);
    if (currentChunk < chunks.length - 1) {
      const nextIdx = currentChunk + 1;
      setCurrentChunk(nextIdx);

      if (keyConcepts.length > 0 && (nextIdx + 1) % 3 === 0) {
        const conceptIdx = conceptReminders % keyConcepts.length;
        const concept = keyConcepts[conceptIdx];
        setConceptReminders(prev => prev + 1);
        lexiSpeak(`Before we continue, ${userName}, remember this key idea: ${concept}. Got it? Alright, here's the next part.`, 200);
      } else {
        lexiSpeak(`Great job, ${userName}! Here's the next part. Take your time reading it.`, 200);
      }
    } else {
      lexiSpeak(`Amazing, ${userName}! You've read the whole text! I'm really proud of you. You can ask me questions about it now, or try the mind map to see how the ideas connect!`, 300);
    }
  };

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

  const theme = THEMES[themeIndex];
  const fontFamily = useDyslexicFont ? "'OpenDyslexic', sans-serif" : "'Segoe UI', Tahoma, Geneva, Verdana, sans-serif";

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [chatMessages]);

  useEffect(() => {
    if (!wordTooltip) return;
    const handleClickAway = (e) => {
      if (!e.target.closest(".word-tooltip-popup")) {
        setWordTooltip(null);
      }
    };
    document.addEventListener("mousedown", handleClickAway);
    return () => document.removeEventListener("mousedown", handleClickAway);
  }, [wordTooltip]);

  const handleRulerMouseMove = useCallback((e) => {
    if (!rulerEnabled || !simplifiedRef.current) return;
    const rect = simplifiedRef.current.getBoundingClientRect();
    const y = e.clientY - rect.top + simplifiedRef.current.scrollTop;
    setRulerY(y);
    setRulerVisible(true);
  }, [rulerEnabled]);

  const handleRulerMouseLeave = useCallback(() => {
    setRulerVisible(false);
  }, []);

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

  const removeFromWordBank = (word) => {
    setWordBank((prev) => prev.filter((w) => w.word !== word));
  };

  const handleTextSelection = useCallback(() => {
    const selection = window.getSelection();
    const word = selection.toString().trim();
    if (!word || word.includes(" ") || word.length < 2) {
      setWordTooltip(null);
      return;
    }
    const range = selection.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    setWordTooltip({
      word,
      x: rect.left + rect.width / 2,
      y: rect.top - 10,
    });
  }, []);

  const handleTooltipAdd = useCallback(async (word) => {
    setWordTooltip(null);
    window.getSelection().removeAllRanges();
    if (wordBank.some((w) => w.word.toLowerCase() === word.toLowerCase())) {
      setWordAddedToast("Already in Word Bank!");
      setTimeout(() => setWordAddedToast(null), 2000);
      return;
    }
    const newEntry = { word, definition: "Loading...", timestamp: Date.now() };
    setWordBank((prev) => [newEntry, ...prev]);
    setWordAddedToast(`"${word}" added!`);
    setTimeout(() => setWordAddedToast(null), 2500);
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
  }, [wordBank]);

  const handleGenerateMindMap = async () => {
    if (!inputText.trim()) return;
    setMindMapLoading(true);
    setMindMap(null);
    setSelectedNode(null);
    setShowMindMap(true);
    setMindMapFullscreen(true);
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
        const cx = 450, cy = 250;
        const positions = {};
        if (data.nodes.length === 1) {
          positions[data.nodes[0].id] = { x: cx, y: cy };
        } else {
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

  const handleSvgMouseMove = useCallback((e) => {
    if (!dragNode || !svgRef.current) return;
    const pt = svgToViewBox(e);
    setNodePositions((prev) => ({ ...prev, [dragNode]: { x: pt.x - dragOffset.x, y: pt.y - dragOffset.y } }));
  }, [dragNode, dragOffset, svgToViewBox]);

  const handleSvgMouseUp = useCallback(() => {
    setDragNode(null);
  }, []);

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

  const stopTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  // estimateMs and recordSample imported from ./utils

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

  // formatSeconds imported from ./utils

  useEffect(() => stopTimer, []);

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

  const handleSimplify = async () => {
    if (!inputText.trim()) return;
    setLoading(true);
    startTimer(estimateMs(inputText.length));
    let succeeded = false;
    const controller = new AbortController();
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

      if (data.key_concepts && data.key_concepts.length > 0) {
        setKeyConcepts(data.key_concepts);
      }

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
          ? "The request was interrupted. Please try again."
          : "Error: Could not connect to the server.",
        original_grade: "N/A",
        simplified_grade: "N/A",
        key_concepts: [],
        target_hit: false,
        attempts: 0,
      });
      lexiSpeak("Oops, something went wrong. Don't worry, let's try again!", 500);
    }
    const finalMs = Date.now() - startTimeRef.current;
    if (succeeded) recordSample(inputText.length, finalMs);
    stopTimer();
    setElapsedMs(finalMs);
    setLastDurationMs(finalMs);
    setLoading(false);
  };

  const handleSimplifyAll = async () => {
    if (!inputText.trim()) return;
    setLoading(true);
    setResult(null);
    setSummary(null);
    setChatMessages([]);
    setChunks([]);
    setCurrentChunk(0);
    setChunkUnderstood(false);

    const rawChunks = [];
    const maxChunkSize = 2500;
    let remaining = inputText;
    while (remaining.length > 0) {
      if (remaining.length <= maxChunkSize) {
        rawChunks.push(remaining);
        break;
      }
      let splitAt = remaining.lastIndexOf("\n\n", maxChunkSize);
      if (splitAt < maxChunkSize * 0.4) {
        splitAt = remaining.lastIndexOf(". ", maxChunkSize);
        if (splitAt < maxChunkSize * 0.4) {
          splitAt = remaining.lastIndexOf("\n", maxChunkSize);
          if (splitAt < maxChunkSize * 0.4) {
            splitAt = maxChunkSize;
          }
        }
        if (splitAt > 0 && remaining[splitAt] === ".") splitAt += 1;
      }
      rawChunks.push(remaining.substring(0, splitAt).trim());
      remaining = remaining.substring(splitAt).trim();
    }

    const total = rawChunks.length;
    if (total <= 1) {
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
          simplifiedParts.push(rawChunks[i]);
          failed++;
        }
        if (data.key_concepts) {
          allConcepts.push(...data.key_concepts);
        }
      } catch (err) {
        console.error(`Chunk ${i + 1} failed:`, err);
        simplifiedParts.push(rawChunks[i]);
        failed++;
      }
    }

    const fullSimplified = simplifiedParts.join("\n\n");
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

    const newChunks = splitIntoChunks(fullSimplified);
    setChunks(newChunks);
    setCurrentChunk(0);
    setChunkUnderstood(false);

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

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split(".").pop().toLowerCase();
    if (!["pdf", "docx", "txt", "md"].includes(ext)) {
      lexiSpeak("Sorry, I can only read PDF, Word, text, or Markdown files. Please try one of those!");
      return;
    }

    if (ext === "md") {
      lexiSpeak(`Reading your Markdown file, ${userName}. Just a moment...`);
      try {
        const rawText = await file.text();
        const plainText = rawText
          .replace(/^#{1,6}\s+/gm, "")
          .replace(/(\*\*|__)(.*?)\1/g, "$2")
          .replace(/(\*|_)(.*?)\1/g, "$2")
          .replace(/~~(.*?)~~/g, "$1")
          .replace(/`{1,3}[^`]*`{1,3}/g, (m) => m.replace(/`/g, ""))
          .replace(/```[\s\S]*?```/g, "")
          .replace(/^\s*[-*+]\s+/gm, "")
          .replace(/^\s*\d+\.\s+/gm, "")
          .replace(/^\s*>\s+/gm, "")
          .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
          .replace(/!\[([^\]]*)\]\([^)]+\)/g, "")
          .replace(/^\s*---+\s*$/gm, "")
          .replace(/\|.*\|/g, "")
          .replace(/^\s*[-:]+\s*$/gm, "")
          .replace(/\n{3,}/g, "\n\n")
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

  const handleGenerateQuiz = async () => {
    const text = result?.simplified_text || inputText;
    if (!text.trim()) {
      lexiSpeak("Please add some text first so I can create a quiz!");
      return;
    }
    setQuizLoading(true);
    setShowQuiz(true);
    setShowQuizOverlay(true);
    setQuizSubmitted(false);
    setQuizAnswers({});
    setQuizScore(0);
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

  const handleQuizAnswer = (questionIndex, optionIndex) => {
    if (quizSubmitted) return;
    setQuizAnswers((prev) => ({ ...prev, [questionIndex]: optionIndex }));
  };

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

  const handleMultiLevelSimplify = async () => {
    const text = inputText.trim();
    if (!text) {
      lexiSpeak("Please add some text first so I can simplify it at different levels!");
      return;
    }
    setMultiLevelLoading(true);
    setShowMultiLevel(true);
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

  const currentUrlRef = useRef(null);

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

  const handleSpeak = () => {
    if (!result || !result.simplified_text) return;
    if (speaking) {
      stopKokoroAudio();
      return;
    }
    const textToSpeak = chunkedMode && chunks.length > 0 ? chunks[currentChunk] : result.simplified_text;
    speakText(textToSpeak);
  };

  const handleAskQuestion = async () => {
    if (!chatInput.trim() || !inputText.trim()) return;
    const question = chatInput.trim();
    const lowerQ = question.toLowerCase();
    setChatInput("");

    const isMindMap = /mind\s*map|concept\s*map|visuali[sz]e.*ideas|show.*connections/i.test(question);
    const isQuiz = /quiz|test\s*me|test\s*my|check\s*my\s*understanding/i.test(question);
    const isSummary = /summar|sum\s*this\s*up|give\s*me.*summary|tldr|brief\s*overview|shorten/i.test(question);
    const isMultiLevel = /multi.?level|different\s*levels|all\s*levels|simplif.*levels/i.test(question);

    if (isMindMap) {
      setChatMessages((prev) => [...prev, { role: "user", text: question }]);
      setChatMessages((prev) => [...prev, { role: "assistant", text: "Generating a visual mind map for you now! 🗺️" }]);
      handleGenerateMindMap();
      return;
    }
    if (isQuiz) {
      setChatMessages((prev) => [...prev, { role: "user", text: question }]);
      setChatMessages((prev) => [...prev, { role: "assistant", text: "Creating a quiz to test your understanding! 📝" }]);
      handleGenerateQuiz();
      return;
    }
    if (isSummary) {
      setChatMessages((prev) => [...prev, { role: "user", text: question }]);
      handleSummarise();
      return;
    }
    if (isMultiLevel) {
      setChatMessages((prev) => [...prev, { role: "user", text: question }]);
      setChatMessages((prev) => [...prev, { role: "assistant", text: "Generating multi-level simplified versions for you! 📚" }]);
      handleMultiLevelSimplify();
      return;
    }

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

  const handleChatKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleAskQuestion();
    }
  };

  const handleSummarise = async () => {
    if (!inputText.trim()) return;
    setSummaryLoading(true);
    setSummary(null);
    setChatMessages((prev) => [...prev, { role: "user", text: "Summarise this text for me" }]);
    setChatLoading(true);
    lexiSpeak(`Let me create a short summary for you, ${userName}!`, 0);
    try {
      const response = await fetch("http://localhost:8000/summarise", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: inputText, target_level: targetLevel }),
      });
      const data = await response.json();
      setSummary(data);
      setChatMessages((prev) => [...prev, { role: "assistant", text: data.summary }]);
      lexiSpeak(`Here's a quick summary, ${userName}. This captures the main ideas in just a few sentences!`, 500);
    } catch (error) {
      setSummary({ summary: "Error: Could not connect to the server.", reading_level: 0, grade: "N/A" });
      setChatMessages((prev) => [...prev, { role: "assistant", text: "Sorry, I couldn't generate a summary right now. Please try again." }]);
    }
    setSummaryLoading(false);
    setChatLoading(false);
  };

  const readableStyle = {
    fontSize: `${fontSize}px`,
    letterSpacing: `${letterSpacing}em`,
    wordSpacing: `${wordSpacing}em`,
    lineHeight: lineHeight,
    fontFamily: fontFamily,
    maxWidth: "70ch",
  };

  const rulerBandHeight = fontSize * lineHeight * 2;

  const handleResetProfile = () => {
    localStorage.removeItem("lexiread_profile");
    setUserProfile(null);
    setOnboardingData({ name: "", age: "", studyLevel: "", subject: "", problems: [] });
    setOnboardingStep(0);
    setShowOnboarding(true);
    lexiSpeak("No worries! Let's set things up again. What's your name?", 500);
  };

  // highlightConcepts imported from ./utils

  const wordCount = React.useMemo(() => inputText ? inputText.split(/\s+/).filter(Boolean).length : 0, [inputText]);
  const subjectLabel = userProfile?.subject || "General";

  const fileInputRef = useRef(null);

  return (
    <div style={{ minHeight: "100vh", backgroundColor: theme.bg, color: theme.text, transition: "background-color 0.3s ease, color 0.3s ease", fontFamily }}>

      {!authUser && (
        <LoginPage
          authView={authView} setAuthView={setAuthView}
          authError={authError} setAuthError={setAuthError}
          authLoading={authLoading}
          handleLogin={handleLogin} handleRegister={handleRegister}
        />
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
        @keyframes fadeIn {
          from { opacity: 0; transform: translate(-50%, -100%) scale(0.95); }
          to { opacity: 1; transform: translate(-50%, -100%) scale(1); }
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
      <OnboardingWizard
        showOnboarding={showOnboarding} onboardingStep={onboardingStep}
        onboardingData={onboardingData} setOnboardingData={setOnboardingData}
        handleOnboardingNext={handleOnboardingNext}
        handleOnboardingProblemToggle={handleOnboardingProblemToggle}
        onboardingSteps={onboardingSteps} lexiSpeaking={lexiSpeaking}
        READING_PROBLEMS={READING_PROBLEMS}
      />

      <TutorialOverlay
        showTutorial={showTutorial} setShowTutorial={setShowTutorial}
        tutorialStep={tutorialStep} setTutorialStep={setTutorialStep}
        tutorialSteps={tutorialSteps} lexiSpeak={lexiSpeak}
      />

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
                  {inputText && (
                    <button onClick={() => {
                      setInputText("");
                      setResult(null);
                      setSummary(null);
                      setChunks([]);
                      setCurrentChunk(0);
                      setMultiLevelData(null);
                      setMindMap(null);
                      setQuizQuestions([]);
                      setChatMessages([]);
                      stopKokoroAudio();
                    }} title="Clear text" style={{
                      display: "flex", alignItems: "center", justifyContent: "center", gap: "5px",
                      padding: "5px 12px", borderRadius: "8px",
                      border: themeIndex === 5 ? "1.5px solid #3A3A4C" : "1.5px solid #CBD5E1",
                      backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F8FAFC",
                      color: themeIndex === 5 ? "#A0A0B0" : "#475569",
                      cursor: "pointer", transition: "all 0.2s ease",
                      fontSize: "12px", fontWeight: "600",
                    }}>
                      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>Clear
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
                  <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                    {result?.simplified_grade && (
                      <span style={{ fontSize: "11px", fontWeight: "600", color: "#94A3B8", letterSpacing: "0.08em", textTransform: "uppercase" }}>
                        {result.simplified_grade}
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
                          onMouseUp={handleTextSelection}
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
                      <>
                      <div
                        ref={simplifiedRef}
                        onMouseMove={handleRulerMouseMove}
                        onMouseLeave={handleRulerMouseLeave}
                        onDoubleClick={handleWordDoubleClick}
                        onMouseUp={handleTextSelection}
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
                      {/* Hint: select words to add to word bank */}
                      <p style={{ fontSize: "11px", color: "#94A3B8", marginTop: "8px", marginBottom: 0, textAlign: "center" }}>
                        💡 Select any word to add it to your Word Bank
                      </p>
                      </>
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

          {/* BOTTOM: AI Assistant Chat */}
          <div style={{
            borderTop: "1px solid " + (themeIndex === 5 ? "#2A2A3C" : "#E2E8F0"),
            backgroundColor: themeIndex === 5 ? "#1A1A2E" : "#FFFFFF",
            maxHeight: "320px", display: "flex", flexDirection: "column",
            flexShrink: 0,
          }}>
            {/* AI Assistant Header */}
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              padding: "10px 20px", borderBottom: "1px solid " + (themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"),
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                <div style={{
                  width: "28px", height: "28px", borderRadius: "50%",
                  background: "linear-gradient(135deg, #4A6FA5, #7C3AED)",
                  display: "flex", alignItems: "center", justifyContent: "center",
                  fontSize: "14px", color: "white",
                }}>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1.27a2 2 0 0 1-3.46 0H6.73a2 2 0 0 1-3.46 0H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/><circle cx="7.5" cy="14.5" r="1"/><circle cx="16.5" cy="14.5" r="1"/></svg>
                </div>
                <span style={{ fontSize: "13px", fontWeight: "600", color: themeIndex === 5 ? "#E0E0E0" : "#1E293B" }}>
                  AI Assistant
                </span>
                <span style={{ fontSize: "11px", color: "#94A3B8" }}>
                  Ask me anything about your text
                </span>
              </div>
              {/* Word Bank badge */}
              {wordBank.length > 0 && (
                <button onClick={() => setShowWordBankPanel(!showWordBankPanel)} style={{
                  display: "flex", alignItems: "center", gap: "4px",
                  padding: "4px 10px", borderRadius: "12px",
                  backgroundColor: showWordBankPanel ? "#4A6FA5" : (themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"),
                  color: showWordBankPanel ? "white" : (themeIndex === 5 ? "#A0A0B0" : "#64748B"),
                  border: "none", cursor: "pointer", fontSize: "11px", fontWeight: "600",
                  transition: "all 0.2s ease",
                }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
                  Words ({wordBank.length})
                </button>
              )}
            </div>

            {/* Word Bank Floating Panel */}
            {showWordBankPanel && wordBank.length > 0 && (
              <div style={{
                padding: "12px 20px", borderBottom: "1px solid " + (themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"),
                backgroundColor: themeIndex === 5 ? "#22223A" : "#F8FAFC",
                maxHeight: "120px", overflowY: "auto",
              }}>
                <div style={{ display: "flex", flexWrap: "wrap", gap: "6px" }}>
                  {wordBank.map((entry, i) => (
                    <div key={entry.word + i} style={{
                      display: "flex", alignItems: "center", gap: "6px",
                      padding: "4px 10px", borderRadius: "6px",
                      backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                      border: "1px solid " + (themeIndex === 5 ? "#3A3A4C" : "#E2E8F0"),
                      fontSize: "12px",
                    }}>
                      <span style={{ fontWeight: "600", color: theme.text }}>{entry.word}</span>
                      <span style={{ color: "#94A3B8", fontSize: "11px" }}>
                        {entry.definition === "Loading..." ? "..." : entry.definition.substring(0, 40) + (entry.definition.length > 40 ? "..." : "")}
                      </span>
                      <button onClick={() => lexiSpeak(`${entry.word}. ${entry.definition}`)} style={{
                        background: "none", border: "none", cursor: "pointer", padding: "0 2px",
                        fontSize: "11px", color: "#94A3B8",
                      }}>🔊</button>
                      <button onClick={() => removeFromWordBank(entry.word)} style={{
                        background: "none", border: "none", cursor: "pointer", padding: "0 2px",
                        fontSize: "11px", color: "#CBD5E1",
                      }}>✕</button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Chat Messages */}
            <div style={{ flex: 1, overflowY: "auto", padding: "12px 20px" }}>
              {chatMessages.length === 0 && (
                <div style={{ textAlign: "center", padding: "12px 0" }}>
                  <p style={{ fontSize: "13px", color: "#94A3B8", lineHeight: 1.6, margin: "0 0 12px 0" }}>
                    {inputText.trim()
                      ? "I can help you understand this text. Ask me anything or try a suggestion below."
                      : "Load some text first, then I can help you understand it."}
                  </p>
                  {/* Suggestion chips */}
                  {inputText.trim() && (
                    <div style={{ display: "flex", gap: "6px", flexWrap: "wrap", justifyContent: "center" }}>
                      {[
                        { label: "Summarise this", action: () => handleSummarise() },
                        { label: "What are the key concepts?", action: () => { setChatInput("What are the key concepts in this text?"); } },
                        { label: "Explain it simply", action: () => { setChatInput("Explain this text to me in simple terms"); } },
                        { label: "What's the main idea?", action: () => { setChatInput("What is the main idea of this text?"); } },
                      ].map((chip) => (
                        <button key={chip.label} onClick={chip.action} style={{
                          padding: "6px 14px", borderRadius: "16px",
                          backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                          color: themeIndex === 5 ? "#A0A0B0" : "#4A6FA5",
                          border: "1px solid " + (themeIndex === 5 ? "#3A3A4C" : "#D4E0ED"),
                          cursor: "pointer", fontSize: "12px", fontWeight: "500",
                          transition: "all 0.2s ease",
                        }}
                        onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = themeIndex === 5 ? "#3A3A4C" : "#E8F0FE"; }}
                        onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"; }}
                        >
                          {chip.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {chatMessages.map((msg, i) => (
                <div key={i} style={{
                  marginBottom: "8px",
                  display: "flex",
                  justifyContent: msg.role === "user" ? "flex-end" : "flex-start",
                }}>
                  {msg.role === "assistant" && (
                    <div style={{
                      width: "22px", height: "22px", borderRadius: "50%", marginRight: "8px", marginTop: "2px",
                      background: "linear-gradient(135deg, #4A6FA5, #7C3AED)",
                      display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                    }}>
                      <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1.27a2 2 0 0 1-3.46 0H6.73a2 2 0 0 1-3.46 0H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/></svg>
                    </div>
                  )}
                  <div style={{
                    display: "inline-block", maxWidth: "80%",
                    padding: "8px 14px", borderRadius: msg.role === "user" ? "12px 12px 4px 12px" : "12px 12px 12px 4px",
                    backgroundColor: msg.role === "user" ? "#4A6FA5" : (themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"),
                    color: msg.role === "user" ? "white" : theme.text,
                    fontSize: "13px", lineHeight: 1.6,
                    textAlign: "left",
                  }}>
                    {msg.text}
                    {msg.source && (
                      <p style={{ fontSize: "11px", color: msg.role === "user" ? "rgba(255,255,255,0.7)" : "#94A3B8", marginTop: "4px", fontStyle: "italic", margin: "4px 0 0 0" }}>
                        Source: "{msg.source}"
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {chatLoading && (
                <div style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}>
                  <div style={{
                    width: "22px", height: "22px", borderRadius: "50%",
                    background: "linear-gradient(135deg, #4A6FA5, #7C3AED)",
                    display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
                  }}>
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M12 2a2 2 0 0 1 2 2c0 .74-.4 1.39-1 1.73V7h1a7 7 0 0 1 7 7h1a1 1 0 0 1 1 1v3a1 1 0 0 1-1 1h-1.27a2 2 0 0 1-3.46 0H6.73a2 2 0 0 1-3.46 0H2a1 1 0 0 1-1-1v-3a1 1 0 0 1 1-1h1a7 7 0 0 1 7-7h1V5.73c-.6-.34-1-.99-1-1.73a2 2 0 0 1 2-2z"/></svg>
                  </div>
                  <div style={{
                    padding: "8px 14px", borderRadius: "12px 12px 12px 4px",
                    backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
                  }}>
                    <div style={{ display: "flex", gap: "4px" }}>
                      <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "#94A3B8", animation: "pulse 1.4s ease-in-out infinite" }} />
                      <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "#94A3B8", animation: "pulse 1.4s ease-in-out 0.2s infinite" }} />
                      <span style={{ width: "6px", height: "6px", borderRadius: "50%", backgroundColor: "#94A3B8", animation: "pulse 1.4s ease-in-out 0.4s infinite" }} />
                    </div>
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Chat Input */}
            <div style={{
              display: "flex", gap: "8px", padding: "10px 20px",
              borderTop: "1px solid " + (themeIndex === 5 ? "#2A2A3C" : "#F1F5F9"),
            }}>
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                onKeyDown={handleChatKeyDown}
                placeholder={inputText.trim() ? "Ask me anything about this text..." : "Load some text first..."}
                disabled={!inputText.trim()}
                style={{
                  flex: 1, padding: "10px 14px", borderRadius: "10px",
                  border: "1px solid " + (themeIndex === 5 ? "#3A3A4C" : "#E2E8F0"),
                  fontSize: "13px",
                  backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
                  color: theme.text, outline: "none",
                  transition: "border-color 0.2s",
                }}
                onFocus={(e) => { e.target.style.borderColor = "#4A6FA5"; }}
                onBlur={(e) => { e.target.style.borderColor = themeIndex === 5 ? "#3A3A4C" : "#E2E8F0"; }}
              />
              <button onClick={handleAskQuestion} disabled={chatLoading || !chatInput.trim() || !inputText.trim()} style={{
                padding: "10px 16px", borderRadius: "10px",
                background: "linear-gradient(135deg, #4A6FA5, #5B7DB8)",
                color: "white",
                border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "600",
                opacity: (chatLoading || !chatInput.trim() || !inputText.trim()) ? 0.5 : 1,
                transition: "opacity 0.2s",
                display: "flex", alignItems: "center", gap: "6px",
              }}>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>
                Send
              </button>
            </div>
          </div>
        </div>
      )}

      {currentView === "library" && (
        <LibraryView
          sessionHistory={sessionHistory} clearHistory={clearHistory}
          loadFromHistory={loadFromHistory} theme={theme} themeIndex={themeIndex}
        />
      )}

      {currentView === "settings" && (
        <SettingsView
          fontSize={fontSize} setFontSize={setFontSize}
          letterSpacing={letterSpacing} setLetterSpacing={setLetterSpacing}
          wordSpacing={wordSpacing} setWordSpacing={setWordSpacing}
          lineHeight={lineHeight} setLineHeight={setLineHeight}
          useDyslexicFont={useDyslexicFont} setUseDyslexicFont={setUseDyslexicFont}
          readingBgColor={readingBgColor} setReadingBgColor={setReadingBgColor}
          themeIndex={themeIndex} setThemeIndex={setThemeIndex}
          theme={theme} THEMES={THEMES}
          chunkedMode={chunkedMode} setChunkedMode={setChunkedMode}
          rulerEnabled={rulerEnabled} setRulerEnabled={setRulerEnabled}
          lexiEnabled={lexiEnabled} setLexiEnabled={setLexiEnabled}
          lexiStop={lexiStop} userProfile={userProfile}
          handleResetProfile={handleResetProfile}
          setShowTutorial={setShowTutorial} setTutorialStep={setTutorialStep}
        />
      )}

      {/* ==================== WORD SELECTION TOOLTIP ==================== */}
      {/* Floating tooltip appears when user selects a word in simplified text.
          Shows "Add to Word Bank" button for one-click word saving. */}
      {wordTooltip && (
        <div
          className="word-tooltip-popup"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            left: wordTooltip.x,
            top: wordTooltip.y,
            transform: "translate(-50%, -100%)",
            backgroundColor: themeIndex === 5 ? "#3A3A4C" : "#1E293B",
            color: "#FFFFFF",
            padding: "8px 14px",
            borderRadius: "8px",
            fontSize: "13px",
            fontWeight: "500",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            boxShadow: "0 4px 16px rgba(0,0,0,0.2)",
            zIndex: 1000,
            cursor: "pointer",
            whiteSpace: "nowrap",
            animation: "fadeIn 0.15s ease",
          }}
        >
          <span
            onClick={() => handleTooltipAdd(wordTooltip.word)}
            style={{ display: "flex", alignItems: "center", gap: "6px", cursor: "pointer" }}
          >
            <span style={{ fontSize: "15px" }}>📚</span>
            Add "<strong>{wordTooltip.word}</strong>" to Word Bank
          </span>
          <span
            onClick={() => { setWordTooltip(null); window.getSelection().removeAllRanges(); }}
            style={{ marginLeft: "4px", cursor: "pointer", opacity: 0.6, fontSize: "14px" }}
          >✕</span>
          {/* Tooltip arrow */}
          <div style={{
            position: "absolute", bottom: "-6px", left: "50%", transform: "translateX(-50%)",
            width: 0, height: 0,
            borderLeft: "6px solid transparent", borderRight: "6px solid transparent",
            borderTop: `6px solid ${themeIndex === 5 ? "#3A3A4C" : "#1E293B"}`,
          }} />
        </div>
      )}

      {/* ==================== WORD ADDED TOAST ==================== */}
      {/* Brief toast notification confirming a word was added to the bank */}
      {wordAddedToast && (
        <div style={{
          position: "fixed",
          bottom: "72px",
          left: "50%",
          transform: "translateX(-50%)",
          backgroundColor: "#059669",
          color: "#FFFFFF",
          padding: "10px 20px",
          borderRadius: "8px",
          fontSize: "14px",
          fontWeight: "600",
          boxShadow: "0 4px 16px rgba(0,0,0,0.15)",
          zIndex: 1001,
          animation: "fadeIn 0.2s ease",
          display: "flex",
          alignItems: "center",
          gap: "8px",
        }}>
          <span>✓</span> {wordAddedToast}
        </div>
      )}

      <BottomToolbar
        fontSize={fontSize} setFontSize={setFontSize}
        lineHeight={lineHeight} setLineHeight={setLineHeight}
        useDyslexicFont={useDyslexicFont} setUseDyslexicFont={setUseDyslexicFont}
        THEMES={THEMES} themeIndex={themeIndex} setThemeIndex={setThemeIndex}
        speaking={speaking} ttsLoading={ttsLoading}
        result={result} inputText={inputText}
        handleSpeak={handleSpeak} speakText={speakText}
      />

      <QuizOverlay
        showQuizOverlay={showQuizOverlay} setShowQuizOverlay={setShowQuizOverlay}
        quizQuestions={quizQuestions} quizAnswers={quizAnswers} quizSubmitted={quizSubmitted}
        quizScore={quizScore} quizLoading={quizLoading}
        handleQuizAnswer={handleQuizAnswer} handleSubmitQuiz={handleSubmitQuiz}
        handleGenerateQuiz={handleGenerateQuiz}
        setQuizQuestions={setQuizQuestions} setQuizAnswers={setQuizAnswers}
        setQuizSubmitted={setQuizSubmitted} setQuizScore={setQuizScore}
        theme={theme} themeIndex={themeIndex}
      />

      <MindMapView
        mindMapFullscreen={mindMapFullscreen} setMindMapFullscreen={setMindMapFullscreen}
        mindMap={mindMap} mindMapLoading={mindMapLoading}
        nodePositions={nodePositions} selectedNode={selectedNode} setSelectedNode={setSelectedNode}
        dragNode={dragNode} svgRef={svgRef}
        handleSvgMouseMove={handleSvgMouseMove} handleSvgMouseUp={handleSvgMouseUp}
        handleNodeMouseDown={handleNodeMouseDown} theme={theme} themeIndex={themeIndex}
      />

      <SentencePopup
        selectedSentence={selectedSentence} setSelectedSentence={setSelectedSentence}
        sentencePopupPos={sentencePopupPos} theme={theme} themeIndex={themeIndex}
      />

      </>)}
    </div>
  );
}

export default App;
