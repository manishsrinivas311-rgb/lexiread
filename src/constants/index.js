// LexiRead — Constants & Configuration

export const READING_LEVELS = [
  { value: "grade5", label: "Very Easy (Grade 5)" },
  { value: "grade6", label: "Easy (Grade 6)" },
  { value: "grade7", label: "Fairly Easy (Grade 7)" },
  { value: "grade8", label: "Standard (Grade 8-9)" },
  { value: "grade10", label: "Fairly Difficult (Grade 10-12)" },
  { value: "college", label: "Difficult (College)" },
];

export const THEMES = [
  { name: "Cream", bg: "#FDF6E3", text: "#3D3200", card: "#FFFDF5" },
  { name: "Soft Blue", bg: "#E8F0FE", text: "#1A3A4A", card: "#F0F6FF" },
  { name: "Mint", bg: "#E8F5E9", text: "#1B3A1B", card: "#F1F8F1" },
  { name: "Peach", bg: "#FFF0E5", text: "#3D2200", card: "#FFF7F0" },
  { name: "Lavender", bg: "#F3E8FF", text: "#3B1F6E", card: "#FAF5FF" },
  { name: "Dark", bg: "#1E1E2E", text: "#E0E0E0", card: "#2A2A3C" },
];

export const READING_PROBLEMS = [
  { id: "losing_place", label: "I lose my place while reading" },
  { id: "long_words", label: "Long words are hard to read" },
  { id: "too_much_text", label: "Too much text overwhelms me" },
  { id: "remembering", label: "I forget what I just read" },
  { id: "understanding", label: "I don't understand hard words" },
];

