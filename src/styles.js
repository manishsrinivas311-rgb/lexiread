const overlay = {
  position: "fixed", top: 0, left: 0, right: 0, bottom: 0, zIndex: 9999,
};

const card = (themeIndex) => ({
  backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
  borderRadius: "12px", padding: "24px", border: "1px solid #E2E8F0",
});

const primaryBtn = {
  padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
  backgroundColor: "#4A6FA5", color: "white", border: "none", cursor: "pointer",
};

const secondaryBtn = (themeIndex) => ({
  padding: "8px 16px", borderRadius: "8px", fontSize: "13px", fontWeight: "500",
  backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
  color: "#64748B", border: "none", cursor: "pointer",
});

const input = (themeIndex) => ({
  padding: "12px 14px", borderRadius: "10px",
  border: "1px solid " + (themeIndex === 5 ? "#3A3A4C" : "#E2E8F0"),
  fontSize: "14px",
  backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
  outline: "none", width: "100%", boxSizing: "border-box",
});

const sectionTitle = (themeIndex) => ({
  fontSize: "15px", fontWeight: "600", marginTop: 0,
  color: themeIndex === 5 ? "#E0E0E0" : "#1E293B",
});

const closeBtn = (themeIndex) => ({
  width: "36px", height: "36px", borderRadius: "50%",
  backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
  border: "none", cursor: "pointer", fontSize: "18px",
  color: themeIndex === 5 ? "#A0A0B0" : "#64748B",
  display: "flex", alignItems: "center", justifyContent: "center",
});

const divider = { width: "1px", height: "20px", backgroundColor: "#E2E8F0" };

const settingsLabel = {
  fontWeight: "500", display: "block", marginBottom: "8px",
  fontSize: "13px", color: "#64748B",
};

const toggleRow = { display: "flex", justifyContent: "space-between", alignItems: "center" };

const toggleLabel = (theme) => ({
  fontWeight: "500", fontSize: "14px", margin: "0 0 2px 0", color: theme.text,
});

const toggleDesc = { fontSize: "12px", color: "#94A3B8", margin: 0 };

const authInput = {
  width: "100%", padding: "12px 14px", borderRadius: "10px",
  border: "1.5px solid #E2E8F0", fontSize: "15px", outline: "none",
  transition: "border-color 0.2s", boxSizing: "border-box",
};

const authLabel = {
  display: "block", fontSize: "13px", fontWeight: "600",
  color: "#475569", marginBottom: "6px",
};

export const S = {
  overlay, card, primaryBtn, secondaryBtn, input, sectionTitle,
  closeBtn, divider, settingsLabel, toggleRow, toggleLabel, toggleDesc,
  authInput, authLabel,
};

export default S;
