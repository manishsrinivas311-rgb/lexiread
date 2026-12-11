# LexiRead — An LLM-Based Reading Assistant for Students with Dyslexia

COMP702 M.Sc. Project — Manish Srinivas (201947652) — Supervisor: Phil Jimmieson

LexiRead is a web application that simplifies text to a chosen reading level using large language
models (via OpenRouter), checks the result with the Flesch Reading Ease formula, reads text aloud
with in-browser text-to-speech (Kokoro), and offers dyslexia-friendly display settings.

## Project structure

```
lexiread/
├── backend/
│   ├── main.py            # FastAPI backend (all API endpoints, LLM calls, database)
│   ├── requirements.txt   # Python dependencies
│   └── .env.example       # Template for the API key file
├── public/                # Static files (index.html loads the OpenDyslexic font)
├── src/
│   ├── App.js             # Main React component (reader, state, TTS)
│   ├── components/        # Reusable UI components
│   ├── pages/             # Login, Library and Settings pages
│   ├── services/api.js    # Account and data API calls
│   ├── constants/         # Reading levels and colour themes
│   └── utils/             # Helper functions
├── package.json           # Frontend dependencies and scripts
└── README.md
```

## Requirements

- Python 3.9 or later
- Node.js 18 or later (with npm)
- An internet connection (for the language models and to download the speech model once)
- An OpenRouter API key (free) from https://openrouter.ai/keys

## 1. Backend setup (FastAPI, port 8000)

```bash
cd lexiread/backend
python3 -m venv venv
source venv/bin/activate            # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

Create the API key file by copying the template and adding your key:

```bash
cp .env.example .env
# then edit .env so it contains:  OPENROUTER_API_KEY=your_key_here
```

Start the backend:

```bash
uvicorn main:app --reload --port 8000
```

Check it is running by opening http://localhost:8000/health — it should show `{"status":"ok"}`.
Interactive API documentation is available at http://localhost:8000/docs.

The SQLite database (`lexiread.db`) and the token-signing secret (`.jwt_secret`) are created
automatically the first time the backend starts.

## 2. Frontend setup (React, port 3000)

In a second terminal:

```bash
cd lexiread
npm install
npm start
```

The app opens at http://localhost:3000. Keep both terminals running.

## 3. Using the app

1. Create an account (any email address and a password of at least 6 characters).
2. Paste text or upload a PDF/Word file, choose a reading level, and click **Simplify Text**.
3. Use the speaker button to hear the text (the speech model, about 90 MB, downloads on first use
   and is then cached by the browser).
4. Open **Settings** to change the font (OpenDyslexic), size, spacing, background colour and theme.

## Notes

- The language models are free-tier models on OpenRouter (Google Gemma 4 with Nvidia Nemotron as a
  fallback). Free models can occasionally be slow; the backend automatically tries a second model
  after 5 seconds.
- If no API key is set or all models fail, the app still returns a basic offline simplification.
- The API key is read only by the backend and is never sent to the browser.
