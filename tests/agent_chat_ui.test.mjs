import { describe, it } from "node:test";
import assert from "node:assert/strict";

globalThis.__P2P_NO_AUTO_BOOT__ = true;
const {
  P2PDirectApp,
  detectRoomAssistant,
  parseChatCommandPrefix,
  getSlashCommandSuggestions,
  isAssistantBotCard,
  isHiddenChatMessage,
  normalizeAssistantCardPayload,
  parseLastExchangeBlock,
  isAiRelatedMessage,
  findPromptForAssistantReply,
  extractPeerVoiceControls,
  extractActiveRoomTimers,
} = await import("../app.js");
import { readFileSync } from "node:fs";

function createMockClassList(initial = []) {
  const set = new Set(initial);
  return {
    add: (...cls) => cls.forEach((c) => set.add(c)),
    remove: (...cls) => cls.forEach((c) => set.delete(c)),
    toggle: (cls, force) => {
      if (force === undefined) {
        if (set.has(cls)) {
          set.delete(cls);
          return false;
        }
        set.add(cls);
        return true;
      }
      if (force) set.add(cls);
      else set.delete(cls);
      return Boolean(force);
    },
    contains: (cls) => set.has(cls),
  };
}

describe("Agent Chat UI — detectRoomAssistant", () => {
  it("detects connected assistant via assistantMeta and falls back to ha:listen voiceControls with /ai defaults", () => {
    const peers = [{ peerId: "bot-ha", authorName: "Assistant", isBot: true }];
    const messages = [
      {
        id: "m-ha-1",
        type: "bot",
        author: "bot-ha",
        authorName: "Home Assistant",
        payload: {
          title: "Home Assistant",
          assistantMeta: {
            pipelineName: "Assist LLM",
            wakeWordLabel: "Hey Jarvis",
            commands: ["/ai", "/listen"],
          },
        },
      },
    ];

    const detected = detectRoomAssistant(messages, peers);
    assert.deepEqual(detected, {
      peerId: "bot-ha",
      msgId: "m-ha-1",
      name: "Assistant",
      pipelineName: "Assist LLM",
      wakeWordLabel: "Hey Jarvis",
      commands: ["/ai", "/listen"],
    });

    // Fallback detection via `ha:listen` in voiceControls when assistantMeta is absent
    const fallbackMsgs = [
      {
        id: "m-ha-vc",
        type: "bot",
        author: "bot-ha",
        authorName: "Home Assistant",
        payload: {
          voiceControls: {
            status: "Alexa",
            buttons: [{ id: "ha:listen", label: "Listen Now", icon: "mic", style: "primary" }],
          },
        },
      },
    ];
    const fallback = detectRoomAssistant(fallbackMsgs, peers);
    assert.ok(fallback);
    assert.equal(fallback.peerId, "bot-ha");
    assert.equal(fallback.wakeWordLabel, "Alexa");
    assert.deepEqual(fallback.commands, ["/ai", "/listen"]);
  });

  it("returns null when assistant peer disconnected, card deleted, or only non-assistant bots exist", () => {
    const haMsg = {
      id: "m-ha-1",
      type: "bot",
      author: "bot-ha",
      payload: { assistantMeta: { pipelineName: "Assist LLM", wakeWordLabel: "Alexa" } },
    };
    const musicMsg = {
      id: "m-music",
      type: "bot",
      author: "bot-music",
      payload: { voiceControls: { status: "Now Playing", buttons: [{ id: "music:pause", label: "Pause" }] } },
    };

    assert.equal(detectRoomAssistant([haMsg], []), null);
    assert.equal(detectRoomAssistant([haMsg], [{ peerId: "human-1", authorName: "Alice" }]), null);
    assert.equal(detectRoomAssistant([musicMsg], [{ peerId: "bot-music", authorName: "Jukebox", isBot: true }]), null);
    assert.equal(
      detectRoomAssistant(
        [haMsg, { id: "del-1", type: "msg-delete", payload: { targetId: "m-ha-1" } }],
        [{ peerId: "bot-ha", authorName: "Assistant", isBot: true }]
      ),
      null
    );
  });
});

