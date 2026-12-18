export type LiveReactionEmoji = "🎉" | "🔥" | "👏" | "🍀" | "❤️";

export const ALLOWED_LIVE_REACTIONS = new Set<LiveReactionEmoji>([
  "🎉",
  "🔥",
  "👏",
  "🍀",
  "❤️",
]);

export interface LiveCheerMessage {
  id: string;
  author: string;
  text: string;
  ts: number;
}

export interface LiveReactionEvent {
  id: string;
  emoji: LiveReactionEmoji;
  ts: number;
}

interface LiveSubscriber {
  id: string;
  role: "viewer" | "director";
  send: (eventName: string, data: unknown) => void;
}

interface LiveHubStore {
  subscribers: Map<string, LiveSubscriber>;
  recentCheers: LiveCheerMessage[];
  totalReactions: number;
}

const globalHub = globalThis as typeof globalThis & {
  __tombolaLiveHub?: LiveHubStore;
};

const hub: LiveHubStore = (globalHub.__tombolaLiveHub ??= {
  subscribers: new Map(),
  recentCheers: [],
  totalReactions: 0,
});

const MAX_RECENT_CHEERS = 40;

export function getLiveViewerCount(): number {
  let count = 0;
  for (const sub of hub.subscribers.values()) {
    if (sub.role === "viewer") count += 1;
  }
  return count;
}

export function getLiveHubSnapshot() {
  return {
    viewersCount: getLiveViewerCount(),
    totalReactions: hub.totalReactions,
    recentCheers: hub.recentCheers.slice(-25),
  };
}

function broadcast(eventName: string, payload: unknown): void {
  for (const [id, sub] of hub.subscribers.entries()) {
    try {
      sub.send(eventName, payload);
    } catch {
      hub.subscribers.delete(id);
    }
  }
}

export function subscribeLiveHub(
  role: "viewer" | "director",
  send: (eventName: string, data: unknown) => void
): () => void {
  const id = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  hub.subscribers.set(id, { id, role, send });

  // Send immediate snapshot to the joining client
  send("init", getLiveHubSnapshot());

  // Notify everyone of updated viewer count when a viewer joins
  if (role === "viewer") {
    broadcast("presence", {
      viewersCount: getLiveViewerCount(),
      totalReactions: hub.totalReactions,
    });
  }

  return () => {
    const existed = hub.subscribers.delete(id);
    if (existed && role === "viewer") {
      broadcast("presence", {
        viewersCount: getLiveViewerCount(),
        totalReactions: hub.totalReactions,
      });
    }
  };
}

export function emitLiveReaction(emoji: LiveReactionEmoji): LiveReactionEvent {
  hub.totalReactions += 1;
  const ev: LiveReactionEvent = {
    id: `rx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    emoji,
    ts: Date.now(),
  };
  broadcast("reaction", {
    ...ev,
    totalReactions: hub.totalReactions,
  });
  return ev;
}

export function emitLiveCheer(author: string, text: string): LiveCheerMessage {
  const cleanAuthor = author.replace(/[<>]/g, "").trim().slice(0, 32) || "Espectador";
  const cleanText = text.replace(/[<>]/g, "").trim().slice(0, 140);
  const msg: LiveCheerMessage = {
    id: `ch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author: cleanAuthor,
    text: cleanText,
    ts: Date.now(),
  };

  hub.recentCheers.push(msg);
  if (hub.recentCheers.length > MAX_RECENT_CHEERS) {
    hub.recentCheers = hub.recentCheers.slice(-MAX_RECENT_CHEERS);
  }

  broadcast("cheer", msg);
  return msg;
}

export function resetLiveHubCheers(): void {
  hub.recentCheers = [];
  hub.totalReactions = 0;
  broadcast("init", getLiveHubSnapshot());
}
