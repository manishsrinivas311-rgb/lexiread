import React from "react";

export default function SettingsView({
  fontSize, setFontSize, letterSpacing, setLetterSpacing,
  wordSpacing, setWordSpacing, lineHeight, setLineHeight,
  useDyslexicFont, setUseDyslexicFont, readingBgColor, setReadingBgColor,
  themeIndex, setThemeIndex, theme, THEMES,
  chunkedMode, setChunkedMode, rulerEnabled, setRulerEnabled,
  lexiEnabled, setLexiEnabled, lexiStop,
  userProfile, handleResetProfile, setShowTutorial, setTutorialStep,
}) {
  const BG_COLORS = [
    { color: "#FFFFFF", label: "White" },
    { color: "#FDF6E3", label: "Cream" },
    { color: "#E8F4FD", label: "Light Blue" },
    { color: "#FFFDE7", label: "Light Yellow" },
    { color: "#F0FFF0", label: "Mint" },
    { color: "#FFF0F5", label: "Lavender" },
  ];

  const cardStyle = {
    backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
    borderRadius: "12px", padding: "24px",
    border: "1px solid #E2E8F0", marginBottom: "16px",
  };
  const headingStyle = { fontSize: "15px", fontWeight: "600", marginTop: 0, marginBottom: "16px", color: theme.text };
  const labelStyle = { fontWeight: "500", display: "block", marginBottom: "8px", fontSize: "13px", color: "#64748B" };
  const toggleRowStyle = { display: "flex", justifyContent: "space-between", alignItems: "center" };
  const toggleTitleStyle = { fontWeight: "500", fontSize: "14px", margin: "0 0 2px 0", color: theme.text };
  const toggleDescStyle = { fontSize: "12px", color: "#94A3B8", margin: 0 };
  const secondaryBtnStyle = {
    padding: "10px 20px", borderRadius: "8px",
    backgroundColor: themeIndex === 5 ? "#3A3A4C" : "#F1F5F9",
    color: "#64748B", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
  };

  return (
    <div style={{ maxWidth: "700px", margin: "0 auto", padding: "32px 24px" }}>
      <h2 style={{ fontSize: "22px", fontWeight: "700", margin: "0 0 24px 0", color: themeIndex === 5 ? "#E0E0E0" : "#0F172A" }}>Settings</h2>

      {/* Accessibility */}
      <div style={{ ...cardStyle, marginBottom: "16px" }}>
        <h3 style={{ ...headingStyle, marginBottom: "20px" }}>Accessibility</h3>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "20px" }}>
          <div>
            <label style={labelStyle}>Font Size: {fontSize}px</label>
            <input type="range" min="14" max="32" value={fontSize} onChange={(e) => setFontSize(Number(e.target.value))} style={{ width: "100%" }} />
          </div>
          <div>
            <label style={labelStyle}>Letter Spacing: {letterSpacing.toFixed(2)}em</label>
            <input type="range" min="0" max="0.3" step="0.01" value={letterSpacing} onChange={(e) => setLetterSpacing(Number(e.target.value))} style={{ width: "100%" }} />
          </div>
          <div>
            <label style={labelStyle}>Word Spacing: {wordSpacing.toFixed(2)}em</label>
            <input type="range" min="0" max="0.5" step="0.02" value={wordSpacing} onChange={(e) => setWordSpacing(Number(e.target.value))} style={{ width: "100%" }} />
          </div>
          <div>
            <label style={labelStyle}>Line Height: {lineHeight.toFixed(1)}</label>
            <input type="range" min="1.2" max="3" step="0.1" value={lineHeight} onChange={(e) => setLineHeight(Number(e.target.value))} style={{ width: "100%" }} />
          </div>
        </div>

        {/* BDA Reading Background Color */}
        <div style={{ marginTop: "20px" }}>
          <label style={{ ...labelStyle, marginBottom: "10px" }}>Reading Background (BDA Recommended)</label>
          <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
            {BG_COLORS.map((opt) => (
              <button key={opt.color} onClick={() => setReadingBgColor(opt.color)} title={opt.label} style={{
                width: "48px", height: "48px", borderRadius: "10px",
                backgroundColor: opt.color,
                border: readingBgColor === opt.color ? "3px solid #4A6FA5" : "2px solid #CBD5E1",
                cursor: "pointer", position: "relative",
                boxShadow: readingBgColor === opt.color ? "0 0 0 2px rgba(74,111,165,0.3)" : "none",
                transition: "all 0.15s ease",
              }}>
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
      <div style={cardStyle}>
        <h3 style={headingStyle}>Theme</h3>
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
      <div style={cardStyle}>
        <h3 style={headingStyle}>Reading Tools</h3>
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={toggleRowStyle}>
            <div>
              <p style={toggleTitleStyle}>Dyslexia Font</p>
              <p style={toggleDescStyle}>Use OpenDyslexic font for easier reading</p>
            </div>
            <button className={`toggle-switch ${useDyslexicFont ? "active" : ""}`} onClick={() => setUseDyslexicFont(!useDyslexicFont)} />
          </div>
          <div style={toggleRowStyle}>
            <div>
              <p style={toggleTitleStyle}>Lexi Voice Companion</p>
              <p style={toggleDescStyle}>AI voice guide that reads and explains</p>
            </div>
            <button className={`toggle-switch ${lexiEnabled ? "active" : ""}`} onClick={() => { setLexiEnabled(!lexiEnabled); if (lexiEnabled) lexiStop(); }} />
          </div>
          <div style={toggleRowStyle}>
            <div>
              <p style={toggleTitleStyle}>Chunked Reading</p>
              <p style={toggleDescStyle}>Break text into small, manageable pieces</p>
            </div>
            <button className={`toggle-switch ${chunkedMode ? "active" : ""}`} onClick={() => setChunkedMode(!chunkedMode)} />
          </div>
          <div style={toggleRowStyle}>
            <div>
              <p style={toggleTitleStyle}>Reading Ruler</p>
              <p style={toggleDescStyle}>Highlights one line at a time</p>
            </div>
            <button className={`toggle-switch ${rulerEnabled ? "active" : ""}`} onClick={() => setRulerEnabled(!rulerEnabled)} />
          </div>
        </div>
      </div>

      {/* Profile & Help */}
      <div style={{ ...cardStyle, marginBottom: 0 }}>
        <h3 style={headingStyle}>Profile & Help</h3>
        {userProfile && (
          <p style={{ fontSize: "13px", color: "#64748B", marginBottom: "16px" }}>
            Signed in as <strong>{userProfile.name}</strong>
            {userProfile.studyLevel && <span> &middot; {userProfile.studyLevel}</span>}
            {userProfile.subject && <span> &middot; {userProfile.subject}</span>}
          </p>
        )}
        <div style={{ display: "flex", gap: "10px", flexWrap: "wrap" }}>
          <button onClick={() => { setShowTutorial(true); setTutorialStep(0); }} style={secondaryBtnStyle}>Tutorial</button>
          <button onClick={handleResetProfile} style={secondaryBtnStyle}>Reset Profile</button>
        </div>
      </div>
    </div>
  );
}
