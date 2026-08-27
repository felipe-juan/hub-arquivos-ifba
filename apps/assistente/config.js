window.HUB_ASSISTANT_CONFIG = Object.freeze({
  version: "2.0.50",
  apiBaseUrl: "https://hub-assistente-163-176-71-236.nip.io/hub-assistente",
  healthPath: "/health",
  messagePath: "/api/assistant/message",
  resetPath: "/api/assistant/reset",
  offlineCatalogPath: "offline-data.json?v=2.0.50",
  offlineAcademicPath: "offline-academic.json?v=2.0.50",
  feedbackPath: "/api/assistant/feedback",
  maxMessagesPerConversation: 250,
  requestTimeoutMs: 20000,
  requestStartTimeoutMs: 20000,
  streamIdleTimeoutMs: 30000
});
