import React from "react";

const GROUP_COLORS = [
  { fill: "#EFF6FF", stroke: "#93C5FD", text: "#1E40AF" },
  { fill: "#F0FDF4", stroke: "#86EFAC", text: "#166534" },
  { fill: "#FFF7ED", stroke: "#FDBA74", text: "#9A3412" },
  { fill: "#FDF2F8", stroke: "#F9A8D4", text: "#9D174D" },
  { fill: "#F5F3FF", stroke: "#C4B5FD", text: "#5B21B6" },
  { fill: "#ECFDF5", stroke: "#6EE7B7", text: "#065F46" },
  { fill: "#FEF3C7", stroke: "#FCD34D", text: "#92400E" },
  { fill: "#E0E7FF", stroke: "#A5B4FC", text: "#3730A3" },
];

export default function MindMapView({
  mindMapFullscreen, setMindMapFullscreen, mindMap, mindMapLoading,
  nodePositions, selectedNode, setSelectedNode,
  dragNode, svgRef, handleSvgMouseMove, handleSvgMouseUp, handleNodeMouseDown,
  theme, themeIndex,
}) {
  if (!mindMapFullscreen) return null;
  if (!mindMapLoading && !(mindMap && mindMap.nodes && mindMap.nodes.length > 0)) return null;

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, bottom: 0,
      backgroundColor: themeIndex === 5 ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.97)",
      zIndex: 9999, display: "flex", flexDirection: "column",
    }}>
      {/* Header */}
      <div style={{
        display: "flex", alignItems: "center", justifyContent: "space-between",
        padding: "16px 24px", borderBottom: "1px solid #E2E8F0",
        backgroundColor: themeIndex === 5 ? "#1A1A2E" : "#FFFFFF",
      }}>
        <h2 style={{ fontSize: "18px", fontWeight: "700", margin: 0, color: themeIndex === 5 ? "#E0E0E0" : "#0F172A" }}>
          Mind Map
        </h2>
        <button onClick={() => setMindMapFullscreen(false)} style={{
          padding: "8px 16px", borderRadius: "8px",
          backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#F1F5F9",
          color: "#64748B", border: "none", cursor: "pointer", fontSize: "13px", fontWeight: "500",
        }}>
          ✕ Close
        </button>
      </div>

      {/* SVG area */}
      <div style={{ flex: 1, position: "relative", overflow: "hidden" }}>
        {mindMapLoading && (
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "center",
            height: "100%", flexDirection: "column", gap: "16px",
          }}>
            <div style={{
              width: "40px", height: "40px", borderRadius: "50%",
              border: "3px solid " + (themeIndex === 5 ? "#2A2A3C" : "#E2E8F0"),
              borderTopColor: "#4A6FA5",
              animation: "spin 1s linear infinite",
            }} />
            <p style={{ fontSize: "14px", color: "#94A3B8", fontStyle: "italic" }}>Generating mind map...</p>
            <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
          </div>
        )}
        {!mindMapLoading && mindMap && mindMap.nodes && mindMap.nodes.length > 0 && (<>
        <svg ref={svgRef} viewBox="0 0 1200 800" style={{
          width: "100%", height: "100%", cursor: dragNode ? "grabbing" : "default",
          backgroundColor: themeIndex === 5 ? "#1E1E30" : "#FAFBFC",
        }}
        onMouseMove={handleSvgMouseMove}
        onMouseUp={handleSvgMouseUp}
        onMouseLeave={handleSvgMouseUp}
        >
          {/* Curved edges */}
          {mindMap.edges && mindMap.edges.map((edge, i) => {
            const fromPos = nodePositions[edge.source || edge.from];
            const toPos = nodePositions[edge.target || edge.to];
            if (!fromPos || !toPos) return null;
            const midX = (fromPos.x + toPos.x) / 2;
            const midY = (fromPos.y + toPos.y) / 2;
            const dx = toPos.x - fromPos.x;
            const dy = toPos.y - fromPos.y;
            const cx = midX - dy * 0.2;
            const cy = midY + dx * 0.2;
            return (
              <path key={i}
                d={`M ${fromPos.x} ${fromPos.y} Q ${cx} ${cy} ${toPos.x} ${toPos.y}`}
                stroke={themeIndex === 5 ? "#7B93B0" : "#4A6FA5"} strokeWidth="3" fill="none" strokeLinecap="round"
                opacity="0.8" />
            );
          })}
          {/* Nodes */}
          {mindMap.nodes.map((node, i) => {
            const pos = nodePositions[node.id];
            if (!pos) return null;
            const groupColor = GROUP_COLORS[node.group % GROUP_COLORS.length];
            const isSelected = selectedNode === node.id;
            const isCenter = i === 0;
            const labelText = node.label;
            const pillW = isCenter ? 200 : Math.max(120, labelText.length * 8.5 + 32);
            const pillH = isCenter ? 52 : 40;
            return (
              <g key={node.id}
                onMouseDown={(e) => handleNodeMouseDown(e, node.id)}
                onClick={() => setSelectedNode(isSelected ? null : node.id)}
                style={{ cursor: "grab" }}
              >
                {isSelected && (
                  <rect x={pos.x - pillW/2 - 4} y={pos.y - pillH/2 - 4} width={pillW + 8} height={pillH + 8}
                    rx={pillH/2 + 4} fill="none" stroke="#4A6FA5" strokeWidth="2.5" opacity="0.4" />
                )}
                <rect x={pos.x - pillW/2} y={pos.y - pillH/2} width={pillW} height={pillH}
                  rx={pillH/2} fill={isCenter ? "#4A6FA5" : groupColor.fill}
                  stroke={isSelected ? "#4A6FA5" : (isCenter ? "#3D5F8C" : groupColor.stroke)}
                  strokeWidth={isCenter ? 2.5 : 1.5}
                  filter={isCenter ? "url(#centerShadowFS)" : "none"} />
                <text x={pos.x} y={pos.y + (isCenter ? 6 : 5)} textAnchor="middle"
                  fontSize={isCenter ? "15" : "13"} fontWeight={isCenter ? "700" : "600"}
                  fill={isCenter ? "#FFFFFF" : groupColor.text}
                  style={{ pointerEvents: "none", userSelect: "none" }}>
                  {labelText}
                </text>
              </g>
            );
          })}
          <defs>
            <filter id="centerShadowFS" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="3" stdDeviation="6" floodOpacity="0.2" />
            </filter>
          </defs>
        </svg>

        {/* Selected node detail panel */}
        {selectedNode && mindMap.nodes.find(n => n.id === selectedNode) && (
          <div style={{
            position: "absolute", bottom: "20px", left: "50%", transform: "translateX(-50%)",
            padding: "14px 20px", borderRadius: "12px", maxWidth: "500px",
            backgroundColor: themeIndex === 5 ? "#2A2A3C" : "#FFFFFF",
            border: "1px solid #E2E8F0",
            boxShadow: "0 4px 20px rgba(0,0,0,0.1)",
          }}>
            <p style={{ fontWeight: "700", fontSize: "15px", margin: "0 0 6px 0", color: theme.text }}>
              {mindMap.nodes.find(n => n.id === selectedNode).label}
            </p>
            <p style={{ fontSize: "13px", color: "#64748B", margin: 0, lineHeight: 1.6 }}>
              {mindMap.nodes.find(n => n.id === selectedNode).description || "No description available."}
            </p>
          </div>
        )}
        </>)}
      </div>
    </div>
  );
}