export const TUTORIAL_STEPS = [
  {
    title: "Welcome to LexiRead!",
    description: "Hi there! I'm Lexi, your reading assistant. LexiRead is built specifically for people with dyslexia — it uses AI to make difficult text easier to read. Let me walk you through every feature so you know exactly how to use it.",
    icon: "\u{1F44B}",
    lexiSays: "Welcome! I'm Lexi, and I'll walk you through every feature of LexiRead. Let's go!",
  },
  {
    title: "Paste Your Text",
    description: "On the left side of the screen, you'll see a big text box. This is where you paste the text you want to simplify. You can copy text from a textbook, an article, a website, an email — anything that feels hard to read. Just paste it in there and LexiRead will do the rest.",
    icon: "\u{1F4DD}",
    lexiSays: "See the big text box on the left? Paste any difficult text in there. It could be from a textbook, a website, or anything you're struggling to read.",
  },
  {
    title: "Upload a File",
    description: "If you have a document saved on your computer, you don't need to copy and paste. Click the grey 'Upload File' button below the text box. You can upload PDF documents, Word documents (.docx), plain text files (.txt), and Markdown files (.md). LexiRead will automatically pull the text out of the file for you.",
    icon: "\u{1F4C4}",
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
    icon: "\u{1F50A}",
    lexiSays: "The green Read Aloud button reads the text out loud for you. It's great when you want to listen instead of reading, or follow along with the audio.",
  },
  {
    title: "Chunked Reading Mode",
    description: "Long texts can feel overwhelming. Turn on 'Chunked Mode' using the toggle button, and LexiRead will break the text into small pieces — just 2 or 3 sentences at a time. You read one chunk, click 'I Understand' when you're ready, and then the next chunk appears. There's a progress bar at the top so you always know how far you've come.",
    icon: "\u{1F4D6}",
    lexiSays: "Chunked Mode breaks long text into small pieces. You read one bit at a time, press I Understand, and the next bit appears. No more feeling overwhelmed by walls of text!",
  },
  {
    title: "Reading Ruler",
    description: "The Reading Ruler is a tool that follows your mouse and highlights just one line at a time. It darkens everything above and below the line you're reading, so your eyes don't jump to the wrong line. Click the 'Ruler: OFF' button to turn it on, then move your mouse over the simplified text to use it.",
    icon: "\u{1F4CF}",
    lexiSays: "The Reading Ruler highlights one line at a time so your eyes don't jump around. Turn it on with the Ruler button and move your mouse over the text.",
  },
  {
    title: "Get a Summary",
    description: "Click the purple 'Summarise' button and the AI will create a short summary of your text — usually just a few sentences that capture the main idea. This is useful when you need to quickly understand what a long passage is about before diving into the details.",
    icon: "\u{1F4CB}",
    lexiSays: "The Summarise button gives you a short version of the whole text — just the main points in a few sentences. Great for getting the big picture quickly.",
  },
  {
    title: "Mind Map",
    description: "Click the pink 'Mind Map' button and LexiRead creates a visual diagram of the main ideas in your text. The central topic goes in the middle, and related concepts branch out from it. You can click on any bubble to highlight it, and drag bubbles around to rearrange the map. It's a great way to see how ideas connect.",
    icon: "\u{1F9E0}",
    lexiSays: "The Mind Map turns your text into a visual diagram. The main topic is in the centre, with related ideas branching out. You can drag the bubbles around!",
  },
  {
    title: "Word Bank",
    description: "When you're reading the simplified text, double-click any word you don't know. It gets saved to your Word Bank — a personal vocabulary list. LexiRead will look up the definition for you automatically. Click the 'Word Bank' button to see all the words you've saved, along with their meanings.",
    icon: "\u{1F4D6}",
    lexiSays: "Double-click any word you don't understand in the simplified text. It gets saved to your Word Bank with its definition. Build your own personal dictionary!",
  },
  {
    title: "Quiz Yourself",
    description: "After reading, click the orange 'Quiz' button. The AI will create 5 multiple-choice questions to test whether you understood the text. Pick your answers, then click Submit to see your score. Every question shows the correct answer and an explanation so you can learn from any mistakes. You can retake the quiz as many times as you like.",
    icon: "\u{1F4DD}",
    lexiSays: "The Quiz button creates 5 questions about your text. Answer them, submit, and see your score with explanations. You can retake it as many times as you want!",
  },
  {
    title: "Multi-Level Simplification",
    description: "Click the purple 'Multi-Level' button and the AI creates three versions of your text at different difficulty levels: Mild (slightly easier, good for a quick clean-up), Moderate (much simpler, good for most users), and Maximum (the simplest possible version, using very basic words a 10-year-old would know). Each version shows its reading score so you can compare. Use the tabs to switch between them.",
    icon: "\u{1F504}",
    lexiSays: "Multi-Level gives you three versions of your text: Mild, Moderate, and Maximum simplification. Switch between them using the tabs to find the level that works best for you.",
  },
  {
    title: "Ask Questions",
    description: "At the bottom of the page, you'll find a Q&A chat box. Type any question about the text you've loaded — like 'What is the main idea?' or 'What does this word mean?' — and the AI will answer based on the text. It's like having a tutor who's read the same passage as you.",
    icon: "\u{1F4AC}",
    lexiSays: "The Q&A chat at the bottom lets you ask any question about the text. Type your question and I'll answer based on what you're reading. It's like having a personal tutor!",
  },
  {
    title: "History",
    description: "Every file you upload and every text you simplify is automatically saved in your History. Click the grey 'History' button to see all your past texts. Click on any entry to reload it instantly — your previous results come back too. History is saved on your browser, so it's there even if you close the page and come back later.",
    icon: "\u{1F4DA}",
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
    icon: "\u{1F38A}",
    lexiSays: "You're all set! Paste some text or upload a file to get started. I'll be right here in the corner if you need me. You've got this!",
  },
];

export const ONBOARDING_STEPS = [
  {
    question: "What's your name?",
    lexiSays: "First, what's your name? I'd love to know who I'm helping today!",
    type: "text",
    field: "name",
    placeholder: "Type your name here...",
  },
  {
    question: "How old are you?",
    lexiSays: "Nice to meet you! How old are you?",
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
