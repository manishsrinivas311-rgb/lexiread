import React from "react";

export default function LibraryView({
  sessionHistory, clearHistory, loadFromHistory, theme, themeIndex,
}) {
  return (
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
  );
}