describe("Agent Chat UI — parseChatCommandPrefix & getSlashCommandSuggestions", () => {
  it("parses /ai, !ai, /assist, !assist, /listen, !listen, legacy /ha & !ha, and ignores normal text", () => {
    assert.deepEqual(parseChatCommandPrefix("/ai turn on office lights"), {
      cmd: "/ai",
      displayCmd: "/ai",
      rest: "turn on office lights",
      isAssistantPrompt: true,
    });
    assert.deepEqual(parseChatCommandPrefix("!ai set a 5 min pasta timer"), {
      cmd: "!ai",
      displayCmd: "!ai",
      rest: "set a 5 min pasta timer",
      isAssistantPrompt: true,
    });
    assert.deepEqual(parseChatCommandPrefix("/assist what is the weather?"), {
      cmd: "/assist",
      displayCmd: "/assist",
      rest: "what is the weather?",
      isAssistantPrompt: true,
    });
    assert.deepEqual(parseChatCommandPrefix("/ha legacy fallback"), {
      cmd: "/ha",
      displayCmd: "/ha",
      rest: "legacy fallback",
      isAssistantPrompt: true,
    });
    assert.deepEqual(parseChatCommandPrefix("/listen"), {
      cmd: "/listen",
      displayCmd: "/listen",
      rest: "",
      isAssistantPrompt: false,
    });
    assert.deepEqual(parseChatCommandPrefix("/ai"), {
      cmd: "/ai",
      displayCmd: "/ai",
      rest: "",
      isAssistantPrompt: false,
    });
    assert.equal(parseChatCommandPrefix("/airline status"), null);
    assert.equal(parseChatCommandPrefix("just chatting"), null);
  });

  it("filters /ai slash command suggestions cleanly for /, /a, /ai, /l and closes once space is typed", () => {
    const assistant = { peerId: "bot-ha", name: "Home Assistant", pipelineName: "Assist LLM", wakeWordLabel: "Alexa" };

    const all = getSlashCommandSuggestions("/", { assistant, warframeEnabled: false });
    assert.equal(all.length, 2);
    assert.equal(all[0].command, "/ai ");
    assert.equal(all[0].label, "/ai <message>");
    assert.equal(all[0].submit, false);
    assert.equal(all[0].enterAgentMode, true);
    assert.match(all[0].desc, /Ask AI \(Assist LLM\)/);
    assert.doesNotMatch(all[0].desc, /Home Assistant/i);
    assert.equal(all[1].command, "/listen");
    assert.equal(all[1].submit, true);

    const aOnly = getSlashCommandSuggestions("/a", { assistant });
    assert.deepEqual(aOnly.map((x) => x.command), ["/ai "]);

    const aiOnly = getSlashCommandSuggestions("/ai", { assistant });
    assert.deepEqual(aiOnly.map((x) => x.command), ["/ai "]);

    const lOnly = getSlashCommandSuggestions("/l", { assistant });
    assert.deepEqual(lOnly.map((x) => x.command), ["/listen"]);

    assert.deepEqual(getSlashCommandSuggestions("/ai turn on lights", { assistant }), []);
    assert.deepEqual(getSlashCommandSuggestions("hello", { assistant }), []);
    assert.deepEqual(getSlashCommandSuggestions("/", { assistant: null, warframeEnabled: false }), []);
  });
});

