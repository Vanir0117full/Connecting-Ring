import { useState, useEffect } from "react";
import { useRelay } from "./hooks/use-relay.js";
import { Chat } from "./pages/Chat.js";
import { Setup } from "./pages/Setup.js";

export function App() {
  const [identity, setIdentity] = useState<{
    pubkey: string;
    privateKey: string;
    displayName: string;
    aiProvider: string;
  } | null>(null);

  // Load saved identity from localStorage
  useEffect(() => {
    const saved = localStorage.getItem("connecting-ring-identity");
    if (saved) {
      try {
        setIdentity(JSON.parse(saved));
      } catch {
        // Invalid saved data
      }
    }
  }, []);

  const handleSetup = (id: typeof identity) => {
    setIdentity(id);
    localStorage.setItem("connecting-ring-identity", JSON.stringify(id));
  };

  if (!identity) {
    return <Setup onComplete={handleSetup} />;
  }

  return (
    <Chat
      identity={identity}
      onLogout={() => {
        setIdentity(null);
        localStorage.removeItem("connecting-ring-identity");
      }}
    />
  );
}
