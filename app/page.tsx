"use client";

import dynamic from "next/dynamic";

const TryOnCanvas = dynamic(() => import("./components/TryOnCanvas"), {
  ssr: false,
  loading: () => (
    <div 
      className="flex flex-col items-center justify-center min-h-screen bg-black text-white"
      style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "100vh", width: "100vw", backgroundColor: "black", color: "white" }}
    >
      <div 
        className="w-12 h-12 border-4 border-t-yellow-400 border-yellow-950 rounded-full animate-spin mb-4"
        style={{ width: "48px", height: "48px", border: "4px solid rgba(146, 64, 14, 0.2)", borderTop: "4px solid #eab308", borderRadius: "50%", animation: "spin 1s linear infinite" }}
      ></div>
      <h2 className="text-xl font-medium tracking-wide" style={{ fontSize: "1.25rem", fontWeight: "500", letterSpacing: "0.025em" }}>LuxeTry AR</h2>
      <p className="text-zinc-500 text-sm mt-1" style={{ color: "#71717a", fontSize: "0.875rem", marginTop: "4px" }}>Preparing workspace...</p>
    </div>
  ),
});

export default function Home() {
  return (
    <main 
      className="flex-1 flex flex-col h-screen overflow-hidden bg-black text-white"
      style={{ display: "flex", flexDirection: "column", flex: 1, height: "100vh", width: "100vw", overflow: "hidden", backgroundColor: "black", color: "white" }}
    >
      <TryOnCanvas />
    </main>
  );
}

