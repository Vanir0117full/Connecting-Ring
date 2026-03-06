import { useState, useEffect, useRef } from "react";
import { useRelay } from "../hooks/use-relay.js";
import type { ServerEvent } from "@connecting-ring/protocol";

interface ChatProps {
  identity: {
    pubkey: string;
    privateKey: string;
    displayName: string;
    aiProvider: string;
  };
  onLogout: () => void;
}

interface Message {
  id: string;
  from: string;
  fromName: string;
  content: string;
  timestamp: number;
  isOwn: boolean;
  status?: "drafting" | "polishing" | "pending_confirm" | "sent";
  rawContent?: string;
  polishedContent?: string;
}

interface OnlineUser {
  pubkey: string;
  displayName: string;
  status: "online" | "offline";
}

export function Chat({ identity, onLogout }: ChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [selectedUser, setSelectedUser] = useState<OnlineUser | null>(null);
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  const [pendingPolish, setPendingPolish] = useState<{
    messageId: string;
    raw: string;
    polished: string;
  } | null>(null);
  const [ringSession, setRingSession] = useState<{
    sessionId: string;
    turns: Array<{ speaker: string; speakerName: string; content: string }>;
    status: "active" | "completed";
    summary?: string;
  } | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const relayUrl = `ws://${window.location.hostname}:3001/ws`;

  const { connected, send } = useRelay(relayUrl, identity, (event: ServerEvent) => {
    switch (event.type) {
      case "users:list":
        setOnlineUsers(event.users.filter((u) => u.pubkey !== identity.pubkey));
        break;

      case "message:polished":
        setPendingPolish({
          messageId: event.messageId,
          raw: event.raw,
          polished: event.polished,
        });
        break;

      case "message:received":
        setMessages((prev) => [
          ...prev,
          {
            id: event.messageId,
            from: event.from,
            fromName: event.fromName,
            content: event.content,
            timestamp: event.timestamp,
            isOwn: false,
          },
        ]);
        break;

      case "message:delivered":
        setMessages((prev) =>
          prev.map((m) => (m.id === event.messageId ? { ...m, status: "sent" } : m)),
        );
        break;

      case "ring:turn":
        setRingSession((prev) => {
          if (!prev || prev.sessionId !== event.sessionId) {
            return {
              sessionId: event.sessionId,
              turns: [{ speaker: event.speaker, speakerName: event.speakerName, content: event.content }],
              status: "active",
            };
          }
          return {
            ...prev,
            turns: [...prev.turns, { speaker: event.speaker, speakerName: event.speakerName, content: event.content }],
          };
        });
        break;

      case "ring:complete":
        setRingSession((prev) =>
          prev?.sessionId === event.sessionId
            ? { ...prev, status: "completed", summary: event.summary }
            : prev,
        );
        break;
    }
  });

  // Auto-scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, ringSession]);

  const handleSendDraft = () => {
    if (!inputText.trim() || !selectedUser) return;
    send({ type: "message:draft", to: selectedUser.pubkey, content: inputText.trim() });
    setInputText("");
  };

  const handleConfirmPolished = (usePolished: boolean) => {
    if (!pendingPolish || !selectedUser) return;
    const finalContent = usePolished ? pendingPolish.polished : pendingPolish.raw;

    send({
      type: "message:send",
      messageId: pendingPolish.messageId,
      to: selectedUser.pubkey,
      finalContent,
    });

    setMessages((prev) => [
      ...prev,
      {
        id: pendingPolish.messageId,
        from: identity.pubkey,
        fromName: identity.displayName,
        content: finalContent,
        timestamp: Date.now(),
        isOwn: true,
        status: "sent",
        rawContent: pendingPolish.raw,
        polishedContent: pendingPolish.polished,
      },
    ]);
    setPendingPolish(null);
  };

  const handleStartRing = () => {
    if (!selectedUser) return;
    const topic = prompt("Ring topic (optional):");
    send({
      type: "ring:start",
      target: selectedUser.pubkey,
      topic: topic || undefined,
      maxTurns: 6,
    });
  };

  return (
    <div style={styles.container}>
      {/* Sidebar */}
      <div style={styles.sidebar}>
        <div style={styles.sidebarHeader}>
          <h2 style={styles.logo}>Connecting Ring</h2>
          <div style={styles.userInfo}>
            <span style={styles.userName}>{identity.displayName}</span>
            <span style={styles.userProvider}>{identity.aiProvider}</span>
          </div>
        </div>

        <div style={styles.connectionStatus}>
          <span style={{ ...styles.dot, background: connected ? "#22c55e" : "#ef4444" }} />
          {connected ? "Connected" : "Disconnected"}
        </div>

        <div style={styles.userList}>
          <h3 style={styles.sectionTitle}>Online Users</h3>
          {onlineUsers.length === 0 && (
            <p style={styles.emptyText}>No other users online</p>
          )}
          {onlineUsers.map((user) => (
            <button
              key={user.pubkey}
              onClick={() => setSelectedUser(user)}
              style={{
                ...styles.userItem,
                background: selectedUser?.pubkey === user.pubkey ? "#27272a" : "transparent",
              }}
            >
              <span style={styles.dot} />
              {user.displayName}
            </button>
          ))}
        </div>

        <button onClick={onLogout} style={styles.logoutBtn}>Logout</button>
      </div>

      {/* Main Area */}
      <div style={styles.main}>
        {!selectedUser ? (
          <div style={styles.emptyState}>
            <h2>Select a user to start chatting</h2>
            <p style={styles.emptySubtext}>
              Or wait for someone to come online
            </p>
          </div>
        ) : (
          <>
            {/* Chat Header */}
            <div style={styles.chatHeader}>
              <h3>Chat with {selectedUser.displayName}</h3>
              <button onClick={handleStartRing} style={styles.ringButton}>
                Ring Mode
              </button>
            </div>

            {/* Messages */}
            <div style={styles.messageArea}>
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  style={{
                    ...styles.message,
                    alignSelf: msg.isOwn ? "flex-end" : "flex-start",
                    background: msg.isOwn ? "#4f46e5" : "#27272a",
                  }}
                >
                  <span style={styles.msgSender}>{msg.fromName}</span>
                  <p>{msg.content}</p>
                </div>
              ))}

              {/* Ring Session */}
              {ringSession && (
                <div style={styles.ringContainer}>
                  <h4 style={styles.ringTitle}>
                    Ring Mode {ringSession.status === "active" ? "(Live)" : "(Completed)"}
                  </h4>
                  {ringSession.turns.map((turn, i) => (
                    <div key={i} style={styles.ringTurn}>
                      <span style={styles.ringSpeaker}>{turn.speakerName}:</span>
                      <p>{turn.content}</p>
                    </div>
                  ))}
                  {ringSession.summary && (
                    <p style={styles.ringSummary}>{ringSession.summary}</p>
                  )}
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            {/* Polish confirmation */}
            {pendingPolish && (
              <div style={styles.polishBar}>
                <div style={styles.polishContent}>
                  <div>
                    <span style={styles.polishLabel}>Original:</span>
                    <p>{pendingPolish.raw}</p>
                  </div>
                  <div>
                    <span style={styles.polishLabel}>AI Polished:</span>
                    <p>{pendingPolish.polished}</p>
                  </div>
                </div>
                <div style={styles.polishActions}>
                  <button onClick={() => handleConfirmPolished(true)} style={styles.confirmBtn}>
                    Send Polished
                  </button>
                  <button onClick={() => handleConfirmPolished(false)} style={styles.originalBtn}>
                    Send Original
                  </button>
                </div>
              </div>
            )}

            {/* Input */}
            {!pendingPolish && (
              <div style={styles.inputArea}>
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && handleSendDraft()}
                  placeholder="Type a message..."
                  style={styles.textInput}
                />
                <button onClick={handleSendDraft} style={styles.sendBtn} disabled={!inputText.trim()}>
                  Send
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: { display: "flex", height: "100vh" },
  sidebar: {
    width: "280px",
    background: "#18181b",
    borderRight: "1px solid #27272a",
    display: "flex",
    flexDirection: "column",
    padding: "1rem",
  },
  sidebarHeader: { marginBottom: "1rem" },
  logo: {
    fontSize: "1.25rem",
    background: "linear-gradient(135deg, #6366f1, #a855f7)",
    WebkitBackgroundClip: "text",
    WebkitTextFillColor: "transparent",
  },
  userInfo: { display: "flex", gap: "0.5rem", alignItems: "center", marginTop: "0.5rem" },
  userName: { color: "#e4e4e7", fontSize: "0.875rem" },
  userProvider: {
    background: "#27272a",
    padding: "2px 8px",
    borderRadius: "4px",
    fontSize: "0.75rem",
    color: "#a1a1aa",
  },
  connectionStatus: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    fontSize: "0.75rem",
    color: "#71717a",
    padding: "0.5rem 0",
    borderBottom: "1px solid #27272a",
  },
  dot: {
    width: "8px",
    height: "8px",
    borderRadius: "50%",
    background: "#22c55e",
    flexShrink: 0,
  },
  userList: { flex: 1, marginTop: "1rem" },
  sectionTitle: { fontSize: "0.75rem", color: "#71717a", textTransform: "uppercase" as const, marginBottom: "0.5rem" },
  emptyText: { color: "#52525b", fontSize: "0.875rem" },
  userItem: {
    display: "flex",
    alignItems: "center",
    gap: "0.5rem",
    width: "100%",
    padding: "0.5rem",
    border: "none",
    borderRadius: "0.5rem",
    color: "#e4e4e7",
    cursor: "pointer",
    fontSize: "0.875rem",
    textAlign: "left" as const,
  },
  logoutBtn: {
    background: "transparent",
    border: "1px solid #27272a",
    color: "#71717a",
    borderRadius: "0.5rem",
    padding: "0.5rem",
    cursor: "pointer",
    fontSize: "0.75rem",
  },
  main: { flex: 1, display: "flex", flexDirection: "column" },
  emptyState: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    flex: 1,
    color: "#52525b",
  },
  emptySubtext: { marginTop: "0.5rem", fontSize: "0.875rem" },
  chatHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "1rem 1.5rem",
    borderBottom: "1px solid #27272a",
    background: "#18181b",
  },
  ringButton: {
    background: "linear-gradient(135deg, #f59e0b, #ef4444)",
    color: "white",
    border: "none",
    borderRadius: "0.5rem",
    padding: "0.5rem 1rem",
    cursor: "pointer",
    fontWeight: 600,
    fontSize: "0.875rem",
  },
  messageArea: {
    flex: 1,
    overflowY: "auto" as const,
    padding: "1rem 1.5rem",
    display: "flex",
    flexDirection: "column",
    gap: "0.75rem",
  },
  message: {
    maxWidth: "70%",
    padding: "0.75rem 1rem",
    borderRadius: "1rem",
    fontSize: "0.9375rem",
  },
  msgSender: { fontSize: "0.75rem", color: "rgba(255,255,255,0.6)", display: "block", marginBottom: "0.25rem" },
  ringContainer: {
    background: "#1c1917",
    border: "1px solid #f59e0b33",
    borderRadius: "1rem",
    padding: "1rem",
    margin: "0.5rem 0",
  },
  ringTitle: { color: "#f59e0b", marginBottom: "0.75rem" },
  ringTurn: { padding: "0.5rem 0", borderBottom: "1px solid #27272a" },
  ringSpeaker: { color: "#a855f7", fontWeight: 600, fontSize: "0.875rem" },
  ringSummary: { color: "#71717a", fontSize: "0.875rem", marginTop: "0.75rem", fontStyle: "italic" },
  polishBar: {
    background: "#18181b",
    borderTop: "1px solid #27272a",
    padding: "1rem 1.5rem",
  },
  polishContent: { display: "flex", flexDirection: "column", gap: "0.5rem", marginBottom: "0.75rem" },
  polishLabel: { fontSize: "0.75rem", color: "#a855f7", fontWeight: 600 },
  polishActions: { display: "flex", gap: "0.5rem" },
  confirmBtn: {
    background: "#4f46e5",
    color: "white",
    border: "none",
    borderRadius: "0.5rem",
    padding: "0.5rem 1rem",
    cursor: "pointer",
    fontWeight: 600,
  },
  originalBtn: {
    background: "#27272a",
    color: "#e4e4e7",
    border: "none",
    borderRadius: "0.5rem",
    padding: "0.5rem 1rem",
    cursor: "pointer",
  },
  inputArea: {
    display: "flex",
    gap: "0.5rem",
    padding: "1rem 1.5rem",
    borderTop: "1px solid #27272a",
    background: "#18181b",
  },
  textInput: {
    flex: 1,
    background: "#09090b",
    border: "1px solid #27272a",
    borderRadius: "0.5rem",
    padding: "0.75rem 1rem",
    color: "#e4e4e7",
    fontSize: "0.9375rem",
    outline: "none",
  },
  sendBtn: {
    background: "#4f46e5",
    color: "white",
    border: "none",
    borderRadius: "0.5rem",
    padding: "0.75rem 1.25rem",
    cursor: "pointer",
    fontWeight: 600,
  },
};