describe("Agent Chat UI — renderChatPayload, /ai composer & #chat-thinking-bar", () => {
  it("renders /ai user prompt pill, assistant reply banner with VOICE badge, and syntax-highlighted code inside replies", () => {
    const app = new P2PDirectApp();

    const promptRendered = app.renderChatPayload({
      text: "/ai check https://voice.dequ.org status",
    });
    assert.match(promptRendered.html, /<span class="chat-cmd-pill">\/ai<\/span>/);
    assert.match(promptRendered.html, /href="https:\/\/voice\.dequ\.org\/"/);
    assert.match(promptRendered.html, /chat-link-cards/);

    const replyRendered = app.renderChatPayload({
      text: "Here is the snippet:\n```python:parallelogram.py\ndef is_parallelogram(a, b, c, d):\n    return a + c == b + d\n```",
      assistant: true,
      replyTo: {
        toName: "Alice",
        botName: "Assistant",
        label: "Assist LLM",
        pipeline: "Assist LLM",
        spoken: true,
      },
    });
    assert.match(replyRendered.html, /class="chat-reply-banner is-assistant-meta"/);
    assert.match(replyRendered.html, /↳ <strong>Alice<\/strong>/);
    assert.match(replyRendered.html, /class="chat-reply-pipeline">Assist LLM<\/span>/);
    assert.match(replyRendered.html, /class="chat-voice-badge"/);
    assert.match(replyRendered.html, /<span>VOICE<\/span>/);
    assert.match(replyRendered.html, /<div class="chat-code-block" data-code-lang="python">/);
    assert.match(replyRendered.html, /<span class="chat-code-title" title="parallelogram\.py">parallelogram\.py<\/span>/);
    assert.match(replyRendered.html, /<span class="tok-kw">def<\/span>/);
  });

  it("syncs #btn-composer-ai, #composer-agent-pill, and #chat-thinking-bar across idle -> thinking -> idle -> leave", () => {
    const app = new P2PDirectApp();
    const attrs = {};
    app.el = {
      "btn-composer-ai": {
        classList: createMockClassList(["hidden"]),
        title: "",
        setAttribute(k, v) {
          attrs[k] = v;
        },
      },
      "composer-agent-pill": { classList: createMockClassList(["hidden"]) },
      "chat-composer-form": { classList: createMockClassList() },
      "chat-text-input": { value: "", placeholder: "Write a message…", focused: false, focus() { this.focused = true; } },
      "chat-slash-menu": { classList: createMockClassList(["hidden"]), innerHTML: "" },
      "chat-thinking-bar": { classList: createMockClassList(["hidden"]), innerHTML: "" },
    };
    app.status = {
      peerId: "self",
      authorName: "Alice",
      peers: [{ peerId: "bot-ha", authorName: "Assistant", isBot: true }],
    };
    app.logMessages = [
      {
        id: "m-ha",
        type: "bot",
        author: "bot-ha",
        payload: {
          assistantMeta: { pipelineName: "Assist LLM", wakeWordLabel: "Alexa", commands: ["/ai", "/listen"] },
          voiceControls: { status: "Alexa", activity: "idle" },
        },
      },
    ];

    app.syncAssistantComposerUi();
    assert.equal(app.el["btn-composer-ai"].classList.contains("hidden"), false);
    assert.equal(app.el["composer-agent-pill"].classList.contains("hidden"), true);
    assert.equal(app.el["chat-thinking-bar"].classList.contains("hidden"), true);
    assert.match(app.el["btn-composer-ai"].title, /\/ai mode/);
    assert.match(app.el["btn-composer-ai"].title, /Assist LLM/);

    // Bot enters thinking state -> #chat-thinking-bar appears with pulsing dots + name + pipeline
    app.logMessages = [
      {
        id: "m-ha",
        type: "bot",
        author: "bot-ha",
        payload: {
          assistantMeta: { pipelineName: "Assist LLM", wakeWordLabel: "Alexa", commands: ["/ai", "/listen"] },
          voiceControls: { status: "Thinking...", statusTone: "cyan", activity: "thinking" },
        },
      },
    ];
    app.syncAssistantComposerUi();
    assert.equal(app.el["chat-thinking-bar"].classList.contains("hidden"), false);
    assert.match(app.el["chat-thinking-bar"].innerHTML, /voice-bot-thinking-dots/);
    assert.match(app.el["chat-thinking-bar"].innerHTML, /<strong>Assistant<\/strong> is thinking/);
    assert.match(app.el["chat-thinking-bar"].innerHTML, /chat-thinking-pipeline">Assist LLM<\/span>/);

    // Toggle Direct /ai Mode ON
    app.setComposerAgentMode(true, { focus: true });
    assert.equal(app.composerAgentMode, true);
    assert.equal(app.el["composer-agent-pill"].classList.contains("hidden"), false);
    assert.equal(app.el["chat-composer-form"].classList.contains("is-agent-mode"), true);
    assert.equal(attrs["aria-pressed"], "true");
    assert.equal(app.el["chat-text-input"].focused, true);
    assert.match(app.el["chat-text-input"].placeholder, /Ask Assistant \(Assist LLM · voice \+ chat\)/);

    // Bot finishes thinking -> #chat-thinking-bar hides
    app.logMessages = [
      {
        id: "m-ha",
        type: "bot",
        author: "bot-ha",
        payload: {
          assistantMeta: { pipelineName: "Assist LLM", wakeWordLabel: "Alexa", commands: ["/ai", "/listen"] },
          voiceControls: { status: "Speaking", statusTone: "cobalt", activity: "speaking" },
        },
      },
    ];
    app.syncAssistantComposerUi();
    assert.equal(app.el["chat-thinking-bar"].classList.contains("hidden"), true);
    assert.equal(app.el["chat-thinking-bar"].innerHTML, "");

    // Assistant leaves room -> button hides and agent mode cleanly resets
    app.status.peers = [];
    app.syncAssistantComposerUi();
    assert.equal(app.composerAgentMode, false);
    assert.equal(app.el["btn-composer-ai"].classList.contains("hidden"), true);
    assert.equal(app.el["composer-agent-pill"].classList.contains("hidden"), true);
    assert.equal(app.el["chat-composer-form"].classList.contains("is-agent-mode"), false);
    assert.equal(app.el["chat-text-input"].placeholder, "Write a message…");
  });
});

describe("v44 AI Card, Repeated Request, Filter Badges, Pinning, Auto /ai Mode & Voice Mute/Deafen", () => {
  it("parses structured & legacy Last Exchange blocks and renders distinct Request vs AI Response rows", () => {
    // Legacy v39 single-line callout where request and response ran together
    const legacy = parseLastExchangeBlock({
      type: "callout",
      title: "Last Exchange",
      text: "**leo:** what model are you? **Assist:** I'm Gemini 4 Neon, built by Google!",
    });
    assert.deepEqual(legacy, {
      speaker: "leo",
      prompt: "what model are you?",
      responder: "AI",
      response: "I'm Gemini 4 Neon, built by Google!",
    });

    // Structured v44 exchange block
    const app = new P2PDirectApp();
    const html = app._renderBotBlocksHtml(
      [
        {
          type: "callout",
          tone: "info",
          icon: "ai",
          title: "Last Exchange",
          text: "**leo:** what model are you?\n**AI:** I'm Gemini 4 Neon.",
          exchange: {
            speaker: "leo",
            prompt: "what model are you?",
            responder: "AI",
            response: "I'm Gemini 4 Neon.",
          },
        },
      ],
      "msg-card-1",
      false
    );
    assert.match(html, /class="bot-blk-callout bot-blk-exchange is-info"/);
    assert.match(html, /class="bot-exchange-row is-request"/);
    assert.match(html, /class="bot-exchange-badge is-request">REQUEST<\/span>/);
    assert.match(html, /class="bot-exchange-speaker">leo<\/span>/);
    assert.match(html, /what model are you\?/);
    assert.match(html, /class="bot-exchange-row is-response"/);
    assert.match(html, /class="bot-exchange-badge is-response">AI<\/span>/);
    assert.match(html, /I&#39;m Gemini 4 Neon\.|I'm Gemini 4 Neon\./);
  });

  it("normalizes legacy Home Assistant bot cards into AI-only wording and strips the ha:ask_input field", () => {
    const legacyCard = {
      subtitle: "HOME ASSISTANT VOICE",
      title: "Home Assistant",
      icon: "home",
      badge: "WAITING HA",
      footer: "Wyoming :10700 · Say wake word, click Listen Now, or type /ai <msg>",
      assistantMeta: { pipelineName: "Home Assistant", wakeWordLabel: "Hey Jarvis" },
      voiceControls: {
        status: "Waiting HA",
        buttons: [{ id: "ha:listen", label: "Listen Now" }],
      },
      blocks: [
        {
          type: "stats",
          items: [
            { label: "Satellite", value: "Offline" },
            { label: "Wake Word", value: "Hey Jarvis" },
          ],
        },
        {
          type: "callout",
          icon: "mic",
          title: "Last Exchange",
          text: "**leo:** hi **Assist:** hello",
        },
        {
          type: "input",
          id: "ha:ask_input",
          placeholder: "Ask Home Assistant...",
          submitLabel: "Ask",
        },
      ],
    };

    assert.equal(isAssistantBotCard(legacyCard), true);
    const norm = normalizeAssistantCardPayload(legacyCard);
    assert.equal(norm.title, "AI");
    assert.equal(norm.subtitle, "AI VOICE");
    assert.equal(norm.icon, "ai");
    assert.equal(norm.badge, "OFFLINE");
    assert.equal(norm.voiceControls.status, "Offline");
    assert.equal(norm.assistantMeta.pipelineName, "AI");
    assert.doesNotMatch(norm.footer, /Wyoming|Home Assistant/i);
    assert.equal(norm.blocks.some((b) => b.type === "input"), false);
    assert.equal(norm.blocks[0].items[0].label, "Status");
    assert.equal(norm.blocks[1].icon, "ai");
  });

  it("repeats the user's request inside AI chat replies (explicit replyTo.prompt and legacy log fallback)", () => {
    const app = new P2PDirectApp();
    app.logMessages = [
      {
        id: "m-q-1",
        type: "chat",
        author: "peer-leo",
        authorName: "leo",
        payload: { text: "/ai what model are you?" },
      },
      {
        id: "m-a-1",
        type: "chat",
        author: "bot-ai",
        authorName: "Home Assistant",
        payload: {
          text: "I'm Gemini 4 Neon.",
          assistant: true,
          replyTo: {
            toName: "leo",
            botName: "Home Assistant",
            label: "Assist",
            pipeline: "Assist",
            spoken: false,
          },
        },
      },
    ];

    // Legacy v39 fallback finds preceding /ai prompt from same author
    assert.equal(
      findPromptForAssistantReply(app.logMessages, "m-a-1", app.logMessages[1].payload.replyTo),
      "what model are you?"
    );
    const renderedFallback = app.renderChatPayload(app.logMessages[1].payload, "m-a-1");
    assert.match(renderedFallback.html, /class="chat-reply-banner is-assistant-meta has-prompt"/);
    assert.match(renderedFallback.html, /class="chat-reply-prompt-label">REQUEST<\/span>/);
    assert.match(renderedFallback.html, /class="chat-reply-prompt-text">what model are you\?<\/span>/);
    assert.match(renderedFallback.html, /class="chat-reply-pipeline">AI<\/span>/);

    // Explicit v44 replyTo.prompt takes precedence
    const renderedExplicit = app.renderChatPayload(
      {
        text: "Done.",
        assistant: true,
        replyTo: {
          toName: "leo",
          botName: "AI",
          label: "AI",
          pipeline: "",
          spoken: true,
          prompt: "set a 5 minute timer",
        },
      },
      "m-a-2"
    );
    assert.match(renderedExplicit.html, /class="chat-reply-prompt-text">set a 5 minute timer<\/span>/);

    // Voice transcript pending message renders SAID label + inline Thinking indicator
    const renderedVoiceThinking = app.renderChatPayload(
      {
        text: "Thinking…",
        assistant: true,
        thinking: true,
        replyTo: {
          toName: "leo",
          botName: "AI",
          label: "AI",
          pipeline: "",
          spoken: true,
          voiceInput: true,
          prompt: "Wie wird das Wetter morgen?",
        },
      },
      "m-a-3"
    );
    assert.match(renderedVoiceThinking.html, /class="chat-reply-prompt-label is-voice">SAID<\/span>/);
    assert.match(renderedVoiceThinking.html, /class="chat-reply-prompt-text">Wie wird das Wetter morgen\?<\/span>/);
    assert.match(renderedVoiceThinking.html, /class="log-text-body is-assistant-thinking"/);
    assert.match(renderedVoiceThinking.html, /ai-thinking-dot/);
  });

  it("auto-activates /ai mode when typing '/ai ' or picking '/ai <message>' from slash menu", () => {
    const app = new P2PDirectApp();
    const input = { value: "/ai ", placeholder: "Write a message…", focused: false, focus() { this.focused = true; }, setSelectionRange() {} };
    app.el = {
      "btn-composer-ai": { classList: createMockClassList(), title: "", setAttribute() {} },
      "composer-agent-pill": { classList: createMockClassList(["hidden"]) },
      "chat-composer-form": { classList: createMockClassList() },
      "chat-text-input": input,
      "chat-slash-menu": { classList: createMockClassList(["hidden"]), innerHTML: "" },
      "chat-thinking-bar": { classList: createMockClassList(["hidden"]), innerHTML: "" },
    };
    app.status = { peerId: "self", authorName: "leo", peers: [{ peerId: "bot-ai", authorName: "AI", isBot: true }] };
    app.logMessages = [
      { id: "m-ai", type: "bot", author: "bot-ai", payload: { assistantMeta: { commands: ["/ai", "/listen"] } } },
    ];
    app.syncAssistantComposerUi();

    assert.equal(app.tryAutoActivateAgentModeFromInput(), true);
    assert.equal(app.composerAgentMode, true);
    assert.equal(input.value, "");

    // Also works when pasting "/ai explain this"
    app.setComposerAgentMode(false);
    input.value = "/ai explain this";
    assert.equal(app.tryAutoActivateAgentModeFromInput(), true);
    assert.equal(app.composerAgentMode, true);
    assert.equal(input.value, "explain this");

    // Selecting "/ai <message>" from slash menu enters agent mode
    app.setComposerAgentMode(false);
    input.value = "/ai";
    app.applySlashCommand({ command: "/ai ", submit: false, enterAgentMode: true });
    assert.equal(app.composerAgentMode, true);
    assert.equal(input.value, "");
  });

  it("identifies AI-related messages, filters via AI/Pinned header badges, and pins messages in sticky bar", () => {
    const app = new P2PDirectApp();
    app.activeRoom = { topic: "room-test-pins" };
    const aiBtnAttrs = {};
    const pinBtnAttrs = {};
    const pinnedListEl = {
      innerHTML: "",
      classList: createMockClassList(),
      querySelectorAll: () => [],
    };
    app.el = {
      "btn-chat-ai-filter": {
        innerHTML: "",
        title: "",
        classList: createMockClassList(["hidden"]),
        setAttribute(k, v) { aiBtnAttrs[k] = v; },
      },
      "btn-chat-pinned-filter": {
        innerHTML: "",
        title: "",
        classList: createMockClassList(["hidden"]),
        setAttribute(k, v) { pinBtnAttrs[k] = v; },
      },
      "chat-pinned-bar": { classList: createMockClassList(["hidden"]) },
      "chat-pinned-count": { textContent: "0" },
      "btn-chat-pinned-toggle": { textContent: "Hide", setAttribute() {} },
      "chat-pinned-list": pinnedListEl,
    };
    app.status = {
      peerId: "peer-leo",
      authorName: "leo",
      peers: [{ peerId: "bot-ai", authorName: "AI", isBot: true }],
    };
    const mCard = { id: "m-card", type: "bot", author: "bot-ai", authorName: "AI", ts: 1000, payload: { title: "AI", assistantMeta: {} } };
    const mNormal = { id: "m-chat", type: "chat", author: "peer-leo", authorName: "leo", ts: 2000, payload: { text: "hello everyone" } };
    const mPrompt = { id: "m-q", type: "chat", author: "peer-leo", authorName: "leo", ts: 3000, payload: { text: "/ai what is 2+2?" } };
    const mReply = {
      id: "m-a",
      type: "chat",
      author: "bot-ai",
      authorName: "AI",
      ts: 4000,
      payload: { text: "4.", assistant: true, replyTo: { toName: "leo", prompt: "what is 2+2?" } },
    };
    app.logMessages = [mCard, mNormal, mPrompt, mReply];
    app._detectedAssistant = detectRoomAssistant(app.logMessages, app.status.peers);

    assert.equal(isHiddenChatMessage(mCard), true);
    assert.equal(isHiddenChatMessage(mNormal), false);
    assert.equal(isHiddenChatMessage(mReply), false);
    assert.equal(isAiRelatedMessage(mCard, "bot-ai"), false);
    assert.equal(isAiRelatedMessage(mNormal, "bot-ai"), false);
    assert.equal(isAiRelatedMessage(mPrompt, "bot-ai"), true);
    assert.equal(isAiRelatedMessage(mReply, "bot-ai"), true);

    // Filter pills update cleanly (hidden AI control card does NOT inflate AI message count)
    app.renderChatFilterPills();
    assert.equal(app.el["btn-chat-ai-filter"].classList.contains("hidden"), false);
    assert.match(app.el["btn-chat-ai-filter"].innerHTML, /AI · 2/);
    assert.equal(app.el["btn-chat-pinned-filter"].classList.contains("hidden"), true);

    app.renderLog = () => {};
    app.showToast = () => {};
    app.setChatFilter("ai");
    assert.equal(app.chatFilter, "ai");
    assert.equal(aiBtnAttrs["aria-pressed"], "true");
    assert.equal(app.el["btn-chat-ai-filter"].classList.contains("is-active"), true);

    // Pin an AI reply -> sticky bar opens with prompt + body preview and Pinned filter pill appears
    app.togglePinMessage("m-a");
    assert.equal(app.pinnedMessageIds.has("m-a"), true);
    assert.equal(app.el["chat-pinned-bar"].classList.contains("hidden"), false);
    assert.equal(app.el["chat-pinned-count"].textContent, "1");
    assert.match(pinnedListEl.innerHTML, /chat-pinned-prompt/);
    assert.match(pinnedListEl.innerHTML, /what is 2\+2\?/);
    assert.match(pinnedListEl.innerHTML, /chat-pinned-body">4\.<\/span>/);
    assert.equal(app.el["btn-chat-pinned-filter"].classList.contains("hidden"), false);
    assert.match(app.el["btn-chat-pinned-filter"].innerHTML, /PINNED · 1/);

    // Unpinning hides pinned bar & resets pinned filter
    app.setChatFilter("pinned");
    assert.equal(app.chatFilter, "pinned");
    assert.equal(pinBtnAttrs["aria-pressed"], "true");
    app.togglePinMessage("m-a");
    assert.equal(app.pinnedMessageIds.has("m-a"), false);
    assert.equal(app.el["chat-pinned-bar"].classList.contains("hidden"), true);
    assert.equal(app.chatFilter, "all");
  });

  it("hides persistent AI state cards from chat feed while preserving voiceControls, room timers, and /ai composer detection", () => {
    const legacyAiStateMsg = {
      id: "m-ai-state",
      type: "bot",
      author: "bot-ai",
      authorName: "Home Assistant",
      ts: 1000,
      payload: {
        subtitle: "HOME ASSISTANT VOICE",
        title: "Home Assistant",
        assistantMeta: { pipelineName: "Assist LLM", wakeWordLabel: "Hey Jarvis", commands: ["/ai", "/listen"] },
        voiceControls: {
          status: "Hey Jarvis",
          statusIcon: "bolt",
          statusTone: "cobalt",
          activity: "idle",
          buttons: [{ id: "ha:listen", label: "Listen Now", icon: "mic", style: "primary" }],
        },
        timers: [
          {
            id: "t-1",
            label: "Pasta",
            totalSec: 300,
            remainingSec: 250,
            endsAtMs: Date.now() + 250_000,
            paused: false,
            color: "cobalt",
          },
        ],
      },
    };
    const otherBotMsg = {
      id: "m-wf",
      type: "bot",
      author: "bot-wf",
      authorName: "Warframe",
      ts: 2000,
      payload: { title: "Warframe Worldstate", subtitle: "LIVE" },
    };

    assert.equal(isHiddenChatMessage(legacyAiStateMsg), true);
    assert.equal(isHiddenChatMessage(otherBotMsg), false);

    // Voice controls, room timers, and /ai assistant detection STILL read from the background state message
    const peers = [{ peerId: "bot-ai", authorName: "Home Assistant", isBot: true, inVoice: true }];
    const detected = detectRoomAssistant([legacyAiStateMsg], peers);
    assert.ok(detected);
    assert.equal(detected.peerId, "bot-ai");
    assert.equal(detected.wakeWordLabel, "Hey Jarvis");
    const vc = extractPeerVoiceControls([legacyAiStateMsg], "bot-ai");
    assert.ok(vc);
    assert.equal(vc.buttons[0].id, "ha:listen");
    const timers = extractActiveRoomTimers([legacyAiStateMsg]);
    assert.equal(timers.length, 1);
    assert.equal(timers[0].label, "Pasta");

    // renderLog() with ONLY the hidden AI state card renders an empty chat (not a card and not a filter error)
    const app = new P2PDirectApp();
    const feedEl = { innerHTML: "stale", children: [], scrollHeight: 0, scrollTop: 0, clientHeight: 0 };
    app.el = {
      "log-feed": feedEl,
      "log-search-input": { value: "" },
      "log-type-filter": { value: "" },
      "btn-chat-ai-filter": { innerHTML: "", title: "", classList: createMockClassList(["hidden"]), setAttribute() {} },
      "btn-chat-pinned-filter": { innerHTML: "", title: "", classList: createMockClassList(["hidden"]), setAttribute() {} },
      "chat-pinned-bar": { classList: createMockClassList(["hidden"]) },
      "chat-pinned-count": { textContent: "0" },
      "btn-chat-pinned-toggle": { textContent: "Hide", setAttribute() {} },
      "chat-pinned-list": { innerHTML: "", classList: createMockClassList(), querySelectorAll: () => [] },
    };
    app.syncWarframeUiStatus = () => {};
    app.syncBuiltinBotsUiStatus = () => {};
    app.status = { peerId: "self", authorName: "leo", peers };
    app.logMessages = [legacyAiStateMsg];
    app._detectedAssistant = detected;

    app.renderLog();
    assert.equal(feedEl.innerHTML, "");
    assert.equal(app.el["btn-chat-ai-filter"].classList.contains("hidden"), false);
    assert.doesNotMatch(app.el["btn-chat-ai-filter"].innerHTML, /· 1/);

    // Switching to AI filter when there are no AI chat messages yet shows a clean prompt
    app.chatFilter = "ai";
    app.renderLog();
    assert.match(feedEl.innerHTML, /No AI messages yet\. Type \/ai to ask\./);
  });

  it("keeps deafen and mic mute independent (talk while deafened), preserves remote peers' Muted visibility while deafened, and keeps .tile-mute-btn fixed-width", () => {
    const app = new P2PDirectApp();
    app.voice.inVoice = true;
    app.voice.muted = false;
    app.voice.deafened = false;
    app.voice.listenOnly = false;
    app.sendVoicePresenceToAllPeers = () => {};
    app.syncVoiceAudioRouting = () => {};
    app.renderHeader = () => {};
    app.renderVoicePanel = P2PDirectApp.prototype.renderVoicePanel;
    app.updateVoiceMeters = () => {};
    app.playUiSound = () => {};
    app.showToast = () => {};
    app.wasm = null;

    const listEl = {
      innerHTML: "",
      classList: createMockClassList(),
      querySelectorAll: () => [],
      querySelector: () => null,
    };
    app.el = {
      "voice-participant-list": listEl,
      "voice-status-badge": { textContent: "", className: "badge" },
      "voice-join-card": { classList: createMockClassList() },
      "voice-join-hint": { classList: createMockClassList(), textContent: "" },
      "voice-packet-stats": { textContent: "" },
      "voice-panel": { classList: createMockClassList() },
    };
    app.status = {
      peerId: "self-id",
      authorName: "leo",
      peers: [
        { peerId: "peer-muted", authorName: "Alice", inVoice: true, voiceMuted: true, isBot: false },
        { peerId: "peer-live", authorName: "Bob", inVoice: true, voiceMuted: false, isBot: false },
        { peerId: "peer-localmute", authorName: "Carol", inVoice: true, voiceMuted: false, isBot: false },
      ],
    };
    app.voice.peerMixers.set("peer-localmute", { muted: true, volume: 1.0, rms: 0, lastAudioAt: 0 });

    // Deafening leaves mic LIVE so user can keep talking while deafened
    app.toggleVoiceDeafen();
    assert.equal(app.voice.deafened, true);
    assert.equal(app.voice.muted, false);

    // Render voice panel while deafened -> own tile stays vibrant (mic live) with "Deafened",
    // remote muted peer MUST still clearly show Muted + mic-off icon,
    // and live peer MUST stay Live without being dimmed or overwritten with "Deafened"
    app.renderVoicePanel(true);
    const html = listEl.innerHTML;
    assert.match(html, /data-voice-row="self"[^>]*>[\s\S]*?<span data-voice-state="self">Deafened<\/span>/);
    assert.doesNotMatch(html, /class="voice-card is-self[^"]*is-color-muted[^"]*" data-voice-row="self"/);
    assert.match(html, /class="voice-card[^"]*is-color-muted is-remote-muted" data-voice-row="peer-muted"/);
    assert.match(html, /data-voice-row="peer-muted"[\s\S]*?tile-muted-mic-svg[\s\S]*?<span data-voice-state="peer-muted">Muted<\/span>/);
    assert.match(html, /data-voice-row="peer-localmute"[\s\S]*?<span data-voice-state="peer-localmute">Local Mute<\/span>/);
    assert.match(html, /class="voice-card tile-[^"]*" data-voice-row="peer-live"/);
    assert.doesNotMatch(html, /class="voice-card[^"]*is-color-muted[^"]*" data-voice-row="peer-live"/);
    assert.match(html, /data-voice-row="peer-live"[\s\S]*?<span data-voice-state="peer-live">Live<\/span>/);

    // Muting & unmuting mic while deafened stays independent of deafen state
    app.toggleVoiceMute();
    assert.equal(app.voice.muted, true);
    assert.equal(app.voice.deafened, true);
    app.renderVoicePanel(true);
    assert.match(listEl.innerHTML, /class="voice-card is-self[^"]*is-color-muted[^"]*" data-voice-row="self"/);
    assert.match(listEl.innerHTML, /<span data-voice-state="self">Muted · Deaf<\/span>/);

    app.toggleVoiceMute();
    assert.equal(app.voice.muted, false);
    assert.equal(app.voice.deafened, true);

    app.toggleVoiceDeafen();
    assert.equal(app.voice.deafened, false);
    assert.equal(app.voice.muted, false);

    // CSS invariant: .tile-mute-btn has fixed width & flex: 0 0 so Mute <-> Unmute never shifts slider
    const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
    const muteBtnRule = css.match(/\.tile-mute-btn\s*\{[^}]+\}/);
    assert.ok(muteBtnRule, "expected .tile-mute-btn rule in styles.css");
    assert.match(muteBtnRule[0], /width:\s*\d+px\s*;/);
    assert.match(muteBtnRule[0], /flex:\s*0\s+0\s+\d+px\s*;/);
  });
});
