import React from "react";

export default function QuizOverlay({
  showQuizOverlay, setShowQuizOverlay, quizQuestions, quizAnswers, quizSubmitted,
  quizScore, quizLoading, handleQuizAnswer, handleSubmitQuiz, handleGenerateQuiz,
  setQuizQuestions, setQuizAnswers, setQuizSubmitted, setQuizScore, theme, themeIndex
}) {
  if (!showQuizOverlay) return null;

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: themeIndex === 5 ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.97)",
      zIndex: 9999, display: "flex", flexDirection: "column",
      padding: "40px",
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "24px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{
            width: "36px", height: "36px", borderRadius: "10px",
            background: "linear-gradient(135deg, #D97706, #F59E0B)",
            display: "flex", alignItems: "center", justifyContent: "center",
            fontSize: "18px", color: "white",
          }}>?</div>
          <div>
            <h2 style={{ margin: 0, fontSize: "20px", color: theme.text }}>Knowledge Quiz</h2>
            <p style={{ margin: 0, fontSize: "13px", color: "#94A3B8" }}>
              {quizQuestions.length > 0 ? `${quizQuestions.length} questions` : "Generating questions..."}
            </p>
          </div>
        </div>
        <button onClick={() => setShowQuizOverlay(false)} style={{
          width: "36px", height: "36px", borderRadius: "50%",
          backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
          border: "none", cursor: "pointer", fontSize: "18px",
          color: themeIndex === 5 ? "#A0A0B0" : "#64748B",
          display: "flex", alignItems: "center", justifyContent: "center",
        }}>✕</button>
      </div>

      <div style={{ flex: 1, overflowY: "auto" }}>
        {quizLoading && (
          <div style={{ textAlign: "center", padding: "40px" }}>
            <p style={{ fontSize: "15px", color: "#94A3B8", fontStyle: "italic" }}>Creating quiz questions...</p>
          </div>
        )}

        {quizQuestions.length > 0 && (
          <div style={{ maxWidth: "700px", margin: "0 auto" }}>
            {quizQuestions.map((q, qi) => (
              <div key={qi} style={{
                marginBottom: "24px", padding: "20px", borderRadius: "12px",
                backgroundColor: themeIndex === 5 ? "#22223A" : "#F8FAFC",
                border: "1px solid " + (themeIndex === 5 ? "#2A2A3C" : "#E2E8F0"),
              }}>
                <p style={{ fontSize: "14px", fontWeight: "600", color: theme.text, marginBottom: "12px", marginTop: 0 }}>
                  {qi + 1}. {q.question}
                </p>
                <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                  {q.options.map((opt, oi) => {
                    const isSelected = quizAnswers[qi] === oi;
                    const isCorrect = quizSubmitted && oi === q.correct_index;
                    const isWrong = quizSubmitted && isSelected && oi !== q.correct_index;
                    return (
                      <button key={oi} onClick={() => handleQuizAnswer(qi, oi)} disabled={quizSubmitted} style={{
                        display: "block", width: "100%", textAlign: "left",
                        padding: "10px 14px", borderRadius: "8px",
                        fontSize: "13px", border: "1.5px solid",
                        borderColor: isCorrect ? "#059669" : isWrong ? "#EF4444" : isSelected ? "#4A6FA5" : (themeIndex === 5 ? "#3A3A4C" : "#E2E8F0"),
                        backgroundColor: isCorrect ? (themeIndex === 5 ? "#064E3B" : "#F0FDF4") : isWrong ? (themeIndex === 5 ? "#7F1D1D" : "#FEF2F2") : isSelected ? (themeIndex === 5 ? "#1E3A5F" : "#EFF6FF") : "transparent",
                        color: theme.text, cursor: quizSubmitted ? "default" : "pointer",
                        transition: "all 0.15s ease",
                      }}>
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {quizSubmitted && q.explanation && (
                  <p style={{ fontSize: "12px", color: "#64748B", marginTop: "8px", fontStyle: "italic", lineHeight: 1.5, marginBottom: 0 }}>
                    {q.explanation}
                  </p>
                )}
              </div>
            ))}

            <div style={{ display: "flex", justifyContent: "center", gap: "12px", marginTop: "16px", marginBottom: "24px" }}>
              {!quizSubmitted && (
                <button onClick={handleSubmitQuiz} disabled={Object.keys(quizAnswers).length < quizQuestions.length} style={{
                  padding: "12px 28px", borderRadius: "10px",
                  backgroundColor: "#059669", color: "white",
                  border: "none", cursor: "pointer", fontSize: "14px", fontWeight: "600",
                  opacity: Object.keys(quizAnswers).length < quizQuestions.length ? 0.5 : 1,
                }}>
                  Submit Quiz
                </button>
              )}
              {quizSubmitted && (
                <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                  <div style={{
                    padding: "12px 24px", borderRadius: "10px",
                    backgroundColor: quizScore === quizQuestions.length ? (themeIndex === 5 ? "#064E3B" : "#F0FDF4") : (themeIndex === 5 ? "#451A03" : "#FFF7ED"),
                    border: "1px solid " + (quizScore === quizQuestions.length ? "#059669" : "#D97706"),
                  }}>
                    <span style={{ fontSize: "20px", fontWeight: "700", color: quizScore === quizQuestions.length ? "#059669" : "#D97706" }}>
                      {quizScore} / {quizQuestions.length}
                    </span>
                    <span style={{ fontSize: "13px", color: "#64748B", marginLeft: "8px" }}>
                      {quizScore === quizQuestions.length ? "Perfect score!" : "Review the answers above"}
                    </span>
                  </div>
                  <button onClick={() => { setQuizQuestions([]); setQuizAnswers({}); setQuizSubmitted(false); setQuizScore(0); setShowQuizOverlay(false); handleGenerateQuiz(); }} style={{
                    padding: "10px 20px", borderRadius: "8px",
                    backgroundColor: "transparent", color: "#4A6FA5",
                    border: "1.5px solid #4A6FA5", cursor: "pointer", fontSize: "13px", fontWeight: "600",
                  }}>
                    Retake
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
