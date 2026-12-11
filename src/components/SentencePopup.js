import React from "react";

export default function SentencePopup({
  selectedSentence, setSelectedSentence, sentencePopupPos, theme, themeIndex,
}) {
  if (!selectedSentence) return null;

  return (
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
  );
}
