import React from "react";

export default function OnboardingWizard({
  showOnboarding, onboardingStep, onboardingData, setOnboardingData,
  handleOnboardingNext, handleOnboardingProblemToggle,
  onboardingSteps, lexiSpeaking, READING_PROBLEMS,
}) {
  if (!showOnboarding) return null;

  return (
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
  );
}
