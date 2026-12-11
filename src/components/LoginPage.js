import React from "react";
import S from "../styles";

const focusBorder = (e) => { e.target.style.borderColor = "#4A6FA5"; };
const blurBorder = (e) => { e.target.style.borderColor = "#E2E8F0"; };

export default function LoginPage({ authView, setAuthView, authError, setAuthError, authLoading, handleLogin, handleRegister }) {
  return (
    <div style={{
      minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center",
      background: "linear-gradient(135deg, #EEF2FF 0%, #E0E7FF 50%, #C7D2FE 100%)",
      padding: "20px",
    }}>
      <div style={{
        width: "100%", maxWidth: "420px", backgroundColor: "#FFFFFF",
        borderRadius: "20px", padding: "40px 36px",
        boxShadow: "0 20px 60px rgba(74,111,165,0.15), 0 4px 16px rgba(0,0,0,0.06)",
      }}>
        <div style={{ textAlign: "center", marginBottom: "32px" }}>
          <div style={{ fontSize: "42px", marginBottom: "8px" }}>📖</div>
          <h1 style={{ fontSize: "28px", fontWeight: "700", color: "#1E293B", margin: "0 0 4px 0" }}>LexiRead</h1>
          <p style={{ fontSize: "14px", color: "#64748B", margin: 0 }}>AI-Powered Reading Assistant for Dyslexia</p>
        </div>

        <div style={{
          display: "flex", borderRadius: "10px", backgroundColor: "#F1F5F9",
          padding: "4px", marginBottom: "24px",
        }}>
          {["login", "register"].map((tab) => (
            <button key={tab} onClick={() => { setAuthView(tab); setAuthError(""); }} style={{
              flex: 1, padding: "10px", borderRadius: "8px", border: "none",
              fontSize: "14px", fontWeight: "600", cursor: "pointer",
              backgroundColor: authView === tab ? "#FFFFFF" : "transparent",
              color: authView === tab ? "#4A6FA5" : "#94A3B8",
              boxShadow: authView === tab ? "0 1px 3px rgba(0,0,0,0.08)" : "none",
              transition: "all 0.2s ease",
            }}>
              {tab === "login" ? "Sign In" : "Create Account"}
            </button>
          ))}
        </div>

        <form onSubmit={(e) => {
          e.preventDefault();
          const formData = new FormData(e.target);
          const email = formData.get("email");
          const password = formData.get("password");
          if (authView === "register") {
            const name = formData.get("displayName");
            handleRegister(email, password, name);
          } else {
            handleLogin(email, password);
          }
        }}>
          {authView === "register" && (
            <div style={{ marginBottom: "16px" }}>
              <label style={S.authLabel}>Your Name</label>
              <input name="displayName" type="text" required placeholder="e.g. Manish"
                style={S.authInput} onFocus={focusBorder} onBlur={blurBorder} />
            </div>
          )}

          <div style={{ marginBottom: "16px" }}>
            <label style={S.authLabel}>Email Address</label>
            <input name="email" type="email" required placeholder="you@example.com"
              style={S.authInput} onFocus={focusBorder} onBlur={blurBorder} />
          </div>

          <div style={{ marginBottom: "20px" }}>
            <label style={S.authLabel}>Password</label>
            <input name="password" type="password" required
              placeholder={authView === "register" ? "At least 6 characters" : "Enter your password"}
              minLength={authView === "register" ? 6 : 1}
              style={S.authInput} onFocus={focusBorder} onBlur={blurBorder} />
          </div>

          {authError && (
            <div style={{
              padding: "10px 14px", borderRadius: "8px", marginBottom: "16px",
              backgroundColor: "#FEF2F2", color: "#DC2626", fontSize: "13px",
              border: "1px solid #FECACA",
            }}>
              {authError}
            </div>
          )}

          <button type="submit" disabled={authLoading} style={{
            width: "100%", padding: "14px", borderRadius: "10px", border: "none",
            fontSize: "15px", fontWeight: "600", cursor: authLoading ? "wait" : "pointer",
            backgroundColor: "#4A6FA5", color: "#FFFFFF",
            opacity: authLoading ? 0.7 : 1, transition: "opacity 0.2s",
          }}>
            {authLoading ? "Please wait..." : (authView === "login" ? "Sign In" : "Create Account")}
          </button>
        </form>

        <p style={{ textAlign: "center", fontSize: "12px", color: "#94A3B8", marginTop: "20px" }}>
          {authView === "login"
            ? "Your word bank, settings, and history are saved to your account."
            : "Create an account to save your progress across devices."}
        </p>
      </div>
    </div>
  );
}
