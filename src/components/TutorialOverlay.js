import React from "react";

export default function TutorialOverlay({
  showTutorial, setShowTutorial, tutorialStep, setTutorialStep,
  tutorialSteps, lexiSpeak,
}) {
  if (!showTutorial) return null;

  return (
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
        <div style={{ display: "flex", justifyContent: "center", gap: "6px", marginBottom: "24px" }}>
          {tutorialSteps.map((_, i) => (
            <div key={i} style={{
              width: i === tutorialStep ? "24px" : "8px", height: "8px",
              borderRadius: "4px", transition: "all 0.3s",
              backgroundColor: i <= tutorialStep ? "#4A6FA5" : "#E5E7EB",
            }} />
          ))}
        </div>

        <div style={{ fontSize: "56px", marginBottom: "16px" }}>
          {tutorialSteps[tutorialStep].icon}
        </div>

        <h2 style={{ fontSize: "20px", fontWeight: "700", color: "#0F172A", margin: "0 0 12px 0", letterSpacing: "-0.02em" }}>
          {tutorialSteps[tutorialStep].title}
        </h2>

        <p style={{ fontSize: "15px", color: "#64748B", lineHeight: "1.7", margin: "0 0 28px 0" }}>
          {tutorialSteps[tutorialStep].description}
        </p>

        <p style={{ fontSize: "13px", color: "#94A3B8", marginBottom: "20px" }}>
          {tutorialStep + 1} of {tutorialSteps.length}
        </p>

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
  );
}
