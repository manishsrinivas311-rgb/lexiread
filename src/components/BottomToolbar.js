import React from "react";

export default function BottomToolbar({
  fontSize, setFontSize, lineHeight, setLineHeight,
  useDyslexicFont, setUseDyslexicFont,
  THEMES, themeIndex, setThemeIndex,
  speaking, ttsLoading, result, inputText,
  handleSpeak, speakText,
}) {
  const smallBtnStyle = {
    width: "30px", height: "30px", borderRadius: "6px",
    border: "1px solid #E2E8F0", backgroundColor: "transparent",
    cursor: "pointer", fontSize: "13px", fontWeight: "600",
    color: themeIndex === 5 ? "#A0A0B0" : "#64748B",
    display: "flex", alignItems: "center", justifyContent: "center",
  };

  return (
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
        <button onClick={() => setFontSize(Math.max(14, fontSize - 1))} style={smallBtnStyle}>A-</button>
        <span style={{ fontSize: "12px", color: "#94A3B8", minWidth: "32px", textAlign: "center" }}>{fontSize}px</span>
        <button onClick={() => setFontSize(Math.min(32, fontSize + 1))} style={smallBtnStyle}>A+</button>
      </div>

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
  );
}
