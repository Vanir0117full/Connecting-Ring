import { useState } from "react";
import { generateKeypair } from "@connecting-ring/protocol";

interface SetupProps {
  onComplete: (identity: {
    pubkey: string;
    privateKey: string;
    displayName: string;
    aiProvider: string;
  }) => void;
}

export function Setup({ onComplete }: SetupProps) {
  const [displayName, setDisplayName] = useState("");
  const [aiProvider, setAiProvider] = useState("claude");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) return;

    setLoading(true);
    try {
      const keypair = await generateKeypair();
      onComplete({
        pubkey: keypair.publicKey,
        privateKey: keypair.privateKey,
        displayName: displayName.trim(),
        aiProvider,
      });
    } catch (err) {
      console.error("Failed to generate keypair:", err);
      // Fallback: use random hex string
      const fallbackKey = Array.from(crypto.getRandomValues(new Uint8Array(32)))
        .map((b) => b.toString(16).padStart(2, "0"))
        .join("");
      onComplete({
        pubkey: fallbackKey,
        privateKey: fallbackKey,
        displayName: displayName.trim(),
        aiProvider,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      <div style={styles.card}>
        <h1 style={styles.title}>Connecting Ring</h1>
        <p style={styles.subtitle}>AI-Mediated Communication</p>

        <form onSubmit={handleSubmit} style={styles.form}>
          <label style={styles.label}>
            Your Name
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your display name"
              style={styles.input}
              autoFocus
            />
          </label>

          <label style={styles.label}>
            AI Provider
            <select
              value={aiProvider}
              onChange={(e) => setAiProvider(e.target.value)}
              style={styles.input}
            >
              <option value="claude">Claude (Anthropic)</option>
              <option value="gemini">Gemini (Google)</option>
              <option value="openai">GPT (OpenAI)</option>
            </select>
          </label>

          <button
            type="submit"
            disabled={!displayName.trim() || loading}
            style={{
              ...styles.button,
              opacity: !displayName.trim() || loading ? 0.5 : 1,
            }}
          >
            {loading ? "Setting up..." : "Start"}
          </button>
        </form>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    minHeight: "100vh",
    padding: "1rem",
  },
  card: {
    background: "#18181b",
    borderRadius: "1rem",
    padding: "2.5rem",
    width: "100%",
    maxWidth: "400px",
    border: "1px solid #27272a",
  },
  title: {
    fontSize: "1.75rem",
    fontWeight: 700,
    textAlign: "center" as const,
    background: "linear-gradient(135deg, #6366f1, #a855f7)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
  },
  subtitle: {
    textAlign: "center" as const,
    color: "#71717a",
    marginTop: "0.5rem",
    marginBottom: "2rem",
  },
  form: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "1.25rem",
  },
  label: {
    display: "flex",
    flexDirection: "column" as const,
    gap: "0.5rem",
    fontSize: "0.875rem",
    color: "#a1a1aa",
  },
  input: {
    background: "#09090b",
    border: "1px solid #27272a",
    borderRadius: "0.5rem",
    padding: "0.75rem 1rem",
    color: "#e4e4e7",
    fontSize: "1rem",
    outline: "none",
  },
  button: {
    background: "linear-gradient(135deg, #6366f1, #a855f7)",
    color: "white",
    border: "none",
    borderRadius: "0.5rem",
    padding: "0.75rem",
    fontSize: "1rem",
    fontWeight: 600,
    cursor: "pointer",
    marginTop: "0.5rem",
  },
};
