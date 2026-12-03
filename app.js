import { SafeRustWasmMesh } from "./wasm_client.js";
import {
  MultiRelayRendezvous,
  RELAY_DATA_CHUNK_SIZE,
  computePeerTag,
  decodeRelayDataChunk,
  decodeRelayVoiceBundle,
  encodeRelayDataChunks,
  encodeRelayVoiceBundle,
  encodeSingleRelayDataChunk,
  hasUserOwnedRelay,
  isThirdPartyRelayUrl,
  isUserOwnedRelayUrl,
  isValidRelayUrl,
  resolveRelayUrls,
} from "./mqtt_relay.js";
import {
  HOST_SIGNALING_SETTLE_MS,
  PEER_HOP_DATA_CHUNK_SIZE,
  canReplaceTransport,
  computeDirectUpgradeDelayMs,
  decodePeerHopVoicePacket,
  decrementPeerHopVoiceTtl,
  electRoomSignalingHost,
  encodeHopCtrl,
  encodeHopData,
  encodePeerHopVoicePacket,
  isPeerHopVoicePacket,
  isTransportUpgrade,
  normalizeTransportKind,
  selectPeerHopMediators,
  shouldDisconnectSignalingBroker,
  tryParseHopFrame,
} from "./peer_hop.js";
import {
  DEFAULT_AUDIO_SETTINGS,
  LAST_ROOM_KEY,
  SAVED_ROOMS_KEY,
  clearLastJoinedRoom,
  createEphemeralProfile,
  extractLiveSplitTokens,
  isValidStunUrl,
  loadLastJoinedRoom,
  loadNetworkSettings,
  loadSavedRooms,
  loadSessionAudioSettings,
  loadWarframeBotSettings,
  loadBuiltinBotsSettings,
  mergeListEditorItems,
  purgeLegacyClientStorage,
  randomBase64Url,
  removeListEditorItem,
  removeSavedRoom,
  renameSavedRoom,
  saveLastJoinedRoom,
  saveNetworkSettings,
  saveSessionAudioSettings,
  saveSessionAuthorName,
  saveWarframeBotSettings,
  saveBuiltinBotsSettings,
  sanitizeNetworkSettings,
  splitAllListTokens,
  upsertSavedRoom,
} from "./storage.js";
import {
  fetchWarframeWorldstateCard,
  findPersistentWarframeMessage,
  isPersistentWarframeMessage,
  parseWarframeAction,
  summarizeWarframePill,
} from "./warframe_bot.js";
import {
  STS2_BOT_ID,
  applySts2CoopAction,
  buildSts2CoopCard,
  extractSts2BracketQuery,
  fetchSts2Card,
  findPersistentSts2Message,
  parseSts2Action,
  pickRandomSpotlightPath,
  searchSts2Suggestions,
  summarizeSts2Pill,
} from "./sts2_bot.js";
import {
  GITHUB_BOT_ID,
  WEATHER_BOT_ID,
  WIKI_BOT_ID,
  extractWikiBracketQuery,
  fetchGithubCard,
  fetchWeatherCard,
  fetchWikiCard,
  findPersistentBotMessage,
  parseGithubAction,
  parseWeatherAction,
  parseWikiAction,
  searchWikiSuggestions,
  summarizeGithubPill,
  summarizeWeatherPill,
  summarizeWikiPill,
} from "./web_bots.js";
import {
  CHECKLIST_BOT_ID,
  POLL_BOT_ID,
  POMODORO_BOT_ID,
  PURE_P2P_BOT_IDS,
  RANDOMIZER_BOT_ID,
  SCOREBOARD_BOT_ID,
  applyChecklistAction,
  applyPollAction,
  applyPomodoroAction,
  applyRandomizerAction,
  applyScoreboardAction,
  buildChecklistCard,
  buildPollCard,
  buildPomodoroCard,
  buildRandomizerCard,
  buildScoreboardCard,
  computePomodoroRemainingMs,
  createChecklistStateFromSettings,
  createPollStateFromSettings,
  createPomodoroStateFromSettings,
  createRandomizerStateFromSettings,
  createScoreboardStateFromSettings,
  extractChecklistAppendText,
  formatCountdownMmSs,
  parseChecklistAction,
  parsePollAction,
  parsePomodoroAction,
  parseRandomizerAction,
  parseScoreboardAction,
  summarizeChecklistPill,
  summarizePollPill,
  summarizePomodoroPill,
  summarizeRandomizerPill,
  summarizeScoreboardPill,
  updateChecklistFromInlineEdit,
  updatePollFromInlineEdit,
  updatePomodoroFromInlineEdit,
  updateRandomizerFromInlineEdit,
  updateScoreboardFromInlineEdit,
} from "./room_bots.js";
import {
  MediaSyncController,
  WatchTraceRecorder,
  getTwitchEntityKind,
  getWatchProviderFriendlyName,
  getWatchProviderLabel,
} from "./media_sync_controller.js";
import {
  WatchTogetherPlayer,
  formatClockTime,
  formatSpotifySessionGuidance,
  frameIndexForGifTime,
  parseWatchMediaUrl,
  projectMediaPositionMs,
  sanitizeWatchExternalUrl,
} from "./watch_together.js";

import {
  hasIcon,
  renderIconSvg,
  resolveIconAndText,
  stripBotEmojis,
} from "./icons.js";
import {
  highlightCodeToHtml,
  normalizeCodeBlockInfo,
} from "./code_highlight.js";
import { createUiSoundPlayer } from "./ui_sounds.js";

export { MediaSyncController, WatchTraceRecorder, highlightCodeToHtml, normalizeCodeBlockInfo };

const TEXT_ENCODER = new TextEncoder();
const TEXT_DECODER = new TextDecoder();

// Keep APP_VERSION strictly in sync with sw.js CACHE_NAME (`p2p-direct-shell-<APP_VERSION>`)
export const APP_VERSION = "v49";
export const APP_CACHE_PREFIX = "p2p-direct-shell-";
export const APP_CACHE_NAME = `${APP_CACHE_PREFIX}${APP_VERSION}`;

export function parseAppVersionNumber(version) {
  if (typeof version !== "string") return null;
  const m = version.trim().match(/^v(\d+)(?:\.(\d+))?(?:\.(\d+))?$/i);
  if (!m) return null;
  const major = Number(m[1]);
  const minor = m[2] ? Number(m[2]) : 0;
  const patch = m[3] ? Number(m[3]) : 0;
  return major * 1_000_000 + minor * 1_000 + patch;
}

export function extractShellCacheVersions(cacheKeys, prefix = APP_CACHE_PREFIX) {
  if (!Array.isArray(cacheKeys)) return [];
  const versions = [];
  const seen = new Set();
  for (const key of cacheKeys) {
    if (typeof key !== "string" || !key.startsWith(prefix)) continue;
    const ver = key.slice(prefix.length).trim();
    if (!ver || !/^v\d+(?:\.\d+)*$/i.test(ver) || seen.has(ver)) continue;
    seen.add(ver);
    versions.push(ver);
  }
  versions.sort((a, b) => (parseAppVersionNumber(b) ?? -1) - (parseAppVersionNumber(a) ?? -1));
  return versions;
}

export function resolveSwVersionState({
  appVersion = APP_VERSION,
  supported = false,
  hasController = false,
  controllerVersion = null,
  waitingVersion = null,
  hasWaiting = false,
  hasInstalling = false,
  cacheVersions = [],
} = {}) {
  const normalizedCaches = Array.isArray(cacheVersions)
    ? cacheVersions
        .filter((v) => typeof v === "string" && /^v\d+(?:\.\d+)*$/i.test(v.trim()))
        .map((v) => v.trim())
        .sort((a, b) => (parseAppVersionNumber(b) ?? -1) - (parseAppVersionNumber(a) ?? -1))
    : [];
  const appNum = parseAppVersionNumber(appVersion);

  if (!supported) {
    return {
      state: "unavailable",
      badge: "SW off",
      detail: `App ${appVersion} · Direct load (no Service Worker)`,
      swVersion: null,
      needsReload: false,
      severity: "muted",
      supported: false,
    };
  }

  if (hasWaiting) {
    const nextVer = typeof waitingVersion === "string" && waitingVersion.trim() ? waitingVersion.trim() : null;
    return {
      state: "update-ready",
      badge: nextVer ? `Update ${nextVer}` : "Update ready",
      detail: nextVer
        ? `Loaded ${appVersion} · ${nextVer} ready in Service Worker — reload to update`
        : `Loaded ${appVersion} · New Service Worker ready — reload to update`,
      swVersion: nextVer,
      needsReload: true,
      severity: "warn",
      supported: true,
    };
  }

  if (hasInstalling) {
    return {
      state: "installing",
      badge: "SW updating…",
      detail: `App ${appVersion} · Installing Service Worker shell cache…`,
      swVersion: null,
      needsReload: false,
      severity: "muted",
      supported: true,
    };
  }

  const ctrlVer =
    typeof controllerVersion === "string" && controllerVersion.trim() ? controllerVersion.trim() : null;
  if (ctrlVer) {
    if (ctrlVer === appVersion) {
      return {
        state: "synced",
        badge: `SW ${ctrlVer}`,
        detail: `App ${appVersion} · Cache ${APP_CACHE_PREFIX}${ctrlVer} active (up to date)`,
        swVersion: ctrlVer,
        needsReload: false,
        severity: "ok",
        supported: true,
      };
    }
    const ctrlNum = parseAppVersionNumber(ctrlVer);
    if (ctrlNum !== null && appNum !== null && ctrlNum > appNum) {
      return {
        state: "update-ready",
        badge: `Update ${ctrlVer}`,
        detail: `Loaded ${appVersion} · Active Service Worker is ${ctrlVer} — reload to update`,
        swVersion: ctrlVer,
        needsReload: true,
        severity: "warn",
        supported: true,
      };
    }
    return {
      state: "mismatch",
      badge: `SW ${ctrlVer}`,
      detail: `Loaded ${appVersion} · Controlling Service Worker is ${ctrlVer} — reload to sync`,
      swVersion: ctrlVer,
      needsReload: true,
      severity: "warn",
      supported: true,
    };
  }

  const highestCache = normalizedCaches[0] || null;
  const highestNum = parseAppVersionNumber(highestCache);
  if (highestCache && highestNum !== null && appNum !== null && highestNum > appNum) {
    return {
      state: "update-ready",
      badge: `Update ${highestCache}`,
      detail: `Loaded ${appVersion} · Cache ${APP_CACHE_PREFIX}${highestCache} ready — reload to update`,
      swVersion: highestCache,
      needsReload: true,
      severity: "warn",
      supported: true,
    };
  }

  if (hasController) {
    if (normalizedCaches.includes(appVersion)) {
      return {
        state: "synced",
        badge: `SW ${appVersion}`,
        detail: `App ${appVersion} · Cache ${APP_CACHE_PREFIX}${appVersion} active (up to date)`,
        swVersion: appVersion,
        needsReload: false,
        severity: "ok",
        supported: true,
      };
    }
    if (highestCache) {
      return {
        state: "mismatch",
        badge: `SW ${highestCache}`,
        detail: `Loaded ${appVersion} · Older Service Worker cache ${highestCache} active — reload to sync`,
        swVersion: highestCache,
        needsReload: true,
        severity: "warn",
        supported: true,
      };
    }
    return {
      state: "active",
      badge: "SW active",
      detail: `App ${appVersion} · Service Worker controlling page`,
      swVersion: null,
      needsReload: false,
      severity: "muted",
      supported: true,
    };
  }

  if (normalizedCaches.includes(appVersion)) {
    return {
      state: "synced",
      badge: `SW ${appVersion}`,
      detail: `App ${appVersion} · Cache ${APP_CACHE_PREFIX}${appVersion} ready`,
      swVersion: appVersion,
      needsReload: false,
      severity: "ok",
      supported: true,
    };
  }

  return {
    state: "registering",
    badge: "SW ready",
    detail: `App ${appVersion} · Service Worker registered`,
    swVersion: null,
    needsReload: false,
    severity: "muted",
    supported: true,
  };
}

export function formatAppRuntimeSummary({
  wasmReady = false,
  opusSupported = false,
  isStandalone = false,
} = {}) {
  const parts = [];
  parts.push(wasmReady ? "WASM" : "Init");
  if (wasmReady) {
    parts.push(opusSupported ? "Opus 48k" : "ADPCM");
  }
  if (isStandalone) {
    parts.push("PWA");
  }
  return parts.join(" · ");
}

function queryServiceWorkerVersion(worker, timeoutMs = 600) {
  if (!worker || typeof worker.postMessage !== "function" || typeof MessageChannel === "undefined") {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    let settled = false;
    const channel = new MessageChannel();
    const finish = (val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        channel.port1.onmessage = null;
        channel.port1.close();
      } catch {
        // ignore
      }
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    channel.port1.onmessage = (ev) => {
      const data = ev?.data;
      if (data && typeof data === "object" && typeof data.version === "string" && data.version) {
        finish({
          version: data.version,
          cacheName: typeof data.cacheName === "string" ? data.cacheName : "",
        });
      } else {
        finish(null);
      }
    };
    try {
      worker.postMessage({ type: "p2p-get-version" }, [channel.port2]);
    } catch {
      finish(null);
    }
  });
}

const BASE_STUN_SERVERS = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: "stun:stun.l.google.com:19302" },
  { urls: "stun:stun1.l.google.com:19302" },
  { urls: "stun:stun2.l.google.com:19302" },
];

const ICE_CONFIG = {
  iceServers: BASE_STUN_SERVERS.slice(),
  iceCandidatePoolSize: 2,
};

export function buildIceConfig(networkSettings = null) {
  if (typeof window !== "undefined" && Array.isArray(window.__P2P_ICE_SERVERS__)) {
    return {
      iceServers: window.__P2P_ICE_SERVERS__,
      iceCandidatePoolSize: 2,
    };
  }
  const net = networkSettings && typeof networkSettings === "object" ? networkSettings : null;
  if (net && Array.isArray(net.stunServers) && net.stunServers.length > 0) {
    return {
      iceServers: net.stunServers.map((urls) => ({ urls })),
      iceCandidatePoolSize: 2,
    };
  }
  if (net && net.disableThirdPartyStun) {
    return {
      iceServers: [],
      iceCandidatePoolSize: 2,
    };
  }
  return {
    iceServers: BASE_STUN_SERVERS.slice(),
    iceCandidatePoolSize: 2,
  };
}

function classifyIceCandidateType(candStr) {
  if (!candStr || typeof candStr !== "string") return "other";
  const m = candStr.match(/\btyp\s+(host|srflx|prflx|relay)\b/i);
  const typ = m ? m[1].toLowerCase() : "other";
  if (typ === "host") {
    const parts = candStr.trim().split(/\s+/);
    const addr = parts[4] || "";
    if (addr.endsWith(".local")) return "host(mdns)";
    if (addr.includes(":")) return "host(ipv6)";
    if (/^\d+\.\d+\.\d+\.\d+$/.test(addr)) return "host(ipv4)";
  }
  return typ;
}

const BROADCAST_CHANNEL_NAME = "p2p-direct-signal-v1";
const KEEPALIVE_INTERVAL_MS = 4000;
const DISCONNECT_GRACE_MS = 6000;

// Direct-first WebRTC timeouts & zero-TURN E2EE WSS Relay fallback tuning
const DIRECT_FALLBACK_TIMEOUT_MS = 5500;
const ANSWER_FALLBACK_TIMEOUT_MS = 6500;
const DIRECT_HARD_TIMEOUT_MS = 14000;
const RELAY_INACTIVITY_TIMEOUT_MS = 22000;
const DIRECT_UPGRADE_INTERVAL_MS = 45000;
const DIRECT_UPGRADE_MAX_ATTEMPTS = 2;
const VOICE_RELAY_BATCH_MS = 80;
const VOICE_RELAY_MAX_FRAMES = 4;

const VOICE_SAMPLE_RATE = 16000;
const VOICE_FRAME_SAMPLES = 320; // 20ms @ 16kHz legacy ADPCM V1 (bots & fallback browsers)
const VOICE_HD_SAMPLE_RATE = 48000;
const VOICE_HD_FRAME_SAMPLES = 960; // 20ms @ 48kHz fullband Opus V2
export const VOICE_V2_CODEC_OPUS48 = 1;
export const VOICE_V2_CODEC_PCM16 = 2;
export const VOICE_V2_HEADER_BYTES = 8; // [codecId:u8, sampleRateKhz:u8, rms:u16le, tsSamples:u32le]
const VOICE_OPUS_BITRATE_DIRECT = 96000; // 96 kbps VBR fullband 48kHz mono (~240B/frame)
const VOICE_OPUS_BITRATE_RAW = 128000;   // 128 kbps VBR studio/music preset on Direct P2P
const VOICE_OPUS_BITRATE_RELAY = 48000;  // 48 kbps VBR fullband 48kHz mono (~120B/frame; crisp voice, light relay load)

export function decodeVoiceV2Pcm16Payload(plain) {
  if (!plain) return null;
  const bytes =
    plain instanceof Uint8Array
      ? plain
      : ArrayBuffer.isView(plain)
        ? new Uint8Array(plain.buffer, plain.byteOffset, plain.byteLength)
        : plain instanceof ArrayBuffer
          ? new Uint8Array(plain)
          : null;
  if (!bytes || bytes.byteLength <= VOICE_V2_HEADER_BYTES) return null;
  if (bytes[0] !== VOICE_V2_CODEC_PCM16) return null;

  const sampleCount = Math.floor((bytes.byteLength - VOICE_V2_HEADER_BYTES) / 2);
  if (sampleCount <= 0) return null;

  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sampleRateKhz = Math.max(8, Math.min(48, bytes[1] || 24));
  const sampleRate = sampleRateKhz * 1000;
  const rms = dv.getUint16(2, true);
  const tsSamples = dv.getUint32(4, true);

  const float32 = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    float32[i] = dv.getInt16(VOICE_V2_HEADER_BYTES + i * 2, true) / 32768;
  }

  const codec = sampleRate >= 48000 ? "pcm48" : sampleRate >= 24000 ? "pcm24" : "pcm16";
  return {
    codec,
    sampleRate,
    sampleRateKhz,
    rms,
    tsSamples,
    float32,
  };
}

export function formatVoiceCodecLabel(
  codec,
  { verbose = false, pill = false, isRelayed = false, opusBitrateKbps = null } = {}
) {
  const normalized = String(codec || "").toLowerCase();
  if (verbose) {
    if (normalized === "opus48") {
      const explicitKbps = Number(opusBitrateKbps);
      const kbps =
        Number.isFinite(explicitKbps) && explicitKbps > 0
          ? Math.round(explicitKbps)
          : isRelayed
            ? Math.round(VOICE_OPUS_BITRATE_RELAY / 1000)
            : Math.round(VOICE_OPUS_BITRATE_DIRECT / 1000);
      return `48 kHz Opus · ${kbps} kbps (V2)`;
    }
    if (normalized === "pcm48") return "48 kHz Lossless PCM (V2)";
    if (normalized === "pcm24") return "24 kHz Lossless PCM (V2)";
    if (normalized === "pcm16") return "16 kHz Lossless PCM (V2)";
    return "16 kHz IMA-ADPCM (V1)";
  }
  let shortLabel = "ADPCM 16K";
  if (normalized === "opus48") shortLabel = "OPUS 48K";
  else if (normalized === "pcm48") shortLabel = "PCM 48K";
  else if (normalized === "pcm24") shortLabel = "PCM 24K";
  else if (normalized === "pcm16") shortLabel = "PCM 16K";
  return pill ? shortLabel.toLowerCase() : shortLabel;
}

const AUDIO_PRESETS = Object.freeze({
  voice: {
    preset: "voice",
    micGain: 100,
    noiseGate: 2,
    highPassHz: 80,
    presenceDb: 2,
    compressor: true,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
  broadcast: {
    preset: "broadcast",
    micGain: 125,
    noiseGate: 3,
    highPassHz: 120,
    presenceDb: 4,
    compressor: true,
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: false,
  },
  raw: {
    preset: "raw",
    micGain: 100,
    noiseGate: 0,
    highPassHz: 0,
    presenceDb: 0,
    compressor: false,
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
  },
});

const VOICE_WORKLETS_CODE = `
class P2PVoiceCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = ${VOICE_HD_SAMPLE_RATE};
    this.frameSize = ${VOICE_HD_FRAME_SAMPLES};
    this.isDirect = Math.abs(sampleRate - this.targetRate) < 1;
    this.step = sampleRate / this.targetRate;
    this.ringCap = 8192;
    this.ringMask = 8191;
    this.ring = new Float32Array(this.ringCap);
    this.writeIdx = 0;
    this.readPos = 0;
    this.frame = new Float32Array(this.frameSize);
    this.frameIdx = 0;
    this.needPreLpf = sampleRate > this.targetRate + 100;
    this.lpfAlpha = this.needPreLpf
      ? Math.min(1, (2 * Math.PI * 20000) / (sampleRate + 2 * Math.PI * 20000))
      : 1;
    this.lpfState = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || !input[0] || input[0].length === 0) {
      return true;
    }
    const ch = input[0];
    const len = ch.length;

    if (this.isDirect) {
      let srcOff = 0;
      while (srcOff < len) {
        const space = this.frameSize - this.frameIdx;
        const take = len - srcOff < space ? len - srcOff : space;
        this.frame.set(srcOff === 0 && take === len ? ch : ch.subarray(srcOff, srcOff + take), this.frameIdx);
        this.frameIdx += take;
        srcOff += take;
        if (this.frameIdx >= this.frameSize) {
          const out = this.frame;
          this.frame = new Float32Array(this.frameSize);
          this.frameIdx = 0;
          this.port.postMessage(out, [out.buffer]);
        }
      }
      return true;
    }

    const ring = this.ring;
    const mask = this.ringMask;
    let w = this.writeIdx;
    if (this.needPreLpf) {
      const a = this.lpfAlpha;
      let y = this.lpfState;
      for (let i = 0; i < len; i++) {
        y += a * (ch[i] - y);
        ring[w & mask] = y;
        w++;
      }
      this.lpfState = y;
    } else {
      for (let i = 0; i < len; i++) {
        ring[w & mask] = ch[i];
        w++;
      }
    }
    this.writeIdx = w;

    if (this.writeIdx - this.readPos > this.ringCap - 256) {
      this.readPos = this.writeIdx - this.frameSize * 2;
    }

    while (this.readPos + 2 < this.writeIdx) {
      const idx = Math.floor(this.readPos);
      const t = this.readPos - idx;
      const y0 = ring[(idx - 1) & mask];
      const y1 = ring[idx & mask];
      const y2 = ring[(idx + 1) & mask];
      const y3 = ring[(idx + 2) & mask];
      const a0 = -0.5 * y0 + 1.5 * y1 - 1.5 * y2 + 0.5 * y3;
      const a1 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
      const a2 = -0.5 * y0 + 0.5 * y2;
      const sample = ((a0 * t + a1) * t + a2) * t + y1;
      this.frame[this.frameIdx++] = sample > 1 ? 1 : sample < -1 ? -1 : sample;
      this.readPos += this.step;
      if (this.frameIdx >= this.frameSize) {
        const out = new Float32Array(this.frame);
        this.port.postMessage(out, [out.buffer]);
        this.frameIdx = 0;
      }
    }

    if (this.readPos > 1048576) {
      const shift = Math.floor(this.readPos / this.ringCap) * this.ringCap;
      this.readPos -= shift;
      this.writeIdx -= shift;
    }
    return true;
  }
}

class P2PVoicePlaybackProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.cap = 65536;
    this.mask = 65535;
    this.ring = new Float32Array(this.cap);
    this.writeIdx = 0;
    this.readPos = 0;
    this.playing = false;
    this.targetMs = 20;
    this.startMs = 26;
    this.maxMs = 150;
    this.targetSamples = Math.round((this.targetMs * sampleRate) / 1000);
    this.startSamples = Math.round((this.startMs * sampleRate) / 1000);
    this.maxSamples = Math.round((this.maxMs * sampleRate) / 1000);
    this.jitterMs = 0;
    this.smoothTrough = -1;
    this.waitSamples = 0;
    this.lastBurstFrame = -1;
    this.curBurstMs = 0;
    this.prevBurstMs = 20;
    this.fadeInTotal = Math.max(64, Math.round(sampleRate * 0.004));
    this.fadeInPos = this.fadeInTotal;
    this.plcCount = 0;
    this.plcMax = Math.max(128, Math.round(sampleRate * 0.012));
    this.lastOut = 0;
    this.xfadeLen = 64;
    this.xfadeBuf = new Float32Array(this.xfadeLen);
    this.xfadePos = this.xfadeLen;
    this.rsRate = 0;
    this.rsPrev0 = 0;
    this.rsPrev1 = 0;
    this.rsPrev2 = 0;
    this.rsPhase = 0;
    this.curRate = 1.0;
    this.underruns = 0;
    this.overruns = 0;
    this.statsBlocks = 0;

    this.port.onmessage = (ev) => {
      const msg = ev.data;
      if (!msg) return;
      if (msg.type === "config") {
        if (typeof msg.targetMs === "number" && msg.targetMs > 0) {
          this.targetMs = msg.targetMs;
          this.targetSamples = Math.round((this.targetMs * sampleRate) / 1000);
        }
        if (typeof msg.startMs === "number" && msg.startMs > 0) {
          this.startMs = msg.startMs;
          this.startSamples = Math.round((this.startMs * sampleRate) / 1000);
        } else if (typeof msg.targetMs === "number" && msg.targetMs > 0) {
          this.startMs = Math.max(this.targetMs, this.startMs);
          this.startSamples = Math.round((this.startMs * sampleRate) / 1000);
        }
        if (typeof msg.maxMs === "number" && msg.maxMs > 0) {
          this.maxMs = msg.maxMs;
          this.maxSamples = Math.round((this.maxMs * sampleRate) / 1000);
        }
        this.smoothTrough = -1;
        return;
      }
      if (msg.type === "reset") {
        this.writeIdx = 0;
        this.readPos = 0;
        this.playing = false;
        this.jitterMs = 0;
        this.smoothTrough = -1;
        this.waitSamples = 0;
        this.lastBurstFrame = -1;
        this.curBurstMs = 0;
        this.prevBurstMs = 20;
        this.plcCount = 0;
        this.lastOut = 0;
        this.xfadePos = this.xfadeLen;
        this.rsRate = 0;
        this.rsPhase = 0;
        this.curRate = 1.0;
        this.underruns = 0;
        this.overruns = 0;
        this.statsBlocks = 0;
        return;
      }
      if (msg.type === "pcm" && msg.samples && msg.samples.length > 0) {
        this.pushPcm(msg.samples, msg.rate || sampleRate);
      }
    };
  }

  effectiveTargetTrough() {
    const dynamicMs = this.targetMs + Math.min(this.jitterMs * 1.1, this.maxMs * 0.35);
    const dynSamples = Math.round((dynamicMs * sampleRate) / 1000);
    return Math.min(Math.round(this.maxSamples * 0.55), Math.max(this.targetSamples, dynSamples));
  }

  effectiveStartSamples() {
    const effTrough = this.effectiveTargetTrough();
    return Math.min(Math.round(this.maxSamples * 0.65), Math.max(this.startSamples, effTrough));
  }

  maybePostStats(avail, effTrough) {
    this.statsBlocks++;
    if (this.statsBlocks < 100) return;
    this.statsBlocks = 0;
    const clampedAvail = avail > 0 ? avail : 0;
    const availMs = (clampedAvail * 1000) / sampleRate;
    const effTargetMs = (effTrough * 1000) / sampleRate;
    const troughMs = this.smoothTrough >= 0 ? (this.smoothTrough * 1000) / sampleRate : availMs;
    const driftPpm = Math.round((this.curRate - 1.0) * 1000000);
    this.port.postMessage({
      type: "stats",
      cacheMs: Math.round(availMs * 10) / 10,
      targetMs: Math.round(effTargetMs),
      baseTargetMs: this.targetMs,
      maxMs: this.maxMs,
      troughMs: Math.round(troughMs * 10) / 10,
      jitterMs: Math.round(this.jitterMs * 10) / 10,
      driftPpm,
      underruns: this.underruns,
      overruns: this.overruns,
      playing: this.playing,
      burstMs: Math.round(this.curBurstMs || this.prevBurstMs || 20),
      sampleRate,
    });
  }

  pushPcm(samples, inRate) {
    const n = samples.length;
    const frameMs = (n * 1000) / inRate;
    const preAvail = Math.max(0, this.writeIdx - this.readPos);

    if (this.lastBurstFrame < 0) {
      this.lastBurstFrame = currentFrame;
      this.curBurstMs = frameMs;
      this.prevBurstMs = frameMs;
    } else {
      const elapsedMs = ((currentFrame - this.lastBurstFrame) * 1000) / sampleRate;
      if (elapsedMs <= 8) {
        // Subsequent frame belonging to the same decoded relay VB bundle
        this.curBurstMs += frameMs;
      } else if (elapsedMs > 500) {
        this.jitterMs = 0;
        this.smoothTrough = -1;
        this.prevBurstMs = frameMs;
        this.curBurstMs = frameMs;
        this.lastBurstFrame = currentFrame;
      } else {
        // Start of a new incoming burst: sample the sawtooth trough BEFORE refilling
        if (this.playing) {
          this.smoothTrough =
            this.smoothTrough < 0 ? preAvail : this.smoothTrough * 0.8 + preAvail * 0.2;
        }
        const expectedMs = this.curBurstMs > 0 ? this.curBurstMs : this.prevBurstMs;
        const diff = Math.abs(elapsedMs - expectedMs);
        this.jitterMs = this.jitterMs * 0.88 + Math.min(diff, 120) * 0.12;
        this.prevBurstMs = expectedMs;
        this.curBurstMs = frameMs;
        this.lastBurstFrame = currentFrame;
      }
    }

    const ring = this.ring;
    const mask = this.mask;
    let w = this.writeIdx;

    if (Math.abs(inRate - sampleRate) < 1) {
      for (let i = 0; i < n; i++) {
        ring[w & mask] = samples[i];
        w++;
      }
    } else {
      if (this.rsRate !== inRate) {
        this.rsRate = inRate;
        this.rsPrev0 = samples[0];
        this.rsPrev1 = samples[0];
        this.rsPrev2 = samples[0];
        this.rsPhase = 0;
      }
      const step = inRate / sampleRate;
      const p0 = this.rsPrev0;
      const p1 = this.rsPrev1;
      const p2 = this.rsPrev2;
      const lastS = samples[n - 1];
      let pos = this.rsPhase - 2;
      const limit = Math.max(0, n - 2);
      while (pos < limit) {
        const idx = Math.floor(pos);
        const t = pos - idx;
        const i0 = idx - 1;
        const i1 = idx;
        const i2 = idx + 1;
        const i3 = idx + 2;
        const y0 = i0 >= 0 ? (i0 < n ? samples[i0] : lastS) : i0 === -1 ? p2 : i0 === -2 ? p1 : p0;
        const y1 = i1 >= 0 ? (i1 < n ? samples[i1] : lastS) : i1 === -1 ? p2 : i1 === -2 ? p1 : p0;
        const y2 = i2 >= 0 ? (i2 < n ? samples[i2] : lastS) : i2 === -1 ? p2 : i2 === -2 ? p1 : p0;
        const y3 = i3 >= 0 ? (i3 < n ? samples[i3] : lastS) : i3 === -1 ? p2 : i3 === -2 ? p1 : p0;
        const a0 = -0.5 * y0 + 1.5 * y1 - 1.5 * y2 + 0.5 * y3;
        const a1 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
        const a2 = -0.5 * y0 + 0.5 * y2;
        const s = ((a0 * t + a1) * t + a2) * t + y1;
        ring[w & mask] = s > 1 ? 1 : s < -1 ? -1 : s;
        w++;
        pos += step;
      }
      this.rsPhase = (pos + 2) - n;
      if (n >= 3) {
        this.rsPrev0 = samples[n - 3];
        this.rsPrev1 = samples[n - 2];
        this.rsPrev2 = samples[n - 1];
      } else {
        for (let i = 0; i < n; i++) {
          this.rsPrev0 = this.rsPrev1;
          this.rsPrev1 = this.rsPrev2;
          this.rsPrev2 = samples[i];
        }
      }
    }
    this.writeIdx = w;

    const avail = this.writeIdx - this.readPos;
    const effTrough = this.effectiveTargetTrough();
    const burstSamples = Math.round((Math.max(this.curBurstMs, this.prevBurstMs, 20) * sampleRate) / 1000);
    const hardCap = Math.min(
      this.cap - 1024,
      Math.max(this.maxSamples, effTrough + burstSamples + Math.round(sampleRate * 0.05))
    );
    if (avail > hardCap) {
      this.overruns++;
      if (this.playing) {
        const base = Math.floor(this.readPos);
        for (let i = 0; i < this.xfadeLen; i++) {
          this.xfadeBuf[i] = ring[(base + i) & mask];
        }
        this.xfadePos = 0;
      }
      this.readPos = this.writeIdx - (effTrough + burstSamples);
      this.smoothTrough = effTrough;
    }
  }

  process(_inputs, outputs) {
    const out = outputs[0]?.[0];
    if (!out || out.length === 0) {
      return true;
    }
    const len = out.length;
    const ring = this.ring;
    const mask = this.mask;
    const effTrough = this.effectiveTargetTrough();
    const effStart = this.effectiveStartSamples();
    let avail = this.writeIdx - this.readPos;

    if (!this.playing) {
      if (avail <= 0) {
        this.waitSamples = 0;
        out.fill(0);
        this.maybePostStats(0, effTrough);
        return true;
      }
      this.waitSamples += len;
      const maxWait = Math.max(effStart + Math.round(sampleRate * 0.03), Math.round(sampleRate * 0.04));
      if (avail < effStart && this.waitSamples < maxWait) {
        out.fill(0);
        this.maybePostStats(avail, effTrough);
        return true;
      }
      this.playing = true;
      this.waitSamples = 0;
      this.smoothTrough = -1;
      this.fadeInPos = 0;
      this.plcCount = 0;
      this.curRate = 1.0;
    }

    // Drive clock-drift compensation ONLY from the sawtooth trough (never the bundle peak!)
    let desiredRate = 1.0;
    if (this.smoothTrough >= 0) {
      const err = this.smoothTrough - effTrough;
      const deadband = Math.max(Math.round(sampleRate * 0.015), Math.round(effTrough * 0.35));
      if (err > deadband) {
        const over = err - deadband;
        const maxBoost = this.smoothTrough > this.maxSamples * 0.65 ? 0.01 : 0.004;
        desiredRate = 1.0 + Math.min(maxBoost, over / (sampleRate * 2.5));
      } else if (err < -deadband) {
        const under = -err - deadband;
        desiredRate = 1.0 - Math.min(0.004, under / (sampleRate * 2.5));
      }
    }
    this.curRate = this.curRate * 0.94 + desiredRate * 0.06;
    const step = this.curRate;

    for (let i = 0; i < len; i++) {
      avail = this.writeIdx - this.readPos;
      let sample = 0;
      if (avail >= 2) {
        this.plcCount = 0;
        const idx = Math.floor(this.readPos);
        const frac = this.readPos - idx;
        if (frac < 1e-6) {
          sample = ring[idx & mask];
        } else {
          const s0 = ring[idx & mask];
          const s1 = ring[(idx + 1) & mask];
          sample = s0 + (s1 - s0) * frac;
        }
        this.readPos += step;
        this.lastOut = sample;
      } else if (avail >= 1) {
        this.plcCount = 0;
        sample = ring[Math.floor(this.readPos) & mask];
        this.readPos = this.writeIdx;
        this.lastOut = sample;
      } else {
        this.plcCount++;
        if (this.plcCount === 1) {
          this.underruns++;
        }
        if (this.plcCount <= this.plcMax) {
          const t = this.plcCount / this.plcMax;
          const env = 0.5 * (1 + Math.cos(Math.PI * t));
          sample = this.lastOut * env;
        } else {
          sample = 0;
          this.lastOut = 0;
          this.playing = false;
          this.waitSamples = 0;
          this.smoothTrough = -1;
        }
      }

      if (this.xfadePos < this.xfadeLen) {
        const w = this.xfadePos / this.xfadeLen;
        sample = this.xfadeBuf[this.xfadePos] * (1 - w) + sample * w;
        this.xfadePos++;
      }

      if (this.fadeInPos < this.fadeInTotal) {
        const w = 0.5 * (1 - Math.cos((Math.PI * this.fadeInPos) / this.fadeInTotal));
        sample *= w;
        this.fadeInPos++;
      }

      out[i] = sample;
    }

    if (this.readPos > 1048576) {
      const shift = Math.floor(this.readPos / this.cap) * this.cap;
      this.readPos -= shift;
      this.writeIdx -= shift;
    }
    this.maybePostStats(this.writeIdx - this.readPos, effTrough);
    return true;
  }
}

registerProcessor("p2p-voice-capture", P2PVoiceCaptureProcessor);
registerProcessor("p2p-voice-playback", P2PVoicePlaybackProcessor);
`;

const STRUCTURED_PRESETS = {
  event: {
    type: "event",
    payload: { action: "checkpoint", version: 1, ok: true },
  },
  task: {
    type: "task",
    payload: { id: "task-1", title: "Verify encrypted sync", status: "open", priority: 2 },
  },
  metric: {
    type: "metric",
    payload: { name: "mesh_latency_ms", value: 14.2, unit: "ms", tags: ["p2p", "encrypted", "realtime"] },
  },
  state: {
    type: "state",
    payload: { key: "config.mode", value: "encrypted", updatedBy: "peer" },
  },
};

// 12 curated WCAG-checked Flat Metro peer hues in canonical index order (0..11).
// Indices >= 12 dynamically generate unique golden-angle HSL fills via .tile-custom CSS vars.
const PEER_COLOR_THEMES = [
  "tile-mint",
  "tile-cobalt",
  "tile-coral",
  "tile-ochre",
  "tile-cyan",
  "tile-magenta",
  "tile-violet",
  "tile-tangerine",
  "tile-lime",
  "tile-teal",
  "tile-indigo",
  "tile-crimson",
];
const ALL_PEER_TILE_CLASSES = [...PEER_COLOR_THEMES, "tile-custom", "is-dark-ink"];

const VOICE_EQ_WEIGHTS = [0.32, 0.54, 0.76, 0.92, 1.0, 1.0, 0.92, 0.76, 0.54, 0.32];
const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/;
const SAFE_VIDEO_DATA_URL_RE = /^data:video\/(mp4|webm|ogg|quicktime);base64,[A-Za-z0-9+/=]+$/;
const SAFE_IMAGE_DATA_URL_PREFIX_RE = /^data:image\/(png|jpeg|jpg|webp|gif);base64,/;
const SAFE_VIDEO_DATA_URL_PREFIX_RE = /^data:video\/(mp4|webm|ogg|quicktime);base64,/;
const SAFE_HTTP_URL_RE = /^https?:\/\/[^\s<>"']+$/i;
const URL_REGEX = /(?:https?:\/\/|(?:www\.|m\.|music\.|open\.|play\.|on\.|clips\.|player\.)?(?:youtube\.com|youtu\.be|spotify\.com|soundcloud\.com|twitch\.tv)\/)[^\s<>"']+/gi;
const MAX_MEDIA_PER_MESSAGE = 3;
const MAX_STATIC_IMAGE_CHARS = 54000;
const MAX_GIF_RAW_BYTES = 4 * 1024 * 1024;
const MAX_VIDEO_RAW_BYTES = 8 * 1024 * 1024;
const MAX_TOTAL_MEDIA_BYTES = 10 * 1024 * 1024;
const BULK_FRAME_THRESHOLD = 16384; // Frames > 16 KB (GIFs, images, videos, big sync batches) use low-prio p2p-bulk
const DC_CHUNK_THRESHOLD = 16384;
const DC_CHUNK_SIZE = 16384; // Small 16 KB chunks so SCTP/relay immediately preempts for 20ms voice packets
const DC_CHUNK_MAX_PARTS = 2048;
const BULK_DIRECT_MAX_BUFFERED_VOICE = 24576; // 24 KB SCTP ceiling while voice is active (prevents bufferbloat)
const BULK_DIRECT_MAX_BUFFERED_IDLE = 196608; // 192 KB SCTP ceiling when voice is idle
const BULK_DIRECT_TICK_VOICE_MS = 25; // 1 × 16 KB chunk / 25ms (~640 KB/s) while voice is active
const BULK_DIRECT_TICK_IDLE_MS = 8; // up to 4 × 16 KB chunks / 8ms when idle
const RELAY_BULK_CHUNK_SIZE_VOICE = 12288; // 12 KB relay bulk chunks during active voice
const RELAY_BULK_TICK_VOICE_MS = 55; // 1 × 12 KB chunk / 55ms during active voice (yields to voice bundles)
const RELAY_BULK_TICK_IDLE_MS = 20; // up to 3 chunks / 20ms when voice is idle

const SPEAK_STAR_SVG =
  '<svg class="speak-star" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="12,1 14.8,8.2 22,5 16.8,12 22,19 14.8,15.8 12,23 9.2,15.8 2,19 7.2,12 2,5 9.2,8.2"/></svg>';
const MIC_ON_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
const MIC_OFF_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><line x1="2" y1="2" x2="22" y2="22"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2"/><line x1="12" y1="19" x2="12" y2="22"/></svg>';
const HEAD_ON_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19v-5h-3v7h1a2 2 0 0 0 2-2zM3 19a2 2 0 0 0 2 2h1v-7H3z"/></svg>';
const HEAD_OFF_SVG =
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><line x1="2" y1="2" x2="22" y2="22"/><path d="M3 18v-6a9 9 0 0 1 14.5-7.1"/><path d="M21 12v6"/><path d="M21 19v-5h-3v4"/><path d="M3 19a2 2 0 0 0 2 2h1v-7H3z"/></svg>';
const EXIT_VOICE_SVG =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="square" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
const LINK_ARROW_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="M18 13v6H5V6h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
const TRASH_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><polyline points="3 6 5 6 21 6"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><line x1="10" y1="11" x2="10" y2="16"/><line x1="14" y1="11" x2="14" y2="16"/></svg>';
const PENCIL_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>';
const PIN_SVG =
  '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><line x1="12" y1="16" x2="12" y2="22"/><polygon points="8 3 16 3 15 9 18 12 18 15 6 15 6 12 9 9"/></svg>';
const MIC_OFF_TINY_SVG =
  '<svg class="tile-muted-mic-svg" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="square" stroke-linejoin="miter" aria-hidden="true"><line x1="2" y1="2" x2="22" y2="22"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12M15 9.34V5a3 3 0 0 0-5.94-.6"/><path d="M17 16.95A7 7 0 0 1 5 12v-2"/></svg>';

function messageEditRev(m) {
  if (!m || !m.updatedLamport) return "0";
  const lastId =
    Array.isArray(m.edits) && m.edits.length > 0 ? m.edits[m.edits.length - 1].id : "";
  return `${m.updatedLamport}:${m.editCount || 1}:${lastId}`;
}

function isSafeImageDataUrl(src) {
  if (typeof src !== "string") return false;
  if (src.length <= 65536) return SAFE_IMAGE_DATA_URL_RE.test(src);
  return SAFE_IMAGE_DATA_URL_PREFIX_RE.test(src) && src.indexOf('"') < 0 && src.indexOf("<") < 0;
}

function isSafeVideoDataUrl(src) {
  if (typeof src !== "string") return false;
  if (src.length <= 65536) return SAFE_VIDEO_DATA_URL_RE.test(src);
  return SAFE_VIDEO_DATA_URL_PREFIX_RE.test(src) && src.indexOf('"') < 0 && src.indexOf("<") < 0;
}

function isSafeImageSrc(src) {
  if (typeof src !== "string") return false;
  return isSafeImageDataUrl(src) || /^https:\/\/[^\s<>"']+$/i.test(src);
}

export function formatBotTimerClock(remainingSec) {
  const clamped = Math.max(0, Math.ceil(Number(remainingSec) || 0));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export function formatBotRichText(raw) {
  const rawStr = String(raw ?? "");
  const tokens = [];
  const stash = (html) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000BOTTOK${idx}\u0000`;
  };
  let working = rawStr;
  if (working.includes("```") || working.includes("~~~")) {
    const segs = parseFencedCodeSegments(working);
    if (segs.some((s) => s.type === "code")) {
      const rebuilt = [];
      let hadCode = false;
      for (const seg of segs) {
        if (seg.type === "code") {
          if (rebuilt.length > 0 && rebuilt[rebuilt.length - 1].endsWith("\n")) {
            rebuilt[rebuilt.length - 1] = rebuilt[rebuilt.length - 1].slice(0, -1);
          }
          rebuilt.push(stash(renderCodeBlockHtml(seg.code, seg.info)));
          hadCode = true;
        } else {
          let txt = seg.value;
          if (hadCode && txt.startsWith("\n")) {
            txt = txt.slice(1);
          }
          if (txt) rebuilt.push(txt);
        }
      }
      working = rebuilt.join("");
    }
  }
  const src = stripBotEmojis(working)
    .replace(/:icon\[([a-z0-9-]{2,24})\]/gi, (full, iconName) => {
      const svg = renderIconSvg(iconName, { size: 13, className: "bot-inline-icon" });
      return svg ? stash(svg) : "";
    })
    .replace(
      /\[([^\[\]\n]{1,120})\]\(([^()\n]{1,320})\)/g,
      (full, label, target) => {
        const cleanLabel = stripBotEmojis(label);
        const cleanTarget = target.trim();
        if (!cleanLabel || !cleanTarget) return full;
        if (cleanTarget.startsWith("action:")) {
          const actId = cleanTarget.slice(7).trim();
          if (!actId) return full;
          return stash(
            `<button type="button" class="bot-inline-action" data-bot-inline-action="${escapeHtml(actId)}">${escapeHtml(cleanLabel)}</button>`
          );
        }
        if (cleanTarget.startsWith("edit:")) {
          const editSpec = cleanTarget.slice(5).trim();
          if (!editSpec) return full;
          return stash(
            `<button type="button" class="bot-inline-action is-edit" data-bot-inline-edit="${escapeHtml(editSpec)}">${escapeHtml(cleanLabel)}</button>`
          );
        }
        if (SAFE_HTTP_URL_RE.test(cleanTarget)) {
          return stash(
            `<a class="bot-inline-url" href="${escapeHtml(cleanTarget)}" target="_blank" rel="noopener noreferrer">${escapeHtml(cleanLabel)}</a>`
          );
        }
        return full;
      }
    );
  const { html } = extractAndLinkify(src);
  const formatted = html
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  return formatted.replace(/\u0000BOTTOK(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] || "");
}

const VOICE_BOT_CONTROL_MAX_BUTTONS = 4;
const VOICE_BOT_CONTROL_ALLOWED_TONES = new Set(["cobalt", "mint", "ochre", "coral", "cyan", "ink"]);
const VOICE_BOT_CONTROL_ALLOWED_STYLES = new Set(["primary", "success", "warning", "danger", "secondary"]);
const VOICE_BOT_CONTROL_ALLOWED_ACTIVITIES = new Set(["idle", "listening", "thinking", "speaking"]);

function inferVoiceControlActivity(rawActivity, statusText) {
  const explicit = typeof rawActivity === "string" ? rawActivity.trim().toLowerCase() : "";
  if (VOICE_BOT_CONTROL_ALLOWED_ACTIVITIES.has(explicit)) return explicit;
  const s = String(statusText || "").trim();
  if (/^thinking\b/i.test(s)) return "thinking";
  if (/^listening\b/i.test(s)) return "listening";
  if (/^speaking\b/i.test(s)) return "speaking";
  return "idle";
}

/**
 * Sanitizes an optional `voiceControls` object from a bot card payload into a safe, bounded
 * representation for rendering inside a voice-channel participant card.
 */
export function sanitizeBotVoiceControls(rawVc) {
  if (!rawVc || typeof rawVc !== "object" || Array.isArray(rawVc)) return null;

  const rawStatus = typeof rawVc.status === "string" ? rawVc.status : "";
  const explicitStatusIcon =
    typeof rawVc.statusIcon === "string" ? rawVc.statusIcon.trim().toLowerCase() : "";
  const resolvedStatus = resolveIconAndText(rawStatus, explicitStatusIcon);
  const rawResolvedStatus = resolvedStatus.text.slice(0, 48).trim();
  const status = /^waiting\s+ha$/i.test(rawResolvedStatus)
    ? "Offline"
    : rawResolvedStatus.replace(/\bHome\s+Assistant\b/gi, "AI");
  const statusIcon =
    status && resolvedStatus.icon && hasIcon(resolvedStatus.icon) ? resolvedStatus.icon : "";

  const rawTone = typeof rawVc.statusTone === "string" ? rawVc.statusTone.trim().toLowerCase() : "";
  const statusTone = VOICE_BOT_CONTROL_ALLOWED_TONES.has(rawTone) ? rawTone : "cobalt";
  const activity = inferVoiceControlActivity(rawVc.activity, status);

  const buttons = [];
  if (Array.isArray(rawVc.buttons)) {
    for (const rawBtn of rawVc.buttons) {
      if (buttons.length >= VOICE_BOT_CONTROL_MAX_BUTTONS) break;
      if (!rawBtn || typeof rawBtn !== "object" || Array.isArray(rawBtn)) continue;

      const rawId =
        typeof rawBtn.id === "string"
          ? rawBtn.id
          : typeof rawBtn.actionId === "string"
            ? rawBtn.actionId
            : "";
      const id = rawId.trim().slice(0, 120);
      const rawLabel = typeof rawBtn.label === "string" ? rawBtn.label : "";
      if (!id && !rawLabel.trim()) continue;

      const explicitBtnIcon =
        typeof rawBtn.icon === "string" ? rawBtn.icon.trim().toLowerCase() : "";
      const resolvedBtn = resolveIconAndText(rawLabel || id, explicitBtnIcon);
      const label = (resolvedBtn.text || id).slice(0, 32).trim();
      if (!label) continue;

      const icon = resolvedBtn.icon && hasIcon(resolvedBtn.icon) ? resolvedBtn.icon : "";
      const rawStyle =
        typeof rawBtn.style === "string" ? rawBtn.style.trim().toLowerCase() : "";
      const style = VOICE_BOT_CONTROL_ALLOWED_STYLES.has(rawStyle) ? rawStyle : "secondary";
      const mode = rawBtn.mode === "reply" ? "reply" : "action";
      const replyText =
        mode === "reply" && typeof rawBtn.replyText === "string" && rawBtn.replyText.trim()
          ? rawBtn.replyText.trim().slice(0, 200)
          : null;
      const url =
        typeof rawBtn.url === "string" && SAFE_HTTP_URL_RE.test(rawBtn.url.trim())
          ? rawBtn.url.trim()
          : null;
      const editPayload =
        rawBtn.editPayload &&
        typeof rawBtn.editPayload === "object" &&
        !Array.isArray(rawBtn.editPayload)
          ? rawBtn.editPayload
          : null;
      const editPatch =
        rawBtn.editPatch &&
        typeof rawBtn.editPatch === "object" &&
        !Array.isArray(rawBtn.editPatch)
          ? rawBtn.editPatch
          : null;

      const cleanBtn = {
        id: id || label,
        label,
        icon,
        style,
        disabled: Boolean(rawBtn.disabled),
        active: Boolean(rawBtn.active),
        mode,
      };
      if (replyText !== null) cleanBtn.replyText = replyText;
      if (rawBtn.value !== undefined) cleanBtn.value = rawBtn.value;
      if (url) cleanBtn.url = url;
      if (editPayload) cleanBtn.editPayload = editPayload;
      if (editPatch) cleanBtn.editPatch = editPatch;

      buttons.push(cleanBtn);
    }
  }

  if (!status && buttons.length === 0) return null;
  return { status, statusIcon, statusTone, activity, buttons };
}

function getRawVoiceControlsFromMessage(msg) {
  if (!msg || typeof msg !== "object") return null;
  if (msg.type !== "bot" && msg.type !== "bot_message") return null;
  const payload = msg.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  if (payload.voiceControls && typeof payload.voiceControls === "object" && !Array.isArray(payload.voiceControls)) {
    return payload.voiceControls;
  }
  if (
    payload.card &&
    typeof payload.card === "object" &&
    !Array.isArray(payload.card) &&
    payload.card.voiceControls &&
    typeof payload.card.voiceControls === "object" &&
    !Array.isArray(payload.card.voiceControls)
  ) {
    return payload.card.voiceControls;
  }
  return null;
}

/**
 * Scans messages newest-to-oldest for the latest non-deleted bot card authored by `peerId`
 * containing a valid `voiceControls` descriptor.
 */
export function extractPeerVoiceControls(messages, peerId) {
  if (!peerId || !Array.isArray(messages) || messages.length === 0) return null;

  let deletedIds = null;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m && m.type === "msg-delete" && typeof m.payload?.targetId === "string") {
      if (!deletedIds) deletedIds = new Set();
      deletedIds.add(m.payload.targetId);
    }
  }

  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || typeof m !== "object" || m.deleted) continue;
    if (deletedIds && m.id && deletedIds.has(m.id)) continue;
    if (m.author !== peerId) continue;
    const rawVc = getRawVoiceControlsFromMessage(m);
    if (!rawVc) continue;
    const clean = sanitizeBotVoiceControls(rawVc);
    if (clean) {
      return {
        messageId: m.id,
        status: clean.status,
        statusIcon: clean.statusIcon,
        statusTone: clean.statusTone,
        activity: clean.activity,
        buttons: clean.buttons,
      };
    }
  }
  return null;
}

/**
 * Deterministic compact signature for DOM diffing inside `renderVoicePanel()` so bot card
 * updates refresh the voice card smoothly without rebuilding during audio meter ticks.
 */
export function buildVoiceControlsSignature(vc) {
  if (!vc || typeof vc !== "object") return "";
  return JSON.stringify([
    vc.messageId || "",
    vc.status || "",
    vc.statusIcon || "",
    vc.statusTone || "cobalt",
    vc.activity || "idle",
    Array.isArray(vc.buttons)
      ? vc.buttons.map((b) => [
          b.id || "",
          b.label || "",
          b.icon || "",
          b.style || "secondary",
          b.disabled ? 1 : 0,
          b.active ? 1 : 0,
          b.mode || "action",
          b.replyText || "",
          b.value !== undefined ? b.value : null,
          b.url || "",
        ])
      : [],
  ]);
}

/**
 * Renders the Flat Metro voice-channel bot status chip and interactive button strip HTML.
 */
export function renderVoiceBotControlsHtml(peerId, vc) {
  if (!vc || typeof vc !== "object") return "";
  const safePeerId = escapeHtml(peerId || "");
  const safeMsgId = escapeHtml(vc.messageId || "");
  const isThinking = vc.activity === "thinking";
  const parts = [];

  if (vc.status) {
    const statusSvg = vc.statusIcon
      ? renderIconSvg(vc.statusIcon, { size: 11, className: "voice-bot-svg" })
      : "";
    const safeStatus = escapeHtml(vc.status);
    const tone = VOICE_BOT_CONTROL_ALLOWED_TONES.has(vc.statusTone) ? vc.statusTone : "cobalt";
    const thinkingDotsHtml = isThinking
      ? '<span class="voice-bot-thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>'
      : "";
    parts.push(`
      <div class="voice-bot-status-row">
        <span class="voice-bot-status is-tone-${tone}${isThinking ? " is-thinking" : ""}" title="${safeStatus}">
          ${statusSvg}
          <span class="voice-bot-status-label">${safeStatus}</span>
          ${thinkingDotsHtml}
        </span>
      </div>
    `);
  }

  if (Array.isArray(vc.buttons) && vc.buttons.length > 0) {
    const btnsHtml = vc.buttons
      .slice(0, VOICE_BOT_CONTROL_MAX_BUTTONS)
      .map((btn, idx) => {
        const style = VOICE_BOT_CONTROL_ALLOWED_STYLES.has(btn.style) ? btn.style : "secondary";
        const iconSvg = btn.icon
          ? renderIconSvg(btn.icon, { size: 11, className: "voice-bot-svg" })
          : "";
        const safeLabel = escapeHtml(btn.label || btn.id || "Action");
        const safeActionId = escapeHtml(btn.id || "");
        const isLink = typeof btn.url === "string" && SAFE_HTTP_URL_RE.test(btn.url.trim());
        const suffix = isLink ? ` ${LINK_ARROW_SVG}` : "";
        const disabledAttr = btn.disabled ? " disabled" : "";
        const activeCls = btn.active ? " is-active" : "";
        return `<button type="button" class="voice-bot-btn voice-bot-btn-${style}${activeCls}" data-voice-bot-msg-id="${safeMsgId}" data-voice-bot-action-id="${safeActionId}" data-voice-bot-peer-id="${safePeerId}" data-voice-bot-btn-idx="${idx}" title="${safeLabel}"${disabledAttr}>${iconSvg}<span class="voice-bot-btn-label">${safeLabel}${suffix}</span></button>`;
      })
      .join("");
    parts.push(`<div class="voice-bot-actions cols-${Math.min(vc.buttons.length, VOICE_BOT_CONTROL_MAX_BUTTONS)}">${btnsHtml}</div>`);
  }

  if (parts.length === 0) return "";
  return `<div class="voice-bot-controls" data-voice-bot-controls="${safePeerId}" data-voice-bot-msg-id="${safeMsgId}">${parts.join("")}</div>`;
}

const ROOM_TIMER_MAX_ITEMS = 12;
const ROOM_TIMER_MAX_ACTIONS = 3;
const ROOM_TIMER_ALLOWED_COLORS = new Set(["cobalt", "mint", "ochre", "coral", "cyan", "ink"]);
const ROOM_TIMER_ALLOWED_STYLES = new Set(["primary", "success", "warning", "danger", "secondary"]);

/**
 * Sanitizes a single bot-supplied timer item into a bounded, XSS-safe, emoji-free descriptor
 * for the always-visible Room Timers Bar and topbar countdown chip.
 */
export function sanitizeRoomTimerItem(rawTimer, meta = {}) {
  if (!rawTimer || typeof rawTimer !== "object" || Array.isArray(rawTimer)) return null;

  const nowMs = Number.isFinite(Number(meta.nowMs)) ? Number(meta.nowMs) : Date.now();
  const msgId = typeof meta.msgId === "string" ? meta.msgId : "";
  const peerId = typeof meta.peerId === "string" ? meta.peerId : "";
  const authorName = stripBotEmojis(typeof meta.authorName === "string" ? meta.authorName : "")
    .slice(0, 40)
    .trim();
  const sourceKey = typeof meta.sourceKey === "string" ? meta.sourceKey : "";

  const fallbackId =
    typeof meta.fallbackId === "string" && meta.fallbackId.trim()
      ? meta.fallbackId.trim()
      : `${msgId || "timer"}:${Number.isFinite(Number(meta.index)) ? Number(meta.index) : 0}`;
  const rawId = typeof rawTimer.id === "string" ? rawTimer.id.trim() : "";
  const id = (rawId || fallbackId).slice(0, 140);

  const rawLabel = typeof rawTimer.label === "string" ? rawTimer.label : "";
  const explicitIcon = typeof rawTimer.icon === "string" ? rawTimer.icon.trim().toLowerCase() : "";
  const resolved = resolveIconAndText(rawLabel, explicitIcon);
  const label = (resolved.text || "Timer").slice(0, 64).trim() || "Timer";
  const icon = resolved.icon && hasIcon(resolved.icon) ? resolved.icon : "timer";

  const rawSource =
    typeof rawTimer.source === "string"
      ? rawTimer.source
      : typeof meta.defaultSource === "string"
        ? meta.defaultSource
        : "";
  const source = stripBotEmojis(rawSource).slice(0, 40).trim();

  const rawColor = typeof rawTimer.color === "string" ? rawTimer.color.trim().toLowerCase() : "";
  const color = ROOM_TIMER_ALLOWED_COLORS.has(rawColor) ? rawColor : "cobalt";

  const doneLabel =
    (stripBotEmojis(typeof rawTimer.doneLabel === "string" ? rawTimer.doneLabel : "") || "DONE")
      .slice(0, 20)
      .trim() || "DONE";
  const pausedLabel =
    (stripBotEmojis(typeof rawTimer.pausedLabel === "string" ? rawTimer.pausedLabel : "") || "PAUSED")
      .slice(0, 20)
      .trim() || "PAUSED";

  const paused = Boolean(rawTimer.paused);
  const rawTotal = Number(rawTimer.totalSec ?? rawTimer.durationSec ?? rawTimer.totalSeconds);
  const rawRem = Number(rawTimer.remainingSec ?? rawTimer.remainingSeconds);
  const rawEndsAt = Number(rawTimer.endsAtMs);

  let endsAtMs = 0;
  let remainingSec = 0;
  if (paused) {
    endsAtMs = 0;
    remainingSec = Math.max(
      0,
      Math.round(Number.isFinite(rawRem) ? rawRem : Number.isFinite(rawTotal) ? rawTotal : 0)
    );
  } else {
    if (Number.isFinite(rawEndsAt) && rawEndsAt > 0) {
      endsAtMs = Math.round(rawEndsAt);
      remainingSec = Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
    } else if (Number.isFinite(rawRem) && rawRem > 0) {
      remainingSec = Math.max(0, Math.round(rawRem));
      endsAtMs = Math.round(nowMs + remainingSec * 1000);
    } else {
      endsAtMs = 0;
      remainingSec = 0;
    }
  }
  const totalSec = Math.max(
    1,
    Math.round(Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : Math.max(1, remainingSec))
  );

  const actions = [];
  if (Array.isArray(rawTimer.actions)) {
    for (const rawAct of rawTimer.actions) {
      if (actions.length >= ROOM_TIMER_MAX_ACTIONS) break;
      if (!rawAct || typeof rawAct !== "object" || Array.isArray(rawAct)) continue;

      const rawActId =
        typeof rawAct.id === "string"
          ? rawAct.id
          : typeof rawAct.actionId === "string"
            ? rawAct.actionId
            : "";
      const actId = rawActId.trim().slice(0, 140);
      const rawActLabel = typeof rawAct.label === "string" ? rawAct.label : "";
      if (!actId && !rawActLabel.trim()) continue;

      const explicitActIcon =
        typeof rawAct.icon === "string" ? rawAct.icon.trim().toLowerCase() : "";
      const resolvedAct = resolveIconAndText(rawActLabel || actId, explicitActIcon);
      const actLabel = (resolvedAct.text || actId).slice(0, 28).trim();
      if (!actLabel) continue;

      const actIcon = resolvedAct.icon && hasIcon(resolvedAct.icon) ? resolvedAct.icon : "";
      const rawStyle = typeof rawAct.style === "string" ? rawAct.style.trim().toLowerCase() : "";
      const style = ROOM_TIMER_ALLOWED_STYLES.has(rawStyle) ? rawStyle : "secondary";
      const mode = rawAct.mode === "reply" ? "reply" : "action";
      const replyText =
        mode === "reply" && typeof rawAct.replyText === "string" && rawAct.replyText.trim()
          ? rawAct.replyText.trim().slice(0, 200)
          : null;
      const url =
        typeof rawAct.url === "string" && SAFE_HTTP_URL_RE.test(rawAct.url.trim())
          ? rawAct.url.trim()
          : null;
      const editPayload =
        rawAct.editPayload &&
        typeof rawAct.editPayload === "object" &&
        !Array.isArray(rawAct.editPayload)
          ? rawAct.editPayload
          : null;
      const editPatch =
        rawAct.editPatch &&
        typeof rawAct.editPatch === "object" &&
        !Array.isArray(rawAct.editPatch)
          ? rawAct.editPatch
          : null;

      const cleanAct = {
        id: actId || actLabel,
        label: actLabel,
        icon: actIcon,
        style,
        disabled: Boolean(rawAct.disabled),
        mode,
      };
      if (replyText !== null) cleanAct.replyText = replyText;
      if (rawAct.value !== undefined) cleanAct.value = rawAct.value;
      if (url) cleanAct.url = url;
      if (editPayload) cleanAct.editPayload = editPayload;
      if (editPatch) cleanAct.editPatch = editPatch;
      actions.push(cleanAct);
    }
  }

  return {
    id,
    msgId,
    peerId,
    authorName,
    sourceKey,
    label,
    source,
    icon,
    totalSec,
    remainingSec,
    endsAtMs,
    paused,
    color,
    doneLabel,
    pausedLabel,
    actions,
  };
}

function getTimerCardFromMessage(msg) {
  if (!msg || typeof msg !== "object") return null;
  if (msg.type !== "bot" && msg.type !== "bot_message") return null;
  const payload = msg.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  if (Array.isArray(payload.timers) || Array.isArray(payload.blocks)) {
    return payload;
  }
  if (
    payload.card &&
    typeof payload.card === "object" &&
    !Array.isArray(payload.card) &&
    (Array.isArray(payload.card.timers) || Array.isArray(payload.card.blocks))
  ) {
    return payload.card;
  }
  return null;
}

/**
 * Extracts all active room timers across bots using latest-timer-bearing-card-wins per source
 * (`builtin:<botId>` for built-in bots, `peer:<author>` for external bots). Respects `msg-delete`
 * tombstones, `m.deleted`, authoritative `card.timers` (including `[]` to clear), and falls back
 * to `{ type: "timer" }` blocks in `card.blocks`.
 */
export function extractActiveRoomTimers(messages, nowMs = Date.now()) {
  if (!Array.isArray(messages) || messages.length === 0) return [];

  let deletedIds = null;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m && m.type === "msg-delete" && typeof m.payload?.targetId === "string") {
      if (!deletedIds) deletedIds = new Set();
      deletedIds.add(m.payload.targetId);
    }
  }

  const seenSourceKeys = new Set();
  const collected = [];

  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || typeof m !== "object" || m.deleted) continue;
    if (deletedIds && m.id && deletedIds.has(m.id)) continue;

    const card = getTimerCardFromMessage(m);
    if (!card) continue;

    const rawBotId = card.botId || card.builtinBot || m.payload?.botId || m.payload?.builtinBot;
    const sourceKey = rawBotId
      ? `builtin:${String(rawBotId).trim()}`
      : `peer:${String(m.author || m.id || "unknown")}`;

    if (Array.isArray(card.timers)) {
      if (seenSourceKeys.has(sourceKey)) continue;
      seenSourceKeys.add(sourceKey);
      // Authoritative timers list — empty `[]` clears all timers for this source cleanly.
      for (let idx = 0; idx < card.timers.length; idx++) {
        const clean = sanitizeRoomTimerItem(card.timers[idx], {
          msgId: m.id || "",
          peerId: m.author || "",
          authorName: m.authorName || "",
          sourceKey,
          index: idx,
          nowMs,
        });
        if (clean) collected.push(clean);
      }
      continue;
    }

    if (Array.isArray(card.blocks)) {
      const timerBlocks = card.blocks.filter(
        (b) => b && typeof b === "object" && String(b.type || "").toLowerCase() === "timer"
      );
      if (timerBlocks.length === 0) continue;
      if (seenSourceKeys.has(sourceKey)) continue;
      seenSourceKeys.add(sourceKey);

      const defaultSource =
        typeof card.title === "string" && card.title.trim()
          ? card.title
          : typeof m.authorName === "string"
            ? m.authorName
            : "";
      for (let idx = 0; idx < timerBlocks.length; idx++) {
        const blk = timerBlocks[idx];
        const actId =
          typeof blk.actionId === "string" && blk.actionId.trim()
            ? blk.actionId.trim()
            : typeof blk.id === "string" && blk.id.trim()
              ? blk.id.trim()
              : "";
        const actions = [];
        if (actId) {
          const isDismissLike = /dismiss|cancel|stop|delete|remove/i.test(actId);
          const customLabel =
            typeof blk.actionLabel === "string" && blk.actionLabel.trim()
              ? blk.actionLabel.trim()
              : isDismissLike
                ? "Dismiss"
                : "Action";
          actions.push({
            id: actId,
            label: customLabel,
            icon: isDismissLike ? "close" : "check",
            style: isDismissLike ? "secondary" : "primary",
            disabled: Boolean(blk.disabled),
            ...(blk.value !== undefined ? { value: blk.value } : {}),
            ...(blk.url ? { url: blk.url } : {}),
            ...(blk.editPatch ? { editPatch: blk.editPatch } : {}),
            ...(blk.editPayload ? { editPayload: blk.editPayload } : {}),
          });
        }
        const clean = sanitizeRoomTimerItem(
          {
            id: blk.id || actId || `${m.id || "msg"}:blk:${idx}`,
            label: blk.label || "Timer",
            source: blk.source !== undefined ? blk.source : defaultSource,
            icon: blk.icon || "timer",
            totalSec: blk.totalSec ?? blk.durationSec,
            remainingSec: blk.remainingSec,
            endsAtMs: blk.endsAtMs,
            paused: blk.paused,
            color: blk.color,
            doneLabel: blk.doneLabel,
            pausedLabel: blk.pausedLabel,
            actions,
          },
          {
            msgId: m.id || "",
            peerId: m.author || "",
            authorName: m.authorName || "",
            sourceKey,
            index: idx,
            nowMs,
          }
        );
        if (clean) collected.push(clean);
      }
    }
  }

  collected.sort((a, b) => {
    if (a.paused !== b.paused) return a.paused ? 1 : -1;
    if (!a.paused) {
      const aRem = a.endsAtMs > 0 ? a.endsAtMs - nowMs : a.remainingSec * 1000;
      const bRem = b.endsAtMs > 0 ? b.endsAtMs - nowMs : b.remainingSec * 1000;
      if (aRem !== bRem) return aRem - bRem;
    } else if (a.remainingSec !== b.remainingSec) {
      return a.remainingSec - b.remainingSec;
    }
    return a.label.localeCompare(b.label) || a.id.localeCompare(b.id);
  });

  return collected.slice(0, ROOM_TIMER_MAX_ITEMS);
}

/**
 * Deterministic signature for `#room-timers-grid` DOM diffing. Uses `endsAtMs` for running
 * timers (not `remainingSec`) so 1-second ticks never trigger full DOM rebuilds.
 */
export function buildRoomTimersSignature(timers) {
  if (!Array.isArray(timers) || timers.length === 0) return "";
  return JSON.stringify(
    timers.map((t) => [
      t.id || "",
      t.msgId || "",
      t.label || "",
      t.source || "",
      t.icon || "timer",
      t.totalSec || 1,
      t.paused ? 1 : 0,
      t.paused || !t.endsAtMs ? t.remainingSec || 0 : 0,
      t.paused ? 0 : t.endsAtMs || 0,
      t.color || "cobalt",
      t.doneLabel || "DONE",
      t.pausedLabel || "PAUSED",
      Array.isArray(t.actions)
        ? t.actions.map((a) => [
            a.id || "",
            a.label || "",
            a.icon || "",
            a.style || "secondary",
            a.disabled ? 1 : 0,
            a.mode || "action",
            a.replyText || "",
            a.value !== undefined ? a.value : null,
            a.url || "",
          ])
        : [],
    ])
  );
}

/**
 * Renders Flat Metro `.room-timer-tile` cards HTML for `#room-timers-grid`.
 */
export function renderRoomTimersHtml(timers, nowMs = Date.now()) {
  if (!Array.isArray(timers) || timers.length === 0) return "";

  return timers
    .slice(0, ROOM_TIMER_MAX_ITEMS)
    .map((t, tIdx) => {
      const tone = ROOM_TIMER_ALLOWED_COLORS.has(t.color) ? t.color : "cobalt";
      const totalSec = Math.max(1, Number(t.totalSec) || 1);
      const paused = Boolean(t.paused);
      const endsAtMs = paused ? 0 : Number(t.endsAtMs) || 0;
      const remSec = paused
        ? Math.max(0, Number(t.remainingSec) || 0)
        : endsAtMs > 0
          ? Math.max(0, (endsAtMs - nowMs) / 1000)
          : Math.max(0, Number(t.remainingSec) || 0);
      const elapsed = Math.max(0, totalSec - remSec);
      const pct = Math.max(0, Math.min(100, Math.round((elapsed / totalSec) * 100)));
      const doneLabel = t.doneLabel || "DONE";
      const pausedLabel = t.pausedLabel || "PAUSED";
      const isDone = !paused && remSec <= 0;
      const running = !paused && remSec > 0 && endsAtMs > 0;
      const clockText = isDone ? doneLabel : formatBotTimerClock(remSec);

      const safeId = escapeHtml(t.id || "");
      const safeMsgId = escapeHtml(t.msgId || "");
      const safeLabel = escapeHtml(t.label || "Timer");
      const safeSource = t.source ? escapeHtml(t.source) : "";
      const safeDoneLabel = escapeHtml(doneLabel);
      const iconName = t.icon && hasIcon(t.icon) ? t.icon : "timer";
      const iconSvg = renderIconSvg(iconName, { size: 13, className: "room-timer-icon" });

      const subTags = [];
      if (safeSource) {
        subTags.push(`<span class="room-timer-source">${safeSource}</span>`);
      }
      if (paused) {
        subTags.push(`<span class="room-timer-state-tag is-paused">${escapeHtml(pausedLabel)}</span>`);
      } else if (isDone) {
        subTags.push(`<span class="room-timer-state-tag is-done">${safeDoneLabel}</span>`);
      }
      const subRowHtml =
        subTags.length > 0 ? `<span class="room-timer-sub-row">${subTags.join("")}</span>` : "";

      let actionsHtml = "";
      if (Array.isArray(t.actions) && t.actions.length > 0) {
        const btns = t.actions
          .slice(0, ROOM_TIMER_MAX_ACTIONS)
          .map((act, aIdx) => {
            const style = ROOM_TIMER_ALLOWED_STYLES.has(act.style) ? act.style : "secondary";
            const actIconSvg =
              act.icon && hasIcon(act.icon)
                ? renderIconSvg(act.icon, { size: 11, className: "room-timer-btn-svg" })
                : "";
            const safeActId = escapeHtml(act.id || "");
            const safeActLabel = escapeHtml(act.label || act.id || "Action");
            const disabledAttr = act.disabled ? " disabled" : "";
            return `<button type="button" class="room-timer-btn room-timer-btn-${style}" data-room-timer-msg-id="${safeMsgId}" data-room-timer-action-id="${safeActId}" data-room-timer-label="${safeActLabel}" data-room-timer-btn-idx="${aIdx}" data-room-timer-idx="${tIdx}" title="${safeActLabel}"${disabledAttr}>${actIconSvg}<span class="room-timer-btn-label">${safeActLabel}</span></button>`;
          })
          .join("");
        actionsHtml = `<div class="room-timer-actions cols-${Math.min(t.actions.length, ROOM_TIMER_MAX_ACTIONS)}">${btns}</div>`;
      }

      const stateCls = `${paused ? " is-paused" : ""}${isDone ? " is-done" : ""}`;
      return `
        <article
          class="room-timer-tile is-${tone}${stateCls}"
          role="listitem"
          data-room-timer-idx="${tIdx}"
          data-room-timer-id="${safeId}"
          data-room-timer-msg-id="${safeMsgId}"
          data-room-timer-running="${running ? "1" : "0"}"
          data-room-timer-paused="${paused ? "1" : "0"}"
          data-room-timer-ends-at="${Math.round(endsAtMs)}"
          data-room-timer-total-sec="${Math.round(totalSec)}"
          data-room-timer-done-label="${safeDoneLabel}"
        >
          <button
            type="button"
            class="room-timer-head"
            data-room-timer-jump="${safeMsgId}"
            title="Jump to source card in chat"
          >
            <span class="room-timer-meta">
              <span class="room-timer-title-row">${iconSvg}<span class="room-timer-label">${safeLabel}</span></span>
              ${subRowHtml}
            </span>
            <span class="room-timer-clock">${escapeHtml(clockText)}</span>
          </button>
          <div class="room-timer-progress-track" aria-hidden="true">
            <div class="room-timer-progress-fill is-${tone}" style="width:${pct}%"></div>
          </div>
          ${actionsHtml}
        </article>
      `;
    })
    .join("");
}

function computeFloat32RmsI16Scale(float32Pcm) {
  if (!float32Pcm || float32Pcm.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < float32Pcm.length; i++) {
    const s = float32Pcm[i];
    sumSq += s * s;
  }
  return Math.min(32767, Math.round(Math.sqrt(sumSq / float32Pcm.length) * 32768));
}

function extractFloat32FromAudioData(audioData) {
  const n = audioData.numberOfFrames;
  const ch = audioData.numberOfChannels || 1;
  const fmt = audioData.format || "f32-planar";
  if (fmt === "f32-planar" || (fmt === "f32" && ch === 1)) {
    const out = new Float32Array(n);
    audioData.copyTo(out, { planeIndex: 0 });
    return out;
  }
  if (fmt === "f32") {
    const interleaved = new Float32Array(n * ch);
    audioData.copyTo(interleaved, { planeIndex: 0 });
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = interleaved[i * ch];
    return out;
  }
  if (fmt === "s16-planar" || (fmt === "s16" && ch === 1)) {
    const tmp = new Int16Array(n);
    audioData.copyTo(tmp, { planeIndex: 0 });
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = tmp[i] / 32768;
    return out;
  }
  if (fmt === "s16") {
    const tmp = new Int16Array(n * ch);
    audioData.copyTo(tmp, { planeIndex: 0 });
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = tmp[i * ch] / 32768;
    return out;
  }
  if (fmt === "s32-planar" || fmt === "s32") {
    const stride = fmt === "s32" ? ch : 1;
    const tmp = new Int32Array(n * stride);
    audioData.copyTo(tmp, { planeIndex: 0 });
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = tmp[i * stride] / 2147483648;
    return out;
  }
  if (fmt === "u8-planar" || fmt === "u8") {
    const stride = fmt === "u8" ? ch : 1;
    const tmp = new Uint8Array(n * stride);
    audioData.copyTo(tmp, { planeIndex: 0 });
    const out = new Float32Array(n);
    for (let i = 0; i < n; i++) out[i] = (tmp[i * stride] - 128) / 128;
    return out;
  }
  const fallback = new Float32Array(n);
  audioData.copyTo(fallback, { planeIndex: 0, format: "f32-planar" });
  return fallback;
}

function randomId(prefix) {
  const bytes = new Uint8Array(4);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return `${prefix}-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function avatarInitials(name) {
  const parts = String(name || "P")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  const single = parts[0] || "P";
  return single.slice(0, 2).toUpperCase();
}

function fallbackPeerColorIndex(seed) {
  const str = String(seed || "peer");
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = ((hash << 5) - hash + str.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % PEER_COLOR_THEMES.length;
}

function _hslRelativeLuminance(hDeg, sPct, lPct) {
  const h = (((hDeg % 360) + 360) % 360) / 360;
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hue2rgb = (t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  const r = lin(hue2rgb(h + 1 / 3));
  const g = lin(hue2rgb(h));
  const b = lin(hue2rgb(h - 1 / 3));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function colorSpecForIndex(rawIdx) {
  const idx = Number.isInteger(rawIdx) && rawIdx >= 0 ? rawIdx : 0;
  if (idx < PEER_COLOR_THEMES.length) {
    return {
      idx,
      className: PEER_COLOR_THEMES[idx],
      extraClass: "",
      styleAttr: "",
      bg: null,
      bgMuted: null,
      fg: null,
    };
  }
  // Golden-angle stepping guarantees unlimited distinct hues with zero collisions for 13+ peers
  const overflow = idx - PEER_COLOR_THEMES.length;
  const hue = Math.round(((overflow * 137.50776405003785) + 27) % 360);
  const sat = overflow % 2 === 0 ? 84 : 74;
  const light = overflow % 3 === 0 ? 52 : overflow % 3 === 1 ? 42 : 60;
  const bg = `hsl(${hue}, ${sat}%, ${light}%)`;
  const bgMuted = `hsl(${hue}, ${Math.max(26, sat - 44)}%, ${Math.max(28, light - 10)}%)`;
  const lum = _hslRelativeLuminance(hue, sat, light);
  const isDarkInk = lum > 0.36;
  const fg = isDarkInk ? "#0e0f12" : "#ffffff";
  return {
    idx,
    className: "tile-custom",
    extraClass: isDarkInk ? " is-dark-ink" : "",
    styleAttr: `--tile-bg:${bg};--tile-bg-muted:${bgMuted};--tile-fg:${fg}`,
    bg,
    bgMuted,
    fg,
  };
}

function applyPeerColorToElement(el, spec) {
  if (!el || !spec) return;
  for (const cls of ALL_PEER_TILE_CLASSES) {
    el.classList.remove(cls);
  }
  el.classList.add(spec.className);
  if (spec.extraClass) {
    for (const extra of spec.extraClass.trim().split(/\s+/)) {
      if (extra) el.classList.add(extra);
    }
  }
  if (spec.bg) {
    el.style.setProperty("--tile-bg", spec.bg);
    el.style.setProperty("--tile-bg-muted", spec.bgMuted);
    el.style.setProperty("--tile-fg", spec.fg);
  } else {
    el.style.removeProperty("--tile-bg");
    el.style.removeProperty("--tile-bg-muted");
    el.style.removeProperty("--tile-fg");
  }
}

function formatByteSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function extractAndLinkify(text) {
  const raw = String(text || "");
  const links = [];
  const seenHref = new Set();
  let html = "";
  let lastIndex = 0;

  URL_REGEX.lastIndex = 0;
  let match;
  while ((match = URL_REGEX.exec(raw)) !== null) {
    const start = match.index;
    let candidate = match[0];
    let trailing = "";

    // Trim trailing sentence punctuation or unmatched closing brackets
    while (candidate.length > 0) {
      const last = candidate[candidate.length - 1];
      if (".!?,;:".includes(last)) {
        trailing = last + trailing;
        candidate = candidate.slice(0, -1);
      } else if (last === ")" && (candidate.match(/\(/g) || []).length < (candidate.match(/\)/g) || []).length) {
        trailing = last + trailing;
        candidate = candidate.slice(0, -1);
      } else if (last === "]" && (candidate.match(/\[/g) || []).length < (candidate.match(/\]/g) || []).length) {
        trailing = last + trailing;
        candidate = candidate.slice(0, -1);
      } else {
        break;
      }
    }

    const hasScheme = /^https?:\/\//i.test(candidate);
    const prevChar = start > 0 ? raw[start - 1] : "";
    const invalidBareBoundary = !hasScheme && prevChar && /[a-zA-Z0-9._/@-]/.test(prevChar);

    html += escapeHtml(raw.slice(lastIndex, start));
    let parsed = null;
    if (!invalidBareBoundary) {
      try {
        const u = new URL(hasScheme ? candidate : `https://${candidate}`);
        if (u.protocol === "http:" || u.protocol === "https:") {
          parsed = u;
        }
      } catch {
        parsed = null;
      }
    }

    if (parsed) {
      const safeHref = escapeHtml(parsed.href);
      html += `<a class="chat-link" href="${safeHref}" target="_blank" rel="noopener noreferrer">${escapeHtml(candidate)}</a>`;
      if (!seenHref.has(parsed.href)) {
        seenHref.add(parsed.href);
        const pathLabel =
          (parsed.pathname === "/" ? "" : parsed.pathname) + (parsed.search || "") + (parsed.hash || "");
        links.push({
          href: parsed.href,
          host: parsed.hostname.replace(/^www\./, ""),
          path: pathLabel || parsed.pathname || "/",
        });
      }
    } else {
      html += escapeHtml(candidate);
    }

    html += escapeHtml(trailing);
    lastIndex = start + match[0].length;
  }

  html += escapeHtml(raw.slice(lastIndex));
  return { html, links };
}

/**
 * Renders a single-line, XSS-safe Flat Metro code block with syntax highlighting, optional
 * filename/title, line counter, Wrap toggle, Copy button, and sibling line-number gutter.
 */
export function renderCodeBlockHtml(rawCode, rawInfo = "") {
  const code = String(rawCode ?? "");
  const { lang, displayLang, title } = normalizeCodeBlockInfo(rawInfo);
  const highlighted = highlightCodeToHtml(code, lang);
  const lineCount = code.length === 0 ? 1 : code.split("\n").length;
  const linesLabel = lineCount === 1 ? "1 line" : `${lineCount} lines`;
  const titleHtml = title
    ? `<span class="chat-code-title" title="${escapeHtml(title)}">${escapeHtml(title)}</span>`
    : "";
  let gutterHtml = "";
  if (lineCount >= 2) {
    const nums = [];
    for (let n = 1; n <= lineCount; n++) {
      nums.push(`<span>${n}</span>`);
    }
    gutterHtml = `<div class="chat-code-gutter" aria-hidden="true">${nums.join("")}</div>`;
  }
  return (
    `<div class="chat-code-block" data-code-lang="${escapeHtml(lang)}">` +
    `<div class="chat-code-head">` +
    `<div class="chat-code-meta"><span class="chat-code-lang">${escapeHtml(displayLang)}</span>${titleHtml}<span class="chat-code-lines">${linesLabel}</span></div>` +
    `<div class="chat-code-actions"><button type="button" class="chat-code-action-btn" data-chat-wrap-code aria-pressed="false" title="Toggle line wrapping">Wrap</button><button type="button" class="chat-code-copy-btn" data-chat-copy-code aria-label="Copy code">Copy</button></div>` +
    `</div>` +
    `<div class="chat-code-body">${gutterHtml}<pre class="chat-code-pre"><code>${highlighted}</code></pre></div>` +
    `</div>`
  );
}

/**
 * Splits normalized text into `{ type: "text", value }` and `{ type: "code", info, code }`
 * segments supporting both backtick (```) and tilde (~~~) fences (3+ chars), up to 3 leading
 * spaces on opening/closing fence lines, single-line backtick fences, and graceful unclosed fences.
 */
function parseFencedCodeSegments(text) {
  const normalized = String(text ?? "").replace(/\r\n?/g, "\n");
  const segments = [];
  const n = normalized.length;
  let plainBuf = [];
  let pos = 0;

  const flushPlain = () => {
    if (plainBuf.length > 0) {
      segments.push({ type: "text", value: plainBuf.join("") });
      plainBuf = [];
    }
  };

  while (pos < n) {
    const nlIdx = normalized.indexOf("\n", pos);
    const lineEnd = nlIdx === -1 ? n : nlIdx;
    const line = normalized.slice(pos, lineEnd);

    // 1. Standard line-start backtick or tilde fence (with up to 3 leading spaces)
    const openMatch = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (openMatch) {
      const fenceStr = openMatch[1];
      const fenceChar = fenceStr[0];
      const fenceLen = fenceStr.length;
      const openInfo = openMatch[2];

      // Single-line backtick fence e.g. ```const x = 1;```
      const inlineCloseIdx = fenceChar === "`" ? openInfo.indexOf(fenceStr) : -1;
      if (inlineCloseIdx !== -1) {
        flushPlain();
        segments.push({ type: "code", info: "", code: openInfo.slice(0, inlineCloseIdx) });
        const afterInline = openInfo.slice(inlineCloseIdx + fenceLen);
        if (afterInline) plainBuf.push(afterInline);
        if (nlIdx !== -1) plainBuf.push("\n");
        pos = nlIdx === -1 ? n : nlIdx + 1;
        continue;
      }

      flushPlain();
      const bodyStart = nlIdx === -1 ? n : nlIdx + 1;
      let searchPos = bodyStart;
      let closeStart = -1;
      let nextPos = n;

      while (searchPos <= n) {
        const cNl = normalized.indexOf("\n", searchPos);
        const cLineEnd = cNl === -1 ? n : cNl;
        const cLine = normalized.slice(searchPos, cLineEnd);
        const closeMatch = cLine.match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
        if (closeMatch && closeMatch[1][0] === fenceChar && closeMatch[1].length >= fenceLen) {
          closeStart = searchPos;
          nextPos = cNl === -1 ? n : cNl + 1;
          break;
        }
        if (cNl === -1) break;
        searchPos = cNl + 1;
      }

      let rawCode =
        closeStart !== -1
          ? normalized.slice(bodyStart, closeStart)
          : normalized.slice(bodyStart);
      if (rawCode.endsWith("\n")) {
        rawCode = rawCode.slice(0, -1);
      }
      segments.push({ type: "code", info: openInfo, code: rawCode });
      pos = nextPos;
      continue;
    }

    // 2. Mid-line backtick fence fallback (e.g. "Code: ```python\n...")
    const midTick = line.indexOf("```");
    if (midTick > 0) {
      const prefix = line.slice(0, midTick);
      let tickEnd = midTick;
      while (tickEnd < line.length && line[tickEnd] === "`") tickEnd++;
      const fenceLen = tickEnd - midTick;
      const fenceStr = "`".repeat(fenceLen);
      const openInfo = line.slice(tickEnd);
      const inlineCloseIdx = openInfo.indexOf(fenceStr);

      if (inlineCloseIdx !== -1) {
        plainBuf.push(prefix);
        flushPlain();
        segments.push({ type: "code", info: "", code: openInfo.slice(0, inlineCloseIdx) });
        const afterInline = openInfo.slice(inlineCloseIdx + fenceLen);
        if (afterInline) plainBuf.push(afterInline);
        if (nlIdx !== -1) plainBuf.push("\n");
        pos = nlIdx === -1 ? n : nlIdx + 1;
        continue;
      }

      if (nlIdx !== -1) {
        plainBuf.push(prefix);
        flushPlain();
        const bodyStart = nlIdx + 1;
        let searchPos = bodyStart;
        let closeStart = -1;
        let nextPos = n;
        while (searchPos <= n) {
          const cNl = normalized.indexOf("\n", searchPos);
          const cLineEnd = cNl === -1 ? n : cNl;
          const cLine = normalized.slice(searchPos, cLineEnd);
          const closeMatch = cLine.match(/^ {0,3}(`{3,})[ \t]*$/);
          if (closeMatch && closeMatch[1].length >= fenceLen) {
            closeStart = searchPos;
            nextPos = cNl === -1 ? n : cNl + 1;
            break;
          }
          if (cNl === -1) break;
          searchPos = cNl + 1;
        }
        let rawCode =
          closeStart !== -1
            ? normalized.slice(bodyStart, closeStart)
            : normalized.slice(bodyStart);
        if (rawCode.endsWith("\n")) {
          rawCode = rawCode.slice(0, -1);
        }
        segments.push({ type: "code", info: openInfo, code: rawCode });
        pos = nextPos;
        continue;
      }
    }

    plainBuf.push(line);
    if (nlIdx !== -1) plainBuf.push("\n");
    pos = nlIdx === -1 ? n : nlIdx + 1;
  }

  flushPlain();
  return segments;
}

function pushUniqueExtractedLink(rawUrl, allLinks, seenHref) {
  let parsed = null;
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "http:" || u.protocol === "https:") {
      parsed = u;
    }
  } catch {
    parsed = null;
  }
  if (!parsed) return null;
  if (!seenHref.has(parsed.href)) {
    seenHref.add(parsed.href);
    const pathLabel =
      (parsed.pathname === "/" ? "" : parsed.pathname) + (parsed.search || "") + (parsed.hash || "");
    allLinks.push({
      href: parsed.href,
      host: parsed.hostname.replace(/^www\./, ""),
      path: pathLabel || parsed.pathname || "/",
    });
  }
  return parsed;
}

function applyChatInlineEmphasis(escapedText) {
  if (!escapedText) return "";
  let s = escapedText;
  // Bold + italic (***text***)
  s = s.replace(/\*\*\*(?=\S)([\s\S]*?\S)\*\*\*/g, "<strong><em>$1</em></strong>");
  // Bold (**text** or word-bounded __text__)
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/(^|[^A-Za-z0-9_])__(?=\S)([^\n]*?\S)__(?=$|[^A-Za-z0-9_])/g, "$1<strong>$2</strong>");
  // Strikethrough (~~text~~)
  s = s.replace(/~~(?=\S)([^\n]*?\S)~~/g, '<del class="chat-md-del">$1</del>');
  // Italic (*text* or word-bounded _text_ — never breaks `2 * 3 * 4` or `snake_case_name`)
  s = s.replace(/(^|[^*\\])\*(?=\S)([^*\n]*?\S)\*(?!\*)/g, "$1<em>$2</em>");
  s = s.replace(/(^|[^A-Za-z0-9_\\])_(?=\S)([^_\n]*?\S)_(?=$|[^A-Za-z0-9_])/g, "$1<em>$2</em>");
  return s;
}

function formatChatInlineMarkdown(text, allLinks, seenHref) {
  if (!text) return "";
  const tokens = [];
  const stash = (html) => {
    const idx = tokens.length;
    tokens.push(html);
    return `\u0000CHMD${idx}\u0000`;
  };

  // 1. Stash inline code spans (`code` or ``code with `tick` ``) first so code stays literal & never linkifies
  let src = text.replace(/``([^\n]+?)``|`([^`\n]+)`/g, (_, dbl, sgl) => {
    const inner = dbl !== undefined ? dbl.trim() : sgl;
    return stash(`<code class="chat-inline-code">${escapeHtml(inner)}</code>`);
  });

  // 2. Stash backslash-escaped Markdown punctuation (`\*`, `\_`, `\~`, `\[`, `\]`, `` \` ``)
  src = src.replace(/\\([\\`*_{}\[\]()#+\-.!~|])/g, (_, ch) => stash(escapeHtml(ch)));

  // 3. Stash Markdown links `[label](https://...)` with balanced-paren URL support & strict http(s) allowlist
  src = src.replace(
    /\[([^\]\n]+)\]\((https?:\/\/(?:[^\s()<>]+|\([^\s()<>]*\))+)\)/gi,
    (full, label, rawUrl) => {
      const parsed = pushUniqueExtractedLink(rawUrl.trim(), allLinks, seenHref);
      if (!parsed) return full;
      const safeHref = escapeHtml(parsed.href);
      const labelHtml = applyChatInlineEmphasis(escapeHtml(label));
      return stash(
        `<a class="chat-link" href="${safeHref}" target="_blank" rel="noopener noreferrer">${labelHtml}</a>`
      );
    }
  );

  // 4. Linkify remaining bare URLs (also HTML-escapes all raw text for strict XSS safety)
  const { html: linkedHtml, links } = extractAndLinkify(src);
  for (const lnk of links) {
    if (lnk && lnk.href && !seenHref.has(lnk.href)) {
      seenHref.add(lnk.href);
      allLinks.push(lnk);
    }
  }

  // 5. Stash bare <a> tags before applying emphasis so `_` or `*` inside URLs/attributes never transform
  const withStashedLinks = linkedHtml.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, (aTag) => stash(aTag));

  // 6. Apply bold, italic, and strikethrough on safely escaped text
  let out = applyChatInlineEmphasis(withStashedLinks);

  // 7. Restore tokens (two passes in case an escaped char or inline code sat inside a Markdown link label)
  for (let pass = 0; pass < 2 && tokens.length > 0 && out.includes("\u0000CHMD"); pass++) {
    out = out.replace(/\u0000CHMD(\d+)\u0000/g, (_, idx) => tokens[Number(idx)] ?? "");
  }
  return out;
}

function splitMarkdownTableRow(line) {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) trimmed = trimmed.slice(0, -1);
  const cells = [];
  let cur = "";
  let inCode = false;
  for (let i = 0; i < trimmed.length; i++) {
    const ch = trimmed[i];
    if (ch === "\\" && i + 1 < trimmed.length && trimmed[i + 1] === "|") {
      cur += "|";
      i++;
      continue;
    }
    if (ch === "`") {
      inCode = !inCode;
      cur += ch;
      continue;
    }
    if (ch === "|" && !inCode) {
      cells.push(cur.trim());
      cur = "";
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function parseMarkdownTableSeparator(line) {
  if (!line || !line.includes("|")) return null;
  const cells = splitMarkdownTableRow(line);
  if (cells.length < 2 && !/^\s*\|/.test(line)) return null;
  const aligns = [];
  for (const cell of cells) {
    const c = cell.trim();
    if (!/^:?-{3,}:?$/.test(c)) return null;
    if (c.startsWith(":") && c.endsWith(":")) aligns.push("center");
    else if (c.endsWith(":")) aligns.push("right");
    else aligns.push("left");
  }
  return aligns.length > 0 ? aligns : null;
}

function isMarkdownBlockStart(lines, i) {
  const line = lines[i];
  if (line === undefined) return false;
  if (/^[ \t]*$/.test(line)) return true;
  if (/^ {0,3}#{1,6}[ \t]+\S/.test(line)) return true;
  if (/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) return true;
  if (/^ {0,3}>/.test(line)) return true;
  if (/^[ \t]*[-*+][ \t]+\S/.test(line)) return true;
  if (/^[ \t]*\d{1,4}[.)][ \t]+\S/.test(line)) return true;
  if (line.includes("|") && i + 1 < lines.length && parseMarkdownTableSeparator(lines[i + 1])) {
    return true;
  }
  return false;
}

function parseMarkdownListBlock(lines, startIdx, allLinks, seenHref) {
  const listMatchRe = /^([ \t]*)(?:([-*+])|(\d{1,4})[.)])[ \t]+([\s\S]*)$/;
  const firstMatch = lines[startIdx].match(listMatchRe);
  if (!firstMatch) return null;

  const normalizeIndent = (ws) => ws.replace(/\t/g, "  ").length;
  const rootIndent = normalizeIndent(firstMatch[1]);
  const rootOrdered = Boolean(firstMatch[3]);
  const items = [];
  let i = startIdx;

  while (i < lines.length) {
    const line = lines[i];
    if (/^[ \t]*$/.test(line)) break;
    const m = line.match(listMatchRe);
    if (!m) break;
    const indent = normalizeIndent(m[1]);
    const isOrdered = Boolean(m[3]);
    if (indent < rootIndent) break;
    if (indent === rootIndent && isOrdered !== rootOrdered) break;
    items.push({
      indent,
      ordered: isOrdered,
      startNum: isOrdered ? Number(m[3]) : 1,
      raw: m[4],
    });
    i++;
  }

  // Render flat-or-nested list recursively by indent depth
  const renderLevel = (idx, baseIndent) => {
    const ordered = items[idx].ordered;
    const tag = ordered ? "ol" : "ul";
    const startAttr = ordered && items[idx].startNum !== 1 ? ` start="${items[idx].startNum}"` : "";
    const liHtml = [];
    let cur = idx;

    while (cur < items.length) {
      const it = items[cur];
      if (it.indent < baseIndent) break;
      if (it.indent === baseIndent && it.ordered !== ordered) break;

      let contentHtml = "";
      let liClass = "chat-md-li";
      const taskMatch = !ordered ? it.raw.match(/^\[([ xX])\][ \t]+([\s\S]*)$/) : null;
      if (taskMatch) {
        const checked = taskMatch[1].toLowerCase() === "x";
        liClass += " is-task";
        contentHtml =
          `<span class="chat-md-check${checked ? " is-checked" : ""}" aria-label="${checked ? "checked" : "unchecked"}">${checked ? "✓" : ""}</span>` +
          `<span class="chat-md-task-text">${formatChatInlineMarkdown(taskMatch[2], allLinks, seenHref)}</span>`;
      } else {
        contentHtml = formatChatInlineMarkdown(it.raw, allLinks, seenHref);
      }

      cur++;
      let nestedHtml = "";
      while (cur < items.length && items[cur].indent > baseIndent) {
        const sub = renderLevel(cur, items[cur].indent);
        nestedHtml += sub.html;
        cur = sub.next;
      }
      liHtml.push(`<li class="${liClass}">${contentHtml}${nestedHtml}</li>`);
    }

    return {
      html: `<${tag} class="chat-md-list is-${tag}"${startAttr}>${liHtml.join("")}</${tag}>`,
      next: cur,
    };
  };

  const rendered = renderLevel(0, rootIndent);
  return { html: rendered.html, nextIdx: i };
}

function renderMarkdownBlocks(lines, allLinks, seenHref, { wrapSingleParagraph = false, depth = 0 } = {}) {
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (/^[ \t]*$/.test(line)) {
      i++;
      continue;
    }

    // 1. ATX Heading (# .. ######)
    const headingMatch = line.match(/^ {0,3}(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/);
    if (headingMatch) {
      const level = Math.min(4, headingMatch[1].length);
      const tag = `h${Math.min(6, level + 2)}`;
      const inner = formatChatInlineMarkdown(headingMatch[2].trim(), allLinks, seenHref);
      blocks.push({
        kind: "block",
        html: `<${tag} class="chat-md-h chat-md-h${level}">${inner}</${tag}>`,
      });
      i++;
      continue;
    }

    // 2. Horizontal Rule (---, ***, ___)
    if (/^ {0,3}(?:(?:-[ \t]*){3,}|(?:\*[ \t]*){3,}|(?:_[ \t]*){3,})$/.test(line)) {
      blocks.push({ kind: "block", html: '<hr class="chat-md-hr" />' });
      i++;
      continue;
    }

    // 3. GFM Table
    if (line.includes("|") && i + 1 < lines.length) {
      const aligns = parseMarkdownTableSeparator(lines[i + 1]);
      if (aligns) {
        const headerCells = splitMarkdownTableRow(line);
        const colCount = Math.max(headerCells.length, aligns.length);
        const thHtml = [];
        for (let c = 0; c < colCount; c++) {
          const align = aligns[c] || "left";
          const alignCls = align !== "left" ? ` style="text-align:${align}"` : "";
          thHtml.push(`<th${alignCls}>${formatChatInlineMarkdown(headerCells[c] || "", allLinks, seenHref)}</th>`);
        }
        i += 2;
        const bodyRows = [];
        while (i < lines.length && lines[i].includes("|") && !/^[ \t]*$/.test(lines[i])) {
          const rowCells = splitMarkdownTableRow(lines[i]);
          const tdHtml = [];
          for (let c = 0; c < colCount; c++) {
            const align = aligns[c] || "left";
            const alignCls = align !== "left" ? ` style="text-align:${align}"` : "";
            tdHtml.push(`<td${alignCls}>${formatChatInlineMarkdown(rowCells[c] || "", allLinks, seenHref)}</td>`);
          }
          bodyRows.push(`<tr>${tdHtml.join("")}</tr>`);
          i++;
        }
        const tbodyHtml = bodyRows.length > 0 ? `<tbody>${bodyRows.join("")}</tbody>` : "";
        blocks.push({
          kind: "block",
          html: `<div class="chat-md-table-wrap"><table class="chat-md-table"><thead><tr>${thHtml.join("")}</tr></thead>${tbodyHtml}</table></div>`,
        });
        continue;
      }
    }

    // 4. Blockquote (> ...)
    if (/^ {0,3}>/.test(line)) {
      const quoteLines = [];
      while (i < lines.length && /^ {0,3}>/.test(lines[i])) {
        quoteLines.push(lines[i].replace(/^ {0,3}>[ \t]?/, ""));
        i++;
      }
      const innerHtml =
        depth < 4
          ? renderMarkdownBlocks(quoteLines, allLinks, seenHref, {
              wrapSingleParagraph: true,
              depth: depth + 1,
            }).html
          : quoteLines.map((l) => formatChatInlineMarkdown(l, allLinks, seenHref)).join("<br>");
      blocks.push({
        kind: "block",
        html: `<blockquote class="chat-md-quote">${innerHtml}</blockquote>`,
      });
      continue;
    }

    // 5. Lists (unordered, ordered, nested, task lists)
    if (/^[ \t]*(?:[-*+]|\d{1,4}[.)])[ \t]+\S/.test(line)) {
      const listParsed = parseMarkdownListBlock(lines, i, allLinks, seenHref);
      if (listParsed) {
        blocks.push({ kind: "block", html: listParsed.html });
        i = listParsed.nextIdx;
        continue;
      }
    }

    // 6. Paragraph lines (until blank line or next block construct)
    const paraLines = [];
    while (i < lines.length) {
      if (paraLines.length > 0 && isMarkdownBlockStart(lines, i)) break;
      paraLines.push(lines[i]);
      i++;
    }
    const inlineHtml = paraLines
      .map((l) => formatChatInlineMarkdown(l, allLinks, seenHref))
      .join("<br>");
    blocks.push({ kind: "para", html: inlineHtml });
  }

  const hasBlock = blocks.some((b) => b.kind === "block") || blocks.length > 1;
  if (!hasBlock && !wrapSingleParagraph) {
    return { html: blocks.length === 1 ? blocks[0].html : "", hasBlocks: false };
  }
  const html = blocks
    .map((b) => (b.kind === "para" ? `<p class="chat-md-p">${b.html}</p>` : b.html))
    .join("");
  return { html, hasBlocks: blocks.length > 0 };
}

/**
 * Formats a chat message payload with XSS-safe Markdown:
 * - Fenced syntax-highlighted code blocks (``` or ~~~) & inline `code`
 * - Headings (# .. ####), bold, italic, strikethrough, [links](https://...), bare URLs
 * - Bulleted, numbered, nested, and task lists (- [x] / - [ ])
 * - Blockquotes (> ...), GFM tables (| a | b |), and horizontal rules (---)
 * Strictly preserves URL & Watch Together link card extraction outside code blocks.
 */
export function formatChatTextPayload(text) {
  const raw = String(text ?? "");
  if (!raw) return { html: "", links: [] };

  const segs =
    raw.includes("`") || raw.includes("~~~")
      ? parseFencedCodeSegments(raw)
      : [{ type: "plain", value: raw.replace(/\r\n?/g, "\n") }];

  const hasCodeBlock = segs.some((s) => s.type === "code");
  const allLinks = [];
  const seenHref = new Set();
  const out = [];
  let hadBlockBefore = false;

  for (let idx = 0; idx < segs.length; idx++) {
    const seg = segs[idx];
    if (seg.type === "code") {
      out.push(renderCodeBlockHtml(seg.code, seg.info));
      hadBlockBefore = true;
    } else {
      let val = seg.value;
      if (hadBlockBefore && val.startsWith("\n")) {
        val = val.slice(1);
      }
      const nextIsCode = idx + 1 < segs.length && segs[idx + 1].type === "code";
      if (nextIsCode && val.endsWith("\n")) {
        val = val.slice(0, -1);
      }
      if (val) {
        const lines = val.split("\n");
        const rendered = renderMarkdownBlocks(lines, allLinks, seenHref, {
          wrapSingleParagraph: hasCodeBlock,
        });
        if (rendered.html) {
          out.push(rendered.html);
        }
      }
    }
  }

  return { html: out.join(""), links: allLinks };
}

const TRANSIENT_WAKE_STATUSES = new Set([
  "waiting ha",
  "offline",
  "listening...",
  "thinking...",
  "speaking",
  "muted",
  "button only",
  "wake ready",
]);

function normalizeAiLabelText(raw, fallback = "AI") {
  const clean = stripBotEmojis(String(raw ?? "")).trim();
  if (!clean) return fallback;
  if (/^(home\s+assistant|assist)$/i.test(clean)) return "AI";
  return clean.replace(/\bhome\s+assistant\b/gi, "AI");
}

/**
 * Returns true if a bot card payload belongs to an AI voice/chat assistant bot.
 */
export function isAssistantBotCard(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  const card =
    payload.card && typeof payload.card === "object" && !Array.isArray(payload.card)
      ? payload.card
      : payload;
  if (card.assistantMeta && typeof card.assistantMeta === "object" && !Array.isArray(card.assistantMeta)) {
    return true;
  }
  const rawVc =
    card.voiceControls && typeof card.voiceControls === "object" && !Array.isArray(card.voiceControls)
      ? card.voiceControls
      : null;
  if (
    rawVc &&
    Array.isArray(rawVc.buttons) &&
    rawVc.buttons.some((b) => String(b?.id || b?.actionId || "").trim().toLowerCase() === "ha:listen")
  ) {
    return true;
  }
  if (typeof card.subtitle === "string" && /home\s+assistant|ai\s+voice/i.test(card.subtitle)) {
    return true;
  }
  return false;
}

/**
 * Normalizes AI assistant bot cards (including legacy v36-v43 Home Assistant cards) so
 * no Home Assistant / Wyoming / Assist wording or in-card Ask input appears in chat.
 */
export function normalizeAssistantCardPayload(payload) {
  if (!isAssistantBotCard(payload)) return payload;
  const next = { ...payload };
  if (typeof next.title === "string") {
    next.title = normalizeAiLabelText(next.title, "AI");
  }
  if (typeof next.subtitle === "string" && /home\s+assistant/i.test(next.subtitle)) {
    next.subtitle = "AI VOICE";
  }
  if (typeof next.text === "string" && /home\s+assistant/i.test(next.text)) {
    next.text = next.text.replace(/\bHome\s+Assistant\b/gi, "AI");
  }
  if (next.icon === "home") {
    next.icon = "ai";
  }
  if (typeof next.badge === "string" && /^waiting\s+ha$/i.test(next.badge.trim())) {
    next.badge = "OFFLINE";
  }
  if (next.assistantMeta && typeof next.assistantMeta === "object" && !Array.isArray(next.assistantMeta)) {
    const am = { ...next.assistantMeta };
    if (typeof am.pipelineName === "string") {
      am.pipelineName = normalizeAiLabelText(am.pipelineName, "");
    }
    if (typeof am.name === "string") {
      am.name = normalizeAiLabelText(am.name, "AI");
    }
    next.assistantMeta = am;
  }
  if (typeof next.footer === "string") {
    next.footer = next.footer
      .replace(/^Wyoming\s*:\s*\d+\s*·\s*/i, "")
      .replace(/\bHome\s+Assistant\b/gi, "AI")
      .trim();
  }
  if (next.voiceControls && typeof next.voiceControls === "object") {
    const vc = { ...next.voiceControls };
    if (typeof vc.status === "string" && /^waiting\s+ha$/i.test(vc.status.trim())) {
      vc.status = "Offline";
    }
    next.voiceControls = vc;
  }
  if (Array.isArray(next.blocks)) {
    next.blocks = next.blocks
      .filter((blk) => {
        if (!blk || typeof blk !== "object") return false;
        if (blk.type === "input") {
          const bid = String(blk.id || blk.actionId || "").trim().toLowerCase();
          if (bid === "ha:ask_input") return false;
        }
        return true;
      })
      .map((blk) => {
        if (blk.type === "stats" && Array.isArray(blk.items)) {
          return {
            ...blk,
            items: blk.items.map((it) =>
              it && typeof it === "object" && /^satellite$/i.test(String(it.label || "").trim())
                ? { ...it, label: "Status" }
                : it
            ),
          };
        }
        if (blk.type === "callout" && /^last\s+exchange$/i.test(String(blk.title || "").trim())) {
          return { ...blk, icon: blk.icon === "mic" ? "ai" : blk.icon };
        }
        return blk;
      });
  }
  return next;
}

/**
 * Parses a "Last Exchange" callout block into structured `{ speaker, prompt, responder, response }`
 * supporting both structured `blk.exchange` (v44+) and legacy single-string callouts (v36-v43).
 */
export function parseLastExchangeBlock(blk) {
  if (!blk || typeof blk !== "object") return null;
  if (blk.exchange && typeof blk.exchange === "object" && !Array.isArray(blk.exchange)) {
    const speaker = stripBotEmojis(String(blk.exchange.speaker || "User")).trim() || "User";
    const prompt = String(blk.exchange.prompt || "").trim();
    const responder = normalizeAiLabelText(blk.exchange.responder || "AI", "AI");
    const response = String(blk.exchange.response || "").trim();
    if (!prompt && !response) return null;
    return { speaker, prompt, responder, response };
  }
  const title = stripBotEmojis(String(blk.title || "")).trim();
  if (!/^last\s+exchange$/i.test(title) || typeof blk.text !== "string") return null;

  const raw = blk.text.trim();
  if (!raw) return null;

  // Match `**Speaker:** <prompt>` and/or `**Assist|AI:** <response>` separated by newline or space
  const responderRe = /(?:^|\n|\s+)\*\*(Assist|AI|Home Assistant):\*\*\s*([\s\S]*)$/i;
  const respMatch = raw.match(responderRe);
  let beforeResp = raw;
  let responder = "AI";
  let response = "";
  if (respMatch) {
    beforeResp = raw.slice(0, respMatch.index).trim();
    responder = normalizeAiLabelText(respMatch[1], "AI");
    response = (respMatch[2] || "").trim();
  }

  let speaker = "User";
  let prompt = "";
  if (beforeResp) {
    const reqMatch = beforeResp.match(/^\*\*([^*\n:]{1,40}):\*\*\s*([\s\S]*)$/);
    if (reqMatch) {
      speaker = stripBotEmojis(reqMatch[1]).trim() || "User";
      prompt = (reqMatch[2] || "").trim();
    } else {
      prompt = beforeResp;
    }
  }
  if (!prompt && !response) return null;
  return { speaker, prompt, responder, response };
}

/**
 * Returns true if a CRDT log message is a background state/control record that should NOT be
 * rendered as a visible persistent card in the chat feed (e.g., the AI assistant's state record,
 * whose controls already live in the voice channel, room timers bar, and composer).
 * Still kept in `this.logMessages` so `detectRoomAssistant`, `extractPeerVoiceControls`,
 * `extractActiveRoomTimers`, and Raw JSON inspection work seamlessly (including with legacy bots).
 */
export function isHiddenChatMessage(m) {
  if (!m || typeof m !== "object") return false;
  if (m.type !== "bot" && m.type !== "bot_message") return false;
  const payload = m.payload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return false;
  if (payload.chatHidden === true) return true;
  return isAssistantBotCard(payload);
}

/**
 * Returns true if a visible chat/bot message belongs to the AI assistant view
 * (`/ai` prompts and AI responses). Hidden background AI state records are excluded.
 */
export function isAiRelatedMessage(m, assistantPeerId = "") {
  if (!m || typeof m !== "object" || m.deleted) return false;
  if (isHiddenChatMessage(m)) return false;
  if (m.type === "bot" || m.type === "bot_message") {
    if (assistantPeerId && m.author === assistantPeerId) return true;
    return isAssistantBotCard(m.payload);
  }
  if (m.type === "chat" && m.payload && typeof m.payload === "object") {
    if (m.payload.assistant || (m.payload.replyTo && m.payload.replyTo.pipeline)) return true;
    if (assistantPeerId && m.author === assistantPeerId) return true;
    if (typeof m.payload.text === "string" && parseChatCommandPrefix(m.payload.text)) return true;
  }
  return false;
}

/**
 * Resolves the user prompt text to repeat inside an AI chat reply message.
 * Uses `replyTo.prompt` when present (v44+ bot), or falls back to locating the most recent
 * matching `/ai` prompt message before `replyMsgId` in `messages` (legacy v36-v43 bot).
 */
export function findPromptForAssistantReply(messages, replyMsgId, replyTo) {
  if (replyTo && typeof replyTo.prompt === "string" && replyTo.prompt.trim()) {
    return replyTo.prompt.trim();
  }
  if (!Array.isArray(messages) || messages.length === 0) return "";
  let endIdx = messages.length - 1;
  if (replyMsgId) {
    const idx = messages.findIndex((m) => m && m.id === replyMsgId);
    if (idx >= 0) endIdx = idx - 1;
  }
  const targetName = String(replyTo?.toName || "").trim().toLowerCase();
  let fallbackPrompt = "";
  const minIdx = Math.max(0, endIdx - 25);
  for (let i = endIdx; i >= minIdx; i--) {
    const m = messages[i];
    if (!m || m.type !== "chat" || typeof m.payload?.text !== "string") continue;
    if (m.payload.assistant) continue;
    const parsed = parseChatCommandPrefix(m.payload.text);
    if (!parsed || !parsed.isAssistantPrompt || !parsed.rest) continue;
    if (!fallbackPrompt) fallbackPrompt = parsed.rest;
    const authorLow = String(m.authorName || "").trim().toLowerCase();
    if (!targetName || authorLow === targetName) {
      return parsed.rest;
    }
  }
  return fallbackPrompt;
}

/**
 * Inspects connected peers and latest non-deleted bot cards to detect an active room
 * AI bot (via `card.assistantMeta` or `ha:listen` in `card.voiceControls`).
 */
export function detectRoomAssistant(messages, peers) {
  if (!Array.isArray(messages) || messages.length === 0) return null;

  const hasPeersFilter = Array.isArray(peers);
  const peerById = new Map();
  if (hasPeersFilter) {
    for (const p of peers) {
      if (p && typeof p === "object" && p.peerId) {
        peerById.set(p.peerId, p);
      }
    }
    if (peerById.size === 0) return null;
  }

  let deletedIds = null;
  for (let i = 0; i < messages.length; i++) {
    const m = messages[i];
    if (m && m.type === "msg-delete" && typeof m.payload?.targetId === "string") {
      if (!deletedIds) deletedIds = new Set();
      deletedIds.add(m.payload.targetId);
    }
  }

  const seenAuthors = new Set();
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (!m || typeof m !== "object" || m.deleted) continue;
    if (deletedIds && m.id && deletedIds.has(m.id)) continue;
    if (m.type !== "bot" && m.type !== "bot_message") continue;
    if (!m.payload || typeof m.payload !== "object" || Array.isArray(m.payload)) continue;

    const peerId = typeof m.author === "string" ? m.author : "";
    if (!peerId) continue;
    if (hasPeersFilter && !peerById.has(peerId)) continue;

    const card =
      m.payload.card && typeof m.payload.card === "object" && !Array.isArray(m.payload.card)
        ? m.payload.card
        : m.payload;

    const meta =
      card.assistantMeta &&
      typeof card.assistantMeta === "object" &&
      !Array.isArray(card.assistantMeta)
        ? card.assistantMeta
        : null;
    const rawVc =
      card.voiceControls &&
      typeof card.voiceControls === "object" &&
      !Array.isArray(card.voiceControls)
        ? card.voiceControls
        : null;
    const hasHaListenBtn = Boolean(
      rawVc &&
        Array.isArray(rawVc.buttons) &&
        rawVc.buttons.some((b) => {
          const bid = String(b?.id || b?.actionId || "").trim().toLowerCase();
          return bid === "ha:listen";
        })
    );

    if (!meta && !hasHaListenBtn) continue;
    if (seenAuthors.has(peerId)) continue;
    seenAuthors.add(peerId);

    const peerInfo = peerById.get(peerId) || null;
    const rawName =
      (peerInfo && peerInfo.authorName) ||
      (typeof card.title === "string" && card.title) ||
      m.authorName ||
      "AI";
    const name = normalizeAiLabelText(rawName, "AI").slice(0, 40).trim() || "AI";

    const pipelineName = meta && typeof meta.pipelineName === "string"
      ? normalizeAiLabelText(meta.pipelineName, "").slice(0, 40).trim()
      : "";

    let wakeWordLabel =
      meta && typeof meta.wakeWordLabel === "string"
        ? stripBotEmojis(meta.wakeWordLabel).slice(0, 40).trim()
        : "";
    if (!wakeWordLabel && rawVc && typeof rawVc.status === "string") {
      const candidate = stripBotEmojis(rawVc.status).slice(0, 40).trim();
      if (candidate && !TRANSIENT_WAKE_STATUSES.has(candidate.toLowerCase())) {
        wakeWordLabel = candidate;
      }
    }

    const rawCmds =
      meta && Array.isArray(meta.commands) && meta.commands.length > 0
        ? meta.commands
        : ["/ai", "/listen"];
    const commands = rawCmds
      .map((c) => String(c || "").trim())
      .filter((c) => /^[/!][a-z0-9_-]{1,20}$/i.test(c))
      .slice(0, 6);

    return {
      peerId,
      msgId: m.id || "",
      name,
      pipelineName,
      wakeWordLabel,
      commands: commands.length > 0 ? commands : ["/ai", "/listen"],
    };
  }

  return null;
}

/**
 * Recognizes leading assistant/voice slash & bang commands (`/ai`, `!ai`, `/assist`, `!assist`,
 * `/listen`, `!listen`, plus legacy `/ha`, `!ha`) in normal chat messages.
 */
export function parseChatCommandPrefix(text) {
  const raw = String(text ?? "");
  const m = raw.match(/^\s*([/!])(ai|assist|listen|ha)(?:\s+([\s\S]*))?$/i);
  if (!m) return null;
  const prefix = m[1];
  const word = m[2].toLowerCase();
  const cmd = `${prefix}${word}`;
  const rest = (m[3] || "").trim();
  const isAssistantPrompt = (word === "ai" || word === "assist" || word === "ha") && rest.length > 0;
  return {
    cmd,
    displayCmd: cmd,
    rest,
    isAssistantPrompt,
  };
}

/**
 * Computes filtered slash-command suggestions for the chat composer popover.
 */
export function getSlashCommandSuggestions(
  inputText,
  { assistant = null, warframeEnabled = false } = {}
) {
  const raw = String(inputText ?? "");
  if (!/^\/[a-z0-9_-]*$/i.test(raw)) return [];

  const q = raw.toLowerCase();
  const candidates = [];

  if (assistant && typeof assistant === "object") {
    const name = normalizeAiLabelText(assistant.name || "AI", "AI").trim() || "AI";
    const pipe = normalizeAiLabelText(assistant.pipelineName || "", "").trim();
    const pipeSuffix = pipe && pipe.toLowerCase() !== name.toLowerCase() ? ` (${pipe})` : "";
    candidates.push(
      {
        command: "/ai ",
        label: "/ai <message>",
        desc: `Ask ${name}${pipeSuffix} — answers in voice + chat`,
        submit: false,
        enterAgentMode: true,
        icon: "ai",
        keywords: ["/ai", "/assist", "/ha"],
      },
      {
        command: "/listen",
        label: "/listen",
        desc: "Start listening in voice channel right now",
        submit: true,
        icon: "mic",
        keywords: ["/listen"],
      }
    );
  }

  if (warframeEnabled) {
    candidates.push({
      command: "!wf",
      label: "!wf",
      desc: "Show or refresh Warframe Worldstate card",
      submit: true,
      icon: "bolt",
      keywords: ["/wf", "/warframe"],
    });
  }

  return candidates
    .filter((item) => {
      if (q === "/") return true;
      return (
        item.command.trim().toLowerCase().startsWith(q) ||
        item.keywords.some((kw) => kw.startsWith(q))
      );
    })
    .map(({ command, label, desc, submit, icon, enterAgentMode }) => ({
      command,
      label,
      desc,
      submit,
      icon,
      ...(enterAgentMode ? { enterAgentMode: true } : {}),
    }));
}

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not decode pasted image"));
    };
    img.src = url;
  });
}

async function compressImageFile(file, maxChars = 54000) {
  const img = await loadImageFromFile(file);
  const origW = img.naturalWidth || img.width || 1;
  const origH = img.naturalHeight || img.height || 1;

  const attempts = [
    { maxDim: 880, quality: 0.8 },
    { maxDim: 760, quality: 0.68 },
    { maxDim: 620, quality: 0.56 },
    { maxDim: 480, quality: 0.46 },
    { maxDim: 360, quality: 0.38 },
  ];

  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context unavailable");
  }

  let best = null;
  for (const { maxDim, quality } of attempts) {
    const scale = Math.min(1, maxDim / Math.max(origW, origH));
    const w = Math.max(1, Math.round(origW * scale));
    const h = Math.max(1, Math.round(origH * scale));
    canvas.width = w;
    canvas.height = h;
    ctx.clearRect(0, 0, w, h);
    ctx.drawImage(img, 0, 0, w, h);

    let dataUrl = canvas.toDataURL("image/webp", quality);
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/jpeg", quality);
    }
    best = {
      id: randomId("img"),
      kind: "image",
      animated: false,
      mime: dataUrl.startsWith("data:image/webp") ? "image/webp" : "image/jpeg",
      dataUrl,
      width: w,
      height: h,
      name: file.name || "pasted-image.webp",
      bytes: Math.round((dataUrl.length * 3) / 4),
    };
    if (dataUrl.length <= maxChars) {
      return best;
    }
  }
  return best;
}

const EXT_TO_MEDIA_MIME = Object.freeze({
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  ogv: "video/ogg",
  ogg: "video/ogg",
  mov: "video/quicktime",
});

const SUPPORTED_MEDIA_MIMES = new Set([
  "image/png",
  "image/jpeg",
  "image/jpg",
  "image/webp",
  "image/gif",
  "video/mp4",
  "video/webm",
  "video/ogg",
  "video/quicktime",
]);

function inferMediaMime(file) {
  if (!file) return null;
  const rawType = String(file.type || "").split(";")[0].trim().toLowerCase();
  if (rawType === "image/jpg") return "image/jpeg";
  if (SUPPORTED_MEDIA_MIMES.has(rawType)) return rawType;
  const name = String(file.name || "").trim().toLowerCase();
  const dot = name.lastIndexOf(".");
  if (dot >= 0) {
    const ext = name.slice(dot + 1);
    if (EXT_TO_MEDIA_MIME[ext]) return EXT_TO_MEDIA_MIME[ext];
  }
  return null;
}

function isAnimatedWebpBytes(bytes) {
  if (!bytes || bytes.length < 24) return false;
  // RIFF....WEBP containing VP8X animation flag or ANIM chunk in header
  if (
    bytes[0] !== 0x52 ||
    bytes[1] !== 0x49 ||
    bytes[2] !== 0x46 ||
    bytes[3] !== 0x46 ||
    bytes[8] !== 0x57 ||
    bytes[9] !== 0x45 ||
    bytes[10] !== 0x42 ||
    bytes[11] !== 0x50
  ) {
    return false;
  }
  for (let i = 12; i + 4 <= bytes.length; i++) {
    if (bytes[i] === 0x41 && bytes[i + 1] === 0x4e && bytes[i + 2] === 0x49 && bytes[i + 3] === 0x4d) {
      return true;
    }
  }
  return false;
}

function fileToDataUrl(file, forcedMime) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      let res = typeof reader.result === "string" ? reader.result : "";
      const comma = res.indexOf(",");
      if (comma < 0) {
        reject(new Error("Failed to read file bytes"));
        return;
      }
      if (forcedMime) {
        const b64 = res.slice(comma + 1);
        res = `data:${forcedMime};base64,${b64}`;
      }
      resolve(res);
    };
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl) {
  if (typeof dataUrl !== "string") return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const header = dataUrl.slice(0, comma);
  const mimeMatch = /^data:([^;,]+);base64$/i.exec(header);
  if (!mimeMatch) return null;
  try {
    const b64 = dataUrl.slice(comma + 1);
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new Blob([bytes], { type: mimeMatch[1] });
  } catch {
    return null;
  }
}

async function dataUrlToBlobAsync(dataUrl) {
  if (typeof dataUrl !== "string") return null;
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return null;
  const header = dataUrl.slice(0, comma);
  const mimeMatch = /^data:([^;,]+);base64$/i.exec(header);
  if (!mimeMatch) return null;
  try {
    if (typeof fetch === "function") {
      const resp = await fetch(dataUrl);
      const rawBlob = await resp.blob();
      if (rawBlob && rawBlob.size > 0) {
        return rawBlob.type === mimeMatch[1]
          ? rawBlob
          : new Blob([rawBlob], { type: mimeMatch[1] });
      }
    }
  } catch {
    // fall back to synchronous decode
  }
  return dataUrlToBlob(dataUrl);
}

function probeVideoMetadata(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.muted = true;
    video.playsInline = true;
    let done = false;
    const finish = (meta) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      try {
        video.removeAttribute("src");
        video.load();
      } catch {
        // ignore
      }
      URL.revokeObjectURL(url);
      resolve(meta);
    };
    const timer = setTimeout(() => finish({ width: 0, height: 0, duration: 0 }), 3000);
    video.onloadedmetadata = () => {
      const dur = Number.isFinite(video.duration) && video.duration > 0 ? Math.round(video.duration * 10) / 10 : 0;
      finish({
        width: video.videoWidth || 0,
        height: video.videoHeight || 0,
        duration: dur,
      });
    };
    video.onerror = () => finish({ width: 0, height: 0, duration: 0 });
    video.src = url;
  });
}

function formatMediaDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

async function prepareMediaFile(file, mime, remainingBytes) {
  if (mime.startsWith("video/")) {
    if (file.size > MAX_VIDEO_RAW_BYTES) {
      throw new Error(
        `Video is ${formatByteSize(file.size)} (max ${formatByteSize(MAX_VIDEO_RAW_BYTES)})`
      );
    }
    if (file.size > remainingBytes) {
      throw new Error("Exceeds 10 MB per-message attachment limit — send staged media first");
    }
    const [dataUrl, meta] = await Promise.all([
      fileToDataUrl(file, mime),
      probeVideoMetadata(file),
    ]);
    if (!isSafeVideoDataUrl(dataUrl)) {
      throw new Error("Unsupported video encoding");
    }
    return {
      id: randomId("vid"),
      kind: "video",
      animated: true,
      mime,
      dataUrl,
      previewUrl: URL.createObjectURL(file),
      width: meta.width,
      height: meta.height,
      duration: meta.duration,
      name: file.name || `clip.${mime.split("/")[1] || "mp4"}`,
      bytes: file.size || Math.round((dataUrl.length * 3) / 4),
    };
  }

  let preserveAnimated = mime === "image/gif";
  if (!preserveAnimated && mime === "image/webp" && typeof file.slice === "function") {
    try {
      const head = new Uint8Array(await file.slice(0, 128).arrayBuffer());
      preserveAnimated = isAnimatedWebpBytes(head);
    } catch {
      preserveAnimated = false;
    }
  }

  if (preserveAnimated) {
    if (file.size > MAX_GIF_RAW_BYTES) {
      throw new Error(
        `Animated GIF/WebP is ${formatByteSize(file.size)} (max ${formatByteSize(MAX_GIF_RAW_BYTES)})`
      );
    }
    if (file.size > remainingBytes) {
      throw new Error("Exceeds 10 MB per-message attachment limit — send staged media first");
    }
    const dataUrl = await fileToDataUrl(file, mime);
    if (!isSafeImageDataUrl(dataUrl)) {
      throw new Error("Unsupported animated image encoding");
    }
    let width = 0;
    let height = 0;
    try {
      const img = await loadImageFromFile(file);
      width = img.naturalWidth || img.width || 0;
      height = img.naturalHeight || img.height || 0;
    } catch {
      // keep dimensions 0 if probe fails
    }
    return {
      id: randomId("gif"),
      kind: "gif",
      animated: true,
      mime,
      dataUrl,
      width,
      height,
      name: file.name || "animated.gif",
      bytes: file.size || Math.round((dataUrl.length * 3) / 4),
    };
  }

  const charBudget = Math.min(MAX_STATIC_IMAGE_CHARS, Math.floor((remainingBytes * 4) / 3));
  const compressed = await compressImageFile(file, Math.max(12000, charBudget));
  if (!isSafeImageDataUrl(compressed.dataUrl)) {
    throw new Error("Unsupported image encoding");
  }
  return compressed;
}

function formatTime(tsMs) {
  try {
    const d = new Date(tsMs);
    return d.toLocaleTimeString([], {
      hour12: false,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return String(tsMs);
  }
}

function basePageUrl() {
  return `${window.location.origin}${window.location.pathname}${window.location.search}`;
}

function shareableBaseUrl() {
  try {
    const u = new URL(window.location.href);
    u.hash = "";
    u.searchParams.delete("profile");
    return u.toString();
  } catch {
    return basePageUrl();
  }
}

function rmsToLevel(rms) {
  if (!rms || rms <= 0) return 0;
  const norm = Math.min(1, rms / 5500);
  return Math.min(1, Math.pow(norm, 0.48));
}

function waitForIceGathering(pc, maxWaitMs = 1400) {
  if (pc.iceGatheringState === "complete") {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    let settled = false;
    let candidateTimer = null;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(hardTimer);
      if (candidateTimer) clearTimeout(candidateTimer);
      pc.removeEventListener("icegatheringstatechange", onState);
      pc.removeEventListener("icecandidate", onCand);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === "complete") {
        finish();
      }
    };
    const onCand = (ev) => {
      if (!ev.candidate) {
        finish();
      } else if (!candidateTimer) {
        candidateTimer = setTimeout(finish, 600);
      }
    };
    const hardTimer = setTimeout(finish, maxWaitMs);
    pc.addEventListener("icegatheringstatechange", onState);
    pc.addEventListener("icecandidate", onCand);
  });
}

export class P2PDirectApp {
  constructor() {
    this.wasm = null;
    this.profile = null;
    this.status = null;
    this.logMessages = [];
    this.logRenderState = {
      mode: "", // "empty" | "raw" | "chat"
      key: "",
    };
    this.advancedMode = false;
    this.rawJsonMode = false;
    this.editingMessageId = null;
    this.expandedEditHistory = new Set();
    this.composerMode = "chat";
    this.pendingImages = [];
    this.mediaBlobRegistry = new Map(); // msgId -> Set<blobUrl>
    this.lightboxState = null; // { kind, blob, dataUrl, tempUrl, syncTargetId, gifBinding, videoBinding }
    this.dcChunkSeq = 0;

    // Opt-in URL debug/trace flags (?debug=1, ?watchTrace=1)
    let debugFlag = false;
    let watchTraceFlag = false;
    try {
      if (typeof window !== "undefined" && window.location && typeof window.location.search === "string") {
        const qp = new URLSearchParams(window.location.search);
        debugFlag = qp.get("debug") === "1" || qp.get("debug") === "true";
        watchTraceFlag = qp.get("watchTrace") === "1" || qp.get("watchTrace") === "true";
      }
    } catch {
      // ignore invalid query params
    }
    this._debugQueryEnabled = debugFlag;
    this._watchTraceUiRaf = null;
    this.watchTrace = new WatchTraceRecorder({
      maxEntries: 2000,
      enabled: watchTraceFlag,
      onChange: () => this._scheduleWatchTraceUiUpdate(),
    });

    // Room-wide E2EE Synchronized Media (Videos, GIFs) & Watch Together (YouTube/Spotify/SoundCloud/Twitch)
    // Volume and mute are STRICTLY local-only and never included in mediaSync state.
    this.mediaSyncController = new MediaSyncController({
      getWasm: () => this.wasm,
      getMountEl: () => this.el["watch-embed-stage"] || null,
      getPeerId: () => this.status?.peerId || "",
      getAuthorName: () => this.status?.authorName || "Peer",
      executeActions: (actions) => this.executeActions(actions),
      onStatus: (status) => {
        this.status = status;
      },
      onUiSync: (state, meta) => this._handleWatchControllerUiSync(state, meta),
      onToast: (msg) => this.showToast(msg),
      onTelemetry: (ev, detail) => this.addTelemetry(ev, detail),
      onDebugEvent: this.watchTrace.getSink(),
      onWatchTimeTick: () => this._updateWatchTimeUi(),
      onAutoplayMuted: (isMuted) => {
        if (this.el["btn-watch-autoplay-unmute"]) {
          this.el["btn-watch-autoplay-unmute"].classList.toggle("hidden", !isMuted);
        }
      },
      onLocalVolumeChange: () => this._updateWatchLocalVolUi(),
      onTitleOverride: (title) => {
        if (this.el["watch-panel-title"]) {
          this.el["watch-panel-title"].textContent = title;
        }
      },
      onWatchMediaChanged: () => {
        if (this.el["btn-watch-autoplay-unmute"]) {
          this.el["btn-watch-autoplay-unmute"].classList.add("hidden");
        }
      },
      onIncomingVideo: (normalized, prev) => this._handleIncomingVideoMediaSync(normalized, prev),
      onIncomingGif: (normalized, prev) => this._handleIncomingGifMediaSync(normalized, prev),
      onDriftVideoTick: (nowMs) => this._runVideoBindingsDriftCorrection(nowMs),
    });

    // Single-source-of-truth view over MediaSyncController + DOM-only video/GIF/UI fields
    const ctrl = this.mediaSyncController;
    const mediaSyncView = {
      states: ctrl.states,
      videoBindings: new Map(), // "vid:<msgId>:<idx>" -> binding obj
      gifBindings: new Map(), // "gif:<msgId>:<idx>" -> binding obj
      gifRafId: null,
      boundGifTick: () => this._tickSyncedGifs(),
      watchUiTimer: null,
      lightboxVideoApplying: false,
      lightboxVideoSuppressUntil: 0,
    };
    const delegatedKeys = [
      "driftTimer",
      "watchPlayer",
      "watchMinimized",
      "watchScrubbing",
      "watchTitleOverride",
      "watchDurationMs",
      "watchPlaylistCount",
      "watchPlaylistItems",
      "watchTracksOpen",
      "watchSpotifyTrackDetached",
      "watchSpotifySession",
      "watchSpotifySessionDismissed",
      "watchSpotifyPendingRefresh",
      "watchProviderNotice",
      "watchProviderNoticeDismissed",
      "watchProviderPendingRefresh",
      "watchProviderPendingRefreshKey",
      "watchTwitchOffline",
      "watchApplySource",
    ];
    for (const key of delegatedKeys) {
      Object.defineProperty(mediaSyncView, key, {
        enumerable: true,
        configurable: true,
        get: () => ctrl[key],
        set: (v) => {
          ctrl[key] = v;
        },
      });
    }
    this.mediaSync = mediaSyncView;
    this.telemetry = [];
    this.toastTimer = null;

    // Collapsible & pinnable Advanced rail sections (default: ALL collapsed, NONE pinned)
    this.advPanels = {
      open: new Set(),
      pinned: new Set(),
    };

    // Interactive real-time network topology graph & live packet animation engine
    this.topo = {
      selectedId: null,
      positions: new Map(), // nodeId -> { x, y }
      customPositions: new Map(), // user-dragged nodeId -> { x, y }
      draggingId: null,
      dragStartClient: null,
      dragMoved: false,
      particles: [], // { fromId, toId, kind: "voice"|"data", t, durationMs, color }
      lastParticleAt: new Map(), // `${peerId}:${dir}:${kind}` -> ms
      linkStats: new Map(), // peerId -> { txTotal, rxTotal, txBytes, rxBytes, txWin, rxWin, txBytesWin, rxBytesWin, txPps, rxPps, kbps, winStartMs, lastPacketAt }
      peerTech: new Map(), // peerId -> { shortLabel, detailLabel, protocol, localType, remoteType, statsRttMs, brokerHost }
      rafId: null,
      lastFrameMs: 0,
      lastInspectorTickMs: 0,
      statsTimer: null,
      svgInitialized: false,
      particlePool: [],
      boundTick: (ts) => this._topologyTick(ts),
    };

    // Step-by-step Connect Wizard state
    this.wizard = {
      mode: "idle", // "idle" | "host" | "join"
      step: 1, // 1 | 2 | 3
      hostCopied: false,
      joinCopied: false,
      peerName: "",
      offerMeta: "",
      answerMeta: "",
      offerHint: "",
      answerHint: "",
    };

    // Out-of-band manual signaling state
    this.pendingOffers = new Map();
    this.pendingAnswers = new Map();
    this.latestOffer = null;
    this.latestAnswer = null;

    // Live WebRTC transport maps (3-tier QoS: high voice > medium chat/control > very-low bulk media)
    this.directPeers = new Map();
    this.voiceChannels = new Map(); // peerId -> RTCDataChannel("p2p-voice") [high priority]
    this.bulkChannels = new Map(); // peerId -> RTCDataChannel("p2p-bulk") [very-low priority]
    this.lastVoiceTrafficAtMs = 0;
    this.relayPeers = new Map();
    this.earlyRelayIce = new Map();

    // Same-browser BroadcastChannel 1-click local discovery & tab handoff
    this.bc = null;
    this.discoveredLocalMeshes = new Map();
    this.localDialing = new Map();
    this.earlyLocalIce = new Map();

    // Long-lived reusable room link & encrypted MQTT rendezvous state
    this.activeRoom = null; // { name, code, url, topic, relay, encrypted }
    this.savedRooms = [];
    this.lastJoinedRoom = null;
    this.editingSavedRoomTopic = null;
    this.savedRoomsFilter = "";
    this.savedRoomsCollapsed = false;
    this.advSavedRoomsFilter = "";
    this.mobileAdvTab = "chat";
    this.voiceStatsCompact = false;
    this.collapsedVoiceStatsCards = new Set();
    this.roomRendezvous = null;
    this.roomRelayStatus = { state: "stopped", connectedCount: 0, totalCount: 0 };
    this.roomDialing = new Map();
    this.earlyRoomIce = new Map();
    this.seenRoomSignalIds = new Map();
    this.lastHelloReplyPerPeer = new Map();
    this.pendingRoomCode = null;

    // Zero-TURN E2EE Relay Fallback & automatic Direct P2P upgrade state
    this.roomMyTag = null; // { topic, peerId, bytes, hex }
    this.roomKnownPeers = new Map(); // peerId -> { name, pk, relays, tagBytes, tagHex, lastSeenMs }
    this.roomTagToPeerId = new Map(); // tagHex -> peerId
    this.relayPendingOpens = new Map(); // peerId -> { startedAt, retryTimer }
    this.earlyRelayDataFrames = new Map(); // fromHex -> [{ frame, ts }]
    this.relayChunkAssemblies = new Map(); // key -> { total, parts, received, ts }
    this.seenRelayChunkKeys = new Map(); // key -> ts
    this.relayVoiceReorder = new Map(); // fromHex -> { expectedSeq, pending, seen, flushTimer }
    this.directUpgradeState = new Map(); // peerId -> { lastAttemptAt, attempts }
    this.relayDataMsgSeq = 1;

    // Zero-server Intra-Room E2EE Peer-Hop state (Direct P2P always preferred & upgraded to)
    this.peerDirectNeighbors = new Map(); // peerId -> Set<string> of direct neighbor peerIds
    this.peerHopPending = new Map(); // targetPeerId -> { mediatorPeerId, triedMediators, timer, targetName, targetPubKey, reasonLabel }
    this.peerHopMediated = new Map(); // "a|b" -> { a, b, startedAt }

    // Optional Elected Host Signaling state (1 peer listens on broker; others park once meshed)
    this.electedHostPeerId = null;
    this.signalingParkedForHost = false;
    this.peerHopCapable = new Map(); // peerId -> boolean (false for legacy pre-v41 peers)
    this.peerHostCapable = new Map(); // peerId -> boolean (true if peer can connect to signaling)
    this.peerConnectedAt = new Map(); // peerId -> timestamp ms when P2P link opened

    // Background-resilient Web Worker keepalive
    this.keepaliveWorker = null;
    this.keepaliveFallbackTimer = null;
    this.keepaliveTickCount = 0;

    // Personal audio settings (session-only; zero permanent storage)
    this.audioSettings = loadSessionAudioSettings();
    this.uiSounds = createUiSoundPlayer({
      getEnabled: () => this.audioSettings?.uiSounds !== false,
      getOutputDeviceId: () => this.audioSettings?.outputDeviceId || "",
    });
    this._soundKnownRoomPeers = new Set();
    this._soundKnownVoicePeers = new Set();
    this._soundSuppressUntilMs = Date.now() + 1500;

    // Negotiated voice codec capability per peer ("opus48" | "adpcm16")
    this.peerVoiceCodec = new Map();

    // Canonical duplicate-free peer color registry synced across all peers via Safe Rust WASM
    this.peerColors = new Map(); // peerId -> colorIdx (u32)

    // Tracks explicit local changes for live same-browser multi-tab sync
    this._userCustomizedName = false;
    this._userCustomizedTheme = false;
    this._userCustomizedAudio = false;

    // Real-time multi-peer voice channel state
    this.voice = {
      inVoice: false,
      muted: false,
      deafened: false,
      listenOnly: false,
      opusSupported: false,
      opusUseRichConfig: false,
      opusEncoder: null,
      opusEncoderBitrate: 0,
      opusTxSampleCounter: 0,
      opusPendingMeta: [],
      opusTxBuf: new Uint8Array(2048),
      workletsLoaded: false,
      workletsLoadingPromise: null,
      audioCtx: null,
      micStream: null,
      micSource: null,
      highPassFilter: null,
      presenceFilter: null,
      compressorNode: null,
      micGainNode: null,
      monitorGain: null,
      monitorActive: false,
      captureNode: null,
      silentGain: null,
      masterGain: null,
      masterLimiter: null,
      gateClosed: false,
      settingsOpen: false,
      preCallMonitor: null, // { ctx, stream, source, highPass, presence, compressor, micGain, monitorGain, analyser, timer }
      audioDevices: [],
      peerMixers: new Map(), // peerId -> { gainNode, playbackNode, opusDecoder, codec, isRelayed, volume, muted, nextPlayTime, rms, smoothLevel, lastAudioAt, packetsReceived, decodedFrames }
      joinOrder: [], // ordered participant keys (peerId or "self") so cards never jump when joining
      localRms: 0,
      rawMicRms: 0,
      peakMicRms: 0,
      localSmoothLevel: 0,
      localSpeakingAt: 0,
      txWindow: [],
      txKbps: 0,
      txPps: 0,
      txDropped: 0,
      meterTimer: null,
      meterTicks: 0,
      lastRosterKey: "",
      renderedKeys: new Set(),
      cardCache: new Map(),
      lastCounterSig: "",
    };

    this.networkSettings = loadNetworkSettings();
    this.roomUsesCustomRelay = false;
    this.relayNeededPeers = new Map(); // peerId -> { peerId, name, pk, reason, detectedAtMs }
    this.iceConfig = buildIceConfig(this.networkSettings);
    this.appVersion = APP_VERSION;
    this.swRegistration = null;
    this.appVersionState = resolveSwVersionState({
      appVersion: APP_VERSION,
      supported: false,
    });
    this._checkingAppUpdate = false;
    this.settingsOpen = false;
    this.settingsActiveTab = "gaming";
    this.warframeBot = {
      settings: loadWarframeBotSettings(),
      inFlight: false,
      requestGen: 0,
      bootstrapTimer: null,
      refreshTimer: null,
      dismissedInRoomTopic: null,
    };
    this.builtinBots = {
      settings: loadBuiltinBotsSettings(),
      inFlight: {},
      requestGen: {},
      dismissedByRoom: {},
      bootstrapTimer: null,
    };
    this._pomoTickTimer = null;
    this._botBlockTickTimer = null;
    this._roomTimersCache = [];
    this._lastRoomTimersSig = "";
    this.composerAgentMode = false;
    this.slashMenuIndex = 0;
    this._slashMenuItems = [];
    this._detectedAssistant = null;
    this.chatFilter = "all"; // "all" | "ai" | "pinned"
    this.pinnedMessageIds = new Set();
    this.pinnedBarCollapsed = false;
    this._lastPinnedSig = "";
    this._seenTriggerMsgIds = new Set();
    this.el = {};
  }

  createPeerConnection() {
    return new RTCPeerConnection(this.iceConfig || ICE_CONFIG);
  }

  _createDataChannelSafe(pc, label, opts) {
    try {
      return pc.createDataChannel(label, opts);
    } catch {
      const { priority: _ignored, ...fallbackOpts } = opts || {};
      return pc.createDataChannel(label, fallbackOpts);
    }
  }

  /**
   * Creates 3 QoS-separated WebRTC DataChannels over the peer connection:
   * - `p2p-voice`: unordered, 0 retransmits, HIGH SCTP priority (realtime Opus/ADPCM audio)
   * - `p2p-mesh`: ordered, MEDIUM SCTP priority (small chat messages, sync, presence, keepalive)
   * - `p2p-bulk`: ordered, VERY-LOW SCTP priority (GIFs, images, videos, large data > 16 KB)
   */
  createPeerDataChannels(pc) {
    const dc = this._createDataChannelSafe(pc, "p2p-mesh", {
      ordered: true,
      priority: "medium",
    });
    const voiceDc = this._createDataChannelSafe(pc, "p2p-voice", {
      ordered: false,
      maxRetransmits: 0,
      priority: "high",
    });
    const bulkDc = this._createDataChannelSafe(pc, "p2p-bulk", {
      ordered: true,
      priority: "very-low",
    });
    return { dc, voiceDc, bulkDc };
  }

  noteVoiceTraffic() {
    this.lastVoiceTrafficAtMs = Date.now();
  }

  isVoiceChannelBusy() {
    if (this.voice.inVoice) return true;
    if (Date.now() - this.lastVoiceTrafficAtMs < 1500) return true;
    return Boolean((this.status?.peers || []).some((p) => p.inVoice));
  }

  bindElements() {
    const ids = [
      "author-name-input",
      "key-fp-display",
      "peer-id-display",
      "lamport-display",
      "mesh-status-chip",
      "mesh-status-dot",
      "peer-count-display",
      "voice-header-chip",
      "voice-header-count",
      "timers-header-chip",
      "timers-header-value",
      "timers-header-count",
      "room-timers-bar",
      "room-timers-count",
      "room-timers-grid",
      "log-count-display",
      "app-version-chip",
      "app-version-dot",
      "app-version-display",
      "adv-version-footer",
      "adv-version-dot",
      "adv-version-number",
      "adv-version-sw",
      "adv-version-runtime",
      "btn-version-action",
      "btn-pwa-install",
      "btn-advanced-toggle",
      "btn-theme-toggle",
      "icon-moon",
      "icon-sun",
      "room-lobby",
      "lobby-create-form",
      "lobby-room-name-input",
      "btn-lobby-create-room",
      "lobby-join-form",
      "lobby-room-link-input",
      "btn-lobby-join-room",
      "lobby-passphrase-box",
      "lobby-passphrase-form",
      "lobby-passphrase-input",
      "btn-lobby-unlock-room",
      "lobby-notice",
      "simple-room-bar",
      "simple-room-name",
      "simple-room-status-wrap",
      "simple-room-badge",
      "btn-simple-copy-link",
      "btn-simple-leave-room",
      "connect-panel-title",
      "btn-wizard-reset",
      "connect-panel-meta",
      "local-mesh-banner",
      "local-mesh-fp",
      "local-mesh-desc",
      "btn-join-local-mesh",
      "room-link-card",
      "room-link-setup",
      "room-name-input",
      "btn-create-room-link",
      "room-link-active",
      "room-active-name",
      "room-relay-badge",
      "room-active-hint",
      "room-link-output",
      "btn-room-copy-url",
      "btn-room-share",
      "btn-room-new",
      "btn-room-leave",
      "wizard-role-picker",
      "btn-wizard-start-host",
      "btn-wizard-start-join",
      "wizard-host-flow",
      "wizard-host-step-1",
      "host-step-1-badge",
      "host-offer-meta",
      "host-step-1-body",
      "host-step-1-hint",
      "btn-host-copy-url",
      "btn-host-copy-code",
      "btn-host-share",
      "host-offer-code",
      "wizard-host-step-2",
      "host-step-2-badge",
      "host-step-2-body",
      "host-answer-input",
      "btn-host-paste-answer",
      "btn-host-apply-answer",
      "wizard-host-step-3",
      "host-step-3-badge",
      "host-step-3-title",
      "host-step-3-body",
      "host-step-3-detail",
      "btn-host-invite-another",
      "btn-host-done",
      "wizard-join-flow",
      "wizard-join-step-1",
      "join-step-1-badge",
      "join-step-1-title",
      "join-step-1-body",
      "join-offer-input",
      "btn-join-paste-offer",
      "btn-join-create-reply",
      "wizard-join-step-2",
      "join-step-2-badge",
      "join-answer-meta",
      "join-step-2-body",
      "join-step-2-hint",
      "btn-join-copy-url",
      "btn-join-copy-code",
      "btn-join-share",
      "join-answer-code",
      "wizard-join-step-3",
      "join-step-3-badge",
      "join-step-3-title",
      "join-step-3-body",
      "join-step-3-detail",
      "btn-join-done",
      "connect-notice",
      "e2ee-key-details",
      "e2ee-mode-label",
      "e2ee-passphrase-input",
      "btn-apply-passphrase",
      "btn-clear-passphrase",
      "e2ee-bar-hint",
      "voice-panel",
      "voice-status-badge",
      "btn-voice-settings",
      "voice-settings-drawer",
      "audio-custom-badge",
      "btn-audio-monitor",
      "btn-audio-reset",
      "btn-audio-close",
      "audio-input-select",
      "audio-output-field",
      "audio-output-select",
      "audio-monitor-hint",
      "audio-mic-meter-status",
      "audio-mic-gain",
      "audio-mic-gain-val",
      "audio-mic-meter-fill",
      "audio-gate-zone",
      "audio-gate-marker",
      "audio-output-gain",
      "audio-output-gain-val",
      "audio-noise-gate",
      "audio-noise-gate-val",
      "audio-highpass",
      "audio-highpass-val",
      "audio-presence",
      "audio-presence-val",
      "audio-compressor",
      "audio-ec",
      "audio-ns",
      "audio-agc",
      "audio-ui-sounds",
      "voice-join-card",
      "btn-voice-join",
      "btn-voice-listen",
      "voice-participant-list",
      "voice-footer",
      "voice-codec-meta",
      "voice-join-hint",
      "voice-packet-stats",
      "voice-notice",
      "network-panel-meta",
      "topology-summary",
      "btn-topo-reset",
      "btn-sync-now",
      "topology-svg",
      "topology-inspector",
      "profile-slot-label",
      "btn-settings-toggle",
      "settings-modal",
      "settings-modal-backdrop",
      "btn-settings-close",
      "setting-wf-status-badge",
      "setting-wf-enabled",
      "settings-wf-options",
      "setting-wf-platform",
      "setting-wf-default-view",
      "setting-wf-refresh",
      "btn-wf-post-now",
      "btn-wf-jump-msg",
      "setting-wf-note",
      "btn-chat-ai-filter",
      "btn-chat-pinned-filter",
      "chat-pinned-bar",
      "chat-pinned-count",
      "btn-chat-pinned-toggle",
      "chat-pinned-list",
      "btn-chat-warframe-jump",
      "chat-bot-pills",
      "adv-wf-status-text",
      "btn-adv-open-wf-settings",
      "btn-settings-tab-gaming",
      "btn-settings-tab-room",
      "btn-settings-tab-web",
      "btn-settings-tab-network",
      "settings-count-gaming",
      "settings-count-room",
      "settings-count-web",
      "settings-count-network",
      "settings-panel-gaming",
      "settings-panel-room",
      "settings-panel-web",
      "settings-panel-network",
      // Bring Your Own Relay / Network
      "relay-needed-banner",
      "relay-needed-badge",
      "relay-needed-text",
      "btn-relay-needed-setup",
      "btn-relay-needed-retry",
      "setting-network-relay-badge",
      "list-chips-network-relays",
      "list-count-network-relays",
      "setting-network-relays-input",
      "btn-list-add-network-relays",
      "setting-network-block-signaling",
      "setting-network-host-badge",
      "setting-network-elected-host",
      "setting-network-host-status",
      "setting-network-stun-badge",
      "list-chips-network-stun",
      "list-count-network-stun",
      "setting-network-stun-input",
      "btn-list-add-network-stun",
      "setting-network-disable-stun",
      // Slay the Spire 2
      "setting-sts2-status-badge",
      "setting-sts2-enabled",
      "settings-sts2-options",
      "setting-sts2-tab",
      "setting-sts2-char",
      "setting-sts2-bracket",
      "setting-sts2-inline",
      "btn-sts2-post-now",
      "btn-sts2-jump-msg",
      // Poll
      "setting-poll-status-badge",
      "setting-poll-enabled",
      "settings-poll-options",
      "setting-poll-question",
      "list-chips-poll",
      "list-count-poll",
      "setting-poll-choices-input",
      "btn-list-add-poll",
      "btn-poll-post-now",
      "btn-poll-jump-msg",
      // Pomodoro
      "setting-pomodoro-status-badge",
      "setting-pomodoro-enabled",
      "settings-pomodoro-options",
      "setting-pomodoro-focus",
      "setting-pomodoro-break",
      "setting-pomodoro-long",
      "btn-pomodoro-post-now",
      "btn-pomodoro-jump-msg",
      // Checklist
      "setting-checklist-status-badge",
      "setting-checklist-enabled",
      "settings-checklist-options",
      "setting-checklist-title",
      "list-chips-checklist",
      "list-count-checklist",
      "setting-checklist-items-input",
      "btn-list-add-checklist",
      "btn-checklist-post-now",
      "btn-checklist-jump-msg",
      // Randomizer
      "setting-randomizer-status-badge",
      "setting-randomizer-enabled",
      "settings-randomizer-options",
      "list-chips-randomizer",
      "list-count-randomizer",
      "setting-randomizer-choices-input",
      "btn-list-add-randomizer",
      "btn-randomizer-post-now",
      "btn-randomizer-jump-msg",
      // Scoreboard
      "setting-scoreboard-status-badge",
      "setting-scoreboard-enabled",
      "settings-scoreboard-options",
      "setting-scoreboard-mode",
      "setting-scoreboard-title",
      "btn-scoreboard-post-now",
      "btn-scoreboard-jump-msg",
      // Weather
      "setting-weather-status-badge",
      "setting-weather-enabled",
      "settings-weather-options",
      "setting-weather-unit",
      "list-chips-weather",
      "list-count-weather",
      "setting-weather-cities-input",
      "btn-list-add-weather",
      "btn-weather-post-now",
      "btn-weather-jump-msg",
      // Wikipedia
      "setting-wikipedia-status-badge",
      "setting-wikipedia-enabled",
      "settings-wikipedia-options",
      "setting-wikipedia-tab",
      "setting-wikipedia-inline",
      "btn-wikipedia-post-now",
      "btn-wikipedia-jump-msg",
      // GitHub
      "setting-github-status-badge",
      "setting-github-enabled",
      "settings-github-options",
      "setting-github-repo",
      "setting-github-tab",
      "btn-github-post-now",
      "btn-github-jump-msg",
      "auto-mesh-toggle",
      "auto-mesh-badge",
      "peer-list",
      "bot-cli-command",
      "btn-copy-bot-cmd",
      "stat-e2ee",
      "stat-batches",
      "stat-voice",
      "telemetry-log",
      "btn-turn-test",
      "turn-test-status",
      "watch-trace-box",
      "watch-trace-status",
      "btn-watch-trace-toggle",
      "btn-watch-trace-export",
      "chat-panel",
      "chat-drop-overlay",
      "chat-composer-dropzone",
      "chat-thinking-bar",
      "chat-slash-menu",
      "composer-agent-pill",
      "btn-composer-ai",
      "chat-image-tray",
      "chat-image-input",
      "btn-attach-image",
      "btn-toggle-raw",
      "btn-export-encrypted",
      "btn-export-log",
      "btn-clear-local-log",
      "log-search-input",
      "log-type-filter",
      "log-feed",
      "mode-btn-chat",
      "mode-btn-json",
      "next-lamport-preview",
      "chat-composer-form",
      "chat-text-input",
      "json-composer-form",
      "json-type-input",
      "json-payload-input",
      "composer-error",
      "image-lightbox",
      "btn-lightbox-close",
      "lightbox-gif-wrap",
      "lightbox-img",
      "lightbox-gif-canvas",
      "lightbox-video",
      "lightbox-toolbar",
      "btn-lightbox-replay",
      "btn-lightbox-loop",
      "lightbox-meta",
      "watch-chat-split",
      "watch-panel",
      "watch-provider-badge",
      "watch-panel-title",
      "watch-sync-meta",
      "btn-watch-spotify-reload",
      "watch-open-external",
      "btn-watch-minimize",
      "btn-watch-close",
      "watch-body",
      "watch-stage-wrap",
      "watch-embed-stage",
      "btn-watch-autoplay-unmute",
      "watch-spotify-session-bar",
      "watch-provider-notice-tag",
      "watch-spotify-session-text",
      "watch-spotify-open-login",
      "btn-watch-spotify-session-reload",
      "btn-watch-spotify-session-dismiss",
      "watch-playlist-bar",
      "watch-playlist-status",
      "btn-watch-spotify-playlist",
      "btn-watch-tracks-toggle",
      "watch-playlist-tracks",
      "watch-transport",
      "btn-watch-prev",
      "btn-watch-play",
      "btn-watch-back10",
      "btn-watch-fwd10",
      "btn-watch-replay",
      "btn-watch-next",
      "btn-watch-loop",
      "watch-speed-select",
      "watch-time-cur",
      "watch-scrubber",
      "watch-time-dur",
      "watch-local-vol-row",
      "btn-watch-local-mute",
      "watch-local-volume",
      "watch-local-vol-val",
      "watch-queue-section",
      "watch-queue-head",
      "watch-queue-count",
      "watch-queue-list",
      "lobby-saved-section",
      "lobby-saved-count",
      "btn-lobby-saved-toggle",
      "lobby-last-room-wrap",
      "lobby-saved-filter-wrap",
      "lobby-saved-filter",
      "lobby-saved-filter-meta",
      "btn-lobby-saved-filter-clear",
      "lobby-saved-rooms-grid",
      "mobile-adv-nav",
      "mobile-tab-rooms-badge",
      "mobile-tab-peers-badge",
      "btn-voice-stats-toggle",
      "btn-simple-save-room",
      "simple-save-room-icon",
      "simple-save-room-label",
      "btn-room-save",
      "adv-saved-rooms-card",
      "adv-saved-rooms-count",
      "adv-saved-filter-wrap",
      "adv-saved-filter",
      "adv-saved-rooms-list",
      "toast",
    ];
    for (const id of ids) {
      this.el[id] = document.getElementById(id);
    }
  }

  bindEvents() {
    // Simple vs Advanced mode toggle, PWA install & Lobby / Simple Room Bar controls
    this.el["btn-advanced-toggle"].addEventListener("click", () => this.toggleAdvancedMode());
    if (this.el["btn-pwa-install"]) {
      this.el["btn-pwa-install"].addEventListener("click", () => this.promptPwaInstall());
    }
    if (this.el["app-version-chip"]) {
      this.el["app-version-chip"].addEventListener("click", () => this.checkForAppUpdate());
    }
    if (this.el["btn-version-action"]) {
      this.el["btn-version-action"].addEventListener("click", () => {
        if (this.appVersionState?.needsReload || !this.appVersionState?.supported) {
          this.applyAppUpdateReload();
        } else {
          this.checkForAppUpdate();
        }
      });
    }
    if (this.el["btn-turn-test"]) {
      this.el["btn-turn-test"].addEventListener("click", () => this.runIceSelfTest());
    }
    if (this.el["btn-watch-trace-toggle"]) {
      this.el["btn-watch-trace-toggle"].addEventListener("click", () => this.toggleWatchTraceRecording());
    }
    if (this.el["btn-watch-trace-export"]) {
      this.el["btn-watch-trace-export"].addEventListener("click", () => this.exportWatchTrace());
    }
    this.el["lobby-create-form"].addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.createRoomFromLobby();
    });
    this.el["lobby-join-form"].addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.joinRoomFromLobby();
    });
    this.el["lobby-passphrase-form"].addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.unlockRoomFromLobby();
    });
    if (this.el["btn-lobby-saved-toggle"]) {
      this.el["btn-lobby-saved-toggle"].addEventListener("click", () => {
        this.savedRoomsCollapsed = !this.savedRoomsCollapsed;
        this.renderSavedRooms();
      });
    }
    if (this.el["lobby-saved-filter"]) {
      this.el["lobby-saved-filter"].addEventListener("input", (ev) => {
        this.savedRoomsFilter = String(ev.target.value || "");
        this.renderSavedRooms();
      });
    }
    if (this.el["btn-lobby-saved-filter-clear"]) {
      this.el["btn-lobby-saved-filter-clear"].addEventListener("click", () => {
        this.savedRoomsFilter = "";
        if (this.el["lobby-saved-filter"]) {
          this.el["lobby-saved-filter"].value = "";
          this.el["lobby-saved-filter"].focus();
        }
        this.renderSavedRooms();
      });
    }
    if (this.el["adv-saved-filter"]) {
      this.el["adv-saved-filter"].addEventListener("input", (ev) => {
        this.advSavedRoomsFilter = String(ev.target.value || "");
        this.renderSavedRooms();
      });
    }
    for (const tabBtn of document.querySelectorAll("[data-mobile-tab-btn]")) {
      tabBtn.addEventListener("click", () => {
        const tab = tabBtn.getAttribute("data-mobile-tab-btn");
        if (tab) this.setMobileAdvTab(tab);
      });
    }
    if (this.el["btn-voice-stats-toggle"]) {
      this.el["btn-voice-stats-toggle"].addEventListener("click", () => this.toggleVoiceStatsCompact());
    }
    if (this.el["voice-participant-list"]) {
      this.el["voice-participant-list"].addEventListener("click", (ev) => {
        const botBtn = ev.target?.closest?.("[data-voice-bot-action-id]");
        if (botBtn) {
          this.handleVoiceBotButtonClick(botBtn);
          return;
        }
        const head = ev.target?.closest?.(".vas-head");
        if (!head) return;
        const plate = head.closest("[data-voice-adv-stats]");
        const key = plate?.getAttribute("data-voice-adv-stats");
        if (key) this.toggleVoiceCardStatsCollapsed(key);
      });
    }
    if (this.el["room-timers-grid"]) {
      this.el["room-timers-grid"].addEventListener("click", (ev) => {
        const actBtn = ev.target?.closest?.("[data-room-timer-action-id]");
        if (actBtn) {
          this.handleRoomTimerActionClick(actBtn);
          return;
        }
        const jumpBtn = ev.target?.closest?.("[data-room-timer-jump]");
        if (jumpBtn) {
          const msgId =
            jumpBtn.dataset?.roomTimerJump || jumpBtn.getAttribute?.("data-room-timer-jump") || "";
          if (msgId) this.jumpToLogMessage(msgId);
        }
      });
    }
    if (this.el["timers-header-chip"]) {
      this.el["timers-header-chip"].addEventListener("click", () => {
        this.jumpToRoomTimersBar();
      });
    }
    if (this.el["log-feed"]) {
      this.el["log-feed"].addEventListener("click", (ev) => {
        const copyBtn = ev.target?.closest?.("[data-chat-copy-code]");
        if (copyBtn) {
          this.handleChatCodeCopyClick(copyBtn);
          return;
        }
        const wrapBtn = ev.target?.closest?.("[data-chat-wrap-code]");
        if (wrapBtn) {
          this.handleChatCodeWrapClick(wrapBtn);
        }
      });
    }
    if (this.el["btn-simple-save-room"]) {
      this.el["btn-simple-save-room"].addEventListener("click", () => this.toggleSaveActiveRoom());
    }
    this.el["btn-simple-copy-link"].addEventListener("click", () => {
      if (!this.activeRoom) return;
      this.copyText(
        this.activeRoom.url,
        "Copied room link — anyone who opens it joins automatically"
      );
    });
    this.el["btn-simple-leave-room"].addEventListener("click", () => this.leaveLongLivedRoom());

    // Passphrase controls
    this.el["btn-apply-passphrase"].addEventListener("click", () => this.applyPassphrase());
    this.el["btn-clear-passphrase"].addEventListener("click", () => this.clearPassphrase());
    this.el["e2ee-passphrase-input"].addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        this.applyPassphrase();
      }
    });

    // Long-lived reusable room link controls
    this.el["btn-create-room-link"].addEventListener("click", () =>
      this.createLongLivedRoom({ freshKey: false })
    );
    this.el["room-name-input"].addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        this.createLongLivedRoom({ freshKey: false });
      }
    });
    this.el["room-link-output"].addEventListener("click", () => {
      this.el["room-link-output"].select();
    });
    this.el["btn-room-copy-url"].addEventListener("click", () => {
      if (!this.activeRoom) return;
      this.copyText(
        this.activeRoom.url,
        "Copied room link — anyone who opens it joins automatically"
      );
    });
    if (this.el["btn-room-save"]) {
      this.el["btn-room-save"].addEventListener("click", () => this.toggleSaveActiveRoom());
    }
    this.el["btn-room-share"].addEventListener("click", async () => {
      if (!this.activeRoom || typeof navigator.share !== "function") return;
      try {
        await navigator.share({
          title: `Join ${this.activeRoom.name || "my room"} on p2p-direct`,
          url: this.activeRoom.url,
        });
      } catch {
        // user canceled share sheet
      }
    });
    this.el["btn-room-new"].addEventListener("click", () =>
      this.createLongLivedRoom({ freshKey: true })
    );
    this.el["btn-room-leave"].addEventListener("click", () => this.leaveLongLivedRoom());

    // Cross-tab live sync for locally saved rooms & last joined room
    window.addEventListener("storage", (ev) => {
      if (ev.key === SAVED_ROOMS_KEY || ev.key === LAST_ROOM_KEY || ev.key === null) {
        this.savedRooms = loadSavedRooms();
        this.lastJoinedRoom = loadLastJoinedRoom();
        this.renderSavedRooms();
      }
    });

    // Quick local tab discovery banner
    this.el["btn-join-local-mesh"].addEventListener("click", () => this.joinDiscoveredLocalMesh());

    // Step-by-Step Connect Wizard controls
    this.el["btn-wizard-start-host"].addEventListener("click", () => this.createManualInvite(false));
    this.el["btn-wizard-start-join"].addEventListener("click", () => {
      this.openJoinWizard();
      this.el["join-offer-input"].focus();
    });
    this.el["btn-wizard-reset"].addEventListener("click", () => this.resetWizard());

    // Host Wizard actions
    this.el["btn-host-copy-url"].addEventListener("click", () => {
      if (!this.latestOffer) return;
      this.copyText(this.latestOffer.url, "Copied #offer= invite link — now paste your peer's reply in Step 2");
      this.markHostInviteShared();
    });
    this.el["btn-host-copy-code"].addEventListener("click", () => {
      if (!this.latestOffer) return;
      this.copyText(this.latestOffer.code, "Copied P2P1: invite code — now paste your peer's reply in Step 2");
      this.markHostInviteShared();
    });
    this.el["btn-host-share"].addEventListener("click", async () => {
      if (!this.latestOffer || typeof navigator.share !== "function") return;
      try {
        await navigator.share({
          title: "Join my p2p-direct room",
          url: this.latestOffer.url,
        });
        this.markHostInviteShared();
      } catch {
        // user canceled share sheet
      }
    });
    this.el["btn-host-paste-answer"].addEventListener("click", () =>
      this.pasteIntoField("host-answer-input", (val) => this.handleHostAnswerSubmit(val))
    );
    this.el["btn-host-apply-answer"].addEventListener("click", () =>
      this.handleHostAnswerSubmit(this.el["host-answer-input"].value)
    );
    this.el["host-answer-input"].addEventListener("paste", () => {
      setTimeout(() => {
        const val = this.el["host-answer-input"].value.trim();
        if (
          val.includes("P2P1:") ||
          val.includes("#answer=") ||
          val.includes("#offer=") ||
          val.includes("#room=") ||
          val.includes("#join=")
        ) {
          this.handleHostAnswerSubmit(val);
        }
      }, 0);
    });
    this.el["btn-host-invite-another"].addEventListener("click", () => this.createManualInvite(false));
    this.el["btn-host-done"].addEventListener("click", () => this.resetWizard());

    // Joiner Wizard actions
    this.el["btn-join-paste-offer"].addEventListener("click", () =>
      this.pasteIntoField("join-offer-input", (val) => this.handleJoinOfferSubmit(val))
    );
    this.el["btn-join-create-reply"].addEventListener("click", () =>
      this.handleJoinOfferSubmit(this.el["join-offer-input"].value)
    );
    this.el["join-offer-input"].addEventListener("paste", () => {
      setTimeout(() => {
        const val = this.el["join-offer-input"].value.trim();
        if (
          val.includes("P2P1:") ||
          val.includes("#offer=") ||
          val.includes("#answer=") ||
          val.includes("#room=") ||
          val.includes("#join=")
        ) {
          this.handleJoinOfferSubmit(val);
        }
      }, 0);
    });
    this.el["btn-join-copy-url"].addEventListener("click", () => {
      if (!this.latestAnswer) return;
      this.copyText(this.latestAnswer.url, "Copied #answer= reply link — send it back to connect");
      this.markJoinReplyShared();
    });
    this.el["btn-join-copy-code"].addEventListener("click", () => {
      if (!this.latestAnswer) return;
      this.copyText(this.latestAnswer.code, "Copied P2P1: reply code — send it back to connect");
      this.markJoinReplyShared();
    });
    this.el["btn-join-share"].addEventListener("click", async () => {
      if (!this.latestAnswer || typeof navigator.share !== "function") return;
      try {
        await navigator.share({
          title: "p2p-direct reply link",
          url: this.latestAnswer.url,
        });
        this.markJoinReplyShared();
      } catch {
        // user canceled share sheet
      }
    });
    this.el["btn-join-done"].addEventListener("click", () => this.resetWizard());

    // Real-time Multi-Peer Voice Channel controls (mute/deafen/leave bind dynamically inside your voice tile)
    this.el["btn-voice-join"].addEventListener("click", () => this.joinVoiceChat({ listenOnly: false }));
    this.el["btn-voice-listen"].addEventListener("click", () => this.joinVoiceChat({ listenOnly: true }));

    // Personal Audio Settings (loudness, noise gate, EQ filters, compressor, hardware constraints, mic test)
    if (this.el["btn-voice-settings"]) {
      this.el["btn-voice-settings"].addEventListener("click", () => this.toggleAudioSettingsDrawer());
    }
    if (this.el["btn-audio-close"]) {
      this.el["btn-audio-close"].addEventListener("click", () => this.toggleAudioSettingsDrawer(false));
    }
    for (const btn of document.querySelectorAll("[data-audio-preset]")) {
      btn.addEventListener("click", () => this.applyAudioPreset(btn.dataset.audioPreset));
    }
    if (this.el["btn-audio-monitor"]) {
      this.el["btn-audio-monitor"].addEventListener("click", () => this.toggleMicMonitor());
    }
    if (this.el["btn-audio-reset"]) {
      this.el["btn-audio-reset"].addEventListener("click", () => this.resetAudioSettings());
    }
    if (this.el["audio-input-select"]) {
      this.el["audio-input-select"].addEventListener("change", () =>
        this.updateAudioSetting("deviceId", this.el["audio-input-select"].value, {
          reconnectMic: true,
          keepPreset: true,
        })
      );
    }
    if (this.el["audio-output-select"]) {
      this.el["audio-output-select"].addEventListener("change", () =>
        this.updateAudioSetting("outputDeviceId", this.el["audio-output-select"].value, {
          applyOutputDevice: true,
          keepPreset: true,
        })
      );
    }
    const bindSliderDblClickReset = (elId, key, defaultVal, toastLabel, opts = {}) => {
      const input = this.el[elId];
      if (!input) return;
      input.addEventListener("dblclick", () => {
        if (this.audioSettings[key] === defaultVal) return;
        this.updateAudioSetting(key, defaultVal, opts);
        this.showToast(toastLabel);
      });
    };
    if (this.el["audio-mic-gain"]) {
      this.el["audio-mic-gain"].addEventListener("input", () =>
        this.updateAudioSetting("micGain", Number(this.el["audio-mic-gain"].value))
      );
      bindSliderDblClickReset("audio-mic-gain", "micGain", 100, "My Mic Volume reset to 100%");
    }
    if (this.el["audio-output-gain"]) {
      this.el["audio-output-gain"].addEventListener("input", () =>
        this.updateAudioSetting("outputGain", Number(this.el["audio-output-gain"].value), {
          keepPreset: true,
        })
      );
      bindSliderDblClickReset("audio-output-gain", "outputGain", 100, "Call Volume reset to 100%", {
        keepPreset: true,
      });
    }
    if (this.el["audio-noise-gate"]) {
      this.el["audio-noise-gate"].addEventListener("input", () =>
        this.updateAudioSetting("noiseGate", Number(this.el["audio-noise-gate"].value))
      );
      bindSliderDblClickReset("audio-noise-gate", "noiseGate", 2, "Voice Cutoff reset to 2%");
    }
    if (this.el["audio-highpass"]) {
      this.el["audio-highpass"].addEventListener("change", () =>
        this.updateAudioSetting("highPassHz", Number(this.el["audio-highpass"].value))
      );
    }
    if (this.el["audio-presence"]) {
      this.el["audio-presence"].addEventListener("input", () =>
        this.updateAudioSetting("presenceDb", Number(this.el["audio-presence"].value))
      );
      bindSliderDblClickReset("audio-presence", "presenceDb", 0, "Voice Clarity reset to 0 dB");
    }
    if (this.el["audio-compressor"]) {
      this.el["audio-compressor"].addEventListener("change", () =>
        this.updateAudioSetting("compressor", this.el["audio-compressor"].checked, {
          rewireGraph: true,
        })
      );
    }
    if (this.el["audio-ec"]) {
      this.el["audio-ec"].addEventListener("change", () =>
        this.updateAudioSetting("echoCancellation", this.el["audio-ec"].checked, {
          applyTrackConstraints: true,
        })
      );
    }
    if (this.el["audio-ns"]) {
      this.el["audio-ns"].addEventListener("change", () =>
        this.updateAudioSetting("noiseSuppression", this.el["audio-ns"].checked, {
          applyTrackConstraints: true,
        })
      );
    }
    if (this.el["audio-agc"]) {
      this.el["audio-agc"].addEventListener("change", () =>
        this.updateAudioSetting("autoGainControl", this.el["audio-agc"].checked, {
          applyTrackConstraints: true,
        })
      );
    }
    if (this.el["audio-ui-sounds"]) {
      this.el["audio-ui-sounds"].addEventListener("change", () =>
        this.updateAudioSetting("uiSounds", this.el["audio-ui-sounds"].checked, {
          keepPreset: true,
        })
      );
    }
    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === "function") {
      navigator.mediaDevices.addEventListener("devicechange", () => {
        if (this.voice.settingsOpen) {
          this.refreshAudioInputDevices();
        }
      });
    }

    // Self-hosted Bot quick CLI copy button (generic Bridge only)
    if (this.el["btn-copy-bot-cmd"]) {
      this.el["btn-copy-bot-cmd"].addEventListener("click", () => {
        this.copyText(this.buildBotCliCommand(), "Copied bot bridge command");
      });
    }

    // Settings Modal & Built-in Warframe Worldstate Bot controls
    if (this.el["btn-settings-toggle"]) {
      this.el["btn-settings-toggle"].addEventListener("click", () => this.toggleSettingsModal());
    }
    if (this.el["btn-settings-close"]) {
      this.el["btn-settings-close"].addEventListener("click", () => this.toggleSettingsModal(false));
    }
    if (this.el["settings-modal-backdrop"]) {
      this.el["settings-modal-backdrop"].addEventListener("click", () =>
        this.toggleSettingsModal(false)
      );
    }
    if (this.el["btn-adv-open-wf-settings"]) {
      this.el["btn-adv-open-wf-settings"].addEventListener("click", () =>
        this.toggleSettingsModal(true)
      );
    }
    if (this.el["btn-chat-warframe-jump"]) {
      this.el["btn-chat-warframe-jump"].addEventListener("click", () =>
        this.jumpToPersistentWarframeMessage()
      );
    }
    if (this.el["setting-wf-enabled"]) {
      this.el["setting-wf-enabled"].addEventListener("change", () => {
        this.updateWarframeBotSettings({ enabled: this.el["setting-wf-enabled"].checked });
      });
    }
    if (this.el["setting-wf-platform"]) {
      this.el["setting-wf-platform"].addEventListener("change", () => {
        this.updateWarframeBotSettings({ platform: this.el["setting-wf-platform"].value });
      });
    }
    if (this.el["setting-wf-default-view"]) {
      this.el["setting-wf-default-view"].addEventListener("change", () => {
        this.updateWarframeBotSettings({ defaultView: this.el["setting-wf-default-view"].value });
      });
    }
    if (this.el["setting-wf-refresh"]) {
      this.el["setting-wf-refresh"].addEventListener("change", () => {
        this.updateWarframeBotSettings({
          autoRefreshSec: Number(this.el["setting-wf-refresh"].value) || 0,
        });
      });
    }
    if (this.el["btn-wf-post-now"]) {
      this.el["btn-wf-post-now"].addEventListener("click", () => {
        this.ensureWarframeDashboard({ forcePost: true }).then((ok) => {
          if (ok) this.jumpToPersistentWarframeMessage();
        });
      });
    }
    if (this.el["btn-wf-jump-msg"]) {
      this.el["btn-wf-jump-msg"].addEventListener("click", () => {
        this.jumpToPersistentWarframeMessage();
      });
    }

    // Settings category tabs (Gaming / Room Tools P2P / Web Info / Network)
    for (const tabBtn of document.querySelectorAll("[data-settings-tab]")) {
      tabBtn.addEventListener("click", () => {
        this.setSettingsTab(tabBtn.dataset.settingsTab);
      });
    }

    if (this.el["btn-relay-needed-setup"]) {
      this.el["btn-relay-needed-setup"].addEventListener("click", () => {
        this.settingsActiveTab = "network";
        this.toggleSettingsModal(true);
        this.setSettingsTab("network");
        if (this.el["setting-network-relays-input"]) {
          setTimeout(() => this.el["setting-network-relays-input"]?.focus(), 40);
        }
      });
    }
    if (this.el["btn-relay-needed-retry"]) {
      this.el["btn-relay-needed-retry"].addEventListener("click", () => {
        this.retryDirectForBlockedPeers();
      });
    }
    this.bindNetworkSettingsControls();

    // Helper for wiring all 9 additional persistent built-in bots cleanly
    const bindBotControls = (botId, fieldsSpec) => {
      const enEl = this.el[`setting-${botId}-enabled`];
      if (enEl) {
        enEl.addEventListener("change", () => {
          this.updateBuiltinBotSettings(botId, { enabled: enEl.checked });
        });
      }
      for (const [elId, prop, kind] of fieldsSpec) {
        const el = this.el[elId];
        if (!el) continue;
        el.addEventListener("change", () => {
          const val =
            kind === "bool" ? el.checked : kind === "num" ? Number(el.value) : el.value;
          this.updateBuiltinBotSettings(botId, { [prop]: val });
        });
      }
      const postBtn = this.el[`btn-${botId}-post-now`];
      if (postBtn) {
        postBtn.addEventListener("click", () => {
          this.ensureBuiltinBotCard(botId, { forcePost: true, forceResetFromSettings: true }).then((ok) => {
            if (ok) this.jumpToPersistentBotMessage(botId);
          });
        });
      }
      const jumpBtn = this.el[`btn-${botId}-jump-msg`];
      if (jumpBtn) {
        jumpBtn.addEventListener("click", () => {
          this.jumpToPersistentBotMessage(botId);
        });
      }
    };

    bindBotControls(STS2_BOT_ID, [
      ["setting-sts2-tab", "defaultTab", "str"],
      ["setting-sts2-char", "defaultCharacter", "str"],
      ["setting-sts2-bracket", "defaultBracket", "str"],
      ["setting-sts2-inline", "inlineLookup", "bool"],
    ]);
    bindBotControls(POLL_BOT_ID, [["setting-poll-question", "question", "str"]]);
    bindBotControls(POMODORO_BOT_ID, [
      ["setting-pomodoro-focus", "focusMin", "num"],
      ["setting-pomodoro-break", "breakMin", "num"],
      ["setting-pomodoro-long", "longBreakMin", "num"],
    ]);
    bindBotControls(CHECKLIST_BOT_ID, [["setting-checklist-title", "title", "str"]]);
    bindBotControls(RANDOMIZER_BOT_ID, []);
    bindBotControls(SCOREBOARD_BOT_ID, [
      ["setting-scoreboard-mode", "mode", "str"],
      ["setting-scoreboard-title", "ratingTitle", "str"],
    ]);
    bindBotControls(WEATHER_BOT_ID, [["setting-weather-unit", "unit", "str"]]);
    bindBotControls(WIKI_BOT_ID, [
      ["setting-wikipedia-tab", "defaultTab", "str"],
      ["setting-wikipedia-inline", "inlineLookup", "bool"],
    ]);
    bindBotControls(GITHUB_BOT_ID, [
      ["setting-github-repo", "repo", "str"],
      ["setting-github-tab", "defaultTab", "str"],
    ]);
    this.bindSettingsListEditors();

    // Collapsible & pinnable Advanced rail section headers
    for (const btn of document.querySelectorAll("[data-toggle-panel]")) {
      btn.addEventListener("click", () => {
        this.toggleAdvPanel(btn.dataset.togglePanel);
      });
    }
    for (const btn of document.querySelectorAll("[data-pin-panel]")) {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.toggleAdvPanelPin(btn.dataset.pinPanel);
      });
    }

    // Interactive topology graph layout reset & pointer/click interactions
    if (this.el["btn-topo-reset"]) {
      this.el["btn-topo-reset"].addEventListener("click", () => {
        this.topo.customPositions.clear();
        this.el["btn-topo-reset"].classList.add("hidden");
        this.renderTopology();
      });
    }
    this.setupTopologyInteractions();

    // Identity & Mesh controls
    this.el["author-name-input"].addEventListener("input", () => {
      const typed = this.el["author-name-input"].value.trim();
      if (typed) {
        saveSessionAuthorName(typed);
      }
    });

    this.el["author-name-input"].addEventListener("change", () => {
      const next = this.el["author-name-input"].value.trim();
      if (!next) {
        this.el["author-name-input"].value = this.status.authorName;
        return;
      }
      this._userCustomizedName = true;
      saveSessionAuthorName(next);
      const res = this.wasm.call({ cmd: "set_profile", authorName: next });
      this.status = res.status;
      this.profile.authorName = next;
      this.executeActions(res.actions);
      this.renderHeader();
      this.renderVoicePanel(true);
      this.renderTopology();
      this.broadcastMeshBeacon(false);
      this.broadcastTabState({ authorName: next });
      this.announceRoomHello(false);
      this.showToast(`Updated display name to ${next}`);
    });

    this.el["auto-mesh-toggle"].addEventListener("change", () => {
      const enabled = this.el["auto-mesh-toggle"].checked;
      const res = this.wasm.call({ cmd: "set_profile", autoMeshEnabled: enabled });
      this.status = res.status;
      this.profile.autoMeshEnabled = enabled;
      this.el["auto-mesh-badge"].textContent = enabled ? "ON" : "OFF";
      this.addTelemetry("config", `Relayed auto-mesh ${enabled ? "enabled" : "disabled"}`);
    });

    this.el["btn-sync-now"].addEventListener("click", () => {
      const res = this.wasm.call({ cmd: "request_sync", nowMs: Date.now() });
      this.status = res.status;
      this.executeActions(res.actions);
      this.broadcastMeshBeacon(true);
      if (this.activeRoom && this.roomRendezvous) {
        this.announceRoomHello(true);
      }
      this.addTelemetry(
        "sync_inv",
        `Triggered full E2EE sync (log + colors + media) across ${this.directPeers.size} peer(s)`
      );
      this.renderAll();
    });

    // Replicated log composer & toolbar
    this.el["mode-btn-chat"].addEventListener("click", () => this.switchComposerMode("chat"));
    this.el["mode-btn-json"].addEventListener("click", () => this.switchComposerMode("json"));

    for (const btn of document.querySelectorAll(".preset-chip")) {
      btn.addEventListener("click", () => {
        const preset = STRUCTURED_PRESETS[btn.dataset.preset];
        if (preset) {
          this.el["json-type-input"].value = preset.type;
          this.el["json-payload-input"].value = JSON.stringify(preset.payload, null, 2);
          this.el["composer-error"].classList.add("hidden");
        }
      });
    }

    // Theme toggle
    this.el["btn-theme-toggle"].addEventListener("click", () => this.toggleTheme());

    // Media attach (images, animated GIFs, videos), paste, and drag-and-drop into chat
    this.el["btn-attach-image"].addEventListener("click", () => {
      this.el["chat-image-input"].click();
    });
    this.el["chat-image-input"].addEventListener("change", async (ev) => {
      const files = Array.from(ev.target.files || []);
      this.el["chat-image-input"].value = "";
      if (files.length > 0) {
        await this.addPendingImageFiles(files);
      }
    });

    const handleMediaPaste = async (ev) => {
      const cd = ev.clipboardData;
      if (!cd) return;
      const mediaFiles = [];
      if (cd.items) {
        for (const item of cd.items) {
          if (item.kind === "file") {
            const f = item.getAsFile();
            if (f && inferMediaMime(f)) mediaFiles.push(f);
          }
        }
      }
      if (mediaFiles.length === 0 && cd.files) {
        for (const f of cd.files) {
          if (inferMediaMime(f)) {
            mediaFiles.push(f);
          }
        }
      }
      if (mediaFiles.length > 0) {
        ev.preventDefault();
        if (this.composerMode !== "chat") {
          this.switchComposerMode("chat");
        }
        await this.addPendingImageFiles(mediaFiles);
      }
    };

    this.el["chat-text-input"].addEventListener("paste", handleMediaPaste);
    document.addEventListener("paste", (ev) => {
      if (ev.defaultPrevented || ev.target === this.el["chat-text-input"]) return;
      const active = document.activeElement;
      if (active === this.el["chat-text-input"]) return;
      if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA")) return;
      handleMediaPaste(ev);
    });

    const chatPanel = this.el["chat-panel"];
    const dropzone = this.el["chat-composer-dropzone"];
    const dropOverlay = this.el["chat-drop-overlay"];
    let dragDepth = 0;

    const isFileDrag = (dt) => {
      if (!dt) return false;
      const types = dt.types ? Array.from(dt.types) : [];
      return types.includes("Files") || (dt.files && dt.files.length > 0);
    };
    const isChatVisible = () =>
      Boolean(this.activeRoom || this.advancedMode) &&
      chatPanel &&
      !chatPanel.closest(".hidden");

    const setDropHighlight = (active) => {
      dropzone.classList.toggle("drag-over", active);
      if (dropOverlay) {
        dropOverlay.classList.toggle("hidden", !active);
      }
    };

    const handleDroppedDataTransfer = async (dt) => {
      const rawFiles = Array.from(dt?.files || []);
      if (rawFiles.length > 0) {
        if (this.composerMode !== "chat") {
          this.switchComposerMode("chat");
        }
        await this.addPendingImageFiles(rawFiles);
        return true;
      }
      const droppedUri = (dt?.getData("text/uri-list") || dt?.getData("text/plain") || "").trim();
      const firstLine = droppedUri.split(/\r?\n/).find((l) => l && !l.startsWith("#")) || "";
      if (SAFE_HTTP_URL_RE.test(firstLine)) {
        if (this.composerMode !== "chat") {
          this.switchComposerMode("chat");
        }
        const cur = this.el["chat-text-input"].value;
        this.el["chat-text-input"].value = cur ? `${cur} ${firstLine}` : firstLine;
        this.el["chat-text-input"].focus();
        return true;
      }
      return false;
    };

    // Full-window drag/drop guard while in a room so dropping a GIF/video anywhere never navigates away
    window.addEventListener("dragenter", (ev) => {
      if (!isChatVisible() || !isFileDrag(ev.dataTransfer)) return;
      ev.preventDefault();
      dragDepth += 1;
      setDropHighlight(true);
    });
    window.addEventListener("dragover", (ev) => {
      if (!isChatVisible() || !isFileDrag(ev.dataTransfer)) return;
      ev.preventDefault();
      if (ev.dataTransfer) {
        ev.dataTransfer.dropEffect = "copy";
      }
      setDropHighlight(true);
    });
    window.addEventListener("dragleave", () => {
      if (dragDepth > 0) {
        dragDepth -= 1;
      }
      if (dragDepth === 0) {
        setDropHighlight(false);
      }
    });
    window.addEventListener("drop", async (ev) => {
      dragDepth = 0;
      setDropHighlight(false);
      if (ev.defaultPrevented || !isChatVisible()) return;
      if (isFileDrag(ev.dataTransfer)) {
        ev.preventDefault();
        await handleDroppedDataTransfer(ev.dataTransfer);
      }
    });
    window.addEventListener("blur", () => {
      dragDepth = 0;
      setDropHighlight(false);
    });

    // Also allow dropping directly onto #chat-panel even when synthesized in automated tests
    chatPanel.addEventListener("dragover", (ev) => {
      if (isFileDrag(ev.dataTransfer)) {
        ev.preventDefault();
        setDropHighlight(true);
      }
    });
    chatPanel.addEventListener("dragleave", (ev) => {
      if (!chatPanel.contains(ev.relatedTarget)) {
        dragDepth = 0;
        setDropHighlight(false);
      }
    });
    chatPanel.addEventListener("drop", async (ev) => {
      dragDepth = 0;
      setDropHighlight(false);
      if (ev.defaultPrevented) return;
      if (isFileDrag(ev.dataTransfer) || (ev.dataTransfer?.types && Array.from(ev.dataTransfer.types).includes("text/uri-list"))) {
        ev.preventDefault();
        await handleDroppedDataTransfer(ev.dataTransfer);
      }
    });

    // Media lightbox controls (Images, GIFs & Videos — synced across room except volume)
    this.el["btn-lightbox-close"].addEventListener("click", () => this.closeLightbox());
    if (this.el["btn-lightbox-replay"]) {
      this.el["btn-lightbox-replay"].addEventListener("click", () => this.replayLightbox());
    }
    if (this.el["btn-lightbox-loop"]) {
      this.el["btn-lightbox-loop"].addEventListener("click", () => this.toggleLightboxLoop());
    }
    if (this.el["lightbox-video"]) {
      const lbVid = this.el["lightbox-video"];
      const broadcastLightboxVideo = (forcePlaying = null) => {
        const st = this.lightboxState;
        if (
          !st ||
          st.kind !== "video" ||
          !st.syncTargetId ||
          this.mediaSync.lightboxVideoApplying ||
          performance.now() < this.mediaSync.lightboxVideoSuppressUntil
        ) {
          return;
        }
        const curMs = Math.max(0, Math.round((lbVid.currentTime || 0) * 1000));
        const playing = forcePlaying !== null ? forcePlaying : !lbVid.paused && !lbVid.ended;
        const rateMilli = Math.round((lbVid.playbackRate || 1) * 1000);
        const existing = this.mediaSync.states.get(st.syncTargetId);
        this.publishMediaSync({
          targetId: st.syncTargetId,
          kind: "video",
          active: true,
          playing,
          positionMs: curMs,
          rateMilli,
          loop: Boolean(lbVid.loop),
          epoch: existing ? existing.epoch || 0 : 0,
        });
      };
      lbVid.addEventListener("play", () => broadcastLightboxVideo(true));
      lbVid.addEventListener("pause", () => {
        if (lbVid.ended || (lbVid.duration > 0 && Math.abs(lbVid.currentTime - lbVid.duration) < 0.15)) {
          return;
        }
        broadcastLightboxVideo(false);
      });
      lbVid.addEventListener("seeked", () => {
        const st = this.lightboxState;
        if (!st || !st.syncTargetId) return;
        const existing = this.mediaSync.states.get(st.syncTargetId);
        const expectedSec = existing ? projectMediaPositionMs(existing, Date.now()) / 1000 : 0;
        if (Math.abs((lbVid.currentTime || 0) - expectedSec) > 0.3) {
          broadcastLightboxVideo(null);
        }
      });
      lbVid.addEventListener("ratechange", () => broadcastLightboxVideo(null));
    }

    // Watch Together (YouTube / YouTube Music / Spotify / SoundCloud / Twitch — started from chat links)
    if (this.el["btn-watch-minimize"]) {
      this.el["btn-watch-minimize"].addEventListener("click", () => this.toggleWatchMinimize());
    }
    if (this.el["btn-watch-close"]) {
      this.el["btn-watch-close"].addEventListener("click", () => this.stopWatchTogetherForRoom());
    }
    if (this.el["btn-watch-prev"]) {
      this.el["btn-watch-prev"].addEventListener("click", () => this.playPrevWatchTrack());
    }
    if (this.el["btn-watch-play"]) {
      this.el["btn-watch-play"].addEventListener("click", () => this.toggleWatchPlay());
    }
    if (this.el["btn-watch-back10"]) {
      this.el["btn-watch-back10"].addEventListener("click", () => this.seekWatchBy(-10000));
    }
    if (this.el["btn-watch-fwd10"]) {
      this.el["btn-watch-fwd10"].addEventListener("click", () => this.seekWatchBy(10000));
    }
    if (this.el["btn-watch-replay"]) {
      this.el["btn-watch-replay"].addEventListener("click", () => this.replayWatch());
    }
    if (this.el["btn-watch-next"]) {
      this.el["btn-watch-next"].addEventListener("click", () => this.playNextWatchTrackOrQueue());
    }
    if (this.el["btn-watch-tracks-toggle"]) {
      this.el["btn-watch-tracks-toggle"].addEventListener("click", () => this.toggleWatchPlaylistTracks());
    }
    if (this.el["btn-watch-spotify-playlist"]) {
      this.el["btn-watch-spotify-playlist"].addEventListener("click", () => this.showWatchSpotifyPlaylist());
    }
    if (this.el["btn-watch-spotify-reload"]) {
      this.el["btn-watch-spotify-reload"].addEventListener("click", () => this.reloadWatchPlayerSession());
    }
    if (this.el["btn-watch-spotify-session-reload"]) {
      this.el["btn-watch-spotify-session-reload"].addEventListener("click", () => this.reloadWatchPlayerSession());
    }
    if (this.el["watch-spotify-open-login"]) {
      this.el["watch-spotify-open-login"].addEventListener("click", () => {
        this.mediaSyncController.markWatchProviderPendingRefresh();
      });
    }
    if (this.el["btn-watch-spotify-session-dismiss"]) {
      this.el["btn-watch-spotify-session-dismiss"].addEventListener("click", () =>
        this.dismissWatchProviderNoticeBar()
      );
    }
    if (this.el["btn-watch-loop"]) {
      this.el["btn-watch-loop"].addEventListener("click", () => this.toggleWatchLoop());
    }
    if (this.el["watch-speed-select"]) {
      this.el["watch-speed-select"].addEventListener("change", () => {
        this.setWatchSpeed(Number(this.el["watch-speed-select"].value) || 1000);
      });
    }
    if (this.el["watch-scrubber"]) {
      const scrubber = this.el["watch-scrubber"];
      scrubber.addEventListener("pointerdown", () => {
        this.mediaSync.watchScrubbing = true;
      });
      scrubber.addEventListener("input", () => {
        this.mediaSync.watchScrubbing = true;
        const dur = this.mediaSync.watchDurationMs || 0;
        const targetMs = dur > 0 ? Math.round((Number(scrubber.value) / 1000) * dur) : Number(scrubber.value) * 1000;
        if (this.el["watch-time-cur"]) {
          this.el["watch-time-cur"].textContent = formatClockTime(targetMs);
        }
      });
      scrubber.addEventListener("change", () => {
        this.mediaSync.watchScrubbing = false;
        const dur = this.mediaSync.watchDurationMs || 0;
        const targetMs = dur > 0 ? Math.round((Number(scrubber.value) / 1000) * dur) : Number(scrubber.value) * 1000;
        this.seekWatchTo(targetMs);
      });
    }
    if (this.el["watch-local-volume"]) {
      this.el["watch-local-volume"].addEventListener("input", () => {
        const vol = Number(this.el["watch-local-volume"].value) || 0;
        this.setWatchLocalVolume(vol);
      });
    }
    if (this.el["btn-watch-local-mute"]) {
      this.el["btn-watch-local-mute"].addEventListener("click", () => this.toggleWatchLocalMute());
    }
    if (this.el["btn-watch-autoplay-unmute"]) {
      this.el["btn-watch-autoplay-unmute"].addEventListener("click", () => {
        this.setWatchLocalMuted(false);
      });
    }
    this.el["image-lightbox"].addEventListener("click", (ev) => {
      if (ev.target === this.el["image-lightbox"]) {
        this.closeLightbox();
      }
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && this.settingsOpen) {
        this.toggleSettingsModal(false);
        return;
      }
      if (this.el["image-lightbox"].classList.contains("hidden")) return;
      if (ev.key === "Escape") {
        this.closeLightbox();
      } else if ((ev.key === "r" || ev.key === "R") && (this.lightboxState?.kind === "gif" || this.lightboxState?.kind === "video")) {
        ev.preventDefault();
        this.replayLightbox();
      } else if (ev.key === " " && this.lightboxState?.kind === "video") {
        ev.preventDefault();
        const vid = this.el["lightbox-video"];
        if (vid.paused) {
          const p = vid.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        } else {
          vid.pause();
        }
      }
    });

    if (this.el["btn-chat-ai-filter"]) {
      this.el["btn-chat-ai-filter"].addEventListener("click", () => {
        this.setChatFilter("ai");
      });
    }
    if (this.el["btn-chat-pinned-filter"]) {
      this.el["btn-chat-pinned-filter"].addEventListener("click", () => {
        this.setChatFilter("pinned");
      });
    }
    if (this.el["btn-chat-pinned-toggle"]) {
      this.el["btn-chat-pinned-toggle"].addEventListener("click", () => {
        this.pinnedBarCollapsed = !this.pinnedBarCollapsed;
        this._lastPinnedSig = "";
        this.renderPinnedMessagesBar();
      });
    }
    if (this.el["btn-composer-ai"]) {
      this.el["btn-composer-ai"].addEventListener("click", () => {
        this.setComposerAgentMode(!this.composerAgentMode, { focus: true });
      });
    }
    if (this.el["composer-agent-pill"]) {
      this.el["composer-agent-pill"].addEventListener("click", () => {
        this.setComposerAgentMode(false, { focus: true });
      });
    }
    if (this.el["chat-slash-menu"]) {
      this.el["chat-slash-menu"].addEventListener("mousedown", (ev) => {
        const itemBtn = ev.target?.closest?.("[data-slash-idx]");
        if (!itemBtn) return;
        ev.preventDefault();
        const idx = Number(itemBtn.dataset.slashIdx);
        const item = this._slashMenuItems[idx];
        if (item) this.applySlashCommand(item);
      });
    }
    if (this.el["chat-text-input"]) {
      this.el["chat-text-input"].addEventListener("input", () => {
        if (this.tryAutoActivateAgentModeFromInput()) {
          return;
        }
        this.renderSlashMenu();
      });
      this.el["chat-text-input"].addEventListener("blur", () => {
        setTimeout(() => this.closeSlashMenu(), 120);
      });
      this.el["chat-text-input"].addEventListener("keydown", (ev) => {
        if (this._slashMenuItems.length > 0) {
          if (ev.key === "ArrowDown") {
            ev.preventDefault();
            this.slashMenuIndex = (this.slashMenuIndex + 1) % this._slashMenuItems.length;
            this._highlightSlashMenuSelection();
            return;
          }
          if (ev.key === "ArrowUp") {
            ev.preventDefault();
            this.slashMenuIndex =
              (this.slashMenuIndex - 1 + this._slashMenuItems.length) % this._slashMenuItems.length;
            this._highlightSlashMenuSelection();
            return;
          }
          if (ev.key === "Tab" || ev.key === "Enter") {
            const chosen = this._slashMenuItems[this.slashMenuIndex] || this._slashMenuItems[0];
            if (chosen) {
              ev.preventDefault();
              this.applySlashCommand(chosen);
              return;
            }
          }
          if (ev.key === "Escape") {
            ev.preventDefault();
            this.closeSlashMenu();
            return;
          }
        } else if (this.composerAgentMode) {
          if (ev.key === "Escape") {
            ev.preventDefault();
            this.setComposerAgentMode(false);
            return;
          }
          if (ev.key === "Backspace" && this.el["chat-text-input"].value === "") {
            ev.preventDefault();
            this.setComposerAgentMode(false);
            return;
          }
        }
      });
    }

    this.el["chat-composer-form"].addEventListener("submit", (ev) => {
      ev.preventDefault();
      this.closeSlashMenu();
      let text = this.el["chat-text-input"].value.trim();
      const hasMediaPending = this.pendingImages.length > 0;
      if (
        !this.composerAgentMode &&
        !hasMediaPending &&
        /^\/(ai|assist|ha)$/i.test(text) &&
        (this._detectedAssistant ||
          detectRoomAssistant(this._getMessagesForVoiceControls(), this.status?.peers || []))
      ) {
        this.el["chat-text-input"].value = "";
        this.setComposerAgentMode(true, { focus: true });
        return;
      }
      if (this.composerAgentMode && text && !/^[/!]/.test(text)) {
        text = `/ai ${text}`;
      }
      const images = [];
      const videos = [];
      for (const item of this.pendingImages) {
        if (item.kind === "video") {
          videos.push({
            dataUrl: item.dataUrl,
            width: item.width,
            height: item.height,
            duration: item.duration || 0,
            name: item.name,
            mime: item.mime,
            bytes: item.bytes,
          });
        } else {
          images.push({
            dataUrl: item.dataUrl,
            width: item.width,
            height: item.height,
            name: item.name,
            animated: Boolean(item.animated || item.kind === "gif"),
            bytes: item.bytes,
          });
        }
        this._revokePendingPreviewUrl(item);
      }
      if (!text && images.length === 0 && videos.length === 0) return;
      const payload = { text };
      if (images.length > 0) payload.images = images;
      if (videos.length > 0) payload.videos = videos;
      this.publishMessage("chat", payload);
      this.el["chat-text-input"].value = "";
      this.pendingImages = [];
      this.renderImageTray();
      this.el["composer-error"].classList.add("hidden");
      if (
        this.warframeBot.settings.enabled &&
        images.length === 0 &&
        videos.length === 0 &&
        /^!(?:wf|warframe)$/i.test(text)
      ) {
        this.ensureWarframeDashboard({ forcePost: true }).then((ok) => {
          if (ok) this.jumpToPersistentWarframeMessage();
        });
      }
      if (images.length === 0 && videos.length === 0 && text) {
        this.handleChatTriggersForText(text, this.status?.authorName || "Peer");
      }
    });

    this.el["json-composer-form"].addEventListener("submit", (ev) => {
      ev.preventDefault();
      const msgType = this.el["json-type-input"].value.trim();
      const rawPayload = this.el["json-payload-input"].value.trim();
      if (!msgType) {
        this.showComposerError("Message type must not be empty.");
        return;
      }
      let parsedPayload;
      try {
        parsedPayload = JSON.parse(rawPayload);
      } catch (err) {
        this.showComposerError(`Invalid JSON payload: ${err.message}`);
        return;
      }
      this.el["composer-error"].classList.add("hidden");
      this.publishMessage(msgType, parsedPayload);
    });

    this.el["btn-toggle-raw"].addEventListener("click", () => {
      this.rawJsonMode = !this.rawJsonMode;
      this.el["btn-toggle-raw"].textContent = this.rawJsonMode ? "Chat View" : "Raw JSON";
      this.el["btn-toggle-raw"].classList.toggle("is-active", this.rawJsonMode);
      this.renderTypeFilterOptions();
      this.renderLog();
    });

    this.el["btn-export-encrypted"].addEventListener("click", () => this.exportEncryptedBackup());
    this.el["btn-export-log"].addEventListener("click", () => this.exportDecryptedLog());
    this.el["btn-clear-local-log"].addEventListener("click", () => this.wipeLocalLog());

    this.el["log-search-input"].addEventListener("input", () => this.renderLog());
    this.el["log-type-filter"].addEventListener("change", () => this.renderLog());

    window.addEventListener("hashchange", () => this.handleUrlHashFragment());

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") {
        if (this.wasm) {
          this.onForegroundResume();
        }
        this._maybeReloadWatchSessionOnFocus();
      }
    });

    const teardownAll = () => {
      if (this.voice.inVoice) {
        this.leaveVoiceChat(/* silent = */ true);
      }
      if (this.roomRendezvous) {
        try {
          this.notifyRelayPeersClosing();
          this.roomRendezvous.stop();
        } catch {
          // ignore
        }
      }
      for (const entry of this.roomDialing.values()) {
        try {
          entry.pc.close();
        } catch {
          // ignore
        }
      }
      if (this.keepaliveWorker) {
        try {
          this.keepaliveWorker.terminate();
        } catch {
          // ignore
        }
      }
      for (const vdc of this.voiceChannels.values()) {
        try {
          vdc.close();
        } catch {
          // ignore
        }
      }
      for (const p of this.directPeers.values()) {
        try {
          p.dc.close();
          p.pc.close();
        } catch {
          // ignore
        }
      }
      if (this.topo.rafId) {
        cancelAnimationFrame(this.topo.rafId);
        this.topo.rafId = null;
      }
      if (this.topo.statsTimer) {
        clearInterval(this.topo.statsTimer);
        this.topo.statsTimer = null;
      }
      if (this.mediaSync.watchUiTimer) {
        clearInterval(this.mediaSync.watchUiTimer);
        this.mediaSync.watchUiTimer = null;
      }
      if (this.mediaSyncController) {
        try {
          this.mediaSyncController.destroy();
        } catch {
          // ignore
        }
      }
      if (this.bc) {
        try {
          this.bc.close();
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener("pagehide", teardownAll);
    window.addEventListener("beforeunload", teardownAll);
  }

  async init() {
    document.documentElement.setAttribute("data-app-version", APP_VERSION);
    this.bindElements();
    this.initTheme();
    this.initAdvPanels();
    this.initAdvancedMode();
    this.bindEvents();
    this.initPwa();

    // Purge legacy profile/message storage while preserving local room bookmarks (never auto-joined)
    purgeLegacyClientStorage();
    this.savedRooms = loadSavedRooms();
    this.lastJoinedRoom = loadLastJoinedRoom();
    this.el["profile-slot-label"].textContent = "in-memory session";
    this.profile = createEphemeralProfile();

    this.wasm = await SafeRustWasmMesh.loadFromUrl("./p2p_mesh.wasm");
    this.iceConfig = buildIceConfig(this.networkSettings);
    this.syncNetworkSettingsUi();
    await this.probeVoiceOpusSupport();
    this.updateVoiceCodecMeta();
    this.renderAppVersion();
    this.addTelemetry(
      "engine",
      `App ${APP_VERSION} · In-memory encrypted session ready (Direct P2P STUN + E2EE Relay fallback · ${this.voice.opusSupported ? "48 kHz Opus HD" : "16 kHz ADPCM fallback"})`
    );

    const initRes = this.wasm.call({
      cmd: "init",
      peerId: this.profile.peerId,
      authorName: this.profile.authorName,
      room: this.profile.room || "mesh-main",
      autoMeshEnabled: this.profile.autoMeshEnabled !== false,
      x25519Secret: this.profile.x25519Secret,
      meshKey: this.profile.meshKey,
      passphraseMode: Boolean(this.profile.passphraseMode),
      entropy: randomBase64Url(32),
    });
    this.status = initRes.status;
    this.logMessages = [];

    this.el["author-name-input"].value = this.status.authorName;
    this.el["auto-mesh-toggle"].checked = this.status.autoMeshEnabled;
    this.el["auto-mesh-badge"].textContent = this.status.autoMeshEnabled ? "ON" : "OFF";
    this.syncAudioSettingsUI();
    this.syncWarframeSettingsControls();
    this.syncWarframeUiStatus();
    this.syncBuiltinBotsSettingsControls();
    this.syncBuiltinBotsUiStatus();

    this.setupBroadcastChannel();
    this.startKeepaliveWorker();

    // Handle any #room=, #offer=, or #answer= fragment before first render to avoid lobby flash
    await this.handleUrlHashFragment();
    this.renderAll();

    // Discover any other live tabs open in this browser and sync live tab preferences
    this.broadcastMeshBeacon(true);
    this.postBroadcast({
      type: "tab-state-hello",
      fromPeerId: this.status.peerId,
    });

    window.__p2pDirect = this;
    this._syncDebugHandle();
    this._renderWatchTraceUi();
  }

  async runIceSelfTest() {
    const hint = this.el["turn-test-status"];
    const btn = this.el["btn-turn-test"];
    if (btn) btn.disabled = true;
    if (hint) hint.textContent = "Testing Direct STUN ICE + E2EE Relay paths (2s)…";
    const found = new Set();
    let pc = null;
    try {
      pc = this.createPeerConnection();
      pc.createDataChannel("ice-test");
      await new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        };
        pc.onicecandidate = (ev) => {
          if (!ev.candidate) {
            finish();
            return;
          }
          found.add(classifyIceCandidateType(ev.candidate.candidate));
        };
        pc.onicegatheringstatechange = () => {
          if (pc.iceGatheringState === "complete") finish();
        };
        pc.createOffer()
          .then((o) => pc.setLocalDescription(o))
          .catch(() => finish());
        const timer = setTimeout(finish, 2000);
      });
    } finally {
      if (pc) {
        try {
          pc.close();
        } catch {
          // ignore
        }
      }
      if (btn) btn.disabled = false;
    }

    const list = Array.from(found);
    const relayInfo = this.roomRendezvous
      ? `${this.roomRelayStatus.connectedCount}/${this.roomRelayStatus.totalCount} WSS relays ready`
      : "WSS relays connect when joining a room";
    const summary = `Path Test: ICE [${list.join(", ") || "none"}] · ${relayInfo} · zero TURN needed`;
    if (hint) hint.textContent = summary;
    this.addTelemetry("room", summary);
    this.showToast("Connection path check complete");
  }

  /* ================= PWA Installation & Static Shell Service Worker ================= */

  initPwa() {
    const standaloneQuery =
      typeof window.matchMedia === "function"
        ? window.matchMedia("(display-mode: standalone)")
        : null;
    const isStandalone = Boolean(
      (standaloneQuery && standaloneQuery.matches) || window.navigator.standalone === true
    );
    const ua = navigator.userAgent || "";
    const isIos =
      /(iphone|ipad|ipod)/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

    this.pwa = {
      deferredPrompt: null,
      isStandalone,
      isIos,
    };

    document.documentElement.setAttribute("data-pwa", isStandalone ? "standalone" : "browser");

    if (standaloneQuery && typeof standaloneQuery.addEventListener === "function") {
      standaloneQuery.addEventListener("change", (ev) => {
        this.pwa.isStandalone = Boolean(ev.matches);
        document.documentElement.setAttribute(
          "data-pwa",
          this.pwa.isStandalone ? "standalone" : "browser"
        );
        this.updatePwaInstallButton();
        this.renderAppVersion();
      });
    }

    window.addEventListener("beforeinstallprompt", (ev) => {
      ev.preventDefault();
      this.pwa.deferredPrompt = ev;
      this.updatePwaInstallButton();
    });

    window.addEventListener("appinstalled", () => {
      this.pwa.deferredPrompt = null;
      this.pwa.isStandalone = true;
      document.documentElement.setAttribute("data-pwa", "standalone");
      this.updatePwaInstallButton();
      this.renderAppVersion();
      this.showToast("App installed");
    });

    this.updatePwaInstallButton();

    // Register static app-shell Service Worker on secure origins (caches only public static shell)
    const canRegisterSw =
      "serviceWorker" in navigator &&
      (window.isSecureContext ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1");

    this.appVersionState = resolveSwVersionState({
      appVersion: APP_VERSION,
      supported: canRegisterSw,
      hasController: Boolean(canRegisterSw && navigator.serviceWorker?.controller),
    });
    this.renderAppVersion();

    if (canRegisterSw) {
      navigator.serviceWorker.addEventListener("controllerchange", () => {
        this.refreshAppVersionStatus();
      });

      const watchWorker = (worker) => {
        if (!worker) return;
        worker.addEventListener("statechange", () => {
          this.refreshAppVersionStatus();
        });
      };

      navigator.serviceWorker
        .register("./sw.js", { scope: "./" })
        .then((reg) => {
          this.swRegistration = reg;
          if (reg.installing) watchWorker(reg.installing);
          if (reg.waiting) watchWorker(reg.waiting);
          reg.addEventListener("updatefound", () => {
            watchWorker(reg.installing);
            this.refreshAppVersionStatus();
          });
          return this.refreshAppVersionStatus();
        })
        .catch(() => {
          // Ignore registration errors in restricted/private browsing contexts
          this.swRegistration = null;
          this.appVersionState = resolveSwVersionState({
            appVersion: APP_VERSION,
            supported: false,
          });
          this.renderAppVersion();
        });
    }
  }

  async refreshAppVersionStatus() {
    const canSw =
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      (window.isSecureContext ||
        window.location.hostname === "localhost" ||
        window.location.hostname === "127.0.0.1");

    if (!canSw) {
      this.appVersionState = resolveSwVersionState({
        appVersion: APP_VERSION,
        supported: false,
      });
      this.renderAppVersion();
      return this.appVersionState;
    }

    const reg = this.swRegistration || (await navigator.serviceWorker.getRegistration?.().catch(() => null));
    if (reg && !this.swRegistration) {
      this.swRegistration = reg;
    }

    const controller = navigator.serviceWorker.controller || null;
    const waiting = reg?.waiting || null;
    const installing = reg?.installing || null;

    const [ctrlInfo, waitInfo, cacheKeys] = await Promise.all([
      controller ? queryServiceWorkerVersion(controller) : Promise.resolve(null),
      waiting ? queryServiceWorkerVersion(waiting) : Promise.resolve(null),
      typeof caches !== "undefined" && typeof caches.keys === "function"
        ? caches.keys().catch(() => [])
        : Promise.resolve([]),
    ]);

    this.appVersionState = resolveSwVersionState({
      appVersion: APP_VERSION,
      supported: true,
      hasController: Boolean(controller),
      controllerVersion: ctrlInfo?.version || null,
      waitingVersion: waitInfo?.version || null,
      hasWaiting: Boolean(waiting),
      hasInstalling: Boolean(installing),
      cacheVersions: extractShellCacheVersions(cacheKeys),
    });
    this.renderAppVersion();
    return this.appVersionState;
  }

  renderAppVersion() {
    const info =
      this.appVersionState ||
      resolveSwVersionState({
        appVersion: APP_VERSION,
        supported: false,
      });
    const runtimeText = formatAppRuntimeSummary({
      wasmReady: Boolean(this.wasm),
      opusSupported: Boolean(this.voice?.opusSupported),
      isStandalone: Boolean(this.pwa?.isStandalone),
    });
    const fullTitle = `${info.detail} · ${runtimeText}`;
    const dotClass =
      info.severity === "ok" ? "is-synced" : info.severity === "warn" ? "is-warn" : "is-muted";

    const chip = this.el["app-version-chip"];
    const chipDot = this.el["app-version-dot"];
    const chipVer = this.el["app-version-display"];
    if (chipVer) chipVer.textContent = APP_VERSION;
    if (chipDot) chipDot.className = `status-dot version-dot ${dotClass}`;
    if (chip) {
      chip.classList.toggle("is-warn", info.severity === "warn");
      chip.classList.toggle("is-synced", info.severity === "ok");
      chip.title = `${fullTitle} (click to check for updates)`;
    }

    const footer = this.el["adv-version-footer"];
    const footDot = this.el["adv-version-dot"];
    const footVer = this.el["adv-version-number"];
    const footSw = this.el["adv-version-sw"];
    const footRuntime = this.el["adv-version-runtime"];
    const actionBtn = this.el["btn-version-action"];

    if (footVer) footVer.textContent = APP_VERSION;
    if (footDot) footDot.className = `status-dot version-dot ${dotClass}`;
    if (footSw) footSw.textContent = info.badge;
    if (footRuntime) footRuntime.textContent = runtimeText;
    if (footer) {
      footer.classList.toggle("is-warn", info.severity === "warn");
      footer.classList.toggle("is-synced", info.severity === "ok");
      footer.title = fullTitle;
    }
    if (actionBtn) {
      actionBtn.disabled = Boolean(this._checkingAppUpdate);
      if (this._checkingAppUpdate) {
        actionBtn.textContent = "Checking…";
        actionBtn.title = "Checking Service Worker for updates…";
      } else if (info.needsReload) {
        actionBtn.textContent = "Reload";
        actionBtn.title = info.detail;
      } else if (!info.supported) {
        actionBtn.textContent = "Reload";
        actionBtn.title = "Reload page to fetch the latest version";
      } else {
        actionBtn.textContent = "Check";
        actionBtn.title = "Check for app updates via Service Worker";
      }
    }
  }

  async checkForAppUpdate() {
    if (this._checkingAppUpdate) return;
    this._checkingAppUpdate = true;
    this.renderAppVersion();
    try {
      if (this.swRegistration && typeof this.swRegistration.update === "function") {
        await Promise.race([
          this.swRegistration.update().catch(() => {}),
          new Promise((resolve) => setTimeout(resolve, 4000)),
        ]);
      }
      const info = await this.refreshAppVersionStatus();
      if (info.needsReload) {
        const msg =
          info.state === "update-ready"
            ? `${info.badge} — click Reload in Advanced rail`
            : `App ${APP_VERSION} / ${info.badge} mismatch — click Reload`;
        this.addTelemetry("engine", info.detail);
        this.showToast(msg);
      } else if (info.state === "installing") {
        this.showToast("Downloading app update…");
      } else if (!info.supported) {
        this.showToast(`App ${APP_VERSION} · direct load (no Service Worker)`);
      } else {
        this.showToast(`Up to date (${APP_VERSION} · ${info.badge})`);
      }
    } finally {
      this._checkingAppUpdate = false;
      this.renderAppVersion();
    }
  }

  applyAppUpdateReload() {
    const waiting = this.swRegistration?.waiting || null;
    if (waiting && typeof waiting.postMessage === "function") {
      try {
        waiting.postMessage({ type: "p2p-skip-waiting" });
      } catch {
        // ignore
      }
      let reloaded = false;
      const doReload = () => {
        if (reloaded) return;
        reloaded = true;
        window.location.reload();
      };
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.addEventListener("controllerchange", doReload, { once: true });
      }
      setTimeout(doReload, 450);
      return;
    }
    window.location.reload();
  }

  updatePwaInstallButton() {
    const btn = this.el["btn-pwa-install"];
    if (!btn || !this.pwa) return;
    const canShow = !this.pwa.isStandalone && (Boolean(this.pwa.deferredPrompt) || this.pwa.isIos);
    btn.classList.toggle("hidden", !canShow);
  }

  async promptPwaInstall() {
    if (!this.pwa || this.pwa.isStandalone) return;
    if (this.pwa.deferredPrompt) {
      const promptEv = this.pwa.deferredPrompt;
      this.pwa.deferredPrompt = null;
      try {
        await promptEv.prompt();
        const choice = await promptEv.userChoice;
        if (choice && choice.outcome === "accepted") {
          this.showToast("Installing app…");
        }
      } catch {
        // user dismissed or prompt unavailable
      } finally {
        this.updatePwaInstallButton();
      }
      return;
    }
    if (this.pwa.isIos) {
      this.showToast("Tap Share → Add to Home Screen to install");
    }
  }

  /* ================= Simple vs Advanced Mode, Collapsible & Pinnable Rail Panels ================= */

  initAdvPanels() {
    const valid = new Set(["connect", "network", "bot", "diagnostics"]);
    this.advPanels.open.clear();
    this.advPanels.pinned.clear();
    try {
      const savedOpen = JSON.parse(sessionStorage.getItem("p2p-direct-panel-open") || "[]");
      if (Array.isArray(savedOpen)) {
        for (const k of savedOpen) {
          if (valid.has(k)) this.advPanels.open.add(k);
        }
      }
      const savedPins = JSON.parse(sessionStorage.getItem("p2p-direct-panel-pins") || "[]");
      if (Array.isArray(savedPins)) {
        for (const k of savedPins) {
          if (valid.has(k)) this.advPanels.pinned.add(k);
        }
      }
    } catch {
      // default: ALL collapsed, NONE pinned
    }
    this.syncAdvPanelsDom();
  }

  _persistAdvPanels() {
    try {
      sessionStorage.setItem("p2p-direct-panel-open", JSON.stringify(Array.from(this.advPanels.open)));
      sessionStorage.setItem("p2p-direct-panel-pins", JSON.stringify(Array.from(this.advPanels.pinned)));
    } catch {
      // ignore storage restrictions
    }
  }

  syncAdvPanelsDom() {
    const panelTitles = {
      connect: "Connect Peer",
      network: "Peers & Network",
      bot: "Self-Host a Bot",
      diagnostics: "Activity & Stats",
    };
    for (const key of Object.keys(panelTitles)) {
      const sec = document.getElementById(`adv-panel-${key}`);
      if (!sec) continue;
      const isOpen = this.advPanels.open.has(key);
      const isPinned = this.advPanels.pinned.has(key);
      sec.setAttribute("data-collapsed", isOpen ? "false" : "true");
      sec.setAttribute("data-pinned", isPinned ? "true" : "false");
      const toggleBtn = sec.querySelector(`[data-toggle-panel="${key}"]`);
      if (toggleBtn) {
        toggleBtn.setAttribute("aria-expanded", isOpen ? "true" : "false");
      }
      const pinBtn = sec.querySelector(`[data-pin-panel="${key}"]`);
      if (pinBtn) {
        pinBtn.setAttribute("aria-pressed", isPinned ? "true" : "false");
        pinBtn.title = isPinned
          ? `Unpin ${panelTitles[key]} (hide when Advanced is off)`
          : `Pin ${panelTitles[key]} so it stays visible even when Advanced is off`;
      }
    }
    document.documentElement.setAttribute(
      "data-has-pinned",
      this.advPanels.pinned.size > 0 ? "true" : "false"
    );
    this._syncTopologyTimers();
  }

  setAdvPanelOpen(key, isOpen, persist = true) {
    if (!key) return;
    if (isOpen) {
      this.advPanels.open.add(key);
    } else {
      this.advPanels.open.delete(key);
    }
    if (persist) this._persistAdvPanels();
    this.syncAdvPanelsDom();
    if (key === "network" && isOpen && this.status) {
      this.pollPeerTransportStats();
      this.renderTopology();
      this.renderTopologyInspector();
    }
  }

  toggleAdvPanel(key) {
    this.setAdvPanelOpen(key, !this.advPanels.open.has(key), true);
  }

  setAdvPanelPinned(key, isPinned, persist = true) {
    if (!key) return;
    const names = {
      connect: "Connect Peer",
      network: "Peers & Network",
      bot: "Self-Host a Bot",
      diagnostics: "Activity & Stats",
    };
    if (isPinned) {
      this.advPanels.pinned.add(key);
    } else {
      this.advPanels.pinned.delete(key);
    }
    if (persist) this._persistAdvPanels();
    this.syncAdvPanelsDom();
    if (this.status) {
      this.syncLayoutAttributes();
      if (key === "network" && isPinned && this.advPanels.open.has("network")) {
        this.pollPeerTransportStats();
        this.renderTopology();
      }
    }
    if (persist && names[key]) {
      this.showToast(
        isPinned
          ? `Pinned ${names[key]} — stays visible outside Advanced`
          : `Unpinned ${names[key]}`
      );
    }
  }

  toggleAdvPanelPin(key) {
    this.setAdvPanelPinned(key, !this.advPanels.pinned.has(key), true);
  }

  isTopologyVisible() {
    if (!this.advPanels.open.has("network")) return false;
    if (this.advancedMode) return true;
    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    return inRoom && this.advPanels.pinned.has("network");
  }

  _syncTopologyTimers() {
    const visible = this.isTopologyVisible();
    const needStatsPoll = visible || (this.advancedMode && this.directPeers.size > 0);
    if (needStatsPoll) {
      if (!this.topo.statsTimer) {
        this.topo.statsTimer = setInterval(() => {
          const stillNeed = this.isTopologyVisible() || (this.advancedMode && this.directPeers.size > 0);
          if (!stillNeed) {
            this._syncTopologyTimers();
            return;
          }
          this.pollPeerTransportStats();
        }, 2400);
      }
    } else if (this.topo.statsTimer) {
      clearInterval(this.topo.statsTimer);
      this.topo.statsTimer = null;
    }

    if (visible) {
      if (this.topo.particles.length > 0 && !this.topo.rafId) {
        this.topo.lastFrameMs = performance.now();
        this.topo.rafId = requestAnimationFrame(this.topo.boundTick);
      }
    } else if (this.topo.rafId) {
      cancelAnimationFrame(this.topo.rafId);
      this.topo.rafId = null;
    }
  }

  initAdvancedMode() {
    const initial = document.documentElement.getAttribute("data-advanced") === "true";
    this.setAdvancedMode(initial, /* persist = */ false);
  }

  setAdvancedMode(enabled, persist = true) {
    this.advancedMode = Boolean(enabled);
    document.documentElement.setAttribute("data-advanced", this.advancedMode ? "true" : "false");

    const btn = this.el["btn-advanced-toggle"];
    if (btn) {
      btn.classList.toggle("is-active", this.advancedMode);
      btn.setAttribute("aria-pressed", String(this.advancedMode));
      btn.title = this.advancedMode
        ? "Return to simple room view"
        : "Show advanced networking, manual connect, and JSON tools";
    }

    if (persist) {
      try {
        sessionStorage.setItem("p2p-direct-advanced", this.advancedMode ? "true" : "false");
      } catch {
        // ignore storage restrictions
      }
    }

    if (!this.advancedMode) {
      if (this.rawJsonMode) {
        this.rawJsonMode = false;
        if (this.el["btn-toggle-raw"]) {
          this.el["btn-toggle-raw"].textContent = "Raw JSON";
          this.el["btn-toggle-raw"].classList.remove("is-active");
        }
      }
      if (this.composerMode !== "chat") {
        this.switchComposerMode("chat");
      }
      if (this.el["log-search-input"]) this.el["log-search-input"].value = "";
      if (this.el["log-type-filter"]) this.el["log-type-filter"].value = "";
    }

    if (this.advancedMode) {
      const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
      if (!inRoom && typeof window !== "undefined" && window.innerWidth <= 1020) {
        this.setMobileAdvTab("connect", { autoOpen: true, scrollTop: false });
      }
    }

    this._syncTopologyTimers();
    this._syncDebugHandle();
    this._renderWatchTraceUi();

    if (this.status) {
      this.renderAll();
      if (this.advancedMode) {
        this.updateVoiceAdvancedStats();
        if (this.directPeers.size > 0) {
          this.pollPeerTransportStats();
        }
      }
    } else {
      this.syncLayoutAttributes();
    }
  }

  toggleAdvancedMode() {
    this.setAdvancedMode(!this.advancedMode, true);
  }

  _buildDebugSnapshot() {
    const watchSt = this.mediaSyncController ? this.mediaSyncController.getWatchState() : null;
    const watchState = watchSt
      ? {
          active: Boolean(watchSt.active),
          playing: Boolean(watchSt.playing),
          provider: watchSt.provider || "",
          mediaId: watchSt.mediaId || "",
          playlistId: watchSt.playlistId || "",
          playlistIndex: Number(watchSt.playlistIndex) || 0,
          trackUri: watchSt.trackUri || "",
          positionMs: Number(watchSt.positionMs) || 0,
          projectedPosMs: watchSt.active ? projectMediaPositionMs(watchSt, Date.now()) : 0,
          rateMilli: Number(watchSt.rateMilli) || 1000,
          loop: Boolean(watchSt.loop),
          rev: Number(watchSt.rev) || 0,
          epoch: Number(watchSt.epoch) || 0,
          actor: watchSt.actor || "",
          actorName: watchSt.actorName || "",
          queueLength: Array.isArray(watchSt.queue) ? watchSt.queue.length : 0,
        }
      : null;
    const watchNotice = this.mediaSyncController ? this.mediaSyncController.getWatchNotice() : null;
    const peers = (this.status?.peers || []).map((p) => ({
      peerId: p.peerId || "",
      authorName: p.authorName || "",
      inVoice: Boolean(p.inVoice),
      connected: Boolean(this.directPeers.has(p.peerId) || this.relayPeers.has(p.peerId)),
      transport: this.directPeers.has(p.peerId)
        ? "direct"
        : this.relayPeers.has(p.peerId)
          ? "relay"
          : "mesh",
      rttMs: typeof p.rttMs === "number" && Number.isFinite(p.rttMs) ? Math.round(p.rttMs) : null,
    }));
    const sw = this.appVersionState || null;
    const swState = sw
      ? {
          state: sw.state,
          badge: sw.badge,
          swVersion: sw.swVersion || null,
          needsReload: Boolean(sw.needsReload),
          severity: sw.severity,
          supported: Boolean(sw.supported),
        }
      : null;
    return Object.freeze({
      appVersion: APP_VERSION,
      peerId: this.status?.peerId || "",
      roomId: this.activeRoom?.topic || this.status?.room || "",
      peers,
      watchState,
      watchNotice,
      swState,
      traceCount: this.watchTrace ? this.watchTrace.count() : 0,
      traceEnabled: this.watchTrace ? this.watchTrace.isEnabled() : false,
    });
  }

  _syncDebugHandle() {
    if (typeof window === "undefined") return;
    const shouldExpose = Boolean(this._debugQueryEnabled || this.advancedMode);
    if (!shouldExpose) {
      if ("__P2P_DEBUG__" in window) {
        try {
          delete window.__P2P_DEBUG__;
        } catch {
          // ignore non-configurable
        }
      }
      return;
    }
    if (!this._debugHandle) {
      const app = this;
      const handle = {};
      Object.defineProperties(handle, {
        appVersion: {
          enumerable: true,
          get: () => APP_VERSION,
        },
        peerId: {
          enumerable: true,
          get: () => app.status?.peerId || "",
        },
        roomId: {
          enumerable: true,
          get: () => app.activeRoom?.topic || app.status?.room || "",
        },
        peers: {
          enumerable: true,
          get: () => app._buildDebugSnapshot().peers,
        },
        watchState: {
          enumerable: true,
          get: () => app._buildDebugSnapshot().watchState,
        },
        watchNotice: {
          enumerable: true,
          get: () => app._buildDebugSnapshot().watchNotice,
        },
        swState: {
          enumerable: true,
          get: () => app._buildDebugSnapshot().swState,
        },
        traceCount: {
          enumerable: true,
          get: () => (app.watchTrace ? app.watchTrace.count() : 0),
        },
        traceEnabled: {
          enumerable: true,
          get: () => (app.watchTrace ? app.watchTrace.isEnabled() : false),
        },
        snapshot: {
          enumerable: true,
          value: () => app._buildDebugSnapshot(),
        },
        exportWatchTrace: {
          enumerable: true,
          value: () => app._buildWatchTraceExport(),
        },
      });
      this._debugHandle = Object.freeze(handle);
    }
    try {
      Object.defineProperty(window, "__P2P_DEBUG__", {
        configurable: true,
        enumerable: true,
        writable: false,
        value: this._debugHandle,
      });
    } catch {
      // ignore restricted window environments
    }
  }

  _scheduleWatchTraceUiUpdate() {
    if (typeof requestAnimationFrame !== "function") {
      this._renderWatchTraceUi();
      return;
    }
    if (this._watchTraceUiRaf !== null) return;
    this._watchTraceUiRaf = requestAnimationFrame(() => {
      this._watchTraceUiRaf = null;
      this._renderWatchTraceUi();
    });
  }

  _renderWatchTraceUi() {
    const box = this.el["watch-trace-box"];
    const statusEl = this.el["watch-trace-status"];
    const toggleBtn = this.el["btn-watch-trace-toggle"];
    const exportBtn = this.el["btn-watch-trace-export"];
    const recording = Boolean(this.watchTrace?.isEnabled());
    const count = this.watchTrace ? this.watchTrace.count() : 0;
    const dropped = this.watchTrace ? this.watchTrace.dropped() : 0;
    if (box) {
      box.classList.toggle("is-recording", recording);
    }
    if (statusEl) {
      const prefix = recording ? "Rec" : "Off";
      statusEl.textContent = dropped > 0 ? `${prefix} · ${count} (+${dropped} trimmed)` : `${prefix} · ${count}`;
    }
    if (toggleBtn) {
      toggleBtn.classList.toggle("is-recording", recording);
      toggleBtn.setAttribute("aria-pressed", String(recording));
      toggleBtn.textContent = recording ? "Stop Watch Trace" : "Record Watch Trace";
    }
    if (exportBtn) {
      exportBtn.disabled = count === 0;
    }
  }

  toggleWatchTraceRecording() {
    if (!this.watchTrace) return;
    const next = !this.watchTrace.isEnabled();
    this.watchTrace.setEnabled(next);
    this.mediaSyncController?.setDebugEventSink(this.watchTrace.getSink());
    this._renderWatchTraceUi();
    this.addTelemetry(
      "info",
      next
        ? "Watch Trace recording enabled (max 2,000 sanitized events)"
        : `Watch Trace recording paused (${this.watchTrace.count()} event(s) buffered)`
    );
    this.showToast(
      next
        ? "Recording Watch Trace events"
        : `Watch Trace paused (${this.watchTrace.count()} events)`
    );
  }

  _buildWatchTraceExport() {
    const snap = this._buildDebugSnapshot();
    return this.watchTrace.exportTrace({
      appVersion: APP_VERSION,
      peerId: snap.peerId,
      watchState: snap.watchState,
      watchNotice: snap.watchNotice,
    });
  }

  exportWatchTrace() {
    if (!this.watchTrace || this.watchTrace.count() === 0) {
      this.showToast("No Watch Trace events recorded yet");
      return;
    }
    const payload = this._buildWatchTraceExport();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `p2p-direct-watch-trace-${this.status?.peerId || "local"}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast(`Exported ${payload.count} watch trace event(s)`);
  }

  syncLayoutAttributes() {
    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    document.documentElement.setAttribute("data-in-room", inRoom ? "true" : "false");
    document.documentElement.setAttribute(
      "data-has-pinned",
      this.advPanels.pinned.size > 0 ? "true" : "false"
    );
    this.syncMobileAdvNav();
    this._syncTopologyTimers();
  }

  setMobileAdvTab(tab, { autoOpen = true, scrollTop = true } = {}) {
    const valid = tab === "connect" || tab === "network" ? tab : "chat";
    this.mobileAdvTab = valid;
    document.documentElement.setAttribute("data-mobile-tab", valid);

    for (const btn of document.querySelectorAll("[data-mobile-tab-btn]")) {
      const isActive = btn.getAttribute("data-mobile-tab-btn") === valid;
      btn.classList.toggle("is-active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    }

    if (autoOpen) {
      if (valid === "connect") {
        this.setAdvPanelOpen("connect", true, false);
      } else if (valid === "network") {
        const netTargets = this.advancedMode
          ? ["network"]
          : ["network", "bot", "diagnostics"].filter((k) => this.advPanels.pinned.has(k));
        for (const key of netTargets) {
          this.setAdvPanelOpen(key, true, false);
        }
        if (this.status && this.advPanels.open.has("network")) {
          this.pollPeerTransportStats();
          this.renderTopology();
          this.renderTopologyInspector();
        }
      }
    }

    if (scrollTop && typeof window !== "undefined" && window.innerWidth <= 1020) {
      window.scrollTo(0, 0);
    }
  }

  syncMobileAdvNav() {
    const roomsBadge = this.el["mobile-tab-rooms-badge"];
    if (roomsBadge) {
      const savedCount = Array.isArray(this.savedRooms) ? this.savedRooms.length : 0;
      roomsBadge.textContent = String(savedCount);
      roomsBadge.classList.toggle("hidden", savedCount === 0);
    }
    const peersBadge = this.el["mobile-tab-peers-badge"];
    if (peersBadge) {
      const peerCount = Array.isArray(this.status?.peers) ? this.status.peers.length : 0;
      peersBadge.textContent = String(peerCount);
      peersBadge.classList.toggle("hidden", peerCount === 0);
    }

    const nav = this.el["mobile-adv-nav"];
    if (!nav) return;
    const connectBtn = nav.querySelector('[data-mobile-tab-btn="connect"]');
    const networkBtn = nav.querySelector('[data-mobile-tab-btn="network"]');
    const showConnect = this.advancedMode || this.advPanels.pinned.has("connect");
    const showNetwork =
      this.advancedMode ||
      this.advPanels.pinned.has("network") ||
      this.advPanels.pinned.has("bot") ||
      this.advPanels.pinned.has("diagnostics");
    if (connectBtn) connectBtn.classList.toggle("hidden", !showConnect);
    if (networkBtn) networkBtn.classList.toggle("hidden", !showNetwork);

    if (
      (this.mobileAdvTab === "connect" && !showConnect) ||
      (this.mobileAdvTab === "network" && !showNetwork)
    ) {
      this.setMobileAdvTab("chat", { autoOpen: false, scrollTop: false });
    } else {
      document.documentElement.setAttribute("data-mobile-tab", this.mobileAdvTab || "chat");
    }
  }

  _syncVoiceStatsCollapseUi() {
    const toggleBtn = this.el["btn-voice-stats-toggle"];
    const cardCount = this.voice?.cardCache ? this.voice.cardCache.size : 0;
    if (toggleBtn) {
      toggleBtn.classList.toggle("hidden", !this.advancedMode || cardCount === 0);
      toggleBtn.classList.toggle("is-compact", this.voiceStatsCompact);
      toggleBtn.setAttribute("aria-pressed", String(this.voiceStatsCompact));
      toggleBtn.textContent = this.voiceStatsCompact ? "Stats ▾" : "Stats ▴";
    }
    if (this.voice?.cardCache) {
      for (const [rowKey, entry] of this.voice.cardCache.entries()) {
        if (!entry?.advStatsEl) continue;
        const collapsed = this.voiceStatsCompact
          ? !this.collapsedVoiceStatsCards.has(`expand:${rowKey}`)
          : this.collapsedVoiceStatsCards.has(rowKey);
        entry.advStatsEl.setAttribute("data-vas-collapsed", collapsed ? "true" : "false");
      }
    }
  }

  toggleVoiceStatsCompact() {
    this.voiceStatsCompact = !this.voiceStatsCompact;
    this.collapsedVoiceStatsCards.clear();
    this._syncVoiceStatsCollapseUi();
  }

  toggleVoiceCardStatsCollapsed(rowKey) {
    if (!rowKey) return;
    if (this.voiceStatsCompact) {
      const expKey = `expand:${rowKey}`;
      if (this.collapsedVoiceStatsCards.has(expKey)) {
        this.collapsedVoiceStatsCards.delete(expKey);
      } else {
        this.collapsedVoiceStatsCards.add(expKey);
      }
    } else if (this.collapsedVoiceStatsCards.has(rowKey)) {
      this.collapsedVoiceStatsCards.delete(rowKey);
    } else {
      this.collapsedVoiceStatsCards.add(rowKey);
    }
    this._syncVoiceStatsCollapseUi();
  }

  createRoomFromLobby() {
    const typedName = (this.el["lobby-room-name-input"]?.value || "").trim();
    this.createLongLivedRoom({ freshKey: false, roomNameOverride: typedName });
  }

  async joinRoomFromLobby() {
    const raw = (this.el["lobby-room-link-input"]?.value || "").trim();
    if (!raw) {
      this.showNotice("lobby-notice", "warn", "Paste a room invite link first.");
      return;
    }
    this.el["lobby-notice"]?.classList.add("hidden");
    this.el["lobby-passphrase-box"]?.classList.add("hidden");

    try {
      const passInput = this.el["e2ee-passphrase-input"].value;
      const decoded = this.wasm.call({
        cmd: "decode_signal",
        input: raw,
        passphrase: passInput || undefined,
      });
      if (decoded.signal.kind === "offer") {
        this.el["lobby-room-link-input"].value = "";
        this.setAdvancedMode(true);
        this.setAdvPanelOpen("connect", true);
        await this.handleJoinOfferSubmit(raw);
        return;
      }
      if (decoded.signal.kind === "answer") {
        this.el["lobby-room-link-input"].value = "";
        this.setAdvancedMode(true);
        this.setAdvPanelOpen("connect", true);
        await this.handleHostAnswerSubmit(raw);
        return;
      }
    } catch {
      // Fall through to joinLongLivedRoomLink so passphrase prompt / clean error notice displays
    }

    await this.joinLongLivedRoomLink(raw);
  }

  async unlockRoomFromLobby() {
    const pass = this.el["lobby-passphrase-input"]?.value || "";
    if (!pass) {
      this.showNotice("lobby-notice", "warn", "Enter the shared room passphrase.");
      return;
    }
    this.el["e2ee-passphrase-input"].value = pass;
    this.el["lobby-passphrase-input"].value = "";
    await this.applyPassphrase();
  }

  /* ================= Theme & Chat Media Helpers ================= */

  initTheme() {
    const current =
      document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
    this.applyTheme(current, /* persist = */ false, /* broadcast = */ false);
  }

  applyTheme(theme, persist = true, broadcast = false) {
    const isDark = theme === "dark";
    const root = document.documentElement;
    root.classList.add("theme-switching");
    root.setAttribute("data-theme", isDark ? "dark" : "light");
    void root.offsetHeight;
    root.classList.remove("theme-switching");
    if (this.el["icon-moon"] && this.el["icon-sun"]) {
      this.el["icon-moon"].classList.toggle("hidden", isDark);
      this.el["icon-sun"].classList.toggle("hidden", !isDark);
    }
    if (this.el["btn-theme-toggle"]) {
      const label = isDark ? "Switch to light mode" : "Switch to dark mode";
      this.el["btn-theme-toggle"].title = label;
      this.el["btn-theme-toggle"].setAttribute("aria-label", label);
    }
    if (persist) {
      try {
        sessionStorage.setItem("p2p-direct-theme", isDark ? "dark" : "light");
      } catch {
        // ignore storage restrictions
      }
    }
    if (broadcast) {
      this._userCustomizedTheme = true;
      this.broadcastTabState({ theme: isDark ? "dark" : "light" });
    }
    if (this.status) {
      this.renderTopology();
    }
  }

  toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme");
    this.applyTheme(current === "dark" ? "light" : "dark", true, true);
  }

  async addPendingImageFiles(files) {
    this.el["composer-error"].classList.add("hidden");
    const list = Array.from(files || []);
    let addedAny = false;
    let skippedUnsupported = 0;

    for (const file of list) {
      const mime = inferMediaMime(file);
      if (!mime) {
        skippedUnsupported += 1;
        continue;
      }
      if (this.pendingImages.length >= MAX_MEDIA_PER_MESSAGE) {
        this.showComposerError(`Up to ${MAX_MEDIA_PER_MESSAGE} attachments per message.`);
        break;
      }
      const usedBytes = this.pendingImages.reduce((sum, item) => sum + (item.bytes || 0), 0);
      const remainingBytes = MAX_TOTAL_MEDIA_BYTES - usedBytes;
      if (remainingBytes < 16_384) {
        this.showComposerError("Attachment size budget (10 MB) reached for this message — send it first.");
        break;
      }
      try {
        const prepared = await prepareMediaFile(file, mime, remainingBytes);
        this.pendingImages.push(prepared);
        addedAny = true;
      } catch (err) {
        this.showComposerError(`Could not attach ${file.name || "file"}: ${err.message}`);
      }
    }

    if (!addedAny && skippedUnsupported > 0) {
      this.showComposerError(
        "Unsupported file type — drop PNG, JPG, WebP, animated GIF (≤4 MB), or MP4/WebM/MOV/OGG video (≤8 MB)."
      );
    }

    this.renderImageTray();
    this.el["chat-text-input"].focus();
  }

  _revokePendingPreviewUrl(item) {
    if (item && item.previewUrl && item.previewUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(item.previewUrl);
      } catch {
        // ignore
      }
      item.previewUrl = null;
    }
  }

  removePendingImage(id) {
    const target = this.pendingImages.find((img) => img.id === id);
    if (target) this._revokePendingPreviewUrl(target);
    this.pendingImages = this.pendingImages.filter((img) => img.id !== id);
    this.renderImageTray();
  }

  renderImageTray() {
    const tray = this.el["chat-image-tray"];
    if (!tray) return;
    if (this.pendingImages.length === 0) {
      tray.innerHTML = "";
      tray.classList.add("hidden");
      return;
    }
    tray.classList.remove("hidden");
    tray.innerHTML = this.pendingImages
      .map((item) => {
        const isVideo = item.kind === "video";
        const isGif = item.kind === "gif" || Boolean(item.animated);
        const previewSrc = item.previewUrl || item.dataUrl;
        const thumbHtml = isVideo
          ? `<video src="${previewSrc}" muted playsinline preload="metadata"></video><span class="staged-media-tag is-video">VID</span>`
          : `<img src="${previewSrc}" alt="${escapeHtml(item.name)}" />${isGif ? '<span class="staged-media-tag">GIF</span>' : ""}`;
        const durPart =
          isVideo && typeof item.duration === "number" && item.duration > 0
            ? `${formatMediaDuration(item.duration)} · `
            : "";
        const dimsPart = item.width && item.height ? `${item.width}×${item.height} · ` : "";
        return `
          <div class="staged-image-chip" data-staged-img="${escapeHtml(item.id)}" data-media-kind="${escapeHtml(item.kind || "image")}">
            <div class="staged-media-thumb-wrap">${thumbHtml}</div>
            <div class="staged-image-meta">
              <span class="staged-image-name">${escapeHtml(item.name)}</span>
              <span>${durPart}${dimsPart}${formatByteSize(item.bytes)}</span>
            </div>
            <button type="button" class="staged-image-remove" data-remove-img="${escapeHtml(item.id)}" aria-label="Remove attachment">×</button>
          </div>
        `;
      })
      .join("");
    for (const btn of tray.querySelectorAll("[data-remove-img]")) {
      btn.addEventListener("click", () => this.removePendingImage(btn.dataset.removeImg));
    }
  }

  openLightbox(targetOrSrc, altFallback = "") {
    let cfg;
    if (typeof targetOrSrc === "string") {
      if (!isSafeImageSrc(targetOrSrc)) return;
      const isGif = targetOrSrc.startsWith("data:image/gif;");
      cfg = {
        kind: isGif ? "gif" : "image",
        src: targetOrSrc,
        blob: isGif ? dataUrlToBlob(targetOrSrc) : null,
        dataUrl: targetOrSrc,
        alt: altFallback || "Shared image",
        meta: altFallback || "",
        loop: false,
      };
    } else if (targetOrSrc && typeof targetOrSrc === "object") {
      cfg = targetOrSrc;
    } else {
      return;
    }

    this._cleanupLightboxTempUrl();
    const imgEl = this.el["lightbox-img"];
    const gifCanvasEl = this.el["lightbox-gif-canvas"];
    const gifWrapEl = this.el["lightbox-gif-wrap"];
    const videoEl = this.el["lightbox-video"];
    const toolbar = this.el["lightbox-toolbar"];
    const loopBtn = this.el["btn-lightbox-loop"];
    const metaEl = this.el["lightbox-meta"];

    if (gifCanvasEl) gifCanvasEl.classList.add("hidden");

    if (cfg.kind === "video") {
      let videoSrc = cfg.src || "";
      let ownsUrl = false;
      if (cfg.blob) {
        videoSrc = URL.createObjectURL(cfg.blob);
        ownsUrl = true;
      } else if (!SAFE_VIDEO_DATA_URL_RE.test(videoSrc) && !videoSrc.startsWith("blob:")) {
        return;
      }
      if (gifWrapEl) gifWrapEl.classList.add("hidden");
      imgEl.classList.add("hidden");
      imgEl.removeAttribute("src");
      videoEl.classList.remove("hidden");

      const syncId = cfg.syncTargetId || "";
      const synced = syncId ? this.mediaSync.states.get(syncId) : null;
      const inlineBinding = syncId ? this.mediaSync.videoBindings.get(syncId) : null;

      this.mediaSync.lightboxVideoApplying = true;
      this.mediaSync.lightboxVideoSuppressUntil = performance.now() + 650;
      // Preserve user's strictly-local volume/mute from inline video
      if (inlineBinding && inlineBinding.videoEl) {
        try {
          videoEl.volume = inlineBinding.videoEl.volume;
          videoEl.muted = inlineBinding.videoEl.muted;
        } catch {
          // ignore
        }
      }
      videoEl.loop = synced ? Boolean(synced.loop) : Boolean(cfg.loop);
      videoEl.playbackRate = synced ? (Number(synced.rateMilli) || 1000) / 1000 : 1;
      videoEl.src = videoSrc;
      const targetSec = synced ? projectMediaPositionMs(synced, Date.now()) / 1000 : 0;
      const applyInitialSeekAndPlay = () => {
        this.mediaSync.lightboxVideoApplying = true;
        this.mediaSync.lightboxVideoSuppressUntil = performance.now() + 500;
        try {
          if (videoEl.duration && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
            videoEl.currentTime = videoEl.loop
              ? targetSec % videoEl.duration
              : Math.min(targetSec, Math.max(0, videoEl.duration - 0.05));
          } else {
            videoEl.currentTime = targetSec;
          }
        } catch {
          // ignore
        }
        const shouldPlay = synced ? Boolean(synced.playing) : true;
        if (shouldPlay) {
          const p = videoEl.play();
          if (p && typeof p.catch === "function") p.catch(() => {});
        }
        this.mediaSync.lightboxVideoApplying = false;
      };
      if (videoEl.readyState >= 1) {
        applyInitialSeekAndPlay();
      } else {
        videoEl.addEventListener("loadedmetadata", applyInitialSeekAndPlay, { once: true });
      }
      this.mediaSync.lightboxVideoApplying = false;

      if (toolbar) toolbar.classList.remove("hidden");
      if (loopBtn) {
        loopBtn.classList.remove("hidden");
        loopBtn.textContent = videoEl.loop ? "Loop: On" : "Loop: Off";
        loopBtn.classList.toggle("is-active", videoEl.loop);
      }
      if (metaEl) metaEl.textContent = cfg.meta || cfg.alt || "Video";
      this.lightboxState = {
        kind: "video",
        blob: cfg.blob || null,
        dataUrl: cfg.dataUrl || "",
        tempUrl: ownsUrl ? videoSrc : null,
        syncTargetId: syncId,
      };
    } else if (cfg.kind === "gif") {
      let gifSrc = cfg.src || "";
      let ownsUrl = false;
      if (cfg.blob) {
        gifSrc = URL.createObjectURL(cfg.blob);
        ownsUrl = true;
      } else if (!isSafeImageSrc(gifSrc) && !gifSrc.startsWith("blob:")) {
        return;
      }
      this.mediaSync.lightboxVideoApplying = true;
      videoEl.pause();
      this.mediaSync.lightboxVideoApplying = false;
      videoEl.classList.add("hidden");
      videoEl.removeAttribute("src");
      if (gifWrapEl) gifWrapEl.classList.remove("hidden");
      imgEl.classList.remove("hidden");
      imgEl.src = gifSrc;
      imgEl.alt = cfg.alt || "Animated GIF";
      if (toolbar) toolbar.classList.remove("hidden");
      if (loopBtn) loopBtn.classList.add("hidden");
      if (metaEl) metaEl.textContent = cfg.meta || cfg.alt || "Animated GIF";
      this.lightboxState = {
        kind: "gif",
        blob: cfg.blob || null,
        dataUrl: cfg.dataUrl || gifSrc,
        tempUrl: ownsUrl ? gifSrc : null,
        syncTargetId: cfg.syncTargetId || "",
      };
      const gifBind = cfg.syncTargetId ? this.mediaSync.gifBindings.get(cfg.syncTargetId) : null;
      if (gifBind && gifBind.decoder && gifBind.timings) {
        this._ensureGifSyncLoop();
        const st = this.mediaSync.states.get(cfg.syncTargetId);
        if (st && !st.playing) {
          const idx = frameIndexForGifTime(gifBind.timings, st.positionMs || 0);
          this._renderGifFrameToCanvas(gifBind, idx, gifCanvasEl);
          if (gifCanvasEl) gifCanvasEl.classList.remove("hidden");
        }
      }
    } else {
      if (!isSafeImageSrc(cfg.src || "")) return;
      this.mediaSync.lightboxVideoApplying = true;
      videoEl.pause();
      this.mediaSync.lightboxVideoApplying = false;
      videoEl.classList.add("hidden");
      videoEl.removeAttribute("src");
      if (gifWrapEl) gifWrapEl.classList.remove("hidden");
      imgEl.classList.remove("hidden");
      imgEl.src = cfg.src;
      imgEl.alt = cfg.alt || "Shared image";
      if (toolbar) toolbar.classList.add("hidden");
      if (loopBtn) loopBtn.classList.add("hidden");
      if (metaEl) metaEl.textContent = "";
      this.lightboxState = {
        kind: "image",
        blob: null,
        dataUrl: cfg.src,
        tempUrl: null,
        syncTargetId: "",
      };
    }

    this.el["image-lightbox"].classList.remove("hidden");
  }

  replayLightbox() {
    const st = this.lightboxState;
    if (!st) return;
    const replayBtn = this.el["btn-lightbox-replay"];
    if (st.kind === "video") {
      const videoEl = this.el["lightbox-video"];
      this.mediaSync.lightboxVideoSuppressUntil = performance.now() + 550;
      try {
        videoEl.currentTime = 0;
      } catch {
        // ignore
      }
      const p = videoEl.play();
      if (p && typeof p.catch === "function") p.catch(() => {});
      videoEl.dataset.replayCount = String((Number(videoEl.dataset.replayCount) || 0) + 1);
      if (st.syncTargetId) {
        const prev = this.mediaSync.states.get(st.syncTargetId);
        this.publishMediaSync({
          targetId: st.syncTargetId,
          kind: "video",
          active: true,
          playing: true,
          positionMs: 0,
          rateMilli: Math.round((videoEl.playbackRate || 1) * 1000),
          loop: Boolean(videoEl.loop),
          epoch: (prev?.epoch || 0) + 1,
        });
      }
    } else if (st.kind === "gif") {
      const imgEl = this.el["lightbox-img"];
      if (st.blob) {
        const nextUrl = URL.createObjectURL(st.blob);
        this._cleanupLightboxTempUrl();
        st.tempUrl = nextUrl;
        imgEl.src = nextUrl;
      } else if (st.dataUrl) {
        imgEl.src = "";
        requestAnimationFrame(() => {
          imgEl.src = st.dataUrl;
        });
      }
      imgEl.dataset.replayCount = String((Number(imgEl.dataset.replayCount) || 0) + 1);
      if (st.syncTargetId) {
        const prev = this.mediaSync.states.get(st.syncTargetId);
        this.publishMediaSync({
          targetId: st.syncTargetId,
          kind: "gif",
          active: true,
          playing: true,
          positionMs: 0,
          rateMilli: 1000,
          loop: true,
          epoch: (prev?.epoch || 0) + 1,
        });
      }
    }
    if (replayBtn) {
      replayBtn.classList.add("is-active");
      setTimeout(() => replayBtn.classList.remove("is-active"), 300);
    }
  }

  toggleLightboxLoop() {
    if (!this.lightboxState || this.lightboxState.kind !== "video") return;
    const videoEl = this.el["lightbox-video"];
    const loopBtn = this.el["btn-lightbox-loop"];
    videoEl.loop = !videoEl.loop;
    if (loopBtn) {
      loopBtn.textContent = videoEl.loop ? "Loop: On" : "Loop: Off";
      loopBtn.classList.toggle("is-active", videoEl.loop);
    }
    if (this.lightboxState.syncTargetId) {
      const prev = this.mediaSync.states.get(this.lightboxState.syncTargetId);
      this.publishMediaSync({
        targetId: this.lightboxState.syncTargetId,
        kind: "video",
        active: true,
        playing: !videoEl.paused && !videoEl.ended,
        positionMs: Math.max(0, Math.round((videoEl.currentTime || 0) * 1000)),
        rateMilli: Math.round((videoEl.playbackRate || 1) * 1000),
        loop: Boolean(videoEl.loop),
        epoch: prev?.epoch || 0,
      });
    }
  }

  _cleanupLightboxTempUrl() {
    if (this.lightboxState?.tempUrl && this.lightboxState.tempUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(this.lightboxState.tempUrl);
      } catch {
        // ignore
      }
      this.lightboxState.tempUrl = null;
    }
  }

  closeLightbox() {
    const prevSyncVideoId =
      this.lightboxState?.kind === "video" ? this.lightboxState.syncTargetId : "";
    const prevLbVol = this.el["lightbox-video"]?.volume;
    const prevLbMuted = this.el["lightbox-video"]?.muted;

    this.el["image-lightbox"].classList.add("hidden");
    this.el["lightbox-img"].removeAttribute("src");
    if (this.el["lightbox-gif-canvas"]) {
      this.el["lightbox-gif-canvas"].classList.add("hidden");
    }
    if (this.el["lightbox-gif-wrap"]) {
      this.el["lightbox-gif-wrap"].classList.remove("hidden");
    }
    if (this.el["lightbox-video"]) {
      this.mediaSync.lightboxVideoApplying = true;
      this.mediaSync.lightboxVideoSuppressUntil = performance.now() + 400;
      try {
        this.el["lightbox-video"].pause();
      } catch {
        // ignore
      }
      this.el["lightbox-video"].removeAttribute("src");
      this.el["lightbox-video"].load();
      this.el["lightbox-video"].classList.add("hidden");
      this.mediaSync.lightboxVideoApplying = false;
    }
    if (this.el["lightbox-toolbar"]) {
      this.el["lightbox-toolbar"].classList.add("hidden");
    }
    this._cleanupLightboxTempUrl();
    this.lightboxState = null;

    // Hand playback smoothly back to the inline video card with preserved local volume
    if (prevSyncVideoId) {
      const bind = this.mediaSync.videoBindings.get(prevSyncVideoId);
      const st = this.mediaSync.states.get(prevSyncVideoId);
      if (bind && bind.videoEl) {
        if (typeof prevLbVol === "number") {
          try {
            bind.videoEl.volume = prevLbVol;
            bind.videoEl.muted = Boolean(prevLbMuted);
          } catch {
            // ignore
          }
        }
        if (st) {
          this._applyVideoSyncState(bind, st);
        }
      }
    }
  }

  /* ================= E2EE Synchronized Media (Videos, GIFs) & Watch Together ================= */

  /**
   * Publishes a synchronized media state update to all peers in the room via Safe Rust WASM.
   * Volume and mute are never transmitted.
   */
  publishMediaSync(partialState, opts = {}) {
    return this.mediaSyncController.publishMediaSync(partialState, opts);
  }

  /**
   * Handles a synchronized media state arriving from local mutation or a remote E2EE peer.
   */
  handleIncomingMediaSync(state) {
    this.mediaSyncController.handleIncomingMediaSync(state);
  }

  _handleIncomingVideoMediaSync(normalized, prev) {
    const bind = this.mediaSync.videoBindings.get(normalized.targetId);
    if (bind) {
      this._applyVideoSyncState(bind, normalized, prev);
    }
    const isLocalLightboxEcho =
      normalized.actor === this.status?.peerId &&
      this.mediaSync.lightboxVideoSuppressUntil > performance.now();
    if (
      !isLocalLightboxEcho &&
      this.lightboxState &&
      this.lightboxState.kind === "video" &&
      this.lightboxState.syncTargetId === normalized.targetId
    ) {
      this._applyLightboxVideoSyncState(normalized, prev);
    }
  }

  _handleIncomingGifMediaSync(normalized, prev) {
    const bind = this.mediaSync.gifBindings.get(normalized.targetId);
    if (bind) {
      this._applyGifSyncState(bind, normalized, prev);
    }
    if (
      normalized.actor !== this.status?.peerId &&
      this.lightboxState &&
      this.lightboxState.kind === "gif" &&
      this.lightboxState.syncTargetId === normalized.targetId &&
      normalized.epoch > 0 &&
      (!prev || normalized.epoch > (prev.epoch || 0))
    ) {
      const imgEl = this.el["lightbox-img"];
      if (imgEl && this.lightboxState.blob) {
        const nextUrl = URL.createObjectURL(this.lightboxState.blob);
        this._cleanupLightboxTempUrl();
        this.lightboxState.tempUrl = nextUrl;
        imgEl.src = nextUrl;
        imgEl.dataset.replayCount = String((Number(imgEl.dataset.replayCount) || 0) + 1);
      }
    }
  }

  _resetAllMediaSyncState() {
    if (this.mediaSync.gifRafId) {
      cancelAnimationFrame(this.mediaSync.gifRafId);
      this.mediaSync.gifRafId = null;
    }
    if (this.mediaSync.watchUiTimer) {
      clearInterval(this.mediaSync.watchUiTimer);
      this.mediaSync.watchUiTimer = null;
    }
    for (const bind of this.mediaSync.gifBindings.values()) {
      this._disposeGifBinding(bind);
    }
    this.mediaSync.gifBindings.clear();
    this.mediaSync.videoBindings.clear();
    this.mediaSyncController.resetAll();
  }

  _disposeGifBinding(bind) {
    if (!bind) return;
    bind.pendingRender = null;
    if (bind.decoder) {
      try {
        bind.decoder.close();
      } catch {
        // ignore
      }
      bind.decoder = null;
    }
    bind.timings = null;
  }

  _cleanupMediaBindingsForMsg(msgId) {
    if (!msgId) return;
    const msgStillExists = this.logMessages.some((item) => item.id === msgId);
    const vidPrefix = `vid:${msgId}:`;
    const gifPrefix = `gif:${msgId}:`;
    for (const [k, bind] of Array.from(this.mediaSync.gifBindings.entries())) {
      if (k.startsWith(gifPrefix)) {
        this._disposeGifBinding(bind);
        this.mediaSync.gifBindings.delete(k);
        if (!msgStillExists) {
          this.mediaSync.states.delete(k);
        }
      }
    }
    for (const k of Array.from(this.mediaSync.videoBindings.keys())) {
      if (k.startsWith(vidPrefix)) {
        this.mediaSync.videoBindings.delete(k);
        if (!msgStillExists) {
          this.mediaSync.states.delete(k);
        }
      }
    }
  }

  /* ---- Frame-Accurate Rust + ImageDecoder GIF Synchronization ---- */

  async _initGifSyncEngine(bind, blob) {
    if (!bind || !blob || !this.wasm) return;
    try {
      // Yield a macrotask when voice is active so large GIF decoding never competes with 20ms audio frames
      if (this.voice?.joined) {
        await new Promise((r) => setTimeout(r, 40));
      }
      const buf = await blob.arrayBuffer();
      if (!bind.imgEl || !bind.imgEl.isConnected) return;
      const bytes = new Uint8Array(buf);
      const timings = this.wasm.parseGifTimings(bytes);
      if (!timings || timings.frameCount <= 1 || timings.totalDurationMs <= 0) {
        return;
      }
      bind.timings = timings;

      if (typeof ImageDecoder === "function") {
        if (this.voice?.joined) {
          await new Promise((r) => setTimeout(r, 16));
        }
        let supported = true;
        if (typeof ImageDecoder.isTypeSupported === "function") {
          supported = await ImageDecoder.isTypeSupported("image/gif").catch(() => false);
        }
        if (supported && bind.imgEl.isConnected) {
          // Zero-copy: bytes is already our exclusive copy from blob.arrayBuffer()
          const decoder = new ImageDecoder({
            data: bytes,
            type: "image/gif",
          });
          await decoder.tracks.ready;
          if (!bind.imgEl.isConnected) {
            decoder.close();
            return;
          }
          bind.decoder = decoder;
          const st = this.mediaSync.states.get(bind.syncTargetId);
          if (st) {
            this._applyGifSyncState(bind, st, null);
          } else {
            // Deterministic local anchor until a synced peer broadcasts state
            this.mediaSync.states.set(bind.syncTargetId, {
              targetId: bind.syncTargetId,
              kind: "gif",
              rev: 0,
              actor: "",
              actorName: "",
              active: true,
              playing: true,
              positionMs: 0,
              rateMilli: 1000,
              loop: true,
              epoch: 0,
              anchorMs: Date.now(),
            });
            if (bind.syncCanvasEl) bind.syncCanvasEl.classList.remove("hidden");
          }
          this._ensureGifSyncLoop();
        }
      }
    } catch {
      // Fallback gracefully to native <img> + freeze canvas sync
    }
  }

  _ensureGifSyncLoop() {
    if (this.mediaSync.gifRafId || this.mediaSync.gifBindings.size === 0) return;
    this.mediaSync.gifRafId = requestAnimationFrame(this.mediaSync.boundGifTick);
  }

  _renderGifFrameToCanvas(bind, frameIdx, targetCanvas, mirrorCanvas = null) {
    if (!bind || !bind.decoder || !targetCanvas) return;
    if (bind.decoding) {
      bind.pendingRender = { frameIdx, targetCanvas, mirrorCanvas };
      return;
    }
    bind.decoding = true;
    const clampedIdx = Math.max(0, Math.min((bind.timings?.frameCount || 1) - 1, frameIdx));
    bind.decoder
      .decode({ frameIndex: clampedIdx })
      .then((res) => {
        const frame = res?.image;
        if (!frame) return;
        try {
          const w = frame.displayWidth || frame.codedWidth || bind.timings?.width || 0;
          const h = frame.displayHeight || frame.codedHeight || bind.timings?.height || 0;
          if (w > 0 && h > 0) {
            if (targetCanvas.width !== w || targetCanvas.height !== h) {
              targetCanvas.width = w;
              targetCanvas.height = h;
            }
            const ctx = targetCanvas.getContext("2d");
            if (ctx) {
              ctx.clearRect(0, 0, w, h);
              ctx.drawImage(frame, 0, 0, w, h);
            }
            targetCanvas.dataset.gifFrame = String(clampedIdx);
            if (bind.imgEl) {
              bind.imgEl.dataset.gifFrame = String(clampedIdx);
            }
            if (mirrorCanvas) {
              if (mirrorCanvas.width !== w || mirrorCanvas.height !== h) {
                mirrorCanvas.width = w;
                mirrorCanvas.height = h;
              }
              const mCtx = mirrorCanvas.getContext("2d");
              if (mCtx) {
                mCtx.clearRect(0, 0, w, h);
                mCtx.drawImage(frame, 0, 0, w, h);
              }
              mirrorCanvas.dataset.gifFrame = String(clampedIdx);
            }
          }
          bind.lastRenderedFrame = clampedIdx;
        } finally {
          frame.close();
        }
      })
      .catch(() => {
        // ignore transient decode race
      })
      .finally(() => {
        bind.decoding = false;
        const next = bind.pendingRender;
        bind.pendingRender = null;
        if (next && bind.decoder) {
          this._renderGifFrameToCanvas(bind, next.frameIdx, next.targetCanvas, next.mirrorCanvas);
        }
      });
  }

  _tickSyncedGifs() {
    this.mediaSync.gifRafId = null;
    if (this.mediaSync.gifBindings.size === 0) return;

    const nowMs = Date.now();
    let anyActive = false;
    const lbOpenGifId =
      this.lightboxState?.kind === "gif" ? this.lightboxState.syncTargetId : "";
    const lbCanvas = lbOpenGifId ? this.el["lightbox-gif-canvas"] : null;

    for (const [id, bind] of this.mediaSync.gifBindings.entries()) {
      if (!bind.imgEl || !bind.imgEl.isConnected) {
        this._disposeGifBinding(bind);
        this.mediaSync.gifBindings.delete(id);
        continue;
      }
      if (!bind.decoder || !bind.timings) continue;
      const st = this.mediaSync.states.get(id);
      if (!st || !st.playing) continue;
      anyActive = true;

      const posMs = projectMediaPositionMs(st, nowMs);
      const frameIdx = frameIndexForGifTime(bind.timings, posMs);
      const isInLightbox = lbOpenGifId === id && lbCanvas;
      if (isInLightbox && lbCanvas.classList.contains("hidden")) {
        lbCanvas.classList.remove("hidden");
      }
      if (frameIdx !== bind.lastRenderedFrame && !bind.decoding) {
        if (bind.syncCanvasEl && bind.syncCanvasEl.classList.contains("hidden")) {
          bind.syncCanvasEl.classList.remove("hidden");
        }
        this._renderGifFrameToCanvas(
          bind,
          frameIdx,
          bind.syncCanvasEl || bind.canvasEl,
          isInLightbox ? lbCanvas : null
        );
      }
    }

    if (anyActive) {
      this.mediaSync.gifRafId = requestAnimationFrame(this.mediaSync.boundGifTick);
    }
  }

  _applyGifSyncState(bind, state, prev) {
    if (!bind || !bind.imgEl) return;
    const isEpochReplay = Boolean(
      state.epoch > 0 &&
        state.epoch > (bind.lastAppliedEpoch || 0) &&
        (!prev || state.epoch > (prev.epoch || 0)) &&
        (prev || (state.playing && (state.positionMs || 0) < 500))
    );
    const wasPaused = bind.isPaused;
    bind.lastAppliedEpoch = Math.max(bind.lastAppliedEpoch || 0, state.epoch || 0);

    if (bind.syncPillEl) {
      const who =
        state.actorName && state.actor && state.actor !== this.status?.peerId
          ? `Synced · ${state.actorName}`
          : "Synced";
      bind.syncPillEl.textContent = state.playing ? who : `${who} (Paused)`;
    }

    if (!state.playing) {
      // Exact synchronized Pause!
      bind.isPaused = true;
      if (bind.pauseBtn) {
        bind.pauseBtn.textContent = "Play";
        bind.pauseBtn.classList.add("is-active");
      }
      if (bind.syncCanvasEl) {
        bind.syncCanvasEl.classList.add("hidden");
      }
      if (bind.canvasEl) {
        if (bind.decoder && bind.timings) {
          const pausedFrame = frameIndexForGifTime(bind.timings, state.positionMs || 0);
          const lbCanvas =
            this.lightboxState?.kind === "gif" && this.lightboxState.syncTargetId === bind.syncTargetId
              ? this.el["lightbox-gif-canvas"]
              : null;
          bind.lastRenderedFrame = -1;
          this._renderGifFrameToCanvas(bind, pausedFrame, bind.canvasEl, lbCanvas);
          bind.canvasEl.classList.remove("hidden");
          if (lbCanvas) lbCanvas.classList.remove("hidden");
        } else {
          const w = bind.imgEl.naturalWidth || bind.imgEl.width || 0;
          const h = bind.imgEl.naturalHeight || bind.imgEl.height || 0;
          if (w > 0 && h > 0) {
            bind.canvasEl.width = w;
            bind.canvasEl.height = h;
            const ctx2d = bind.canvasEl.getContext("2d");
            if (ctx2d) {
              ctx2d.clearRect(0, 0, w, h);
              ctx2d.drawImage(bind.imgEl, 0, 0, w, h);
            }
          }
          bind.canvasEl.classList.remove("hidden");
        }
      }
      return;
    }

    // Playing (either resumed from pause, replayed from frame 0, or initial sync)
    bind.isPaused = false;
    if (bind.canvasEl) bind.canvasEl.classList.add("hidden");
    if (bind.pauseBtn) {
      bind.pauseBtn.textContent = "Pause";
      bind.pauseBtn.classList.remove("is-active");
    }

    if (isEpochReplay || wasPaused) {
      // Refresh native <img> Blob URL too for fallback browsers & replay count parity
      if (isEpochReplay && bind.g.blob) {
        const prevUrl = bind.g.currentUrl;
        const nextUrl = URL.createObjectURL(bind.g.blob);
        bind.g.currentUrl = nextUrl;
        this._swapMessageMediaUrl(bind.msgId, prevUrl, nextUrl);
        bind.imgEl.src = nextUrl;
      } else if (isEpochReplay && bind.g.dataUrl) {
        bind.imgEl.src = "";
        requestAnimationFrame(() => {
          if (bind.imgEl.isConnected) bind.imgEl.src = bind.g.dataUrl;
        });
      }
      bind.imgEl.dataset.replayCount = String((Number(bind.imgEl.dataset.replayCount) || 0) + 1);
      if (isEpochReplay && bind.replayBtn) {
        bind.replayBtn.classList.add("is-replayed");
        setTimeout(() => bind.replayBtn?.classList.remove("is-replayed"), 320);
      }
    }

    if (bind.decoder && bind.timings) {
      if (bind.syncCanvasEl) bind.syncCanvasEl.classList.remove("hidden");
      bind.lastRenderedFrame = -1;
      const curFrame = frameIndexForGifTime(bind.timings, projectMediaPositionMs(state, Date.now()));
      const lbCanvas =
        this.lightboxState?.kind === "gif" && this.lightboxState.syncTargetId === bind.syncTargetId
          ? this.el["lightbox-gif-canvas"]
          : null;
      this._renderGifFrameToCanvas(bind, curFrame, bind.syncCanvasEl || bind.canvasEl, lbCanvas);
      this._ensureGifSyncLoop();
    }
  }

  /* ---- Bidirectional E2EE Chat Video Synchronization (Local-Only Volume) ---- */

  _applyVideoSyncState(bind, state, prev = null) {
    if (!bind || !bind.videoEl) return;
    const videoEl = bind.videoEl;

    // If this video is currently open in Lightbox, let Lightbox drive playback instead of playing twice
    const openInLightbox =
      this.lightboxState?.kind === "video" && this.lightboxState.syncTargetId === bind.syncTargetId;

    const isReplay = Boolean(
      state.epoch > 0 &&
        state.epoch > (bind.lastAppliedEpoch || 0) &&
        (!prev || state.epoch > (prev.epoch || 0)) &&
        (prev || (state.playing && (state.positionMs || 0) < 500))
    );
    bind.lastAppliedEpoch = Math.max(bind.lastAppliedEpoch || 0, state.epoch || 0);

    // Always sync Loop button & indicator (even while in Lightbox)
    videoEl.loop = Boolean(state.loop);
    if (bind.loopBtn) {
      bind.loopBtn.textContent = videoEl.loop ? "Loop: On" : "Loop: Off";
      bind.loopBtn.classList.toggle("is-active", videoEl.loop);
    }
    if (bind.syncPillEl) {
      const who =
        state.actorName && state.actor && state.actor !== this.status?.peerId
          ? `Synced · ${state.actorName}`
          : "Synced";
      bind.syncPillEl.textContent = state.playing ? who : `${who} (Paused)`;
    }
    if (videoEl.loop && bind.endedOverlay) {
      bind.endedOverlay.classList.add("hidden");
    }

    if (openInLightbox) return;

    if (isReplay) {
      if (bind.endedOverlay) bind.endedOverlay.classList.add("hidden");
      videoEl.dataset.replayCount = String((Number(videoEl.dataset.replayCount) || 0) + 1);
      for (const rb of bind.replayBtns || []) {
        if (rb.classList.contains("media-ctrl-btn")) {
          rb.classList.add("is-replayed");
          setTimeout(() => rb.classList.remove("is-replayed"), 320);
        }
      }
    }

    const applyToElement = () => {
      let didMutate = false;
      bind.applyingRemote = true;
      const baseRate = (Number(state.rateMilli) || 1000) / 1000;
      if (Math.abs((videoEl.playbackRate || 1) - baseRate) > 0.02) {
        try {
          videoEl.playbackRate = baseRate;
          didMutate = true;
        } catch {
          // ignore
        }
      }

      let targetSec = projectMediaPositionMs(state, Date.now()) / 1000;
      const dur = videoEl.duration;
      if (dur && Number.isFinite(dur) && dur > 0) {
        if (videoEl.loop) {
          targetSec = targetSec % dur;
        } else {
          targetSec = Math.min(targetSec, Math.max(0, dur - 0.04));
        }
      }

      if (isReplay || Math.abs((videoEl.currentTime || 0) - targetSec) > 0.25) {
        try {
          videoEl.currentTime = isReplay && targetSec < 0.12 ? 0 : targetSec;
          didMutate = true;
        } catch {
          // ignore if not seekable yet
        }
      }

      if (state.playing) {
        if (bind.endedOverlay) bind.endedOverlay.classList.add("hidden");
        if (videoEl.paused || isReplay) {
          didMutate = true;
          const p = videoEl.play();
          if (p && typeof p.catch === "function") {
            p.catch((err) => {
              // Browser autoplay policy blocked unmuted play -> retry locally muted WITHOUT affecting peers!
              if (err && err.name === "NotAllowedError" && !videoEl.muted) {
                videoEl.muted = true;
                if (bind.unmuteOverlay) {
                  bind.unmuteOverlay.classList.remove("hidden");
                }
                const p2 = videoEl.play();
                if (p2 && typeof p2.catch === "function") p2.catch(() => {});
              }
            });
          }
        }
      } else if (!videoEl.paused) {
        try {
          videoEl.pause();
          didMutate = true;
        } catch {
          // ignore
        }
      }
      if (didMutate) {
        bind.suppressUntil = performance.now() + 380;
      }
      bind.applyingRemote = false;
    };

    if (videoEl.readyState >= 1) {
      applyToElement();
    } else {
      videoEl.addEventListener("loadedmetadata", applyToElement, { once: true });
    }
  }

  _applyLightboxVideoSyncState(state, prev = null) {
    const videoEl = this.el["lightbox-video"];
    const loopBtn = this.el["btn-lightbox-loop"];
    if (!videoEl || videoEl.classList.contains("hidden")) return;

    this.mediaSync.lightboxVideoApplying = true;
    this.mediaSync.lightboxVideoSuppressUntil = performance.now() + 450;
    videoEl.loop = Boolean(state.loop);
    if (loopBtn) {
      loopBtn.textContent = videoEl.loop ? "Loop: On" : "Loop: Off";
      loopBtn.classList.toggle("is-active", videoEl.loop);
    }
    const baseRate = (Number(state.rateMilli) || 1000) / 1000;
    if (Math.abs((videoEl.playbackRate || 1) - baseRate) > 0.02) {
      try {
        videoEl.playbackRate = baseRate;
      } catch {
        // ignore
      }
    }
    const isReplay = Boolean(prev && state.epoch > (prev.epoch || 0));
    let targetSec = projectMediaPositionMs(state, Date.now()) / 1000;
    if (videoEl.duration && Number.isFinite(videoEl.duration) && videoEl.duration > 0) {
      targetSec = videoEl.loop
        ? targetSec % videoEl.duration
        : Math.min(targetSec, Math.max(0, videoEl.duration - 0.04));
    }
    if (isReplay || Math.abs((videoEl.currentTime || 0) - targetSec) > 0.28) {
      try {
        videoEl.currentTime = isReplay ? 0 : targetSec;
      } catch {
        // ignore
      }
    }
    if (state.playing) {
      if (videoEl.paused || isReplay) {
        const p = videoEl.play();
        if (p && typeof p.catch === "function") p.catch(() => {});
      }
    } else if (!videoEl.paused) {
      try {
        videoEl.pause();
      } catch {
        // ignore
      }
    }
    this.mediaSync.lightboxVideoApplying = false;
  }

  _ensureMediaDriftTimer() {
    this.mediaSyncController.ensureMediaDriftTimer();
  }

  _runMediaDriftCorrection() {
    this.mediaSyncController.runMediaDriftCorrection();
  }

  _runVideoBindingsDriftCorrection(nowMs = Date.now()) {
    let anyPlaying = false;

    for (const [id, bind] of this.mediaSync.videoBindings.entries()) {
      if (!bind.videoEl || !bind.videoEl.isConnected) {
        this.mediaSync.videoBindings.delete(id);
        continue;
      }
      const st = this.mediaSync.states.get(id);
      if (!st || !st.active || !st.playing) continue;
      anyPlaying = true;
      if (this.lightboxState?.kind === "video" && this.lightboxState.syncTargetId === id) {
        continue;
      }
      const vid = bind.videoEl;
      if (vid.paused || vid.ended || vid.readyState < 2 || performance.now() < bind.suppressUntil) {
        continue;
      }
      const baseRate = (Number(st.rateMilli) || 1000) / 1000;
      let expectedSec = projectMediaPositionMs(st, nowMs) / 1000;
      if (vid.duration && Number.isFinite(vid.duration) && vid.duration > 0) {
        if (vid.loop) {
          expectedSec = expectedSec % vid.duration;
        } else if (expectedSec >= vid.duration) {
          continue;
        }
      }
      const drift = expectedSec - (vid.currentTime || 0);
      if (Math.abs(drift) > 0.75) {
        bind.applyingRemote = true;
        bind.suppressUntil = performance.now() + 450;
        try {
          vid.playbackRate = baseRate;
          vid.currentTime = expectedSec;
        } catch {
          // ignore
        }
        bind.applyingRemote = false;
      } else if (Math.abs(drift) > 0.18) {
        // Gentle ±5% speed catch-up avoids audible seek glitches
        bind.applyingRemote = true;
        try {
          vid.playbackRate = baseRate * (drift > 0 ? 1.05 : 0.95);
        } catch {
          // ignore
        }
        bind.applyingRemote = false;
      } else if (Math.abs((vid.playbackRate || 1) - baseRate) > 0.01) {
        bind.applyingRemote = true;
        try {
          vid.playbackRate = baseRate;
        } catch {
          // ignore
        }
        bind.applyingRemote = false;
      }
    }

    return anyPlaying;
  }

  /* ---- Synced Watch Together (YouTube / YouTube Music / Spotify / SoundCloud / Twitch + Playlists) ---- */

  _watchProviderLabel(provider) {
    return getWatchProviderLabel(provider);
  }

  _watchProviderFriendlyName(provider) {
    return getWatchProviderFriendlyName(provider);
  }

  _clearWatchProviderNoticeState() {
    this.mediaSyncController.clearWatchProviderNoticeState();
  }

  _getTwitchEntityKind(state) {
    return getTwitchEntityKind(state);
  }

  _isWatchPlaylistState(state) {
    return this.mediaSyncController.isWatchPlaylistState(state);
  }

  _isIndexableWatchPlaylist(state) {
    return this.mediaSyncController.isIndexableWatchPlaylist(state);
  }

  _ensureWatchPlayer() {
    return this.mediaSyncController.ensureWatchPlayer();
  }

  _handleWatchControllerUiSync(state, meta = {}) {
    if (meta?.noticeDismissed) {
      this._renderWatchProviderNoticeBar(state || null);
      return;
    }
    const isActive = Boolean(state && state.active && state.provider && state.mediaId);
    if (!isActive) {
      if (this.mediaSync.watchUiTimer) {
        clearInterval(this.mediaSync.watchUiTimer);
        this.mediaSync.watchUiTimer = null;
      }
    } else if (!this.mediaSync.watchUiTimer) {
      this.mediaSync.watchUiTimer = setInterval(() => this._updateWatchTimeUi(), 400);
    }
    this._syncWatchTogetherUi(state || null);
  }

  toggleWatchMinimize() {
    this.mediaSync.watchMinimized = !this.mediaSync.watchMinimized;
    const panel = this.el["watch-panel"];
    const btn = this.el["btn-watch-minimize"];
    if (panel) panel.classList.toggle("is-minimized", this.mediaSync.watchMinimized);
    if (btn) {
      btn.textContent = this.mediaSync.watchMinimized ? "Expand" : "Minimize";
      btn.setAttribute("aria-expanded", String(!this.mediaSync.watchMinimized));
    }
    this._updateWatchSplitLayoutClasses(this.mediaSync.states.get("watch") || null);
  }

  startWatchTogetherFromUrl(rawUrl, sourceMsgId = "") {
    return this.mediaSyncController.startWatchTogetherFromUrl(rawUrl, sourceMsgId);
  }

  enqueueWatchUrl(rawUrl) {
    return this.mediaSyncController.enqueueWatchUrl(rawUrl);
  }

  toggleWatchPlay() {
    this.mediaSyncController.toggleWatchPlay();
  }

  seekWatchBy(deltaMs) {
    this.mediaSyncController.seekWatchBy(deltaMs);
  }

  seekWatchTo(posMs) {
    this.mediaSyncController.seekWatchTo(posMs);
  }

  replayWatch() {
    this.mediaSyncController.replayWatch();
  }

  toggleWatchLoop() {
    this.mediaSyncController.toggleWatchLoop();
  }

  setWatchPlaybackRate(rateMilli) {
    this.mediaSyncController.setWatchPlaybackRate(rateMilli);
  }

  setWatchSpeed(rateMilli) {
    this.mediaSyncController.setWatchPlaybackRate(rateMilli);
  }

  selectWatchPlaylistTrack(idx) {
    this.mediaSyncController.selectWatchPlaylistTrack(idx);
  }

  playPrevWatchTrack() {
    this.mediaSyncController.playPrevWatchTrack();
  }

  playNextWatchTrackOrQueue() {
    this.mediaSyncController.playNextWatchTrackOrQueue();
  }

  toggleWatchPlaylistTracks() {
    this.mediaSync.watchTracksOpen = !this.mediaSync.watchTracksOpen;
    const cur = this.mediaSync.states.get("watch");
    this._renderWatchPlaylistBar(cur || null);
  }

  showWatchSpotifyPlaylist() {
    return this.mediaSyncController.showWatchSpotifyPlaylist();
  }

  async reloadWatchPlayerSession({ reason = "manual" } = {}) {
    return this.mediaSyncController.reloadWatchPlayerSession({ reason });
  }

  async reloadWatchSpotifySession({ reason = "manual" } = {}) {
    return this.mediaSyncController.reloadWatchSpotifySession({ reason });
  }

  dismissWatchProviderNoticeBar() {
    this.mediaSyncController.dismissWatchProviderNoticeBar();
  }

  dismissWatchSpotifySessionBar() {
    this.dismissWatchProviderNoticeBar();
  }

  _maybeReloadWatchSessionOnFocus() {
    this.mediaSyncController.maybeReloadWatchSessionOnFocus();
  }

  _maybeReloadSpotifySessionOnFocus() {
    this._maybeReloadWatchSessionOnFocus();
  }

  _renderWatchProviderNoticeBar(state) {
    const bar = this.el["watch-spotify-session-bar"];
    const tagEl = this.el["watch-provider-notice-tag"];
    const textEl = this.el["watch-spotify-session-text"];
    const openLink = this.el["watch-spotify-open-login"];
    const reloadBtn = this.el["btn-watch-spotify-session-reload"];
    if (!bar) return;

    bar.classList.remove(
      "provider-spotify",
      "provider-youtube",
      "provider-ytmusic",
      "provider-soundcloud",
      "provider-twitch"
    );

    if (!state || !state.active || !state.provider) {
      bar.classList.add("hidden");
      return;
    }

    if (state.provider === "spotify") {
      const session = this.mediaSync.watchSpotifySession;
      const shouldShow = Boolean(
        session &&
          session.isPreview &&
          !this.mediaSync.watchSpotifySessionDismissed &&
          !this.mediaSync.watchProviderNoticeDismissed
      );
      bar.classList.toggle("hidden", !shouldShow);
      if (!shouldShow) return;
      bar.classList.add("provider-spotify");
      if (tagEl) tagEl.textContent = "SPOTIFY SESSION";
      if (textEl) {
        textEl.textContent = formatSpotifySessionGuidance(session);
      }
      if (openLink) {
        openLink.href = sanitizeWatchExternalUrl(state.url, "spotify");
        openLink.textContent = "Open Spotify ↗";
        openLink.title = "Open Spotify in this browser to sign in or verify your active session";
      }
      if (reloadBtn) {
        reloadBtn.classList.remove("hidden");
        reloadBtn.textContent = "↻ Reload Session";
        reloadBtn.title = "Reload Spotify embed locally with your current browser cookies/session";
      }
      return;
    }

    const notice = this.mediaSync.watchProviderNotice;
    const providerMatches = Boolean(
      notice &&
        (notice.provider === state.provider ||
          ((notice.provider === "youtube" || notice.provider === "ytmusic") &&
            (state.provider === "youtube" || state.provider === "ytmusic")))
    );
    const shouldShow = Boolean(
      providerMatches && !this.mediaSync.watchProviderNoticeDismissed
    );
    bar.classList.toggle("hidden", !shouldShow);
    if (!shouldShow) return;

    bar.classList.add(`provider-${state.provider}`);
    const friendly = this._watchProviderFriendlyName(state.provider);
    if (tagEl) {
      tagEl.textContent = notice.tag || this._watchProviderLabel(state.provider);
    }
    if (textEl) {
      textEl.textContent = notice.message || "";
    }
    if (openLink) {
      openLink.href = sanitizeWatchExternalUrl(state.url, state.provider, {
        trackUri: state.trackUri || "",
        playlistId: state.playlistId || "",
      });
      openLink.textContent = `Open on ${friendly} ↗`;
      openLink.title = `Open on ${friendly} in a new tab`;
    }
    if (reloadBtn) {
      const showReload = notice.canReload !== false;
      reloadBtn.classList.toggle("hidden", !showReload);
      reloadBtn.textContent = "↻ Reload";
      reloadBtn.title = `Reload ${friendly} embed locally and resync to room`;
    }
  }

  _renderWatchSpotifySessionBar(state) {
    this._renderWatchProviderNoticeBar(state);
  }

  playNextWatchQueueItem() {
    this.mediaSyncController.playNextWatchQueueItem();
  }

  playWatchQueueItemAt(idx) {
    this.mediaSyncController.playWatchQueueItemAt(idx);
  }

  removeWatchQueueItem(idx) {
    this.mediaSyncController.removeWatchQueueItem(idx);
  }

  removeWatchQueueItemAt(idx) {
    this.mediaSyncController.removeWatchQueueItem(idx);
  }

  stopWatchTogetherForRoom() {
    this.mediaSyncController.stopWatchTogetherForRoom();
  }

  setWatchLocalVolume(vol0To100) {
    this.mediaSyncController.setWatchLocalVolume(vol0To100);
  }

  setWatchLocalMuted(muted) {
    this.mediaSyncController.setWatchLocalMuted(muted);
  }

  toggleWatchLocalMute() {
    this.mediaSyncController.toggleWatchLocalMute();
  }

  _updateWatchLocalVolUi() {
    const player = this.mediaSync.watchPlayer;
    if (!player) return;
    if (this.el["watch-local-volume"]) {
      this.el["watch-local-volume"].value = String(player.localVolume);
    }
    if (this.el["btn-watch-local-mute"]) {
      this.el["btn-watch-local-mute"].textContent = player.localMuted ? "Muted" : "Vol";
      this.el["btn-watch-local-mute"].classList.toggle("is-active", player.localMuted);
    }
    if (this.el["watch-local-vol-val"]) {
      this.el["watch-local-vol-val"].textContent = player.localMuted
        ? "Muted · Local"
        : `${player.localVolume}% · Local`;
    }
  }

  _applyWatchTogetherState(state, prev) {
    this.mediaSyncController.applyWatchTogetherState(state, prev);
  }

  _syncChatWatchCardActiveStates(state) {
    const feed = this.el["log-feed"];
    if (!feed) return;
    const activeUrl = state && state.active ? state.url || "" : "";
    const activeMediaId = state && state.active ? state.mediaId || "" : "";
    const activePlaylistId = state && state.active ? state.playlistId || "" : "";
    for (const card of feed.querySelectorAll(".chat-media-link-card")) {
      const cardUrl = card.getAttribute("data-watch-url") || "";
      const cardMediaId = card.getAttribute("data-watch-media-id") || "";
      const cardPlaylistId = card.getAttribute("data-watch-playlist-id") || "";
      const matches = Boolean(
        activeUrl &&
          (cardUrl === activeUrl ||
            (activePlaylistId && cardPlaylistId === activePlaylistId) ||
            (!activePlaylistId && !cardPlaylistId && activeMediaId && cardMediaId === activeMediaId))
      );
      card.classList.toggle("is-now-playing", matches);
      const pill = card.querySelector(".chat-media-live-pill");
      if (pill) {
        pill.classList.toggle("hidden", !matches);
      }
    }
  }

  _updateWatchSplitLayoutClasses(state) {
    const split = this.el["watch-chat-split"];
    if (!split) return;
    const isActive = Boolean(state && state.active && state.provider && state.mediaId);
    const isMinimized = Boolean(isActive && this.mediaSync.watchMinimized);
    const isPlaylist = this._isWatchPlaylistState(state);
    let isSideEligible = false;
    if (isActive && !isMinimized) {
      if (
        state.provider === "youtube" ||
        state.provider === "ytmusic" ||
        state.provider === "twitch"
      ) {
        isSideEligible = true;
      } else if (state.provider === "spotify") {
        const p = parseWatchMediaUrl(state.url);
        isSideEligible = Boolean(
          isPlaylist ||
            (p && (p.entityType === "playlist" || p.entityType === "album" || p.entityType === "show"))
        );
      } else if (state.provider === "soundcloud") {
        isSideEligible = isPlaylist;
      }
    }
    split.classList.toggle("has-watch-active", isActive);
    split.classList.toggle("is-watch-minimized", isMinimized);
    split.classList.toggle("is-watch-side-eligible", isSideEligible);
    if (typeof document !== "undefined" && document.documentElement) {
      document.documentElement.dataset.watchStage = isSideEligible ? "true" : "false";
    }
  }

  _syncWatchTogetherUi(state) {
    const panel = this.el["watch-panel"];
    if (!panel) return;

    const isActive = Boolean(state && state.active && state.provider && state.mediaId);
    panel.classList.toggle("hidden", !isActive);
    this._syncChatWatchCardActiveStates(isActive ? state : null);
    this._updateWatchSplitLayoutClasses(isActive ? state : null);
    if (!isActive) {
      this._renderWatchSpotifySessionBar(null);
      this._renderWatchQueue([]);
      return;
    }

    panel.classList.remove(
      "provider-youtube",
      "provider-ytmusic",
      "provider-spotify",
      "provider-soundcloud",
      "provider-twitch",
      "is-playlist",
      "is-spotify-collection",
      "is-soundcloud-playlist",
      "is-twitch-live",
      "is-twitch-clip"
    );
    panel.classList.toggle("is-minimized", this.mediaSync.watchMinimized);
    if (this.el["btn-watch-minimize"]) {
      this.el["btn-watch-minimize"].textContent = this.mediaSync.watchMinimized ? "Expand" : "Minimize";
      this.el["btn-watch-minimize"].setAttribute("aria-expanded", String(!this.mediaSync.watchMinimized));
    }

    const isPlaylist = this._isWatchPlaylistState(state);
    const twitchKind = this._getTwitchEntityKind(state);
    const isTwitchLive = twitchKind === "channel";
    const isTwitchClip = twitchKind === "clip";
    const isTwitchCollection = twitchKind === "collection";

    panel.classList.add(`provider-${state.provider}`);
    if (isPlaylist) {
      panel.classList.add("is-playlist");
    }
    if (isTwitchLive) {
      panel.classList.add("is-twitch-live");
    }
    if (isTwitchClip) {
      panel.classList.add("is-twitch-clip");
    }
    if (state.provider === "spotify") {
      const p = parseWatchMediaUrl(state.url);
      if (
        isPlaylist ||
        (p && (p.entityType === "playlist" || p.entityType === "album" || p.entityType === "show"))
      ) {
        panel.classList.add("is-spotify-collection");
      }
    }
    if (state.provider === "soundcloud" && isPlaylist) {
      panel.classList.add("is-soundcloud-playlist");
    }

    if (this.el["watch-provider-badge"]) {
      const baseBadge = this._watchProviderLabel(state.provider);
      if (isTwitchLive) {
        this.el["watch-provider-badge"].textContent = "TWITCH · LIVE";
      } else if (isTwitchClip) {
        this.el["watch-provider-badge"].textContent = "TWITCH · CLIP";
      } else if (isTwitchCollection) {
        this.el["watch-provider-badge"].textContent = "TWITCH · COLLECTION";
      } else {
        this.el["watch-provider-badge"].textContent = isPlaylist ? `${baseBadge} · PLAYLIST` : baseBadge;
      }
    }
    if (this.el["watch-panel-title"]) {
      this.el["watch-panel-title"].textContent =
        this.mediaSync.watchTitleOverride || state.title || state.url;
    }
    if (this.el["watch-sync-meta"]) {
      const who = state.actorName || "Room";
      const statusText = state.playing ? "Playing" : "Paused";
      if (isTwitchLive) {
        const offlineNote = this.mediaSync.watchTwitchOffline ? " · Channel offline" : "";
        this.el["watch-sync-meta"].textContent =
          `SYNCED · LIVE STREAM · ${statusText} · Last control: ${who}${offlineNote} · Volume is local-only`;
      } else if (isTwitchClip) {
        this.el["watch-sync-meta"].textContent =
          `SYNCED · CLIP · Last control: ${who} · Replay syncs room · Volume is local-only`;
      } else if (isTwitchCollection) {
        this.el["watch-sync-meta"].textContent =
          `SYNCED · ${statusText} · Last control: ${who} · Pick any video in collection · Volume is local-only`;
      } else {
        let hint = " · Volume is local-only";
        if (state.provider === "spotify") {
          const spMode = this.mediaSync.watchSpotifySession?.mode || "";
          if (spMode === "full") {
            hint = isPlaylist
              ? " · Logged-in Spotify session (full tracks) · Pick any track to sync room"
              : " · Logged-in Spotify session (full track)";
          } else if (this.mediaSync.watchSpotifySession?.isPreview) {
            hint = " · 30s preview (session/cookies or DRM blocked — see notice below)";
          } else {
            hint = isPlaylist
              ? " · Pick any track inside embed to sync room"
              : " · Uses your logged-in Spotify browser session";
          }
        } else if (state.provider === "soundcloud") {
          const scNotice = this.mediaSync.watchProviderNotice;
          if (scNotice?.provider === "soundcloud" && scNotice.isPreview) {
            hint = " · 30s preview (Go+ / geo-restricted — see notice below) · Volume is local-only";
          } else if (scNotice?.provider === "soundcloud" && scNotice.blocksSync) {
            hint = " · Track unavailable in embed (see notice below) · Volume is local-only";
          }
        } else if (state.provider === "youtube" || state.provider === "ytmusic") {
          const ytNotice = this.mediaSync.watchProviderNotice;
          if (
            ytNotice &&
            (ytNotice.provider === "youtube" || ytNotice.provider === "ytmusic") &&
            ytNotice.blocksSync
          ) {
            hint = ` · Embed error${ytNotice.code ? ` ${ytNotice.code}` : ""} (see notice below) · Volume is local-only`;
          }
        }
        this.el["watch-sync-meta"].textContent = `SYNCED · ${statusText} · Last control: ${who}${hint}`;
      }
    }
    if (this.el["btn-watch-spotify-reload"]) {
      const reloadHeaderBtn = this.el["btn-watch-spotify-reload"];
      reloadHeaderBtn.classList.remove("hidden");
      if (state.provider === "spotify") {
        reloadHeaderBtn.textContent = "↻ Session";
        reloadHeaderBtn.title =
          "Reload Spotify player locally to pick up your logged-in browser session (does not affect other peers)";
      } else {
        const friendly = this._watchProviderFriendlyName(state.provider);
        reloadHeaderBtn.textContent = "↻ Reload";
        reloadHeaderBtn.title = `Reload ${friendly} player locally and resync to room (does not affect other peers)`;
      }
    }
    if (this.el["watch-open-external"]) {
      this.el["watch-open-external"].href = sanitizeWatchExternalUrl(state.url, state.provider, {
        trackUri: state.trackUri || "",
        playlistId: state.playlistId || "",
      });
      this.el["watch-open-external"].classList.remove("hidden");
    }
    if (this.el["btn-watch-close"]) this.el["btn-watch-close"].textContent = "Stop";
    if (this.el["watch-stage-wrap"]) this.el["watch-stage-wrap"].classList.remove("hidden");
    if (this.el["watch-transport"]) this.el["watch-transport"].classList.remove("hidden");

    if (this.el["btn-watch-play"]) {
      this.el["btn-watch-play"].classList.toggle("hidden", isTwitchClip);
      this.el["btn-watch-play"].innerHTML = state.playing
        ? `${renderIconSvg("pause", { size: 13 })} Pause`
        : `${renderIconSvg("play", { size: 13 })} Play`;
    }
    if (this.el["btn-watch-back10"]) {
      this.el["btn-watch-back10"].classList.toggle("hidden", isTwitchLive || isTwitchClip);
    }
    if (this.el["btn-watch-fwd10"]) {
      this.el["btn-watch-fwd10"].classList.toggle("hidden", isTwitchLive || isTwitchClip);
    }
    if (this.el["btn-watch-replay"]) {
      this.el["btn-watch-replay"].classList.toggle("hidden", isTwitchLive);
      this.el["btn-watch-replay"].textContent = isTwitchClip ? "↺ Replay" : "↺ 0:00";
      this.el["btn-watch-replay"].title = isTwitchClip
        ? "Replay clip from start for everyone"
        : "Restart from 0:00 for everyone";
    }
    if (this.el["btn-watch-loop"]) {
      this.el["btn-watch-loop"].classList.toggle("hidden", isTwitchLive || isTwitchClip);
      this.el["btn-watch-loop"].textContent = state.loop ? "Loop: On" : "Loop: Off";
      this.el["btn-watch-loop"].classList.toggle("is-active", Boolean(state.loop));
    }
    if (this.el["watch-speed-select"]) {
      const showSpeed = state.provider === "youtube" || state.provider === "ytmusic";
      this.el["watch-speed-select"].classList.toggle("hidden", !showSpeed);
      if (showSpeed) {
        this.el["watch-speed-select"].value = String(state.rateMilli || 1000);
      }
    }
    // Spotify Embed API & Twitch Clips iframe do not expose external setVolume
    if (this.el["watch-local-vol-row"]) {
      this.el["watch-local-vol-row"].classList.toggle(
        "hidden",
        state.provider === "spotify" || isTwitchClip
      );
    }
    this._updateWatchLocalVolUi();

    const queue = Array.isArray(state.queue) ? state.queue : [];
    const indexablePlaylist = this._isIndexableWatchPlaylist(state);
    if (this.el["btn-watch-prev"]) {
      this.el["btn-watch-prev"].classList.toggle("hidden", !indexablePlaylist);
    }
    if (this.el["btn-watch-next"]) {
      this.el["btn-watch-next"].classList.toggle("hidden", !indexablePlaylist && queue.length === 0);
    }

    this._renderWatchSpotifySessionBar(state);
    this._renderWatchPlaylistBar(state);
    this._renderWatchQueue(queue);
    this._updateWatchTimeUi();
  }

  _renderWatchPlaylistBar(state) {
    const bar = this.el["watch-playlist-bar"];
    const statusEl = this.el["watch-playlist-status"];
    const tracksBtn = this.el["btn-watch-tracks-toggle"];
    const spotifyBtn = this.el["btn-watch-spotify-playlist"];
    const listEl = this.el["watch-playlist-tracks"];
    if (!bar) return;

    const isPlaylist = this._isWatchPlaylistState(state);
    bar.classList.toggle("hidden", !isPlaylist);
    if (!isPlaylist) {
      if (listEl) {
        listEl.classList.add("hidden");
        listEl.innerHTML = "";
      }
      return;
    }

    const curIdx = Math.max(0, Number(state.playlistIndex) || 0);
    const items = Array.isArray(this.mediaSync.watchPlaylistItems) ? this.mediaSync.watchPlaylistItems : [];
    const count = this.mediaSync.watchPlaylistCount || items.length;
    const isIndexable = this._isIndexableWatchPlaylist(state);

    if (statusEl) {
      if (state.provider === "spotify") {
        const trackCode =
          state.trackUri && state.trackUri !== state.playlistId
            ? state.trackUri.split(":").pop().slice(0, 10)
            : "";
        statusEl.textContent = trackCode
          ? `SPOTIFY PLAYLIST · SYNCED TRACK (${trackCode})`
          : "SPOTIFY PLAYLIST · PICK ANY TRACK TO SYNC ROOM";
      } else if (state.provider === "twitch") {
        const vidCode = state.trackUri ? String(state.trackUri).replace(/^v/i, "") : "";
        statusEl.textContent = vidCode
          ? `TWITCH COLLECTION · VIDEO ${vidCode}`
          : "TWITCH COLLECTION · PICK ANY VIDEO TO SYNC ROOM";
      } else {
        const trackCounter = count > 0 ? `TRACK ${curIdx + 1} / ${count}` : `TRACK #${curIdx + 1}`;
        const curItem = items[curIdx];
        const curLabel = curItem
          ? curItem.artist
            ? `${curItem.artist} — ${curItem.title}`
            : curItem.title
          : "";
        statusEl.textContent = curLabel ? `${trackCounter} · ${curLabel}` : `PLAYLIST · ${trackCounter}`;
      }
    }

    if (spotifyBtn) {
      const showBack =
        state.provider === "spotify" &&
        Boolean(state.playlistId) &&
        Boolean(this.mediaSync.watchSpotifyTrackDetached);
      spotifyBtn.classList.toggle("hidden", !showBack);
    }

    if (tracksBtn) {
      const hasTracks = items.length > 0 && isIndexable;
      tracksBtn.classList.toggle("hidden", !hasTracks);
      if (hasTracks) {
        tracksBtn.textContent = this.mediaSync.watchTracksOpen
          ? `Tracks (${items.length}) ▴`
          : `Tracks (${items.length}) ▾`;
        tracksBtn.setAttribute("aria-expanded", String(this.mediaSync.watchTracksOpen));
        tracksBtn.classList.toggle("is-active", this.mediaSync.watchTracksOpen);
      }
    }

    if (listEl) {
      const showList = this.mediaSync.watchTracksOpen && items.length > 0 && isIndexable;
      listEl.classList.toggle("hidden", !showList);
      if (!showList) {
        listEl.innerHTML = "";
        return;
      }
      listEl.innerHTML = items
        .map((it) => {
          const isCurrent = it.index === curIdx;
          const label = it.artist ? `${it.artist} — ${it.title}` : it.title;
          const dur = it.durationMs > 0 ? formatClockTime(it.durationMs) : "";
          return `
            <li class="watch-playlist-track-item${isCurrent ? " is-current" : ""}">
              <button type="button" class="watch-playlist-track-btn" data-watch-pl-idx="${it.index}">
                <span class="watch-pl-num">${isCurrent ? "▶" : it.index + 1}</span>
                <span class="watch-pl-title">${escapeHtml(label)}</span>
                ${dur ? `<span class="watch-pl-dur">${escapeHtml(dur)}</span>` : ""}
              </button>
            </li>
          `;
        })
        .join("");

      for (const btn of listEl.querySelectorAll("[data-watch-pl-idx]")) {
        btn.addEventListener("click", () =>
          this.selectWatchPlaylistTrack(Number(btn.dataset.watchPlIdx))
        );
      }
    }
  }

  _updateWatchTimeUi() {
    const st = this.mediaSync.states.get("watch");
    if (!st || !st.active) return;
    const posMs = projectMediaPositionMs(st, Date.now());
    const durMs = this.mediaSync.watchDurationMs || 0;
    const clampedPos = durMs > 0 ? Math.min(posMs, durMs) : posMs;
    if (!this.mediaSync.watchScrubbing) {
      if (this.el["watch-time-cur"]) {
        this.el["watch-time-cur"].textContent = formatClockTime(clampedPos);
      }
      if (this.el["watch-scrubber"]) {
        if (durMs > 0) {
          this.el["watch-scrubber"].max = "1000";
          this.el["watch-scrubber"].value = String(Math.round((clampedPos / durMs) * 1000));
        } else {
          const maxSec = Math.max(300, Math.ceil(clampedPos / 1000) + 60);
          this.el["watch-scrubber"].max = String(maxSec);
          this.el["watch-scrubber"].value = String(Math.floor(clampedPos / 1000));
        }
      }
    }
    if (this.el["watch-time-dur"]) {
      this.el["watch-time-dur"].textContent = durMs > 0 ? formatClockTime(durMs) : "--:--";
    }
  }

  _renderWatchQueue(queue) {
    const section = this.el["watch-queue-section"];
    const head = this.el["watch-queue-head"];
    const countEl = this.el["watch-queue-count"];
    const listEl = this.el["watch-queue-list"];
    if (!head || !listEl) return;

    if (!Array.isArray(queue) || queue.length === 0) {
      if (section) section.classList.add("hidden");
      head.classList.add("hidden");
      listEl.classList.add("hidden");
      listEl.innerHTML = "";
      return;
    }

    if (section) section.classList.remove("hidden");
    head.classList.remove("hidden");
    listEl.classList.remove("hidden");
    if (countEl) {
      countEl.textContent = `Up Next (${queue.length})`;
    }
    listEl.innerHTML = queue
      .map(
        (item, idx) => `
        <li class="watch-queue-item provider-${escapeHtml(item.provider)}">
          <div class="watch-queue-item-main">
            <span class="chat-media-provider-tag">${escapeHtml(this._watchProviderLabel(item.provider))}</span>
            ${item.playlistId ? `<span class="watch-queue-pl-pill">${item.provider === "twitch" ? "COLLECTION" : "PLAYLIST"}</span>` : ""}
            <span class="watch-queue-item-title">${escapeHtml(item.title || item.url)}</span>
            ${item.addedBy ? `<span class="watch-queue-item-by">by ${escapeHtml(item.addedBy)}</span>` : ""}
          </div>
          <div class="watch-queue-item-actions">
            <button type="button" class="media-ctrl-btn" data-watch-q-play="${idx}" title="Play now for everyone">▶</button>
            <button type="button" class="media-ctrl-btn" data-watch-q-del="${idx}" title="Remove from queue">×</button>
          </div>
        </li>
      `
      )
      .join("");

    for (const btn of listEl.querySelectorAll("[data-watch-q-play]")) {
      btn.addEventListener("click", () => this.playWatchQueueItemAt(Number(btn.dataset.watchQPlay)));
    }
    for (const btn of listEl.querySelectorAll("[data-watch-q-del]")) {
      btn.addEventListener("click", () => this.removeWatchQueueItemAt(Number(btn.dataset.watchQDel)));
    }
  }

  /* ================= Step-by-Step Connect Wizard Helpers ================= */

  resetWizard() {
    this.wizard = {
      mode: "idle",
      step: 1,
      hostCopied: false,
      joinCopied: false,
      peerName: "",
      offerMeta: "",
      answerMeta: "",
      offerHint: "",
      answerHint: "",
    };
    this.el["host-answer-input"].value = "";
    this.el["join-offer-input"].value = "";
    this.el["connect-notice"].classList.add("hidden");
    this.renderWizard();
    this.renderConnectBanners();
  }

  openJoinWizard() {
    this.wizard = {
      mode: "join",
      step: 1,
      hostCopied: false,
      joinCopied: false,
      peerName: "",
      offerMeta: "",
      answerMeta: "",
      offerHint: "",
      answerHint: "",
    };
    this.el["connect-notice"].classList.add("hidden");
    this.renderWizard();
    this.renderConnectBanners();
  }

  markHostInviteShared() {
    if (this.wizard.mode !== "host") return;
    this.wizard.hostCopied = true;
    if (this.wizard.step < 2) {
      this.wizard.step = 2;
    }
    this.renderWizard();
    this.el["host-answer-input"].focus();
  }

  markJoinReplyShared() {
    if (this.wizard.mode !== "join") return;
    this.wizard.joinCopied = true;
    if (this.wizard.step < 3) {
      this.wizard.step = 3;
    }
    this.renderWizard();
  }

  async pasteIntoField(fieldId, callback) {
    try {
      const text = await navigator.clipboard.readText();
      if (!text || !text.trim()) {
        this.showNotice("connect-notice", "warn", "Clipboard is empty.");
        return;
      }
      this.el[fieldId].value = text.trim();
      await callback(text.trim());
    } catch {
      this.showNotice(
        "connect-notice",
        "warn",
        "Browser blocked clipboard read — paste into the box with Ctrl+V / Cmd+V."
      );
      this.el[fieldId].focus();
    }
  }

  renderWizard() {
    const w = this.wizard;
    const isIdle = w.mode === "idle";
    const isHost = w.mode === "host";
    const isJoin = w.mode === "join";

    this.el["room-link-card"].classList.toggle("hidden", !isIdle);
    this.el["wizard-role-picker"].classList.toggle("hidden", !isIdle);
    this.el["wizard-host-flow"].classList.toggle("hidden", !isHost);
    this.el["wizard-join-flow"].classList.toggle("hidden", !isJoin);
    this.el["btn-wizard-reset"].classList.toggle("hidden", isIdle);
    this.el["connect-panel-meta"].classList.toggle("hidden", !isIdle);

    if (isIdle) {
      this.el["connect-panel-title"].textContent = "Connect Peer";
      return;
    }

    const setStepVisual = (stepEl, badgeEl, num, state) => {
      stepEl.classList.remove("active", "done", "upcoming");
      stepEl.classList.add(state);
      badgeEl.textContent = state === "done" ? "✓" : String(num);
    };

    if (isHost) {
      this.el["connect-panel-title"].textContent = "Invite a Peer";
      const s1State = w.step > 1 || w.hostCopied ? "done" : "active";
      const s2State = w.step === 3 ? "done" : w.step === 2 || w.hostCopied ? "active" : "upcoming";
      const s3State = w.step === 3 ? "done" : "upcoming";

      setStepVisual(this.el["wizard-host-step-1"], this.el["host-step-1-badge"], 1, s1State);
      setStepVisual(this.el["wizard-host-step-2"], this.el["host-step-2-badge"], 2, s2State);
      setStepVisual(this.el["wizard-host-step-3"], this.el["host-step-3-badge"], 3, s3State);

      this.el["host-offer-meta"].textContent = w.offerMeta || "";
      if (w.offerHint) {
        this.el["host-step-1-hint"].textContent = w.offerHint;
      }
      this.el["btn-host-share"].classList.toggle("hidden", typeof navigator.share !== "function");

      // At Step 3 (connected), collapse steps 1 & 2 and reveal Step 3 celebration/actions
      const connected = w.step === 3;
      this.el["host-step-1-body"].classList.toggle("hidden", connected);
      this.el["host-step-2-body"].classList.toggle("hidden", connected);
      this.el["host-step-3-body"].classList.toggle("hidden", !connected);
      this.el["host-step-3-title"].textContent = connected
        ? `Connected to ${w.peerName || "Peer"} (E2EE)`
        : "Connected (E2EE)";
      this.el["host-step-3-detail"].textContent = connected
        ? `Direct encrypted channel open with ${w.peerName || "your peer"}. Any additional peers you invite will auto-mesh directly with each other.`
        : "";
      return;
    }

    if (isJoin) {
      this.el["connect-panel-title"].textContent = "Join with Invite";
      const connected = w.step === 3 && Boolean(w.peerName) && this.directPeers.size > 0 && !this.latestAnswer;
      const s1State = w.step > 1 ? "done" : "active";
      const s2State = connected ? "done" : w.step === 2 ? "active" : w.step === 3 ? "done" : "upcoming";
      const s3State = connected ? "done" : w.step === 3 ? "active" : "upcoming";

      setStepVisual(this.el["wizard-join-step-1"], this.el["join-step-1-badge"], 1, s1State);
      setStepVisual(this.el["wizard-join-step-2"], this.el["join-step-2-badge"], 2, s2State);
      setStepVisual(this.el["wizard-join-step-3"], this.el["join-step-3-badge"], 3, s3State);

      this.el["join-step-1-title"].textContent =
        w.step > 1 && w.peerName
          ? `Invite loaded from ${w.peerName}`
          : "Paste the invite you received";
      this.el["join-step-1-body"].classList.toggle("hidden", w.step > 1);

      this.el["join-answer-meta"].textContent = w.answerMeta || "";
      if (w.answerHint) {
        this.el["join-step-2-hint"].textContent = w.answerHint;
      }
      this.el["btn-join-share"].classList.toggle("hidden", typeof navigator.share !== "function");
      this.el["join-step-2-body"].classList.toggle("hidden", w.step === 1 || connected);

      if (connected) {
        this.el["join-step-3-title"].textContent = `Connected to ${w.peerName}`;
        this.el["join-step-3-detail"].textContent =
          `Direct encrypted connection is live with ${w.peerName}. Messages sync automatically and you can join Voice Chat anytime.`;
        this.el["join-step-3-body"].classList.remove("hidden");
      } else if (w.step === 3) {
        this.el["join-step-3-title"].textContent = `Waiting for ${w.peerName || "host"} to apply your reply…`;
        this.el["join-step-3-detail"].textContent = "";
        this.el["join-step-3-body"].classList.add("hidden");
      } else {
        this.el["join-step-3-title"].textContent = "Waiting for peer to connect";
        this.el["join-step-3-body"].classList.add("hidden");
      }
    }
  }

  /* ================= Background-Resilient Web Worker Keepalive ================= */

  startKeepaliveWorker() {
    const onTick = () => {
      if (!this.wasm) return;
      this.keepaliveTickCount += 1;
      const now = Date.now();

      if (this.directPeers.size > 0) {
        try {
          const pingRes = this.wasm.call({ cmd: "keepalive_ping", nowMs: now });
          this.status = pingRes.status;
          this.executeActions(pingRes.actions);
        } catch {
          // ignore
        }
        this.checkRelayPeersHealth(now);
      }

      // Periodically advertise encrypted room presence so future joiners discover us even in background tabs
      if (this.activeRoom && this.roomRendezvous && this.keepaliveTickCount % 2 === 0) {
        this.announceRoomHello(this.directPeers.size === 0);
      }

      if (this.keepaliveTickCount % 4 === 0) {
        try {
          const tickRes = this.wasm.call({
            cmd: "tick",
            nowMs: now,
            runSync: this.directPeers.size > 0,
          });
          this.status = tickRes.status;
          this.executeActions(tickRes.actions);
          this.cleanupStaleLocalDialing(now);
          this.tryBackgroundDirectUpgrades(now);
          this.reconcileHostSignalingRole(now);
          this.renderStats();
          if (this.advancedMode) {
            this.updateVoiceAdvancedStats();
          }
        } catch {
          // ignore
        }
      }
    };

    try {
      const workerCode = `setInterval(() => postMessage("tick"), ${KEEPALIVE_INTERVAL_MS});`;
      const blob = new Blob([workerCode], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      const worker = new Worker(url);
      worker.onmessage = onTick;
      worker.onerror = () => {
        try {
          worker.terminate();
        } catch {
          // ignore
        }
        this.keepaliveWorker = null;
        if (!this.keepaliveFallbackTimer) {
          this.keepaliveFallbackTimer = setInterval(onTick, KEEPALIVE_INTERVAL_MS);
        }
      };
      this.keepaliveWorker = worker;
      URL.revokeObjectURL(url);
      this.addTelemetry("keepalive", "Started background Web Worker keepalive (4s interval)");
    } catch {
      this.keepaliveFallbackTimer = setInterval(onTick, KEEPALIVE_INTERVAL_MS);
    }
  }

  onForegroundResume() {
    const now = Date.now();
    if (this.directPeers.size > 0) {
      try {
        const pingRes = this.wasm.call({ cmd: "keepalive_ping", nowMs: now });
        this.status = pingRes.status;
        this.executeActions(pingRes.actions);
        const syncRes = this.wasm.call({ cmd: "request_sync", nowMs: now });
        this.status = syncRes.status;
        this.executeActions(syncRes.actions);
        this.renderAll();
      } catch {
        // ignore
      }
    } else {
      this.broadcastMeshBeacon(true);
    }
    if (this.activeRoom && this.roomRendezvous) {
      this.announceRoomHello(true);
    }
    if (this.voice.inVoice && this.voice.audioCtx && this.voice.audioCtx.state === "suspended") {
      this.voice.audioCtx.resume().catch(() => {});
    }
  }

  cleanupStaleLocalDialing(now) {
    for (const [pid, entry] of this.localDialing.entries()) {
      if (now - entry.startedAt > 15_000) {
        try {
          entry.pc.close();
        } catch {
          // ignore
        }
        this.localDialing.delete(pid);
      }
    }
    for (const [pid, entry] of this.roomDialing.entries()) {
      if (now - entry.startedAt > DIRECT_HARD_TIMEOUT_MS + 4000) {
        this._cleanupRoomDialingEntry(pid, entry, null);
      }
    }
    for (const [sid, ts] of this.seenRoomSignalIds.entries()) {
      if (now - ts > 60_000) {
        this.seenRoomSignalIds.delete(sid);
      }
    }
    for (const [key, asm] of this.relayChunkAssemblies.entries()) {
      if (now - asm.ts > 60_000) {
        this.relayChunkAssemblies.delete(key);
      }
    }
    for (const [key, ts] of this.seenRelayChunkKeys.entries()) {
      if (now - ts > 60_000) {
        this.seenRelayChunkKeys.delete(key);
      }
    }
    for (const [fromHex, list] of this.earlyRelayDataFrames.entries()) {
      const kept = list.filter((item) => now - item.ts < 15_000);
      if (kept.length === 0) {
        this.earlyRelayDataFrames.delete(fromHex);
      } else {
        this.earlyRelayDataFrames.set(fromHex, kept);
      }
    }
  }

  /* ================= Same-Browser BroadcastChannel Rejoin & Handoff ================= */

  setupBroadcastChannel() {
    if (typeof BroadcastChannel === "undefined") return;
    try {
      this.bc = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
      this.bc.onmessage = (ev) => {
        if (!ev.data || !this.status) return;
        this.handleBroadcastMessage(ev.data);
      };
    } catch {
      this.bc = null;
    }
  }

  postBroadcast(msg) {
    if (!this.bc) return;
    try {
      this.bc.postMessage(msg);
    } catch {
      // ignore closed channel
    }
  }

  broadcastTabState(patch, toPeerId = undefined) {
    if (!this.bc || !this.status || !patch) return;
    this.postBroadcast({
      type: "tab-state-sync",
      fromPeerId: this.status.peerId,
      toPeerId,
      patch,
    });
  }

  applyIncomingTabState(patch) {
    if (!patch || typeof patch !== "object" || !this.status) return;

    if (patch.theme === "dark" || patch.theme === "light") {
      const currentTheme =
        document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
      if (currentTheme !== patch.theme) {
        this._userCustomizedTheme = true;
        this.applyTheme(patch.theme, /* persist = */ true, /* broadcast = */ false);
      }
    }

    if (typeof patch.authorName === "string") {
      const next = patch.authorName.trim().slice(0, 32);
      if (next && next !== this.status.authorName) {
        this._userCustomizedName = true;
        if (this.el["author-name-input"]) {
          this.el["author-name-input"].value = next;
        }
        saveSessionAuthorName(next);
        try {
          const res = this.wasm.call({ cmd: "set_profile", authorName: next });
          this.status = res.status;
          this.profile.authorName = next;
          this.executeActions(res.actions);
          this.renderHeader();
          this.renderVoicePanel(true);
          this.renderTopology();
          this.announceRoomHello(false);
        } catch {
          // ignore if engine not ready
        }
      }
    }

    if (patch.audioSettings && typeof patch.audioSettings === "object") {
      const merged = saveSessionAudioSettings({
        ...this.audioSettings,
        ...patch.audioSettings,
      });
      if (JSON.stringify(merged) !== JSON.stringify(this.audioSettings)) {
        this.audioSettings = merged;
        this._userCustomizedAudio = true;
        this.syncAudioSettingsUI();
        this.applyLiveAudioDspParams(true);
        this.applyMicTrackConstraints();
        this.updateVoiceCodecMeta();
      }
    }

    if (patch.savedRoomsChanged) {
      this.savedRooms = loadSavedRooms();
      this.lastJoinedRoom = loadLastJoinedRoom();
      if (this.activeRoom) {
        const match = this.savedRooms.find((r) => r.topic === this.activeRoom.topic);
        if (match && match.name && match.name !== this.activeRoom.name) {
          this.activeRoom.name = match.name;
          this.profile.room = match.name;
        }
      }
      this.renderRoomCard();
      this.renderSavedRooms();
    }
  }

  broadcastMeshBeacon(requestReply) {
    if (!this.bc || !this.status) return;
    this.postBroadcast({
      type: "mesh-beacon",
      peerId: this.status.peerId,
      authorName: this.status.authorName,
      pubKey: this.status.e2ee.publicKey,
      keyFingerprint: this.status.e2ee.keyFingerprint,
      passphraseMode: Boolean(this.status.e2ee.passphraseMode),
      connectedPeers: Array.from(this.directPeers.keys()),
      peerCount: this.directPeers.size,
      logCount: this.logMessages.length,
      vcodec: this.getLocalVoiceCodec(),
      v2pcm: true,
      phop: true,
      requestReply: Boolean(requestReply),
    });
  }

  async handleBroadcastMessage(msg) {
    if (!this.status || msg.peerId === this.status.peerId || msg.fromPeerId === this.status.peerId) {
      return;
    }
    if (msg.toPeerId && msg.toPeerId !== this.status.peerId) {
      return;
    }

    switch (msg.type) {
      case "tab-state-hello": {
        const replyPatch = {};
        if (this._userCustomizedTheme) {
          replyPatch.theme =
            document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
        }
        if (this._userCustomizedName && this.status.authorName) {
          replyPatch.authorName = this.status.authorName;
        }
        if (this._userCustomizedAudio && this.audioSettings) {
          replyPatch.audioSettings = this.audioSettings;
        }
        if (Object.keys(replyPatch).length > 0) {
          this.broadcastTabState(replyPatch, msg.fromPeerId);
        }
        break;
      }

      case "tab-state-sync": {
        this.applyIncomingTabState(msg.patch);
        break;
      }

      case "mesh-beacon": {
        if (msg.peerId && msg.vcodec) {
          this.recordPeerVoiceCodec(msg.peerId, msg.vcodec);
        }
        const myFp = this.status.e2ee.keyFingerprint;
        if (msg.requestReply) {
          this.broadcastMeshBeacon(false);
        }
        if (msg.keyFingerprint === myFp) {
          this.discoveredLocalMeshes.delete(msg.peerId);
          const existing = this.directPeers.get(msg.peerId);
          const remoteConnectedToUs =
            Array.isArray(msg.connectedPeers) && msg.connectedPeers.includes(this.status.peerId);
          const isHealthy =
            existing && existing.dc && existing.dc.readyState === "open" && remoteConnectedToUs;
          if (!isHealthy && !this.localDialing.has(msg.peerId) && !this.roomDialing.has(msg.peerId)) {
            if (this.status.peerId < msg.peerId) {
              this.startLocalAutoRejoinOffer(msg.peerId, msg.authorName, msg.pubKey);
            }
          }
        } else if (!msg.passphraseMode && !this.activeRoom && this.directPeers.size === 0 && this.logMessages.length === 0) {
          this.discoveredLocalMeshes.set(msg.peerId, msg);
          this.renderConnectBanners();
        }
        break;
      }

      case "local-offer": {
        if (msg.keyFingerprint !== this.status.e2ee.keyFingerprint) return;
        await this.acceptLocalAutoRejoinOffer(msg);
        break;
      }

      case "local-answer": {
        if (msg.keyFingerprint !== this.status.e2ee.keyFingerprint) return;
        await this.applyLocalAutoRejoinAnswer(msg);
        break;
      }

      case "local-ice": {
        if (msg.keyFingerprint !== this.status.e2ee.keyFingerprint) return;
        await this.applyLocalAutoRejoinIce(msg.fromPeerId, msg.candidate);
        break;
      }

      case "local-join-request": {
        if (this.status.e2ee.passphraseMode) return;
        await this.handleLocalJoinRequest(msg.fromPeerId);
        break;
      }

      case "local-join-offer": {
        await this.handleLocalJoinOffer(msg.fromPeerId, msg.code);
        break;
      }

      case "deliver-answer": {
        const hasPending =
          (msg.inviteId && this.pendingOffers.has(msg.inviteId)) ||
          (!msg.inviteId && this.pendingOffers.size === 1);
        if (hasPending) {
          const ok = await this.completeManualOffer(msg.code);
          if (ok) {
            this.postBroadcast({
              type: "answer-accepted",
              inviteId: msg.inviteId || "",
              fromPeerId: this.status.peerId,
              peerName: this.status.authorName,
              toPeerId: msg.fromPeerId || undefined,
            });
          }
        }
        break;
      }

      case "answer-accepted": {
        this.showNotice(
          "connect-notice",
          "success",
          `Reply delivered to ${msg.peerName || "your main mesh tab"}! Direct E2EE connection is opening — you can switch back or close this tab.`
        );
        this.showToast("Reply delivered automatically to your main tab");
        break;
      }

      default:
        break;
    }
  }

  async startLocalAutoRejoinOffer(targetPeerId, targetName, targetPubKey) {
    if (this.localDialing.has(targetPeerId)) return;
    try {
      const pc = this.createPeerConnection();
      const { dc, voiceDc, bulkDc } = this.createPeerDataChannels(pc);
      const early = this.earlyLocalIce.get(targetPeerId) || [];
      this.earlyLocalIce.delete(targetPeerId);
      const entry = {
        pc,
        dc,
        voiceDc,
        bulkDc,
        remoteDescSet: false,
        sdpSent: false,
        localIceQueue: [],
        pendingIce: early,
        startedAt: Date.now(),
      };
      this.localDialing.set(targetPeerId, entry);
      this.attachVoiceDataChannel(targetPeerId, voiceDc);
      this.attachBulkDataChannel(targetPeerId, bulkDc);
      this.attachDataChannel(pc, dc, targetPeerId, targetName, targetPubKey, false, null, true);

      const sendIce = (candJson) => {
        this.postBroadcast({
          type: "local-ice",
          fromPeerId: this.status.peerId,
          toPeerId: targetPeerId,
          keyFingerprint: this.status.e2ee.keyFingerprint,
          candidate: candJson,
        });
      };

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        const candJson = ev.candidate.toJSON();
        if (!entry.sdpSent) {
          entry.localIceQueue.push(candJson);
          return;
        }
        sendIce(candJson);
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);

      this.postBroadcast({
        type: "local-offer",
        fromPeerId: this.status.peerId,
        fromName: this.status.authorName,
        fromPubKey: this.status.e2ee.publicKey,
        toPeerId: targetPeerId,
        keyFingerprint: this.status.e2ee.keyFingerprint,
        sdp: offer.sdp,
      });

      entry.sdpSent = true;
      while (entry.localIceQueue.length > 0) {
        sendIce(entry.localIceQueue.shift());
      }
      this.addTelemetry("rejoin", `Auto-rejoining ${targetName} (${targetPeerId}) over E2EE WebRTC`);
    } catch {
      this.localDialing.delete(targetPeerId);
    }
  }

  async acceptLocalAutoRejoinOffer(msg) {
    const prev = this.localDialing.get(msg.fromPeerId);
    if (prev) {
      try {
        prev.pc.close();
      } catch {
        // ignore
      }
      this.localDialing.delete(msg.fromPeerId);
    }
    try {
      const pc = this.createPeerConnection();
      const early = this.earlyLocalIce.get(msg.fromPeerId) || [];
      this.earlyLocalIce.delete(msg.fromPeerId);
      const entry = {
        pc,
        dc: null,
        remoteDescSet: false,
        sdpSent: false,
        localIceQueue: [],
        pendingIce: early,
        startedAt: Date.now(),
      };
      this.localDialing.set(msg.fromPeerId, entry);

      pc.ondatachannel = (ev) => {
        if (ev.channel.label === "p2p-voice") {
          this.attachVoiceDataChannel(msg.fromPeerId, ev.channel);
          return;
        }
        if (ev.channel.label === "p2p-bulk") {
          this.attachBulkDataChannel(msg.fromPeerId, ev.channel);
          return;
        }
        entry.dc = ev.channel;
        this.attachDataChannel(
          pc,
          ev.channel,
          msg.fromPeerId,
          msg.fromName,
          msg.fromPubKey,
          false,
          null,
          true,
          true
        );
      };

      const sendIce = (candJson) => {
        this.postBroadcast({
          type: "local-ice",
          fromPeerId: this.status.peerId,
          toPeerId: msg.fromPeerId,
          keyFingerprint: this.status.e2ee.keyFingerprint,
          candidate: candJson,
        });
      };

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        const candJson = ev.candidate.toJSON();
        if (!entry.sdpSent) {
          entry.localIceQueue.push(candJson);
          return;
        }
        sendIce(candJson);
      };

      await pc.setRemoteDescription({ type: "offer", sdp: msg.sdp });
      entry.remoteDescSet = true;
      await this.flushPendingIce(entry);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      this.postBroadcast({
        type: "local-answer",
        fromPeerId: this.status.peerId,
        fromName: this.status.authorName,
        fromPubKey: this.status.e2ee.publicKey,
        toPeerId: msg.fromPeerId,
        keyFingerprint: this.status.e2ee.keyFingerprint,
        sdp: answer.sdp,
      });

      entry.sdpSent = true;
      while (entry.localIceQueue.length > 0) {
        sendIce(entry.localIceQueue.shift());
      }
    } catch {
      this.localDialing.delete(msg.fromPeerId);
    }
  }

  async applyLocalAutoRejoinAnswer(msg) {
    const entry = this.localDialing.get(msg.fromPeerId);
    if (!entry) return;
    try {
      if (entry.pc.signalingState === "have-local-offer") {
        await entry.pc.setRemoteDescription({ type: "answer", sdp: msg.sdp });
        entry.remoteDescSet = true;
        await this.flushPendingIce(entry);
      }
    } catch {
      // ignore
    }
  }

  async applyLocalAutoRejoinIce(fromPeerId, candidate) {
    const entry = this.localDialing.get(fromPeerId);
    if (!entry) {
      const direct = this.directPeers.get(fromPeerId);
      if (direct && direct.pc) {
        try {
          await direct.pc.addIceCandidate(candidate);
        } catch {
          // ignore
        }
        return;
      }
      const list = this.earlyLocalIce.get(fromPeerId) || [];
      list.push(candidate);
      this.earlyLocalIce.set(fromPeerId, list);
      return;
    }
    if (!entry.remoteDescSet) {
      entry.pendingIce.push(candidate);
      return;
    }
    try {
      await entry.pc.addIceCandidate(candidate);
    } catch {
      // ignore
    }
  }

  joinDiscoveredLocalMesh() {
    const target = this.discoveredLocalMeshes.values().next().value;
    if (!target) return;
    this.el["btn-join-local-mesh"].disabled = true;
    this.showNotice(
      "connect-notice",
      "info",
      `Connecting directly (E2EE) to ${target.authorName}…`
    );
    this.postBroadcast({
      type: "local-join-request",
      fromPeerId: this.status.peerId,
      fromName: this.status.authorName,
      toPeerId: target.peerId,
    });
    setTimeout(() => {
      this.el["btn-join-local-mesh"].disabled = false;
    }, 3000);
  }

  async handleLocalJoinRequest(requesterPeerId) {
    try {
      const inviteId = randomId("inv");
      const pc = this.createPeerConnection();
      const { dc, voiceDc, bulkDc } = this.createPeerDataChannels(pc);
      this.pendingOffers.set(inviteId, { inviteId, pc, dc, voiceDc, bulkDc, code: "", url: "" });

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGathering(pc, 1000);

      const encoded = this.wasm.call({
        cmd: "encode_signal",
        kind: "offer",
        inviteId,
        sdp: pc.localDescription.sdp,
        baseUrl: basePageUrl(),
        entropy: randomBase64Url(16),
      });
      this.postBroadcast({
        type: "local-join-offer",
        fromPeerId: this.status.peerId,
        toPeerId: requesterPeerId,
        code: encoded.code,
      });
    } catch {
      // ignore
    }
  }

  async handleLocalJoinOffer(fromPeerId, code) {
    const answerResult = await this.acceptManualOffer(code, /* silentUi = */ true);
    if (answerResult) {
      this.discoveredLocalMeshes.clear();
      this.postBroadcast({
        type: "deliver-answer",
        inviteId: answerResult.inviteId,
        code: answerResult.code,
        fromPeerId: this.status.peerId,
        toPeerId: fromPeerId,
      });
    }
  }

  /* ================= Passphrase & E2EE Key Controls ================= */

  async applyPassphrase() {
    const pass = this.el["e2ee-passphrase-input"].value;
    if (!pass) {
      this.showToast("Enter a passphrase first, or click Auto for an automatic 256-bit key.");
      return;
    }
    try {
      const res = this.wasm.call({
        cmd: "set_passphrase",
        passphrase: pass,
        entropy: randomBase64Url(32),
      });
      this.status = res.status;
      this.profile.meshKey = res.meshKey;
      this.profile.passphraseMode = true;
      this.discoveredLocalMeshes.clear();

      if (this.pendingRoomCode) {
        const pendingCode = this.pendingRoomCode;
        this.pendingRoomCode = null;
        await this.joinLongLivedRoomLink(pendingCode);
        return;
      }

      if (this.activeRoom) {
        this.activateCurrentMeshAsRoom({
          roomName: this.activeRoom.name,
          relay: this.activeRoom.relay,
          updateHash: true,
          silent: true,
        });
      }

      this.renderAll();
      this.broadcastMeshBeacon(true);
      this.addTelemetry(
        "e2ee",
        `Derived 256-bit key via PBKDF2-HMAC-SHA256 (${this.status.e2ee.keyFingerprint}); P2P1 codes are passphrase-encrypted`
      );
      this.showToast(`Passphrase encryption active · FP ${this.status.e2ee.keyFingerprint}`);
    } catch (err) {
      this.addTelemetry("error", `Passphrase error: ${err.message}`);
    }
  }

  clearPassphrase() {
    const freshKey = randomBase64Url(32);
    const res = this.wasm.call({
      cmd: "set_passphrase",
      passphrase: "",
      meshKey: freshKey,
      entropy: randomBase64Url(32),
    });
    this.el["e2ee-passphrase-input"].value = "";
    this.status = res.status;
    this.profile.meshKey = res.meshKey;
    this.profile.passphraseMode = false;
    if (this.activeRoom) {
      this.activateCurrentMeshAsRoom({
        roomName: this.activeRoom.name,
        relay: this.activeRoom.relay,
        updateHash: true,
        silent: true,
      });
    }
    this.renderAll();
    this.broadcastMeshBeacon(true);
    this.addTelemetry(
      "e2ee",
      `Switched to automatic 256-bit mesh key (${this.status.e2ee.keyFingerprint})`
    );
    this.showToast(`Auto 256-bit key active · FP ${this.status.e2ee.keyFingerprint}`);
  }

  switchComposerMode(mode) {
    const isChat = mode === "chat";
    this.composerMode = isChat ? "chat" : "json";
    this.el["mode-btn-chat"].classList.toggle("active", isChat);
    this.el["mode-btn-chat"].setAttribute("aria-selected", String(isChat));
    this.el["mode-btn-json"].classList.toggle("active", !isChat);
    this.el["mode-btn-json"].setAttribute("aria-selected", String(!isChat));
    this.el["chat-composer-form"].classList.toggle("hidden", !isChat);
    this.el["json-composer-form"].classList.toggle("hidden", isChat);
    this.el["chat-image-tray"].classList.toggle("hidden", !isChat || this.pendingImages.length === 0);
    this.el["composer-error"].classList.add("hidden");
    this.el["next-lamport-preview"].textContent = isChat
      ? "Paste images or links"
      : `next lamport: ${(this.status?.lamport || 0) + 1}`;
  }

  showNotice(id, kind, text) {
    const box = this.el[id];
    box.className = `inline-notice ${kind}`;
    box.textContent = text;
    box.classList.remove("hidden");
  }

  showComposerError(text) {
    this.el["composer-error"].textContent = text;
    this.el["composer-error"].classList.remove("hidden");
  }

  showToast(text) {
    const el = this.el["toast"];
    el.textContent = text;
    el.classList.add("visible");
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove("visible"), 2800);
  }

  async copyText(text, toastMsg) {
    try {
      await navigator.clipboard.writeText(text);
      this.showToast(toastMsg);
    } catch {
      const tmp = document.createElement("textarea");
      tmp.value = text;
      document.body.appendChild(tmp);
      tmp.select();
      document.execCommand("copy");
      tmp.remove();
      this.showToast(toastMsg);
    }
  }

  async handleChatCodeCopyClick(btnEl) {
    if (!btnEl) return;
    const block = btnEl.closest?.(".chat-code-block");
    const codeEl = block?.querySelector?.("pre > code");
    if (!codeEl) return;
    const codeText = String(codeEl.textContent ?? "");
    let copied = false;
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(codeText);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== "undefined") {
      try {
        const tmp = document.createElement("textarea");
        tmp.value = codeText;
        document.body.appendChild(tmp);
        tmp.select();
        document.execCommand("copy");
        tmp.remove();
        copied = true;
      } catch {
        copied = false;
      }
    }
    if (copied && typeof this.showToast === "function") {
      this.showToast("Copied code snippet");
    }
    btnEl.textContent = copied ? "Copied" : "Copy Failed";
    btnEl.classList.toggle("is-copied", copied);
    if (btnEl._copyResetTimer) {
      clearTimeout(btnEl._copyResetTimer);
    }
    btnEl._copyResetTimer = setTimeout(() => {
      btnEl._copyResetTimer = null;
      if (btnEl.isConnected) {
        btnEl.textContent = "Copy";
        btnEl.classList.remove("is-copied");
      }
    }, 1600);
  }

  handleChatCodeWrapClick(btnEl) {
    if (!btnEl) return false;
    const block = btnEl.closest?.(".chat-code-block");
    if (!block) return false;
    const isWrapped = block.classList.toggle("is-wrapped");
    if (typeof btnEl.setAttribute === "function") {
      btnEl.setAttribute("aria-pressed", isWrapped ? "true" : "false");
    }
    btnEl.textContent = isWrapped ? "Wrapped" : "Wrap";
    btnEl.classList?.toggle?.("is-active", isWrapped);
    return isWrapped;
  }

  addTelemetry(event, detail) {
    this.telemetry.unshift({ ts: formatTime(Date.now()), event, detail });
    if (this.telemetry.length > 80) {
      this.telemetry.length = 80;
    }
    this.renderTelemetry();
  }

  _insertLocalMessageOrdered(msgObj) {
    if (!msgObj || !msgObj.id || !Array.isArray(this.logMessages)) return false;
    if (this.logMessages.some((m) => m.id === msgObj.id)) return false;
    const lp = Number(msgObj.lamport) || 0;
    const ts = Number(msgObj.ts) || 0;
    const id = String(msgObj.id);
    // Insert in canonical (lamport, ts, id) order matching Rust ReplicatedLog
    let pos = this.logMessages.length;
    while (pos > 0) {
      const prev = this.logMessages[pos - 1];
      const plp = Number(prev.lamport) || 0;
      const pts = Number(prev.ts) || 0;
      const pid = String(prev.id || "");
      const cmp =
        plp !== lp ? plp - lp : pts !== ts ? pts - ts : pid < id ? -1 : pid > id ? 1 : 0;
      if (cmp <= 0) break;
      pos -= 1;
    }
    this.logMessages.splice(pos, 0, msgObj);
    return true;
  }

  async _publishBulkOffThread(msgType, payload) {
    let prep;
    try {
      const prepRes = this.wasm.call({
        cmd: "prepare_bulk_publish",
        type: msgType,
        ts: Date.now(),
        entropy: randomBase64Url(16),
      });
      prep = prepRes.prep;
    } catch (err) {
      // Fallback to synchronous publish if prep fails
      this._publishSyncFallback(msgType, payload);
      return;
    }

    const meta = {
      id: prep.id,
      type: prep.type,
      lamport: prep.lamport,
      ts: prep.ts,
      author: prep.author,
      authorName: prep.authorName,
    };
    const fullMessage = { ...meta, payload };

    // Capture live peer object references at prep time so reconnected peers never receive stale keys
    const targetPeerRefs = new Map();
    for (const t of prep.targets || []) {
      const peer = this.directPeers.get(t.peerId);
      if (peer) targetPeerRefs.set(t.peerId, peer);
    }

    // Show local message immediately (off-thread blob decode keeps render < 3 ms)
    this._insertLocalMessageOrdered(fullMessage);
    setTimeout(() => this.renderMessageUpdate(), 0);

    try {
      const sealed = await this.wasm.sealBulkAsync(
        {
          meta,
          logKey: prep.logKey,
          logNonce: prep.logNonce,
          gossipTtl: prep.gossipTtl,
          targets: prep.targets || [],
        },
        fullMessage
      );

      let sentCount = 0;
      const readyWireFrames = [];
      for (const wf of sealed.wireFrames) {
        const expectedPeer = targetPeerRefs.get(wf.peerId);
        const livePeer = this.directPeers.get(wf.peerId);
        if (livePeer && livePeer === expectedPeer && livePeer.dc?.readyState === "open") {
          readyWireFrames.push({ peer: livePeer, frame: wf.frame });
          sentCount += 1;
        }
      }

      const commitRes = this.wasm.commitBulkPublish(
        {
          meta,
          sealedNonce: prep.logNonce,
          sentPeerCount: sentCount,
        },
        sealed.sealedCt
      );
      this.status = commitRes.status;
      this.executeActions(commitRes.actions, { skipLogRefresh: true });
      for (const item of readyWireFrames) {
        this._sendWireFrameToPeer(item.peer, item.frame);
      }
      this._announceInitialGifSync(meta.id, payload);
      this.renderStats();
    } catch (err) {
      this.addTelemetry("error", `Off-thread bulk seal fallback: ${err.message}`);
      this.renderStats();
    }
  }

  _announceInitialGifSync(msgId, payload) {
    if (!msgId || !payload || !Array.isArray(payload.images)) return;
    let gifIdx = 0;
    for (const img of payload.images) {
      if (img && typeof img.dataUrl === "string" && (img.animated || img.dataUrl.startsWith("data:image/gif;"))) {
        this.publishMediaSync({
          targetId: `gif:${msgId}:${gifIdx}`,
          kind: "gif",
          active: true,
          playing: true,
          positionMs: 0,
          rateMilli: 1000,
          loop: true,
          epoch: 0,
          sourceMsgId: msgId,
        });
        gifIdx++;
      }
    }
  }

  _publishSyncFallback(msgType, payload) {
    try {
      const res = this.wasm.call({
        cmd: "publish",
        type: msgType,
        payload,
        ts: Date.now(),
        entropy: randomBase64Url(16),
        omitMessagePayload: true,
      });
      this.status = res.status;
      const msgObj = res.messageMeta ? { ...res.messageMeta, payload } : res.message;
      const inserted = msgObj ? this._insertLocalMessageOrdered(msgObj) : false;
      this.executeActions(res.actions, { skipLogRefresh: inserted });
      if (msgObj && msgObj.id) {
        this._announceInitialGifSync(msgObj.id, payload);
      }
      this.renderMessageUpdate();
    } catch (err) {
      this.showComposerError(err.message);
    }
  }

  publishMessage(msgType, payload) {
    const hasBulkMedia =
      msgType !== "msg-delete" &&
      msgType !== "msg-edit" &&
      msgType !== "bot-update" &&
      payload &&
      typeof payload === "object" &&
      ((Array.isArray(payload.images) && payload.images.length > 0) ||
        (Array.isArray(payload.videos) && payload.videos.length > 0));
    if (hasBulkMedia && this.wasm && this.wasm.hasBulkWorker()) {
      this._publishBulkOffThread(msgType, payload);
      return;
    }
    this._publishSyncFallback(msgType, payload);
  }

  refreshLogFromWasm() {
    const existing = Array.isArray(this.logMessages) ? this.logMessages : [];
    const byId = new Map();
    const knownVersions = {};
    const knownRevs = {};
    for (const m of existing) {
      if (m && m.id) {
        byId.set(m.id, m);
        knownVersions[m.id] = Number(m.updatedLamport) || 0;
        knownRevs[m.id] = messageEditRev(m);
      }
    }
    const res = this.wasm.call({ cmd: "get_log_delta", knownVersions, knownRevs });
    this.status = res.status;
    const delta = res.delta;
    if (!delta || !Array.isArray(delta.order)) {
      const state = this.wasm.call({ cmd: "get_state" });
      this.status = state.status;
      this.logMessages = state.log;
      return;
    }
    const newlyAddedRemote = [];
    if (Array.isArray(delta.changed)) {
      for (const msg of delta.changed) {
        if (msg && msg.id) {
          if (!byId.has(msg.id) && msg.type === "chat" && msg.author !== this.status?.peerId) {
            newlyAddedRemote.push(msg);
          }
          byId.set(msg.id, msg);
        }
      }
    }
    const nextLog = [];
    for (const id of delta.order) {
      const item = byId.get(id);
      if (item) nextLog.push(item);
    }
    this.logMessages = nextLog;
    if (newlyAddedRemote.length > 0) {
      this._scanNewIncomingChatTriggers(newlyAddedRemote);
    }
  }

  wipeLocalLog() {
    const res = this.wasm.call({ cmd: "clear_log" });
    this.status = res.status;
    this.logMessages = res.log;
    this.addTelemetry(
      "storage",
      "Cleared local in-memory messages; click Sync Now to backfill from online peers"
    );
    this.renderAll();
    this.showToast("Cleared local view (online peers still hold active messages)");
  }

  exportEncryptedBackup() {
    const exp = this.wasm.call({ cmd: "export_snapshot" });
    const blob = new Blob([JSON.stringify(exp.snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `p2p-direct-e2ee-backup-${this.status.peerId}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast(`Exported ${exp.snapshot.records.length} encrypted record(s)`);
  }

  exportDecryptedLog() {
    const exp = this.wasm.call({ cmd: "export_decrypted" });
    const blob = new Blob([JSON.stringify(exp.snapshot, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `p2p-direct-log-${this.status.peerId}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.showToast(`Exported ${this.logMessages.length} decrypted log entries`);
  }

  /* ================= Long-Lived Reusable Room Links & Encrypted Rendezvous ================= */

  _disconnectAllPeersForRoomSwitch() {
    if (this.voice.inVoice) {
      this.leaveVoiceChat(/* silent = */ true);
    }
    this.voice.joinOrder = [];
    this.voice.lastRosterKey = "";
    this.voice.renderedKeys.clear();
    this._resetPeerPresenceSoundState();

    for (const entry of this.roomDialing.values()) {
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
    }
    this.roomDialing.clear();
    this.earlyRoomIce.clear();
    this.seenRoomSignalIds.clear();
    this.lastHelloReplyPerPeer.clear();

    for (const entry of this.localDialing.values()) {
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
    }
    this.localDialing.clear();
    this.earlyLocalIce.clear();

    for (const entry of this.relayPeers.values()) {
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
    }
    this.relayPeers.clear();
    this.earlyRelayIce.clear();

    for (const p of this.pendingOffers.values()) {
      try {
        p.dc.close();
        if (p.voiceDc) p.voiceDc.close();
        p.pc.close();
      } catch {
        // ignore
      }
    }
    this.pendingOffers.clear();
    this.latestOffer = null;

    for (const a of this.pendingAnswers.values()) {
      try {
        a.pc.close();
      } catch {
        // ignore
      }
    }
    this.pendingAnswers.clear();
    this.latestAnswer = null;

    const oldPeerIds = Array.from(this.directPeers.keys());
    for (const pid of oldPeerIds) {
      const entry = this.directPeers.get(pid);
      if (entry) {
        entry.superseded = true;
        try {
          entry.dc.onclose = null;
          entry.dc.onerror = null;
          entry.pc.onconnectionstatechange = null;
          entry.pc.oniceconnectionstatechange = null;
          entry.dc.close();
          if (entry.voiceDc) entry.voiceDc.close();
          entry.pc.close();
        } catch {
          // ignore
        }
      }
      this.directPeers.delete(pid);
    }
    for (const vdc of this.voiceChannels.values()) {
      try {
        vdc.close();
      } catch {
        // ignore
      }
    }
    this.voiceChannels.clear();

    for (const p of (this.status?.peers || []).slice()) {
      try {
        const res = this.wasm.call({ cmd: "peer_disconnected", peerId: p.peerId });
        this.status = res.status;
      } catch {
        // ignore
      }
    }
  }

  switchToMeshKey(newMeshKey, passphraseMode, roomName) {
    const cleanRoom = (roomName || "").trim() || "Shared Room";
    const sameKey =
      newMeshKey === this.profile.meshKey &&
      Boolean(passphraseMode) === Boolean(this.status.e2ee?.passphraseMode);

    if (sameKey) {
      if (cleanRoom && cleanRoom !== this.status.room) {
        const prof = this.wasm.call({ cmd: "set_profile", room: cleanRoom });
        this.status = prof.status;
        this.profile.room = cleanRoom;
      }
      return false;
    }

    this._disconnectAllPeersForRoomSwitch();
    this.discoveredLocalMeshes.clear();

    // Clear in-memory log before adopting the new room key; live peers in the target room backfill automatically
    this.wasm.call({ cmd: "clear_log" });
    const keyRes = this.wasm.call({
      cmd: "set_mesh_key",
      meshKey: newMeshKey,
      passphraseMode: Boolean(passphraseMode),
      entropy: randomBase64Url(32),
    });
    this.status = keyRes.status;

    const profRes = this.wasm.call({ cmd: "set_profile", room: cleanRoom });
    this.status = profRes.status;
    this.profile.meshKey = newMeshKey;
    this.profile.passphraseMode = Boolean(passphraseMode);
    this.profile.room = cleanRoom;
    this.refreshLogFromWasm();
    return true;
  }

  createLongLivedRoom({ freshKey = false, roomNameOverride = null } = {}) {
    const typedName =
      roomNameOverride !== null
        ? String(roomNameOverride).trim()
        : (this.el["room-name-input"]?.value || "").trim();
    const params = new URLSearchParams(window.location.search);
    const queryRelay = (params.get("relay") || "").trim() || null;

    let roomName = typedName;
    if (freshKey) {
      const freshMeshKey = randomBase64Url(32);
      if (!roomName) {
        roomName = `Room ${freshMeshKey.slice(0, 4).toUpperCase()}`;
      }
      this.switchToMeshKey(freshMeshKey, false, roomName);
    } else if (!roomName) {
      roomName =
        this.status.room && this.status.room !== "mesh-main" && this.status.room !== "default"
          ? this.status.room
          : "Shared Room";
    }

    if (this.el["room-name-input"]) {
      this.el["room-name-input"].value = "";
    }
    if (this.el["lobby-room-name-input"]) {
      this.el["lobby-room-name-input"].value = "";
    }
    this.el["connect-notice"].classList.add("hidden");
    this.el["lobby-notice"]?.classList.add("hidden");
    this.el["lobby-passphrase-box"]?.classList.add("hidden");
    this.activateCurrentMeshAsRoom({
      roomName,
      relay: queryRelay,
      updateHash: true,
      silent: false,
      joined: false,
    });
    this.broadcastMeshBeacon(true);
  }

  async joinLongLivedRoomLink(rawInput) {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) return false;
    try {
      const passInput = this.el["e2ee-passphrase-input"].value;
      const decoded = this.wasm.call({
        cmd: "decode_signal",
        input: trimmed,
        passphrase: passInput || undefined,
      });
      const sig = decoded.signal;
      if (sig.kind !== "room") {
        throw new Error(`Expected a room invite link, got '${sig.kind}'`);
      }

      let targetMeshKey = this.profile.meshKey;
      let targetPassMode = Boolean(this.status.e2ee?.passphraseMode);
      if (!sig.encrypted && sig.meshKey) {
        targetMeshKey = sig.meshKey;
        targetPassMode = false;
      } else if (sig.encrypted) {
        if (passInput && !targetPassMode) {
          const passRes = this.wasm.call({
            cmd: "set_passphrase",
            passphrase: passInput,
            entropy: randomBase64Url(32),
          });
          targetMeshKey = passRes.meshKey;
          targetPassMode = true;
        }
      }

      this.pendingRoomCode = null;
      const roomName =
        sig.room && sig.room !== "default" && sig.room !== "mesh-main"
          ? sig.room
          : "Shared Room";
      this.switchToMeshKey(targetMeshKey, targetPassMode, roomName);

      const params = new URLSearchParams(window.location.search);
      const effectiveRelay = (params.get("relay") || "").trim() || sig.relay || null;

      this.el["connect-notice"].classList.add("hidden");
      this.el["lobby-notice"]?.classList.add("hidden");
      this.el["lobby-passphrase-box"]?.classList.add("hidden");
      if (this.el["lobby-room-link-input"]) {
        this.el["lobby-room-link-input"].value = "";
      }
      this.activateCurrentMeshAsRoom({
        roomName,
        relay: effectiveRelay,
        updateHash: true,
        silent: false,
        joined: true,
      });
      this.broadcastMeshBeacon(true);
      return true;
    } catch (err) {
      const msg = err?.message || "Invalid room link";
      if (msg.toLowerCase().includes("passphrase")) {
        this.pendingRoomCode = trimmed;
        this.el["e2ee-key-details"].open = true;
        if (this.advancedMode) {
          this.el["e2ee-passphrase-input"].focus();
        } else if (this.el["lobby-passphrase-box"]) {
          this.el["lobby-passphrase-box"].classList.remove("hidden");
          this.el["lobby-passphrase-input"]?.focus();
        }
      }
      this.showNotice("connect-notice", "error", msg);
      if (this.el["lobby-notice"]) {
        this.showNotice("lobby-notice", "error", msg);
      }
      this.syncLayoutAttributes();
      return false;
    }
  }

  activateCurrentMeshAsRoom({
    roomName,
    relay = null,
    updateHash = true,
    silent = false,
    joined = false,
  } = {}) {
    const cleanName = (roomName || this.status.room || "Shared Room").trim() || "Shared Room";
    const effectiveRelay =
      relay ||
      (!joined && this.networkSettings?.relays?.length > 0
        ? this.networkSettings.relays.join(",")
        : null);
    const encoded = this.wasm.call({
      cmd: "encode_room_invite",
      room: cleanName,
      relay: effectiveRelay || undefined,
      baseUrl: shareableBaseUrl(),
      entropy: randomBase64Url(16),
    });
    this.status = encoded.status;
    if (!joined) {
      try {
        const colorRes = this.wasm.call({ cmd: "commit_peer_color" });
        this.status = colorRes.status;
        this.executeActions(colorRes.actions);
      } catch {
        // ignore
      }
    }
    const savedMatch = this.savedRooms.find((r) => r.topic === encoded.roomTopic);
    const displayName = (savedMatch && savedMatch.name) || encoded.room;
    this.activeRoom = {
      name: displayName,
      code: encoded.code,
      url: encoded.url,
      topic: encoded.roomTopic,
      relay: effectiveRelay || null,
      encrypted: Boolean(encoded.encrypted),
    };
    this.chatFilter = "all";
    this.pinnedBarCollapsed = false;
    this._loadSessionPinnedMessages();
    this.profile.room = displayName;
    this._recordLastJoinedRoom(this.activeRoom);

    if (updateHash) {
      try {
        history.replaceState(null, "", `${basePageUrl()}#room=${encoded.code}`);
      } catch {
        // ignore restricted history API
      }
    }

    this.startRoomRendezvous(encoded.roomTopic, effectiveRelay);
    this.broadcastMeshBeacon(true);
    if (this.mobileAdvTab === "connect" && typeof window !== "undefined" && window.innerWidth <= 1020) {
      this.setMobileAdvTab("chat", { autoOpen: false, scrollTop: false });
    }
    this.renderAll();

    this.warframeBot.dismissedInRoomTopic = null;
    this.builtinBots.dismissedByRoom = {};
    this._seenTriggerMsgIds.clear();
    if (this.warframeBot.settings.enabled) {
      this.scheduleWarframeBotBootstrap({ delayMs: joined ? 1600 : 120 });
    }
    this.scheduleBuiltinBotsBootstrap({ delayMs: joined ? 1800 : 180 });

    this.addTelemetry(
      "room",
      `${joined ? "Joined" : "Created"} long-lived room "${displayName}" (topic ${encoded.roomTopic.slice(0, 10)}…)`
    );
    if (!silent) {
      this.showToast(
        joined
          ? `Joined "${displayName}" — connecting to peers automatically`
          : `Room link ready for "${displayName}"`
      );
    }
  }

  leaveLongLivedRoom({ silent = false } = {}) {
    this.stopWarframeBotTimers();
    this.stopBuiltinBotsTimers();
    this.relayNeededPeers.clear();
    this.roomUsesCustomRelay = false;
    this.renderRelayNeededBanner();
    this._roomTimersCache = [];
    this._lastRoomTimersSig = "";
    this.composerAgentMode = false;
    this._detectedAssistant = null;
    this.chatFilter = "all";
    this.pinnedMessageIds.clear();
    this.pinnedBarCollapsed = false;
    this._lastPinnedSig = "";
    this._resetPeerPresenceSoundState();
    this.closeSlashMenu();
    this.warframeBot.dismissedInRoomTopic = null;
    this.builtinBots.dismissedByRoom = {};
    this._seenTriggerMsgIds.clear();
    this.stopPreCallMicMonitor();
    this.closeLightbox();
    for (const item of this.pendingImages) {
      this._revokePendingPreviewUrl(item);
    }
    this.pendingImages = [];
    this.renderImageTray();
    this.notifyRelayPeersClosing();
    if (this.roomRendezvous) {
      this.roomRendezvous.stop();
      this.roomRendezvous = null;
    }
    this._resetRoomRelayState();
    this.activeRoom = null;
    this.pendingRoomCode = null;
    this.roomRelayStatus = { state: "stopped", connectedCount: 0, totalCount: 0 };
    this.el["lobby-notice"]?.classList.add("hidden");
    this.el["lobby-passphrase-box"]?.classList.add("hidden");
    // Disconnect from the room and wipe in-memory messages so leaving leaves zero trace
    this.switchToMeshKey(randomBase64Url(32), false, "mesh-main");
    try {
      history.replaceState(null, "", basePageUrl());
    } catch {
      // ignore
    }
    this.renderAll();
    this.addTelemetry("room", "Left room and cleared in-memory session");
    if (!silent) {
      this.showToast("Left room — local messages cleared");
    }
  }

  /* ================= Settings Modal & Built-in Warframe Worldstate Bot ================= */

  toggleSettingsModal(forceOpen = null) {
    const next = typeof forceOpen === "boolean" ? forceOpen : !this.settingsOpen;
    this.settingsOpen = next;
    if (this.el["settings-modal"]) {
      this.el["settings-modal"].classList.toggle("hidden", !next);
    }
    if (this.el["btn-settings-toggle"]) {
      this.el["btn-settings-toggle"].setAttribute("aria-expanded", next ? "true" : "false");
      this.el["btn-settings-toggle"].classList.toggle("is-active", next);
    }
    if (next) {
      this.setSettingsTab(this.settingsActiveTab || "gaming");
      this.syncWarframeSettingsControls();
      this.syncBuiltinBotsSettingsControls();
      this.syncWarframeUiStatus();
      this.syncBuiltinBotsUiStatus();
      this.syncNetworkSettingsUi();
    }
  }

  syncWarframeSettingsControls() {
    const s = this.warframeBot.settings;
    if (this.el["setting-wf-enabled"]) {
      this.el["setting-wf-enabled"].checked = Boolean(s.enabled);
    }
    if (this.el["setting-wf-platform"]) {
      this.el["setting-wf-platform"].value = s.platform;
    }
    if (this.el["setting-wf-default-view"]) {
      this.el["setting-wf-default-view"].value = s.defaultView;
    }
    if (this.el["setting-wf-refresh"]) {
      this.el["setting-wf-refresh"].value = String(s.autoRefreshSec);
    }
    if (this.el["settings-wf-options"]) {
      this.el["settings-wf-options"].classList.toggle("is-disabled", !s.enabled);
    }
  }

  syncWarframeUiStatus() {
    const s = this.warframeBot.settings;
    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    const persistentMsg = findPersistentWarframeMessage(this.logMessages);

    if (this.el["btn-chat-warframe-jump"]) {
      if (persistentMsg) {
        this.el["btn-chat-warframe-jump"].textContent = summarizeWarframePill(persistentMsg);
        this.el["btn-chat-warframe-jump"].classList.remove("hidden");
      } else {
        this.el["btn-chat-warframe-jump"].classList.add("hidden");
      }
    }

    if (this.el["btn-settings-toggle"]) {
      this.el["btn-settings-toggle"].classList.toggle("has-active-bot", this._isAnyBuiltinBotEnabled());
    }

    if (this.el["setting-wf-status-badge"]) {
      const badge = this.el["setting-wf-status-badge"];
      badge.classList.remove("auto", "pending");
      if (!s.enabled) {
        badge.textContent = "Off";
      } else if (this.warframeBot.inFlight) {
        badge.textContent = "Updating…";
        badge.classList.add("pending");
      } else if (!inRoom) {
        badge.textContent = "Ready · Join Room";
        badge.classList.add("pending");
      } else if (persistentMsg) {
        badge.textContent = "Active · Persistent";
        badge.classList.add("auto");
      } else {
        badge.textContent = "Enabled";
        badge.classList.add("auto");
      }
    }

    if (this.el["btn-wf-post-now"]) {
      this.el["btn-wf-post-now"].disabled = !s.enabled || !inRoom || this.warframeBot.inFlight;
      this.el["btn-wf-post-now"].textContent = persistentMsg
        ? "↻ Refresh Persistent Dashboard"
        : "+ Post Persistent Dashboard";
    }

    if (this.el["btn-wf-jump-msg"]) {
      this.el["btn-wf-jump-msg"].classList.toggle("hidden", !persistentMsg);
    }

    if (this.el["adv-wf-status-text"]) {
      if (!s.enabled) {
        this.el["adv-wf-status-text"].textContent = "Off · Persistent dashboard message";
      } else if (persistentMsg) {
        this.el["adv-wf-status-text"].textContent =
          `Active (${s.platform.toUpperCase()}) · Updating 1 persistent card`;
      } else {
        this.el["adv-wf-status-text"].textContent =
          `Enabled (${s.platform.toUpperCase()}) · Ready in room`;
      }
    }
  }

  updateWarframeBotSettings(patch, { silent = false } = {}) {
    const prev = this.warframeBot.settings;
    const next = saveWarframeBotSettings({ ...prev, ...patch });
    this.warframeBot.settings = next;
    this.syncWarframeSettingsControls();

    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    if (!next.enabled) {
      this.stopWarframeBotTimers();
      this.syncWarframeUiStatus();
      if (!silent && prev.enabled) {
        this.showToast("Warframe bot disabled (no external Warframe requests)");
      }
      return;
    }

    // Re-enabling explicitly clears any prior room dismissal
    if (!prev.enabled) {
      this.warframeBot.dismissedInRoomTopic = null;
    }

    if (inRoom) {
      const existing = findPersistentWarframeMessage(this.logMessages);
      const settingsChanged =
        prev.platform !== next.platform ||
        prev.defaultView !== next.defaultView ||
        prev.autoRefreshSec !== next.autoRefreshSec;
      this.startWarframeAutoRefreshTimer();
      if (!prev.enabled) {
        this.ensureWarframeDashboard({
          forcePost: true,
          view: existing?.payload?.wfView || next.defaultView,
          filter: existing?.payload?.wfFilter || "normal",
        });
        if (!silent) {
          this.showToast(
            existing
              ? "Warframe bot enabled — syncing existing persistent dashboard"
              : "Warframe bot enabled — posting persistent dashboard in chat"
          );
        }
      } else if (settingsChanged && existing) {
        const targetView =
          prev.defaultView !== next.defaultView
            ? next.defaultView
            : existing.payload?.wfView || next.defaultView;
        this.ensureWarframeDashboard({
          forcePost: false,
          view: targetView,
          filter: existing.payload?.wfFilter || "normal",
        });
      }
    } else if (!silent && !prev.enabled) {
      this.showToast("Warframe bot enabled — dashboard will appear when you join a room");
    }
    this.syncWarframeUiStatus();
  }

  stopWarframeBotTimers() {
    if (this.warframeBot.bootstrapTimer) {
      clearTimeout(this.warframeBot.bootstrapTimer);
      this.warframeBot.bootstrapTimer = null;
    }
    if (this.warframeBot.refreshTimer) {
      clearInterval(this.warframeBot.refreshTimer);
      this.warframeBot.refreshTimer = null;
    }
  }

  scheduleWarframeBotBootstrap({ delayMs = 120 } = {}) {
    this.stopWarframeBotTimers();
    if (!this.warframeBot.settings.enabled) return;
    const roomTopic = this.activeRoom?.topic || "__local__";
    this.warframeBot.bootstrapTimer = setTimeout(() => {
      this.warframeBot.bootstrapTimer = null;
      if (!this.warframeBot.settings.enabled) return;
      const curTopic = this.activeRoom?.topic || "__local__";
      if (curTopic !== roomTopic) return;
      if (this.warframeBot.dismissedInRoomTopic === curTopic) return;
      const existing = findPersistentWarframeMessage(this.logMessages);
      if (existing) {
        // Adopt existing persistent dashboard from peers cleanly; only refresh if stale (>90s)
        const updatedAt = Number(existing.payload?.wfUpdatedAt) || Number(existing.ts) || 0;
        if (Date.now() - updatedAt > 90_000) {
          this.ensureWarframeDashboard({
            forcePost: false,
            view: existing.payload?.wfView || this.warframeBot.settings.defaultView,
            filter: existing.payload?.wfFilter || "normal",
            isAuto: true,
          });
        }
      } else {
        this.ensureWarframeDashboard({
          forcePost: true,
          view: this.warframeBot.settings.defaultView,
          filter: "normal",
          isAuto: true,
        });
      }
      this.startWarframeAutoRefreshTimer();
    }, delayMs);
  }

  startWarframeAutoRefreshTimer() {
    if (this.warframeBot.refreshTimer) {
      clearInterval(this.warframeBot.refreshTimer);
      this.warframeBot.refreshTimer = null;
    }
    const sec = Number(this.warframeBot.settings.autoRefreshSec) || 0;
    if (!this.warframeBot.settings.enabled || sec <= 0) return;
    const intervalMs = Math.max(30_000, sec * 1000);
    this.warframeBot.refreshTimer = setInterval(() => {
      if (!this.warframeBot.settings.enabled) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
      if (!inRoom) return;
      const existing = findPersistentWarframeMessage(this.logMessages);
      if (!existing) return;
      // Multi-peer dedup: if any peer already refreshed this persistent message recently, skip this tick
      const lastUpdated = Number(existing.payload?.wfUpdatedAt) || 0;
      const minGap = Math.max(25_000, Math.round(intervalMs * 0.75));
      if (lastUpdated > 0 && Date.now() - lastUpdated < minGap) return;
      this.ensureWarframeDashboard({
        forcePost: false,
        view: existing.payload?.wfView || this.warframeBot.settings.defaultView,
        filter: existing.payload?.wfFilter || "normal",
        isAuto: true,
      });
    }, intervalMs);
  }

  async ensureWarframeDashboard({
    forcePost = false,
    view = null,
    filter = null,
    targetMsgId = null,
    isAuto = false,
  } = {}) {
    if (!this.wasm || !this.warframeBot.settings.enabled) return false;
    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    if (!inRoom) return false;

    const reqGen = ++this.warframeBot.requestGen;
    const roomTopic = this.activeRoom?.topic || "__local__";
    const existingBefore =
      (targetMsgId && this.logMessages.find((m) => m.id === targetMsgId)) ||
      findPersistentWarframeMessage(this.logMessages);

    if (!existingBefore && !forcePost) {
      return false;
    }

    const activeView = view || existingBefore?.payload?.wfView || this.warframeBot.settings.defaultView;
    const activeFilter = filter || existingBefore?.payload?.wfFilter || "normal";

    this.warframeBot.inFlight = true;
    this.syncWarframeUiStatus();

    try {
      const card = await fetchWarframeWorldstateCard(activeView, {
        platform: this.warframeBot.settings.platform,
        fissureFilter: activeFilter,
        autoRefreshSec: this.warframeBot.settings.autoRefreshSec,
        nowMs: Date.now(),
      });

      // Drop stale response if user left room, disabled bot, or triggered a newer tab switch
      if (
        reqGen !== this.warframeBot.requestGen ||
        !this.warframeBot.settings.enabled ||
        (this.activeRoom?.topic || "__local__") !== roomTopic
      ) {
        return false;
      }

      // Re-check room log right before writing in case a peer posted a persistent dashboard while fetching
      const existingNow =
        (targetMsgId && this.logMessages.find((m) => m.id === targetMsgId)) ||
        findPersistentWarframeMessage(this.logMessages);

      if (existingNow) {
        const res = this.wasm.call({
          cmd: "edit_message",
          targetId: existingNow.id,
          payload: card,
          ts: Date.now(),
          entropy: randomBase64Url(16),
        });
        this.status = res.status;
        this.executeActions(res.actions);
        this.renderMessageUpdate();
      } else if (forcePost) {
        this.warframeBot.dismissedInRoomTopic = null;
        this.publishMessage("bot", card);
      }

      this.addTelemetry(
        "warframe_bot",
        `${isAuto ? "Auto-refreshed" : "Updated"} persistent Warframe card (${card.wfView})`
      );
      return true;
    } catch (err) {
      this.addTelemetry("error", `Warframe bot update failed: ${err.message}`);
      return false;
    } finally {
      if (reqGen === this.warframeBot.requestGen) {
        this.warframeBot.inFlight = false;
        this.syncWarframeUiStatus();
      }
    }
  }

  async handleWarframeBotAction(messageId, actionId, actorName = "Peer") {
    if (!this.warframeBot.settings.enabled) return;
    const parsed = parseWarframeAction(actionId);
    if (!parsed) return;

    const existing =
      (messageId && this.logMessages.find((m) => m.id === messageId)) ||
      findPersistentWarframeMessage(this.logMessages);

    if (parsed.kind === "dismiss") {
      if (existing) {
        this.deleteLogMessage(existing.id);
      }
      return;
    }

    const currentView = existing?.payload?.wfView || this.warframeBot.settings.defaultView;
    const currentFilter = existing?.payload?.wfFilter || "normal";
    const nextView = parsed.view || currentView;
    const nextFilter = parsed.kind === "filter" ? parsed.filter : currentFilter;

    this.addTelemetry(
      "warframe_bot",
      `Handling "${actionId}" from ${actorName} → ${nextView}${nextView === "fissures" ? ` (${nextFilter})` : ""}`
    );

    await this.ensureWarframeDashboard({
      forcePost: !existing,
      view: nextView,
      filter: nextFilter,
      targetMsgId: existing?.id || null,
    });
  }

  jumpToPersistentWarframeMessage() {
    const persistentMsg = findPersistentWarframeMessage(this.logMessages);
    if (!persistentMsg) {
      this.showToast("No persistent Warframe message in this room yet");
      return false;
    }
    if (this.settingsOpen) {
      this.toggleSettingsModal(false);
    }
    if (this.rawJsonMode) {
      this.rawJsonMode = false;
      if (this.el["btn-toggle-raw"]) {
        this.el["btn-toggle-raw"].textContent = "Raw JSON";
      }
      this.renderLog();
    }
    if (this.chatFilter !== "all") {
      this.chatFilter = "all";
      this.renderChatFilterPills();
      this.renderLog();
    }
    const feed = this.el["log-feed"];
    if (!feed) return false;
    const targetEl = feed.querySelector(`.log-entry[data-msg-id="${CSS.escape(persistentMsg.id)}"]`);
    if (!targetEl) return false;
    targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    targetEl.classList.remove("is-wf-highlight");
    void targetEl.offsetWidth;
    targetEl.classList.add("is-wf-highlight");
    setTimeout(() => {
      if (targetEl.isConnected) targetEl.classList.remove("is-wf-highlight");
    }, 1500);
    return true;
  }

  /* ================= Unified Built-in Persistent Bots Controller ================= */

  setSettingsTab(tab) {
    const allowed = new Set(["gaming", "room", "web", "network"]);
    const next = allowed.has(tab) ? tab : "gaming";
    this.settingsActiveTab = next;
    for (const btn of document.querySelectorAll("[data-settings-tab]")) {
      const isAct = btn.dataset.settingsTab === next;
      btn.classList.toggle("is-active", isAct);
      btn.setAttribute("aria-selected", isAct ? "true" : "false");
    }
    for (const panel of document.querySelectorAll("[data-settings-panel]")) {
      panel.classList.toggle("hidden", panel.dataset.settingsPanel !== next);
    }
  }

  /* ================= Bring Your Own Relay (Network Settings & Relay Needed UI) ================= */

  canUseRelayFallback() {
    return Boolean(this.roomUsesCustomRelay);
  }

  _getEffectiveRelayInput(roomRelay = null) {
    const out = [];
    if (typeof roomRelay === "string" && roomRelay.trim()) {
      out.push(roomRelay.trim());
    } else if (Array.isArray(roomRelay)) {
      out.push(...roomRelay);
    }
    if (Array.isArray(this.networkSettings?.relays) && this.networkSettings.relays.length > 0) {
      out.push(...this.networkSettings.relays);
    }
    return out;
  }

  markPeerRelayNeeded(peerId, name, pk, reason = "direct ICE blocked") {
    if (!peerId) return;
    const existing = this.directPeers.get(peerId);
    if (existing && existing.dc?.readyState === "open") return;
    const prev = this.relayNeededPeers.get(peerId);
    this.relayNeededPeers.set(peerId, {
      peerId,
      name: name || prev?.name || "Peer",
      pk: pk || prev?.pk || "",
      reason: reason || prev?.reason || "direct ICE blocked",
      detectedAtMs: prev?.detectedAtMs || Date.now(),
    });
    this.renderRelayNeededBanner();
    this.renderRoomCard();
  }

  clearPeerRelayNeeded(peerId) {
    if (!peerId || !this.relayNeededPeers.has(peerId)) return;
    this.relayNeededPeers.delete(peerId);
    this.renderRelayNeededBanner();
    this.renderRoomCard();
  }

  renderRelayNeededBanner() {
    const banner = this.el?.["relay-needed-banner"];
    if (!banner) return;
    const badgeEl = this.el["relay-needed-badge"];
    const textEl = this.el["relay-needed-text"];
    const retryBtn = this.el["btn-relay-needed-retry"];

    const strictNoSignaling =
      Boolean(this.activeRoom) &&
      Boolean(this.networkSettings?.blockThirdPartySignaling) &&
      !this.roomUsesCustomRelay;

    const blocked = Array.from(this.relayNeededPeers.values()).filter((item) => {
      const cur = this.directPeers.get(item.peerId);
      return !(cur && cur.dc?.readyState === "open");
    });

    if (blocked.length === 0 && !strictNoSignaling) {
      banner.classList.add("hidden");
      banner.classList.remove("is-warn");
      return;
    }

    banner.classList.remove("hidden");
    if (strictNoSignaling && blocked.length === 0) {
      banner.classList.add("is-warn");
      if (badgeEl) badgeEl.textContent = "NO RELAY SET";
      if (textEl) {
        textEl.textContent =
          "3rd-party signaling is blocked. Add your own relay in Settings → Network or use manual Offer/Answer.";
      }
      if (retryBtn) retryBtn.classList.add("hidden");
      return;
    }

    banner.classList.remove("is-warn");
    if (retryBtn) retryBtn.classList.remove("hidden");
    const names = blocked.map((b) => b.name || "Peer").slice(0, 3);
    const more = blocked.length > 3 ? ` +${blocked.length - 3}` : "";
    const peerLabel = `${names.join(", ")}${more}`;
    if (badgeEl) badgeEl.textContent = "RELAY NEEDED";
    if (textEl) {
      textEl.textContent =
        `Direct P2P failed for ${peerLabel} (VPN / strict NAT). No 3rd-party relay is used — add your own relay.`;
    }
  }

  retryDirectForBlockedPeers() {
    const blocked = Array.from(this.relayNeededPeers.values());
    if (blocked.length === 0) return;
    this.relayNeededPeers.clear();
    this.renderRelayNeededBanner();
    for (const item of blocked) {
      const known = this.roomKnownPeers.get(item.peerId);
      const pk = item.pk || known?.pk || "";
      if (pk) {
        this.startRoomOffer(item.peerId, item.name || known?.name || "Peer", pk, false);
      }
    }
    this.announceRoomHello(true);
    this.showToast("Retrying direct P2P connection…");
  }

  updateNetworkSettings(patch, { silent = false } = {}) {
    const prev = this.networkSettings || loadNetworkSettings();
    const next = saveNetworkSettings({ ...prev, ...patch });
    this.networkSettings = next;
    this.iceConfig = buildIceConfig(next);

    const signalingConfigChanged =
      prev.blockThirdPartySignaling !== next.blockThirdPartySignaling ||
      JSON.stringify(prev.relays) !== JSON.stringify(next.relays);

    if (this.activeRoom) {
      const nextRelayStr = next.relays.length > 0 ? next.relays.join(",") : null;
      if (nextRelayStr && !this.activeRoom.relay) {
        this.activeRoom.relay = nextRelayStr;
      } else if (!nextRelayStr && this.activeRoom.relay && prev.relays.join(",") === this.activeRoom.relay) {
        this.activeRoom.relay = null;
      }
      if (signalingConfigChanged) {
        this.startRoomRendezvous(this.activeRoom.topic, this.activeRoom.relay || nextRelayStr, {
          preserveMeshState: true,
        });
        this._broadcastDirectNeighborsToDirectPeers();
      }
      this.reconcileHostSignalingRole(Date.now());
      if (this.canUseRelayFallback() && this.relayNeededPeers.size > 0) {
        const pendingPeers = Array.from(this.relayNeededPeers.values());
        this.relayNeededPeers.clear();
        this.renderRelayNeededBanner();
        for (const p of pendingPeers) {
          if (p.pk) {
            this.requestRelayFallback(p.peerId, p.name, p.pk, "user relay added");
          }
        }
      }
      this.renderRoomCard();
      this.renderPeers();
      this.renderTopology();
    } else {
      this.renderRelayNeededBanner();
    }
    this.syncNetworkSettingsUi();

    if (!silent) {
      this.showToast("Network settings saved");
    }
  }

  syncNetworkSettingsUi() {
    const net = this.networkSettings || loadNetworkSettings();
    const relayCount = net.relays.length;
    const stunCount = net.stunServers.length;
    const hostModeOn = Boolean(net.electedHostSignaling);

    if (this.el["settings-count-network"]) {
      const activeCount = relayCount + (hostModeOn ? 1 : 0);
      this.el["settings-count-network"].textContent = activeCount > 0 ? String(activeCount) : "";
    }
    if (this.el["setting-network-relay-badge"]) {
      const b = this.el["setting-network-relay-badge"];
      b.textContent = relayCount > 0 ? `${relayCount} Custom` : "Direct Only";
      b.className = relayCount > 0 ? "badge auto" : "badge";
    }
    if (this.el["setting-network-elected-host"]) {
      this.el["setting-network-elected-host"].checked = hostModeOn;
    }
    if (this.el["setting-network-host-badge"] || this.el["setting-network-host-status"]) {
      const badge = this.el["setting-network-host-badge"];
      const note = this.el["setting-network-host-status"];
      if (!hostModeOn) {
        if (badge) {
          badge.textContent = "Off";
          badge.className = "badge";
        }
        if (note) {
          note.textContent = "Off — every peer stays connected to signaling directly.";
        }
      } else if (!this.activeRoom) {
        if (badge) {
          badge.textContent = "Ready";
          badge.className = "badge auto";
        }
        if (note) {
          note.textContent = "Enabled — when you join a room, 1 elected peer (bots preferred) greets new joiners while others disconnect from signaling once meshed.";
        }
      } else {
        const info = this.getElectedHostInfo();
        if (info.isSelfHost) {
          if (badge) {
            badge.textContent = "Host";
            badge.className = "badge host";
          }
          if (note) {
            note.textContent = "You are the elected Room Host — listening on signaling for new joiners and introducing them into the P2P mesh.";
          }
        } else if (this.signalingParkedForHost) {
          if (badge) {
            badge.textContent = "Via Host";
            badge.className = "badge auto";
          }
          if (note) {
            note.textContent = `Host: ${info.hostName} — your signaling broker is disconnected (0 server sockets). You will auto-promote if ${info.hostName} leaves.`;
          }
        } else {
          if (badge) {
            badge.textContent = "Settling";
            badge.className = "badge pending";
          }
          if (note) {
            note.textContent = `Host: ${info.hostName} — waiting for mesh links to settle before disconnecting your signaling socket.`;
          }
        }
      }
    }
    if (this.el["setting-network-stun-badge"]) {
      const b = this.el["setting-network-stun-badge"];
      b.textContent =
        stunCount > 0
          ? `${stunCount} Custom`
          : net.disableThirdPartyStun
            ? "Disabled"
            : "Default";
      b.className = stunCount > 0 ? "badge auto" : net.disableThirdPartyStun ? "badge pending" : "badge";
    }
    if (this.el["setting-network-block-signaling"]) {
      this.el["setting-network-block-signaling"].checked = Boolean(net.blockThirdPartySignaling);
    }
    if (this.el["setting-network-disable-stun"]) {
      this.el["setting-network-disable-stun"].checked = Boolean(net.disableThirdPartyStun);
    }

    const renderChips = (chipsId, countId, items, max, onRemove) => {
      const chipsEl = this.el[chipsId];
      const countEl = this.el[countId];
      if (countEl) countEl.textContent = `${items.length} / ${max}`;
      if (!chipsEl) return;
      chipsEl.innerHTML = "";
      if (items.length === 0) {
        const empty = document.createElement("span");
        empty.className = "settings-list-empty";
        empty.textContent = "None configured";
        chipsEl.appendChild(empty);
        return;
      }
      items.forEach((item, idx) => {
        const chip = document.createElement("span");
        chip.className = "settings-list-chip";
        chip.setAttribute("role", "listitem");
        const label = document.createElement("span");
        label.className = "settings-list-chip-text";
        label.textContent = item;
        const rm = document.createElement("button");
        rm.type = "button";
        rm.className = "settings-list-chip-remove";
        rm.setAttribute("aria-label", `Remove ${item}`);
        rm.textContent = "×";
        rm.addEventListener("click", () => onRemove(idx));
        chip.append(label, rm);
        chipsEl.appendChild(chip);
      });
    };

    renderChips(
      "list-chips-network-relays",
      "list-count-network-relays",
      net.relays,
      6,
      (idx) => {
        const nextRelays = net.relays.filter((_, i) => i !== idx);
        this.updateNetworkSettings({ relays: nextRelays }, { silent: true });
      }
    );
    renderChips(
      "list-chips-network-stun",
      "list-count-network-stun",
      net.stunServers,
      6,
      (idx) => {
        const nextStuns = net.stunServers.filter((_, i) => i !== idx);
        this.updateNetworkSettings({ stunServers: nextStuns }, { silent: true });
      }
    );
  }

  bindNetworkSettingsControls() {
    const wireUrlList = ({ inputId, addBtnId, prop, validator, invalidMsg, rejectThirdParty = false }) => {
      const inputEl = this.el[inputId];
      const addBtn = this.el[addBtnId];
      const commitTokens = (tokens) => {
        const valid = [];
        let rejectedThirdParty = false;
        let rejectedInvalid = false;
        for (const raw of tokens) {
          const clean = String(raw || "").trim();
          if (!clean) continue;
          if (rejectThirdParty && isThirdPartyRelayUrl(clean)) {
            rejectedThirdParty = true;
            continue;
          }
          if (!validator(clean)) {
            rejectedInvalid = true;
            continue;
          }
          valid.push(clean);
        }
        if (valid.length > 0) {
          const cur = this.networkSettings?.[prop] || [];
          const { items, addedCount, hitMax } = mergeListEditorItems(cur, valid, {
            max: 6,
            maxLen: 240,
            dedupe: true,
          });
          if (addedCount > 0) {
            this.updateNetworkSettings({ [prop]: items }, { silent: true });
            this.showToast(`Added ${addedCount} ${prop === "relays" ? "relay" : "STUN"} URL${addedCount === 1 ? "" : "s"}`);
          } else if (hitMax) {
            this.showToast("Max 6 entries reached");
          } else {
            this.showToast("Already in list");
          }
        }
        if (rejectedThirdParty) {
          this.showToast("3rd-party public brokers are blocked — enter your own relay URL");
        } else if (rejectedInvalid && valid.length === 0) {
          this.showToast(invalidMsg);
        }
      };

      if (inputEl) {
        inputEl.addEventListener("input", (ev) => {
          const val = inputEl.value;
          if (!val || !/[,;\n]/.test(val)) return;
          if (ev.inputType === "insertFromPaste") {
            commitTokens(splitAllListTokens(val));
            inputEl.value = "";
            return;
          }
          const { ready, remainder } = extractLiveSplitTokens(val);
          if (ready.length > 0) {
            commitTokens(ready);
            inputEl.value = remainder;
          }
        });
        inputEl.addEventListener("paste", (ev) => {
          const text = ev.clipboardData?.getData("text") || "";
          if (!/[,;\n]/.test(text)) return;
          ev.preventDefault();
          commitTokens(splitAllListTokens(text));
          inputEl.value = "";
        });
        inputEl.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            if (inputEl.value.trim()) {
              commitTokens(splitAllListTokens(inputEl.value));
              inputEl.value = "";
            }
          }
        });
      }
      if (addBtn && inputEl) {
        addBtn.addEventListener("click", () => {
          if (inputEl.value.trim()) {
            commitTokens(splitAllListTokens(inputEl.value));
            inputEl.value = "";
            inputEl.focus();
          }
        });
      }
    };

    wireUrlList({
      inputId: "setting-network-relays-input",
      addBtnId: "btn-list-add-network-relays",
      prop: "relays",
      validator: isUserOwnedRelayUrl,
      invalidMsg: "Use a valid wss:// or ws:// relay URL",
      rejectThirdParty: true,
    });
    wireUrlList({
      inputId: "setting-network-stun-input",
      addBtnId: "btn-list-add-network-stun",
      prop: "stunServers",
      validator: isValidStunUrl,
      invalidMsg: "Use a valid stun:host:port URL",
      rejectThirdParty: false,
    });

    if (this.el["setting-network-block-signaling"]) {
      this.el["setting-network-block-signaling"].addEventListener("change", () => {
        this.updateNetworkSettings(
          { blockThirdPartySignaling: this.el["setting-network-block-signaling"].checked },
          { silent: true }
        );
      });
    }
    if (this.el["setting-network-elected-host"]) {
      this.el["setting-network-elected-host"].addEventListener("change", () => {
        const enabled = this.el["setting-network-elected-host"].checked;
        this.updateNetworkSettings({ electedHostSignaling: enabled }, { silent: true });
        this.showToast(
          enabled
            ? "Elected Host Signaling enabled"
            : "Elected Host Signaling disabled — direct signaling restored"
        );
      });
    }
    if (this.el["setting-network-disable-stun"]) {
      this.el["setting-network-disable-stun"].addEventListener("change", () => {
        this.updateNetworkSettings(
          { disableThirdPartyStun: this.el["setting-network-disable-stun"].checked },
          { silent: true }
        );
      });
    }
  }

  _allManagedBuiltinBotIds() {
    return [
      STS2_BOT_ID,
      POLL_BOT_ID,
      POMODORO_BOT_ID,
      CHECKLIST_BOT_ID,
      RANDOMIZER_BOT_ID,
      SCOREBOARD_BOT_ID,
      WEATHER_BOT_ID,
      WIKI_BOT_ID,
      GITHUB_BOT_ID,
    ];
  }

  _isAnyBuiltinBotEnabled() {
    if (this.warframeBot.settings.enabled) return true;
    const s = this.builtinBots.settings || {};
    return this._allManagedBuiltinBotIds().some((id) => Boolean(s[id]?.enabled));
  }

  _getSettingsListEditorConfigs() {
    return [
      {
        botId: POLL_BOT_ID,
        prop: "options",
        min: 2,
        max: 6,
        maxLen: 44,
        itemWord: "options",
        placeholder: "Add option…",
        chipsId: "list-chips-poll",
        countId: "list-count-poll",
        inputId: "setting-poll-choices-input",
        addBtnId: "btn-list-add-poll",
      },
      {
        botId: CHECKLIST_BOT_ID,
        prop: "items",
        min: 1,
        max: 12,
        maxLen: 64,
        itemWord: "items",
        placeholder: "Add item…",
        chipsId: "list-chips-checklist",
        countId: "list-count-checklist",
        inputId: "setting-checklist-items-input",
        addBtnId: "btn-list-add-checklist",
      },
      {
        botId: RANDOMIZER_BOT_ID,
        prop: "options",
        min: 1,
        max: 12,
        maxLen: 48,
        itemWord: "options",
        placeholder: "Add option…",
        chipsId: "list-chips-randomizer",
        countId: "list-count-randomizer",
        inputId: "setting-randomizer-choices-input",
        addBtnId: "btn-list-add-randomizer",
      },
      {
        botId: WEATHER_BOT_ID,
        prop: "cities",
        min: 1,
        max: 4,
        maxLen: 48,
        itemWord: "cities",
        placeholder: "Add city…",
        chipsId: "list-chips-weather",
        countId: "list-count-weather",
        inputId: "setting-weather-cities-input",
        addBtnId: "btn-list-add-weather",
      },
    ];
  }

  _getSettingsListItems(cfg) {
    const raw = this.builtinBots.settings?.[cfg.botId]?.[cfg.prop] || "";
    return splitAllListTokens(raw);
  }

  bindSettingsListEditors() {
    for (const cfg of this._getSettingsListEditorConfigs()) {
      const inputEl = this.el[cfg.inputId];
      const addBtn = this.el[cfg.addBtnId];

      if (inputEl) {
        // Live auto-split when typing `,` or `;` or newline
        inputEl.addEventListener("input", (ev) => {
          const val = inputEl.value;
          if (!val) return;
          if (!/\S/.test(val)) {
            inputEl.value = "";
            return;
          }
          if (!/[,;\n]/.test(val)) return;
          if (ev.inputType === "insertFromPaste") {
            this._commitSettingsListInput(cfg, val);
            inputEl.value = "";
            return;
          }
          const { ready, remainder } = extractLiveSplitTokens(val);
          if (ready.length > 0) {
            this._commitSettingsListTokens(cfg, ready);
            inputEl.value = remainder;
          }
        });

        // Instant auto-split on paste of comma- / semicolon- / newline-separated lists
        inputEl.addEventListener("paste", (ev) => {
          const text = ev.clipboardData?.getData("text") || "";
          if (!/[,;\n]/.test(text)) return;
          ev.preventDefault();
          const start = inputEl.selectionStart ?? inputEl.value.length;
          const end = inputEl.selectionEnd ?? inputEl.value.length;
          const combined = `${inputEl.value.slice(0, start)}${text}${inputEl.value.slice(end)}`;
          this._commitSettingsListInput(cfg, combined, { liveOnly: false });
          inputEl.value = "";
        });

        // Enter commits (and auto-splits if comma-separated)
        inputEl.addEventListener("keydown", (ev) => {
          if (ev.key === "Enter") {
            ev.preventDefault();
            if (inputEl.value.trim()) {
              this._commitSettingsListInput(cfg, inputEl.value, { liveOnly: false });
              inputEl.value = "";
            }
          }
        });
      }

      if (addBtn && inputEl) {
        addBtn.addEventListener("click", () => {
          if (inputEl.value.trim()) {
            this._commitSettingsListInput(cfg, inputEl.value, { liveOnly: false });
            inputEl.value = "";
            inputEl.focus();
          }
        });
      }
    }
  }

  _commitSettingsListInput(cfg, rawValue) {
    const tokens = splitAllListTokens(rawValue);
    if (tokens.length === 0) return;
    this._commitSettingsListTokens(cfg, tokens);
  }

  _commitSettingsListTokens(cfg, tokens) {
    const current = this._getSettingsListItems(cfg);
    const { items, addedCount, skippedDupes, hitMax } = mergeListEditorItems(current, tokens, {
      max: cfg.max,
      maxLen: cfg.maxLen,
      dedupe: true,
    });
    if (addedCount > 0) {
      this.updateBuiltinBotSettings(cfg.botId, { [cfg.prop]: items.join(", ") }, { silent: true });
    }
    if (hitMax) {
      this.showToast(`Max ${cfg.max} ${cfg.itemWord} reached`);
    } else if (addedCount === 0 && skippedDupes > 0) {
      this.showToast(`Already in list`);
    }
  }

  _removeSettingsListItem(cfg, index) {
    const current = this._getSettingsListItems(cfg);
    const { items, removed, hitMin } = removeListEditorItem(current, index, { min: cfg.min });
    if (hitMin) {
      this.showToast(`At least ${cfg.min} ${cfg.itemWord} required`);
      return;
    }
    if (removed) {
      this.updateBuiltinBotSettings(cfg.botId, { [cfg.prop]: items.join(", ") }, { silent: true });
    }
  }

  renderAllSettingsListEditors() {
    for (const cfg of this._getSettingsListEditorConfigs()) {
      this.renderSettingsListEditor(cfg);
    }
  }

  renderSettingsListEditor(cfg) {
    const chipsEl = this.el[cfg.chipsId];
    const countEl = this.el[cfg.countId];
    const inputEl = this.el[cfg.inputId];
    const addBtn = this.el[cfg.addBtnId];
    const items = this._getSettingsListItems(cfg);
    const atMax = items.length >= cfg.max;
    const atMin = items.length <= cfg.min;

    if (countEl) {
      countEl.textContent = `${items.length} / ${cfg.max}`;
      countEl.classList.toggle("is-full", atMax);
    }
    if (inputEl) {
      inputEl.disabled = atMax;
      inputEl.placeholder = atMax
        ? `Max ${cfg.max} ${cfg.itemWord} reached — remove one to add`
        : cfg.placeholder;
    }
    if (addBtn) {
      addBtn.disabled = atMax;
    }
    if (!chipsEl) return;

    chipsEl.innerHTML = "";
    items.forEach((item, idx) => {
      const chip = document.createElement("span");
      chip.className = "settings-list-chip";
      chip.setAttribute("role", "listitem");
      chip.dataset.listItemIdx = String(idx);

      const label = document.createElement("span");
      label.className = "settings-list-chip-text";
      label.textContent = item;
      chip.appendChild(label);

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "settings-list-chip-del";
      delBtn.textContent = "×";
      delBtn.disabled = atMin;
      delBtn.setAttribute("aria-label", `Remove ${item}`);
      delBtn.title = atMin
        ? `At least ${cfg.min} ${cfg.itemWord} required`
        : `Remove "${item}"`;
      delBtn.addEventListener("click", () => this._removeSettingsListItem(cfg, idx));
      chip.appendChild(delBtn);

      chipsEl.appendChild(chip);
    });
  }

  syncBuiltinBotsSettingsControls() {
    const s = this.builtinBots.settings;
    const setVal = (id, val) => {
      if (this.el[id]) this.el[id].value = String(val ?? "");
    };
    const setChk = (id, val) => {
      if (this.el[id]) this.el[id].checked = Boolean(val);
    };
    const setDis = (botId) => {
      const box = this.el[`settings-${botId}-options`];
      if (box) box.classList.toggle("is-disabled", !s[botId]?.enabled);
    };

    // StS2
    setChk("setting-sts2-enabled", s.sts2.enabled);
    setVal("setting-sts2-tab", s.sts2.defaultTab);
    setVal("setting-sts2-char", s.sts2.defaultCharacter);
    setVal("setting-sts2-bracket", s.sts2.defaultBracket);
    setChk("setting-sts2-inline", s.sts2.inlineLookup);
    setDis(STS2_BOT_ID);

    // Room Tools (Pure P2P)
    setChk("setting-poll-enabled", s.poll.enabled);
    setVal("setting-poll-question", s.poll.question);
    setDis(POLL_BOT_ID);

    setChk("setting-pomodoro-enabled", s.pomodoro.enabled);
    setVal("setting-pomodoro-focus", s.pomodoro.focusMin);
    setVal("setting-pomodoro-break", s.pomodoro.breakMin);
    setVal("setting-pomodoro-long", s.pomodoro.longBreakMin);
    setDis(POMODORO_BOT_ID);

    setChk("setting-checklist-enabled", s.checklist.enabled);
    setVal("setting-checklist-title", s.checklist.title);
    setDis(CHECKLIST_BOT_ID);

    setChk("setting-randomizer-enabled", s.randomizer.enabled);
    setDis(RANDOMIZER_BOT_ID);

    setChk("setting-scoreboard-enabled", s.scoreboard.enabled);
    setVal("setting-scoreboard-mode", s.scoreboard.mode);
    setVal("setting-scoreboard-title", s.scoreboard.ratingTitle);
    setDis(SCOREBOARD_BOT_ID);

    // Web Info
    setChk("setting-weather-enabled", s.weather.enabled);
    setVal("setting-weather-unit", s.weather.unit);
    setDis(WEATHER_BOT_ID);

    setChk("setting-wikipedia-enabled", s.wikipedia.enabled);
    setVal("setting-wikipedia-tab", s.wikipedia.defaultTab);
    setChk("setting-wikipedia-inline", s.wikipedia.inlineLookup);
    setDis(WIKI_BOT_ID);

    setChk("setting-github-enabled", s.github.enabled);
    setVal("setting-github-repo", s.github.repo);
    setVal("setting-github-tab", s.github.defaultTab);
    setDis(GITHUB_BOT_ID);

    // Render all 4 interactive chip-list editors
    this.renderAllSettingsListEditors();
  }

  _summarizeBuiltinBotPill(botId, msg) {
    switch (botId) {
      case STS2_BOT_ID:
        return summarizeSts2Pill(msg);
      case WEATHER_BOT_ID:
        return summarizeWeatherPill(msg);
      case WIKI_BOT_ID:
        return summarizeWikiPill(msg);
      case GITHUB_BOT_ID:
        return summarizeGithubPill(msg);
      case POLL_BOT_ID:
        return summarizePollPill(msg);
      case POMODORO_BOT_ID:
        return summarizePomodoroPill(msg, Date.now());
      case CHECKLIST_BOT_ID:
        return summarizeChecklistPill(msg);
      case RANDOMIZER_BOT_ID:
        return summarizeRandomizerPill(msg);
      case SCOREBOARD_BOT_ID:
        return summarizeScoreboardPill(msg);
      default:
        return botId.toUpperCase();
    }
  }

  syncBuiltinBotsUiStatus() {
    const s = this.builtinBots.settings;
    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    const botIds = this._allManagedBuiltinBotIds();

    if (this.el["btn-settings-toggle"]) {
      this.el["btn-settings-toggle"].classList.toggle(
        "has-active-bot",
        this._isAnyBuiltinBotEnabled()
      );
    }

    // Update Settings tab active counts
    const gamingCount = (this.warframeBot.settings.enabled ? 1 : 0) + (s.sts2.enabled ? 1 : 0);
    const roomCount = PURE_P2P_BOT_IDS.reduce((n, id) => n + (s[id]?.enabled ? 1 : 0), 0);
    const webCount = [WEATHER_BOT_ID, WIKI_BOT_ID, GITHUB_BOT_ID].reduce(
      (n, id) => n + (s[id]?.enabled ? 1 : 0),
      0
    );
    if (this.el["settings-count-gaming"]) {
      this.el["settings-count-gaming"].textContent = gamingCount > 0 ? String(gamingCount) : "";
    }
    if (this.el["settings-count-room"]) {
      this.el["settings-count-room"].textContent = roomCount > 0 ? String(roomCount) : "";
    }
    if (this.el["settings-count-web"]) {
      this.el["settings-count-web"].textContent = webCount > 0 ? String(webCount) : "";
    }

    // Render chat header jump pills for every active persistent bot message (excluding Warframe which has its dedicated pill)
    const pillsWrap = this.el["chat-bot-pills"];
    const activePills = [];

    for (const botId of botIds) {
      const cfg = s[botId] || { enabled: false };
      const msg = findPersistentBotMessage(this.logMessages, botId);
      const busy = Boolean(this.builtinBots.inFlight[botId]);

      if (msg) {
        activePills.push({
          botId,
          msg,
          label: this._summarizeBuiltinBotPill(botId, msg),
        });
      }

      const badge = this.el[`setting-${botId}-status-badge`];
      if (badge) {
        badge.classList.remove("auto", "pending");
        if (!cfg.enabled) {
          badge.textContent = "Off";
        } else if (busy) {
          badge.textContent = "Updating…";
          badge.classList.add("pending");
        } else if (!inRoom) {
          badge.textContent = "Ready · Join Room";
          badge.classList.add("pending");
        } else if (msg) {
          badge.textContent = "Active · Persistent";
          badge.classList.add("auto");
        } else {
          badge.textContent = "Enabled";
          badge.classList.add("auto");
        }
      }

      const postBtn = this.el[`btn-${botId}-post-now`];
      if (postBtn) {
        postBtn.disabled = !cfg.enabled || !inRoom || busy;
      }
      const jumpBtn = this.el[`btn-${botId}-jump-msg`];
      if (jumpBtn) {
        jumpBtn.classList.toggle("hidden", !msg);
      }
    }

    if (pillsWrap) {
      if (activePills.length === 0) {
        pillsWrap.classList.add("hidden");
        pillsWrap.innerHTML = "";
      } else {
        pillsWrap.classList.remove("hidden");
        pillsWrap.innerHTML = "";
        for (const item of activePills) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "chat-bot-pill";
          btn.dataset.jumpBotId = item.botId;
          btn.textContent = item.label;
          btn.title = `Jump to persistent ${item.botId} card in chat`;
          btn.addEventListener("click", () => this.jumpToPersistentBotMessage(item.botId));
          pillsWrap.appendChild(btn);
        }
      }
    }

    // Keep live 1-second visual tick running iff a persistent Pomodoro card is actively running
    this._syncPomodoroDisplayTick();
  }

  updateBuiltinBotSettings(botId, patch, { silent = false } = {}) {
    const prevAll = this.builtinBots.settings;
    const prev = prevAll[botId];
    if (!prev) return;
    const nextAll = saveBuiltinBotsSettings({
      ...prevAll,
      [botId]: { ...prev, ...patch },
    });
    this.builtinBots.settings = nextAll;
    const next = nextAll[botId];
    this.syncBuiltinBotsSettingsControls();

    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    if (!next.enabled) {
      this.syncBuiltinBotsUiStatus();
      if (!silent && prev.enabled) {
        this.showToast(`${botId.toUpperCase()} bot disabled`);
      }
      return;
    }

    if (!prev.enabled) {
      delete this.builtinBots.dismissedByRoom[botId];
    }

    if (inRoom) {
      const existing = findPersistentBotMessage(this.logMessages, botId);
      if (!prev.enabled) {
        this.ensureBuiltinBotCard(botId, { forcePost: true });
        if (!silent) {
          this.showToast(
            existing
              ? `${botId.toUpperCase()} bot enabled — synced to persistent card`
              : `${botId.toUpperCase()} bot enabled — posted persistent card in chat`
          );
        }
      } else if (existing) {
        // User edited settings (e.g., Poll options, Cities, GitHub repo, Checklist items) while active
        this.ensureBuiltinBotCard(botId, { forcePost: false, forceResetFromSettings: true });
      }
    } else if (!silent && !prev.enabled) {
      this.showToast(`${botId.toUpperCase()} bot enabled — will appear when you join a room`);
    }
    this.syncBuiltinBotsUiStatus();
  }

  stopBuiltinBotsTimers() {
    if (this.builtinBots.bootstrapTimer) {
      clearTimeout(this.builtinBots.bootstrapTimer);
      this.builtinBots.bootstrapTimer = null;
    }
    if (this._pomoTickTimer) {
      clearInterval(this._pomoTickTimer);
      this._pomoTickTimer = null;
    }
    if (this._botBlockTickTimer) {
      clearInterval(this._botBlockTickTimer);
      this._botBlockTickTimer = null;
    }
  }

  scheduleBuiltinBotsBootstrap({ delayMs = 180 } = {}) {
    if (this.builtinBots.bootstrapTimer) {
      clearTimeout(this.builtinBots.bootstrapTimer);
      this.builtinBots.bootstrapTimer = null;
    }
    const enabledBots = this._allManagedBuiltinBotIds().filter(
      (id) => Boolean(this.builtinBots.settings[id]?.enabled)
    );
    if (enabledBots.length === 0) return;

    const roomTopic = this.activeRoom?.topic || "__local__";
    this.builtinBots.bootstrapTimer = setTimeout(() => {
      this.builtinBots.bootstrapTimer = null;
      const curTopic = this.activeRoom?.topic || "__local__";
      if (curTopic !== roomTopic) return;
      for (const botId of enabledBots) {
        if (!this.builtinBots.settings[botId]?.enabled) continue;
        if (this.builtinBots.dismissedByRoom[botId] === curTopic) continue;
        const existing = findPersistentBotMessage(this.logMessages, botId);
        if (!existing) {
          this.ensureBuiltinBotCard(botId, { forcePost: true });
        }
      }
    }, delayMs);
  }

  _getRoomPeerEntries() {
    const out = [];
    const seen = new Set();
    const selfId = this.status?.peerId || "self";
    const selfName = this.status?.authorName || this.profile?.authorName || "You";
    out.push({ id: selfId, name: selfName });
    seen.add(selfId);
    for (const p of this.status?.peers || []) {
      if (p?.peerId && !seen.has(p.peerId)) {
        seen.add(p.peerId);
        out.push({ id: p.peerId, name: p.authorName || p.name || p.peerId.slice(0, 8) });
      }
    }
    return out;
  }

  _getActiveWatchTitle() {
    const ms = this.watchTogether?.currentMedia;
    if (ms && typeof ms.title === "string" && ms.title.trim()) {
      return ms.title.trim();
    }
    return "";
  }

  _upsertPersistentBotCard(botId, card, { targetMsgId = null, forcePost = false } = {}) {
    if (!this.wasm || !card) return false;
    const existing =
      (targetMsgId && this.logMessages.find((m) => m.id === targetMsgId)) ||
      findPersistentBotMessage(this.logMessages, botId);

    if (existing) {
      const res = this.wasm.call({
        cmd: "edit_message",
        targetId: existing.id,
        payload: card,
        ts: Date.now(),
        entropy: randomBase64Url(16),
      });
      this.status = res.status;
      this.executeActions(res.actions);
      this.renderMessageUpdate();
      this.syncBuiltinBotsUiStatus();
      return true;
    }
    if (forcePost) {
      delete this.builtinBots.dismissedByRoom[botId];
      this.publishMessage("bot", card);
      this.syncBuiltinBotsUiStatus();
      return true;
    }
    return false;
  }

  async ensureBuiltinBotCard(
    botId,
    {
      forcePost = false,
      forceResetFromSettings = false,
      targetMsgId = null,
      overrides = {},
      bypassCache = false,
    } = {}
  ) {
    if (!this.wasm) return false;
    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    if (!inRoom) return false;
    const cfg = this.builtinBots.settings[botId];
    if (!cfg) return false;

    const existingBefore =
      (targetMsgId && this.logMessages.find((m) => m.id === targetMsgId)) ||
      findPersistentBotMessage(this.logMessages, botId);

    if (!existingBefore && !forcePost) return false;

    const nowMs = Date.now();

    // Pure P2P bots (instant, synchronous, ZERO external requests)
    if (PURE_P2P_BOT_IDS.includes(botId)) {
      const peers = this._getRoomPeerEntries();
      const watchTitle = this._getActiveWatchTitle();
      let card = null;
      if (botId === POLL_BOT_ID) {
        const st =
          !forceResetFromSettings && existingBefore?.payload?.botState
            ? existingBefore.payload.botState
            : createPollStateFromSettings(cfg);
        card = buildPollCard(st, { nowMs });
      } else if (botId === POMODORO_BOT_ID) {
        const st =
          !forceResetFromSettings && existingBefore?.payload?.botState
            ? existingBefore.payload.botState
            : createPomodoroStateFromSettings(cfg);
        card = buildPomodoroCard(st, { nowMs });
      } else if (botId === CHECKLIST_BOT_ID) {
        const st =
          !forceResetFromSettings && existingBefore?.payload?.botState
            ? existingBefore.payload.botState
            : createChecklistStateFromSettings(cfg);
        card = buildChecklistCard(st, { nowMs });
      } else if (botId === RANDOMIZER_BOT_ID) {
        const st =
          !forceResetFromSettings && existingBefore?.payload?.botState
            ? { ...existingBefore.payload.botState, options: createRandomizerStateFromSettings(cfg).options }
            : createRandomizerStateFromSettings(cfg);
        card = buildRandomizerCard(st, { nowMs });
      } else if (botId === SCOREBOARD_BOT_ID) {
        const st =
          !forceResetFromSettings && existingBefore?.payload?.botState
            ? existingBefore.payload.botState
            : createScoreboardStateFromSettings(cfg, { roomPeers: peers, watchTitle });
        card = buildScoreboardCard(st, { nowMs });
      }
      return this._upsertPersistentBotCard(botId, card, { targetMsgId, forcePost });
    }

    // External Public-API bots (strictly gated on enabled!)
    if (!cfg.enabled) return false;

    const reqGen = (this.builtinBots.requestGen[botId] || 0) + 1;
    this.builtinBots.requestGen[botId] = reqGen;
    const roomTopic = this.activeRoom?.topic || "__local__";
    this.builtinBots.inFlight[botId] = true;
    this.syncBuiltinBotsUiStatus();

    try {
      let card = null;
      const p = existingBefore?.payload || {};
      if (botId === STS2_BOT_ID) {
        const stateInput = {
          tab: overrides.tab || (!forceResetFromSettings && p.sts2Tab) || cfg.defaultTab,
          character: overrides.character || (!forceResetFromSettings && p.sts2Char) || cfg.defaultCharacter,
          bracket: overrides.bracket || (!forceResetFromSettings && p.sts2Bracket) || cfg.defaultBracket,
          metricKind: overrides.metricKind || p.sts2MetricKind || "cards",
          entityPath: overrides.entityPath !== undefined ? overrides.entityPath : p.sts2EntityPath || null,
          entityName: overrides.entityName !== undefined ? overrides.entityName : p.sts2EntityName || null,
          upgraded: overrides.upgraded !== undefined ? overrides.upgraded : Boolean(p.sts2Upgraded),
          coopSeats: overrides.coopSeats || p.sts2CoopSeats || {},
          lookupQuery: overrides.lookupQuery || null,
          lookupKind: overrides.lookupKind || "auto",
          nowMs,
        };
        card = await fetchSts2Card(stateInput, { bypassCache });
      } else if (botId === WEATHER_BOT_ID) {
        card = await fetchWeatherCard(cfg, {
          cityIndex: overrides.cityIndex !== undefined ? overrides.cityIndex : (!forceResetFromSettings ? p.wxCityIndex || 0 : 0),
          unitOverride: overrides.unitOverride || (!forceResetFromSettings ? p.wxUnit : null),
          nowMs,
        });
      } else if (botId === WIKI_BOT_ID) {
        card = await fetchWikiCard({
          tab: overrides.tab || (!forceResetFromSettings && p.wikiTab) || cfg.defaultTab,
          query: overrides.query || null,
          nowMs,
        });
      } else if (botId === GITHUB_BOT_ID) {
        card = await fetchGithubCard(cfg, {
          tab: overrides.tab || (!forceResetFromSettings && p.ghTab) || cfg.defaultTab,
          nowMs,
        });
      }

      if (
        reqGen !== this.builtinBots.requestGen[botId] ||
        !this.builtinBots.settings[botId]?.enabled ||
        (this.activeRoom?.topic || "__local__") !== roomTopic
      ) {
        return false;
      }

      return this._upsertPersistentBotCard(botId, card, { targetMsgId, forcePost });
    } catch (err) {
      this.addTelemetry("error", `${botId} bot update failed: ${err.message}`);
      return false;
    } finally {
      if (reqGen === this.builtinBots.requestGen[botId]) {
        this.builtinBots.inFlight[botId] = false;
        this.syncBuiltinBotsUiStatus();
      }
    }
  }

  parseAnyBuiltinBotAction(msg, actionId) {
    const botId = msg?.payload?.builtinBot;
    if (!botId || !msg?.payload?.persistent) return null;
    if (botId === STS2_BOT_ID) {
      const a = parseSts2Action(actionId);
      return a ? { botId, action: a, offlineCapable: a.kind.startsWith("coop_") || a.kind === "dismiss" } : null;
    }
    if (botId === WEATHER_BOT_ID) {
      const a = parseWeatherAction(actionId);
      return a ? { botId, action: a, offlineCapable: a.kind === "dismiss" } : null;
    }
    if (botId === WIKI_BOT_ID) {
      const a = parseWikiAction(actionId);
      return a ? { botId, action: a, offlineCapable: a.kind === "dismiss" } : null;
    }
    if (botId === GITHUB_BOT_ID) {
      const a = parseGithubAction(actionId);
      return a ? { botId, action: a, offlineCapable: a.kind === "dismiss" } : null;
    }
    if (botId === POLL_BOT_ID) {
      const a = parsePollAction(actionId);
      return a ? { botId, action: a, offlineCapable: true } : null;
    }
    if (botId === POMODORO_BOT_ID) {
      const a = parsePomodoroAction(actionId);
      return a ? { botId, action: a, offlineCapable: true } : null;
    }
    if (botId === CHECKLIST_BOT_ID) {
      const a = parseChecklistAction(actionId);
      return a ? { botId, action: a, offlineCapable: true } : null;
    }
    if (botId === RANDOMIZER_BOT_ID) {
      const a = parseRandomizerAction(actionId);
      return a ? { botId, action: a, offlineCapable: true } : null;
    }
    if (botId === SCOREBOARD_BOT_ID) {
      const a = parseScoreboardAction(actionId);
      return a ? { botId, action: a, offlineCapable: true } : null;
    }
    return null;
  }

  async handleBuiltinBotAction(
    botId,
    messageId,
    actionId,
    { actorPeerId = null, actorName = "Peer", value = null } = {}
  ) {
    const existing =
      (messageId && this.logMessages.find((m) => m.id === messageId)) ||
      findPersistentBotMessage(this.logMessages, botId);
    const parsed = existing
      ? this.parseAnyBuiltinBotAction(existing, actionId)
      : this.parseAnyBuiltinBotAction({ payload: { builtinBot: botId, persistent: true } }, actionId);
    if (!parsed) return false;

    const { action } = parsed;
    if (action.kind === "dismiss") {
      if (existing) this.deleteLogMessage(existing.id);
      return true;
    }

    const peerId = actorPeerId || this.status?.peerId || "self";
    const peerName = actorName || this.status?.authorName || "Peer";
    const nowMs = Date.now();

    // Pure P2P bots — immediate local state transition & E2EE edit_message
    if (PURE_P2P_BOT_IDS.includes(botId)) {
      const prevState = existing?.payload?.botState;
      const roomPeers = this._getRoomPeerEntries();
      const watchTitle = this._getActiveWatchTitle();
      let card = null;
      if (botId === POLL_BOT_ID) {
        const nextState = applyPollAction(prevState, action, { peerId, peerName });
        card = buildPollCard(nextState, { nowMs });
      } else if (botId === POMODORO_BOT_ID) {
        const nextState = applyPomodoroAction(prevState, action, { nowMs });
        card = buildPomodoroCard(nextState, { nowMs });
      } else if (botId === CHECKLIST_BOT_ID) {
        const nextState = applyChecklistAction(prevState, action, { peerName, value });
        card = buildChecklistCard(nextState, { nowMs });
      } else if (botId === RANDOMIZER_BOT_ID) {
        const nextState = applyRandomizerAction(prevState, action, {
          peerName,
          roomPeers: roomPeers.map((p) => p.name),
          nowMs,
        });
        card = buildRandomizerCard(nextState, { nowMs });
      } else if (botId === SCOREBOARD_BOT_ID) {
        const nextState = applyScoreboardAction(prevState, action, {
          peerId,
          peerName,
          roomPeers,
          watchTitle,
        });
        card = buildScoreboardCard(nextState, { nowMs });
      }
      return this._upsertPersistentBotCard(botId, card, {
        targetMsgId: existing?.id || null,
        forcePost: !existing,
      });
    }

    // StS2 Co-op Party Picker — instant 100% offline E2EE edit!
    if (botId === STS2_BOT_ID && (action.kind === "coop_claim" || action.kind === "coop_leave" || action.kind === "coop_clear")) {
      const p = existing?.payload || {};
      const nextSeats = applySts2CoopAction(p.sts2CoopSeats, action, { peerId, peerName });
      const card = buildSts2CoopCard({
        tab: "coop",
        character: p.sts2Char || this.builtinBots.settings.sts2.defaultCharacter,
        bracket: p.sts2Bracket || this.builtinBots.settings.sts2.defaultBracket,
        metricKind: p.sts2MetricKind || "cards",
        entityPath: p.sts2EntityPath || null,
        entityName: p.sts2EntityName || null,
        upgraded: Boolean(p.sts2Upgraded),
        coopSeats: nextSeats,
        nowMs,
      });
      return this._upsertPersistentBotCard(STS2_BOT_ID, card, {
        targetMsgId: existing?.id || null,
        forcePost: !existing,
      });
    }

    // External API bots require local setting enabled
    if (!this.builtinBots.settings[botId]?.enabled) return false;

    const p = existing?.payload || {};
    if (botId === STS2_BOT_ID) {
      const overrides = {};
      if (action.kind === "tab") overrides.tab = action.tab;
      else if (action.kind === "char") {
        overrides.tab = "meta";
        overrides.character = action.character;
      } else if (action.kind === "bracket") {
        overrides.tab = "meta";
        overrides.bracket = action.bracket;
      } else if (action.kind === "metric") {
        overrides.tab = "meta";
        overrides.metricKind = action.metricKind;
      } else if (action.kind === "open" && action.entityPath) {
        overrides.tab = "codex";
        overrides.entityPath = action.entityPath;
        overrides.lookupQuery = null;
        overrides.upgraded = false;
      } else if (action.kind === "search") {
        const rawQ = String(value || "").trim();
        if (!rawQ) return false;
        overrides.tab = "codex";
        overrides.upgraded = false;
        if (/^\/(?:cards|relics|potions|events|monsters)\/[a-z0-9_-]+$/i.test(rawQ)) {
          overrides.entityPath = rawQ;
          overrides.lookupQuery = null;
        } else {
          const colonIdx = rawQ.indexOf(":");
          const pfx = colonIdx > 0 ? rawQ.slice(0, colonIdx).trim().toLowerCase() : "";
          if (
            pfx === "card" ||
            pfx === "relic" ||
            pfx === "potion" ||
            pfx === "event" ||
            pfx === "monster"
          ) {
            overrides.lookupKind = pfx;
            overrides.lookupQuery = rawQ.slice(colonIdx + 1).trim();
          } else {
            overrides.lookupKind = "auto";
            overrides.lookupQuery = rawQ;
          }
        }
      } else if (action.kind === "codex_random") {
        overrides.tab = "codex";
        overrides.entityPath = pickRandomSpotlightPath(p.sts2EntityPath);
        overrides.upgraded = false;
      } else if (action.kind === "codex_upgrade") {
        overrides.tab = "codex";
        overrides.upgraded = !Boolean(p.sts2Upgraded);
      }
      return this.ensureBuiltinBotCard(STS2_BOT_ID, {
        forcePost: !existing,
        targetMsgId: existing?.id || null,
        overrides,
        bypassCache: action.kind === "refresh",
      });
    }

    if (botId === WEATHER_BOT_ID) {
      const overrides = {};
      if (action.kind === "city") overrides.cityIndex = action.index;
      if (action.kind === "unit") overrides.unitOverride = action.unit;
      return this.ensureBuiltinBotCard(WEATHER_BOT_ID, {
        forcePost: !existing,
        targetMsgId: existing?.id || null,
        overrides,
      });
    }

    if (botId === WIKI_BOT_ID) {
      const overrides = {};
      if (action.kind === "tab") overrides.tab = action.tab;
      if (action.kind === "lookup" && action.query) {
        overrides.tab = "lookup";
        overrides.query = action.query;
      } else if (action.kind === "search") {
        const q = String(value || "").trim();
        if (!q) return false;
        overrides.tab = "lookup";
        overrides.query = q;
      } else if (action.kind === "refresh" && p.wikiTab === "lookup" && p.wikiQuery) {
        overrides.query = p.wikiQuery;
      }
      return this.ensureBuiltinBotCard(WIKI_BOT_ID, {
        forcePost: !existing,
        targetMsgId: existing?.id || null,
        overrides,
      });
    }

    if (botId === GITHUB_BOT_ID) {
      const overrides = {};
      if (action.kind === "tab") overrides.tab = action.tab;
      return this.ensureBuiltinBotCard(GITHUB_BOT_ID, {
        forcePost: !existing,
        targetMsgId: existing?.id || null,
        overrides,
      });
    }

    return false;
  }

  handleChatTriggersForText(text, actorName = "Peer") {
    if (typeof text !== "string" || !text.trim()) return;
    const inRoom = Boolean(this.activeRoom || this.directPeers.size > 0);
    if (!inRoom) return;

    // 1. Wikipedia inline `[[wiki:Topic]]`
    const wikiCfg = this.builtinBots.settings.wikipedia;
    if (wikiCfg?.enabled && wikiCfg.inlineLookup) {
      const wikiQ = extractWikiBracketQuery(text);
      if (wikiQ) {
        this.ensureBuiltinBotCard(WIKI_BOT_ID, {
          forcePost: true,
          overrides: { tab: "lookup", query: wikiQ },
        });
      }
    }

    // 2. Slay the Spire 2 inline `[[Card Name]]` / `[[relic:...]]` / `[[potion:...]]`
    const sts2Cfg = this.builtinBots.settings.sts2;
    if (sts2Cfg?.enabled && sts2Cfg.inlineLookup) {
      const stsQ = extractSts2BracketQuery(text);
      if (stsQ) {
        this.ensureBuiltinBotCard(STS2_BOT_ID, {
          forcePost: true,
          overrides: {
            tab: "codex",
            lookupQuery: stsQ.query,
            lookupKind: stsQ.kind,
            upgraded: false,
          },
        });
      }
    }

    // 3. Shared Checklist inline `+todo <item>` (updates existing card or creates one when enabled)
    const todoText = extractChecklistAppendText(text);
    if (todoText) {
      const existingTodo = findPersistentBotMessage(this.logMessages, CHECKLIST_BOT_ID);
      if (existingTodo || this.builtinBots.settings.checklist?.enabled) {
        const prevState =
          existingTodo?.payload?.botState ||
          createChecklistStateFromSettings(this.builtinBots.settings.checklist);
        const nextState = applyChecklistAction(prevState, { kind: "add", text: todoText }, { peerName: actorName });
        const card = buildChecklistCard(nextState, { nowMs: Date.now() });
        this._upsertPersistentBotCard(CHECKLIST_BOT_ID, card, {
          targetMsgId: existingTodo?.id || null,
          forcePost: true,
        });
      }
    }
  }

  _scanNewIncomingChatTriggers(newMsgs) {
    const now = Date.now();
    for (const m of newMsgs) {
      if (!m || !m.id || this._seenTriggerMsgIds.has(m.id)) continue;
      this._seenTriggerMsgIds.add(m.id);
      // Only trigger on live messages (not historical backfill > 20s old)
      const ageMs = now - (Number(m.ts) || 0);
      if (ageMs > 20_000 || ageMs < -30_000) continue;
      const text = typeof m.payload?.text === "string" ? m.payload.text : "";
      if (text) {
        this.handleChatTriggersForText(text, m.authorName || "Peer");
      }
    }
  }

  jumpToPersistentBotMessage(botId) {
    const persistentMsg = findPersistentBotMessage(this.logMessages, botId);
    if (!persistentMsg) {
      this.showToast(`No persistent ${botId} message in this room yet`);
      return false;
    }
    if (this.settingsOpen) {
      this.toggleSettingsModal(false);
    }
    if (this.rawJsonMode) {
      this.rawJsonMode = false;
      if (this.el["btn-toggle-raw"]) {
        this.el["btn-toggle-raw"].textContent = "Raw JSON";
      }
      this.renderLog();
    }
    if (this.chatFilter !== "all") {
      this.chatFilter = "all";
      this.renderChatFilterPills();
      this.renderLog();
    }
    const feed = this.el["log-feed"];
    if (!feed) return false;
    const targetEl = feed.querySelector(`.log-entry[data-msg-id="${CSS.escape(persistentMsg.id)}"]`);
    if (!targetEl) return false;
    targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    targetEl.classList.remove("is-wf-highlight");
    void targetEl.offsetWidth;
    targetEl.classList.add("is-wf-highlight");
    setTimeout(() => {
      if (targetEl.isConnected) targetEl.classList.remove("is-wf-highlight");
    }, 1500);
    return true;
  }

  _syncPomodoroDisplayTick() {
    const pomoMsg = findPersistentBotMessage(this.logMessages, POMODORO_BOT_ID);
    const isRunning = Boolean(pomoMsg?.payload?.botState?.running);
    if (!isRunning) {
      if (this._pomoTickTimer) {
        clearInterval(this._pomoTickTimer);
        this._pomoTickTimer = null;
      }
      return;
    }
    if (this._pomoTickTimer) return;
    this._pomoTickTimer = setInterval(() => {
      const msg = findPersistentBotMessage(this.logMessages, POMODORO_BOT_ID);
      const st = msg?.payload?.botState;
      if (!msg || !st || !st.running) {
        clearInterval(this._pomoTickTimer);
        this._pomoTickTimer = null;
        return;
      }
      const nowMs = Date.now();
      const remMs = computePomodoroRemainingMs(st, nowMs);
      const clock = formatCountdownMmSs(remMs);
      const pill = this.el["chat-bot-pills"]?.querySelector(`[data-jump-bot-id="${POMODORO_BOT_ID}"]`);
      if (pill) {
        pill.textContent = summarizePomodoroPill(msg, nowMs);
      }
      const entryEl = this.el["log-feed"]?.querySelector(
        `.log-entry[data-msg-id="${CSS.escape(msg.id)}"]`
      );
      if (entryEl) {
        const dur = Math.max(1, Number(st.durationMs) || 1);
        const pct = Math.max(0, Math.min(100, Math.round(((dur - remMs) / dur) * 100)));
        const statusWord = remMs === 0 ? "DONE" : "RUNNING";
        const badgeEl = entryEl.querySelector(".bot-card-badge");
        if (badgeEl) badgeEl.textContent = `${statusWord} · ${clock}`;
        const titleEl = entryEl.querySelector(".bot-card-title");
        if (titleEl && titleEl.textContent.includes("—")) {
          const prefix = titleEl.textContent.split("—")[0].trim();
          titleEl.textContent = `${prefix} — ${clock}`;
        }
        const statVals = entryEl.querySelectorAll(".bot-blk-stat-val");
        if (statVals[0]) statVals[0].textContent = clock;
        if (statVals[1]) statVals[1].textContent = statusWord;
        const progVal = entryEl.querySelector(".bot-blk-progress-val");
        if (progVal) progVal.textContent = `${clock} · ${pct}%`;
        const progFill = entryEl.querySelector(".bot-blk-progress-fill");
        if (progFill) progFill.style.width = `${pct}%`;
      }
    }, 1000);
  }

  _updateTimersHeaderChip(nowMs = Date.now()) {
    const chip = this.el?.["timers-header-chip"];
    const valEl = this.el?.["timers-header-value"];
    const countEl = this.el?.["timers-header-count"];
    const timers = Array.isArray(this._roomTimersCache) ? this._roomTimersCache : [];

    if (!chip) return false;
    if (timers.length === 0) {
      chip.classList.add("hidden");
      chip.classList.remove("live", "is-done", "is-paused");
      if (countEl) {
        countEl.classList.add("hidden");
        countEl.textContent = "";
      }
      return false;
    }

    let anyDone = false;
    let anyRunning = false;
    for (const t of timers) {
      if (t.paused) continue;
      const remSec =
        t.endsAtMs > 0 ? Math.max(0, (t.endsAtMs - nowMs) / 1000) : Math.max(0, Number(t.remainingSec) || 0);
      if (remSec <= 0) {
        anyDone = true;
      } else if (t.endsAtMs > 0) {
        anyRunning = true;
      }
    }

    const lead = timers[0];
    const leadRemSec = lead.paused
      ? Math.max(0, Number(lead.remainingSec) || 0)
      : lead.endsAtMs > 0
        ? Math.max(0, (lead.endsAtMs - nowMs) / 1000)
        : Math.max(0, Number(lead.remainingSec) || 0);
    const leadDone = !lead.paused && leadRemSec <= 0;
    const valText = leadDone ? lead.doneLabel || "DONE" : formatBotTimerClock(leadRemSec);

    chip.classList.remove("hidden");
    chip.classList.toggle("is-done", anyDone);
    chip.classList.toggle("is-paused", Boolean(lead.paused && !anyDone));
    chip.classList.toggle("live", !lead.paused && !anyDone);
    chip.title = `${lead.label}${lead.source ? ` (${lead.source})` : ""} — ${valText}${timers.length > 1 ? ` · ${timers.length} active timers` : ""} (click to view)`;

    if (valEl && valEl.textContent !== valText) {
      valEl.textContent = valText;
    }
    if (countEl) {
      if (timers.length > 1) {
        countEl.classList.remove("hidden");
        countEl.textContent = `+${timers.length - 1}`;
      } else {
        countEl.classList.add("hidden");
        countEl.textContent = "";
      }
    }
    return anyRunning;
  }

  _syncBotBlockTimersTicker() {
    const feed = this.el?.["log-feed"];
    const timersGrid = this.el?.["room-timers-grid"];
    const tick = () => {
      const nowMs = Date.now();
      let anyStillRunning = false;

      if (feed) {
        const nodes = feed.querySelectorAll('.bot-blk-timer[data-bot-timer-running="1"]');
        for (const el of nodes) {
          const endsAtMs = Number(el.dataset.botTimerEndsAt) || 0;
          const totalSec = Math.max(1, Number(el.dataset.botTimerTotalSec) || 1);
          const doneLabel = el.dataset.botTimerDoneLabel || "DONE";
          const remSec = Math.max(0, (endsAtMs - nowMs) / 1000);
          const elapsed = Math.max(0, totalSec - remSec);
          const pct = Math.max(0, Math.min(100, Math.round((elapsed / totalSec) * 100)));
          const valEl = el.querySelector(".bot-blk-progress-val");
          if (valEl) {
            valEl.textContent = remSec <= 0 ? doneLabel : `${formatBotTimerClock(remSec)} · ${pct}%`;
          }
          const fillEl = el.querySelector(".bot-blk-progress-fill");
          if (fillEl) {
            fillEl.style.width = `${pct}%`;
          }
          if (remSec <= 0) {
            el.dataset.botTimerRunning = "0";
            el.classList.add("is-done");
          } else {
            anyStillRunning = true;
          }
        }
      }

      if (timersGrid) {
        const tileNodes = timersGrid.querySelectorAll('.room-timer-tile[data-room-timer-running="1"]');
        for (const tile of tileNodes) {
          const endsAtMs = Number(tile.dataset.roomTimerEndsAt) || 0;
          const totalSec = Math.max(1, Number(tile.dataset.roomTimerTotalSec) || 1);
          const doneLabel = tile.dataset.roomTimerDoneLabel || "DONE";
          const remSec = Math.max(0, (endsAtMs - nowMs) / 1000);
          const elapsed = Math.max(0, totalSec - remSec);
          const pct = Math.max(0, Math.min(100, Math.round((elapsed / totalSec) * 100)));
          const clockEl = tile.querySelector(".room-timer-clock");
          if (clockEl) {
            clockEl.textContent = remSec <= 0 ? doneLabel : formatBotTimerClock(remSec);
          }
          const fillEl = tile.querySelector(".room-timer-progress-fill");
          if (fillEl) {
            fillEl.style.width = `${pct}%`;
          }
          if (remSec <= 0) {
            tile.dataset.roomTimerRunning = "0";
            tile.classList.add("is-done");
          } else {
            anyStillRunning = true;
          }
        }
      }

      if (this._updateTimersHeaderChip(nowMs)) {
        anyStillRunning = true;
      }

      return anyStillRunning;
    };

    const hasRunning = tick();
    if (!hasRunning) {
      if (this._botBlockTickTimer) {
        clearInterval(this._botBlockTickTimer);
        this._botBlockTickTimer = null;
      }
      return;
    }
    if (this._botBlockTickTimer) return;
    this._botBlockTickTimer = setInterval(() => {
      if (!tick()) {
        clearInterval(this._botBlockTickTimer);
        this._botBlockTickTimer = null;
      }
    }, 1000);
  }

  jumpToLogMessage(msgId) {
    if (!msgId) return false;
    if (this.settingsOpen) {
      this.toggleSettingsModal(false);
    }
    if (typeof this.setMobileAdvTab === "function") {
      this.setMobileAdvTab("chat", { autoOpen: false, scrollTop: false });
    }
    if (this.rawJsonMode) {
      this.rawJsonMode = false;
      if (this.el?.["btn-toggle-raw"]) {
        this.el["btn-toggle-raw"].textContent = "Raw JSON";
      }
      this.renderLog();
    }
    const feed = this.el?.["log-feed"];
    if (!feed) return false;
    const escapedId = typeof CSS !== "undefined" && typeof CSS.escape === "function" ? CSS.escape(msgId) : msgId;
    const targetEl = feed.querySelector(`.log-entry[data-msg-id="${escapedId}"]`);
    if (!targetEl) return false;
    targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    targetEl.classList.remove("is-wf-highlight");
    void targetEl.offsetWidth;
    targetEl.classList.add("is-wf-highlight");
    setTimeout(() => {
      if (targetEl.isConnected) targetEl.classList.remove("is-wf-highlight");
    }, 1500);
    return true;
  }

  jumpToRoomTimersBar() {
    if (this.settingsOpen) {
      this.toggleSettingsModal(false);
    }
    if (typeof this.setMobileAdvTab === "function") {
      this.setMobileAdvTab("chat", { autoOpen: false, scrollTop: false });
    }
    const bar = this.el?.["room-timers-bar"];
    if (!bar || bar.classList.contains("hidden")) return false;
    bar.scrollIntoView({ behavior: "smooth", block: "nearest" });
    bar.classList.remove("is-focused");
    void bar.offsetWidth;
    bar.classList.add("is-focused");
    setTimeout(() => {
      if (bar.isConnected) bar.classList.remove("is-focused");
    }, 1200);
    return true;
  }

  handleRoomTimerActionClick(btnEl) {
    if (!btnEl || btnEl.disabled) return;
    const msgId =
      btnEl.dataset?.roomTimerMsgId || btnEl.getAttribute?.("data-room-timer-msg-id") || "";
    const actionId =
      btnEl.dataset?.roomTimerActionId || btnEl.getAttribute?.("data-room-timer-action-id") || "";
    const timerIdxRaw =
      btnEl.dataset?.roomTimerIdx ?? btnEl.getAttribute?.("data-room-timer-idx");
    const btnIdxRaw =
      btnEl.dataset?.roomTimerBtnIdx ?? btnEl.getAttribute?.("data-room-timer-btn-idx");
    const timerIdx =
      timerIdxRaw !== undefined && timerIdxRaw !== null && timerIdxRaw !== ""
        ? Number(timerIdxRaw)
        : -1;
    const btnIdx =
      btnIdxRaw !== undefined && btnIdxRaw !== null && btnIdxRaw !== "" ? Number(btnIdxRaw) : -1;
    if (!msgId || !actionId) return;

    const messages = this._getMessagesForVoiceControls();
    let isDeleted = false;
    let targetMsg = null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (!m || typeof m !== "object") continue;
      if (m.type === "msg-delete" && m.payload?.targetId === msgId) {
        isDeleted = true;
        break;
      }
      if (!targetMsg && m.id === msgId) {
        targetMsg = m;
      }
    }
    if (isDeleted || !targetMsg || targetMsg.deleted) return;

    const timers = Array.isArray(this._roomTimersCache) ? this._roomTimersCache : [];
    let actionObj = null;
    if (timerIdx >= 0 && timers[timerIdx] && timers[timerIdx].msgId === msgId) {
      const acts = timers[timerIdx].actions || [];
      actionObj =
        (btnIdx >= 0 && acts[btnIdx] && acts[btnIdx].id === actionId
          ? acts[btnIdx]
          : acts.find((a) => a.id === actionId)) || null;
    }
    if (!actionObj) {
      for (const t of timers) {
        if (t.msgId !== msgId) continue;
        const found = (t.actions || []).find((a) => a.id === actionId);
        if (found) {
          actionObj = found;
          break;
        }
      }
    }
    if (!actionObj || actionObj.disabled) return;

    this.handleBotButtonClick(targetMsg, actionObj, btnEl);
  }

  renderRoomTimers(forceRebuild = false) {
    const nowMs = Date.now();
    const timers = extractActiveRoomTimers(this._getMessagesForVoiceControls(), nowMs);
    this._roomTimersCache = timers;

    const bar = this.el?.["room-timers-bar"];
    const countEl = this.el?.["room-timers-count"];
    const grid = this.el?.["room-timers-grid"];
    const sig = buildRoomTimersSignature(timers);

    if (timers.length === 0) {
      this._lastRoomTimersSig = "";
      if (bar) bar.classList.add("hidden");
      if (countEl) countEl.textContent = "0";
      if (grid && grid.innerHTML !== "") {
        grid.innerHTML = "";
      }
      this._updateTimersHeaderChip(nowMs);
      this._syncBotBlockTimersTicker();
      return;
    }

    if (bar) bar.classList.remove("hidden");
    if (countEl) countEl.textContent = String(timers.length);

    if (grid && (forceRebuild || sig !== this._lastRoomTimersSig)) {
      this._lastRoomTimersSig = sig;
      grid.innerHTML = renderRoomTimersHtml(timers, nowMs);
    }

    this._updateTimersHeaderChip(nowMs);
    this._syncBotBlockTimersTicker();
  }

  /* ================= Locally Saved Rooms & Last Joined Room ================= */

  _formatRelativeRoomTime(tsMs) {
    if (!tsMs || !Number.isFinite(tsMs)) return "";
    const diffSec = Math.max(0, Math.floor((Date.now() - tsMs) / 1000));
    if (diffSec < 45) return "Just now";
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    const diffDay = Math.floor(diffHr / 24);
    if (diffDay < 30) return `${diffDay}d ago`;
    try {
      return new Date(tsMs).toLocaleDateString();
    } catch {
      return "";
    }
  }

  _savedRoomAccentClass(topic) {
    let hash = 0;
    const s = String(topic || "");
    for (let i = 0; i < s.length; i++) {
      hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
    }
    return `accent-${hash % 5}`;
  }

  _recordLastJoinedRoom(room) {
    if (!room || !room.code || !room.topic) return;
    const now = Date.now();
    const saved = saveLastJoinedRoom({
      topic: room.topic,
      name: room.name || "Shared Room",
      code: room.code,
      url: room.url || `${shareableBaseUrl()}#room=${room.code}`,
      relay: room.relay || null,
      encrypted: Boolean(room.encrypted),
      lastJoinedAt: now,
    });
    if (saved) {
      this.lastJoinedRoom = saved;
      this.savedRooms = loadSavedRooms();
      this.broadcastTabState({ savedRoomsChanged: true });
    }
  }

  isRoomTopicSaved(topic) {
    if (!topic) return false;
    return this.savedRooms.some((r) => r.topic === topic);
  }

  toggleSaveActiveRoom() {
    if (!this.activeRoom) return;
    const { topic, name } = this.activeRoom;
    if (this.isRoomTopicSaved(topic)) {
      this.savedRooms = removeSavedRoom(topic);
      if (this.editingSavedRoomTopic === topic) {
        this.editingSavedRoomTopic = null;
      }
      this.renderSavedRooms();
      this.broadcastTabState({ savedRoomsChanged: true });
      this.showToast(`Removed "${name || "Shared Room"}" from saved rooms`);
    } else {
      this.saveRoomBookmark(this.activeRoom);
    }
  }

  saveRoomBookmark(entry) {
    if (!entry || !entry.code || !entry.topic) return;
    const now = Date.now();
    this.savedRooms = upsertSavedRoom({
      topic: entry.topic,
      name: entry.name || "Shared Room",
      code: entry.code,
      url: entry.url || `${shareableBaseUrl()}#room=${entry.code}`,
      relay: entry.relay || null,
      encrypted: Boolean(entry.encrypted),
      savedAt: now,
      lastJoinedAt: entry.lastJoinedAt || now,
    });
    this.renderSavedRooms();
    this.broadcastTabState({ savedRoomsChanged: true });
    this.showToast(`Saved "${entry.name || "Shared Room"}" locally`);
  }

  removeSavedRoomByTopic(topic) {
    if (!topic) return;
    const prev = this.savedRooms.find((r) => r.topic === topic);
    this.savedRooms = removeSavedRoom(topic);
    if (this.editingSavedRoomTopic === topic) {
      this.editingSavedRoomTopic = null;
    }
    this.renderSavedRooms();
    this.broadcastTabState({ savedRoomsChanged: true });
    if (prev) {
      this.showToast(`Removed "${prev.name}" from saved rooms`);
    }
  }

  renameSavedRoomByTopic(topic, newName) {
    if (!topic) return;
    const trimmed = String(newName || "").replace(/\s+/g, " ").trim().slice(0, 40);
    if (!trimmed) {
      this.editingSavedRoomTopic = null;
      this.renderSavedRooms();
      return;
    }
    this.savedRooms = renameSavedRoom(topic, trimmed);
    this.lastJoinedRoom = loadLastJoinedRoom();
    if (this.activeRoom && this.activeRoom.topic === topic) {
      this.activeRoom.name = trimmed;
      this.profile.room = trimmed;
    }
    this.editingSavedRoomTopic = null;
    this.renderRoomCard();
    this.broadcastTabState({ savedRoomsChanged: true });
    this.showToast(`Renamed room to "${trimmed}"`);
  }

  dismissLastJoinedRoom() {
    clearLastJoinedRoom();
    this.lastJoinedRoom = null;
    this.renderSavedRooms();
    this.broadcastTabState({ savedRoomsChanged: true });
    this.showToast("Cleared last joined room");
  }

  async joinSavedRoom(entry) {
    if (!entry || (!entry.code && !entry.url)) return false;
    if (this.activeRoom && this.activeRoom.topic === entry.topic) {
      this.showToast(`Already in "${this.activeRoom.name || "Shared Room"}"`);
      return true;
    }
    if (this.activeRoom) {
      this.leaveLongLivedRoom({ silent: true });
    }
    return await this.joinLongLivedRoomLink(entry.code || entry.url);
  }

  renderSavedRooms() {
    const activeTopic = this.activeRoom?.topic || "";
    const activeIsSaved = Boolean(activeTopic && this.isRoomTopicSaved(activeTopic));

    // 1. Update Simple Room Bar Save button
    const simpleSaveBtn = this.el["btn-simple-save-room"];
    if (simpleSaveBtn) {
      simpleSaveBtn.classList.toggle("hidden", !this.activeRoom);
      simpleSaveBtn.classList.toggle("is-saved", activeIsSaved);
      simpleSaveBtn.setAttribute("aria-pressed", String(activeIsSaved));
      simpleSaveBtn.title = activeIsSaved
        ? "Saved locally — click to remove from saved rooms"
        : "Save this room locally so you can rejoin it anytime";
      if (this.el["simple-save-room-icon"]) {
        this.el["simple-save-room-icon"].innerHTML = renderIconSvg(
          activeIsSaved ? "star-filled" : "star",
          { size: 13 }
        );
      }
      if (this.el["simple-save-room-label"]) {
        this.el["simple-save-room-label"].innerHTML = activeIsSaved
          ? 'Saved'
          : 'Save<span class="mobile-hide"> Room</span>';
      }
    }

    // 2. Update Advanced Rail Save Room button
    const advSaveBtn = this.el["btn-room-save"];
    if (advSaveBtn) {
      advSaveBtn.classList.toggle("is-saved", activeIsSaved);
      advSaveBtn.setAttribute("aria-pressed", String(activeIsSaved));
      advSaveBtn.innerHTML = activeIsSaved
        ? `${renderIconSvg("star-filled", { size: 13 })} Saved`
        : `${renderIconSvg("star", { size: 13 })} Save Room`;
    }

    // Memoize DOM rebuild so inline rename input never loses focus on unrelated status refreshes
    const renderKey = JSON.stringify({
      activeTopic,
      editing: this.editingSavedRoomTopic,
      last: this.lastJoinedRoom,
      saved: this.savedRooms,
      filter: this.savedRoomsFilter,
      advFilter: this.advSavedRoomsFilter,
      collapsed: this.savedRoomsCollapsed,
    });
    if (this._lastSavedRoomsRenderKey === renderKey) {
      return;
    }
    this._lastSavedRoomsRenderKey = renderKey;

    const saved = this.savedRooms || [];
    const last = this.lastJoinedRoom || null;

    if (saved.length < 4) {
      if (this.savedRoomsFilter) {
        this.savedRoomsFilter = "";
        if (this.el["lobby-saved-filter"]) this.el["lobby-saved-filter"].value = "";
      }
      if (this.advSavedRoomsFilter) {
        this.advSavedRoomsFilter = "";
        if (this.el["adv-saved-filter"]) this.el["adv-saved-filter"].value = "";
      }
    }

    const filterQuery = (this.savedRoomsFilter || "").trim().toLowerCase();
    const filteredSaved = filterQuery
      ? saved.filter(
          (r) =>
            String(r.name || "").toLowerCase().includes(filterQuery) ||
            String(r.topic || "").toLowerCase().includes(filterQuery)
        )
      : saved;

    // 3. Render Lobby Saved Rooms & Last Joined Dock
    const lobbySection = this.el["lobby-saved-section"];
    const lastWrap = this.el["lobby-last-room-wrap"];
    const gridEl = this.el["lobby-saved-rooms-grid"];
    const countEl = this.el["lobby-saved-count"];
    const toggleBtn = this.el["btn-lobby-saved-toggle"];
    const filterWrap = this.el["lobby-saved-filter-wrap"];
    const filterMeta = this.el["lobby-saved-filter-meta"];
    const filterClearBtn = this.el["btn-lobby-saved-filter-clear"];

    if (lobbySection && lastWrap && gridEl) {
      const hasAnything = Boolean(last || saved.length > 0);
      lobbySection.classList.toggle("hidden", !hasAnything);
      lobbySection.classList.toggle("is-many-rooms", saved.length >= 4);

      if (hasAnything) {
        if (countEl) {
          const summaryParts = [];
          if (last) summaryParts.push("Last Joined");
          if (saved.length > 0) {
            summaryParts.push(`${saved.length} Saved`);
          }
          countEl.textContent = summaryParts.join(" · ");
        }

        if (toggleBtn) {
          const showToggle = saved.length >= 1;
          toggleBtn.classList.toggle("hidden", !showToggle);
          toggleBtn.setAttribute("aria-expanded", String(!this.savedRoomsCollapsed));
          toggleBtn.textContent = this.savedRoomsCollapsed
            ? `Saved (${saved.length}) ▾`
            : "Hide Saved ▴";
        }

        // Sleek Last Joined Quick-Resume Strip (never auto-joins; 1-click manual Rejoin)
        if (last) {
          lastWrap.classList.remove("hidden");
          const lastSaved = this.isRoomTopicSaved(last.topic);
          const relTime = this._formatRelativeRoomTime(last.lastJoinedAt);
          const lockTag = last.encrypted
            ? '<span class="lobby-room-tag is-lock">Passphrase</span>'
            : "";
          const savedTag = lastSaved
            ? '<span class="lobby-room-tag is-saved-badge" title="Also in your Saved Rooms">★</span>'
            : "";
          const saveBtnHtml = lastSaved
            ? ""
            : '<button type="button" class="lobby-room-sub-btn" id="btn-lobby-save-last-room" title="Save this room to your saved rooms list">☆ Save</button>';

          lastWrap.innerHTML = `
            <div class="lobby-last-room-card" data-last-room-topic="${escapeHtml(last.topic)}">
              <div class="lobby-room-main">
                <div class="lobby-room-top">
                  <span class="lobby-room-tag">Last Joined</span>
                  ${savedTag}
                  ${lockTag}
                  <span class="lobby-room-meta">${relTime ? `${escapeHtml(relTime)} · ` : ""}#${escapeHtml(last.topic.slice(0, 6))}</span>
                </div>
                <span class="lobby-room-name" title="${escapeHtml(last.name)}">${escapeHtml(last.name)}</span>
              </div>
              <div class="lobby-room-actions">
                <button type="button" class="lobby-room-join-btn" id="btn-lobby-rejoin-last">▶ Rejoin</button>
                ${saveBtnHtml}
                <button type="button" class="lobby-room-sub-btn is-danger" id="btn-lobby-dismiss-last" title="Forget last joined room" aria-label="Forget last joined room">×</button>
              </div>
            </div>
          `;
          const rejoinBtn = lastWrap.querySelector("#btn-lobby-rejoin-last");
          if (rejoinBtn) {
            rejoinBtn.addEventListener("click", () => this.joinSavedRoom(last));
          }
          const saveLastBtn = lastWrap.querySelector("#btn-lobby-save-last-room");
          if (saveLastBtn) {
            saveLastBtn.addEventListener("click", () => this.saveRoomBookmark(last));
          }
          const dismissBtn = lastWrap.querySelector("#btn-lobby-dismiss-last");
          if (dismissBtn) {
            dismissBtn.addEventListener("click", () => this.dismissLastJoinedRoom());
          }
        } else {
          lastWrap.classList.add("hidden");
          lastWrap.innerHTML = "";
        }

        // Filter bar (auto-shown when 4+ saved rooms exist and section isn't collapsed)
        if (filterWrap) {
          const showFilter = saved.length >= 4 && !this.savedRoomsCollapsed;
          filterWrap.classList.toggle("hidden", !showFilter);
          if (filterMeta) {
            filterMeta.textContent = filterQuery
              ? `${filteredSaved.length} / ${saved.length}`
              : `${saved.length} rooms`;
          }
          if (filterClearBtn) {
            filterClearBtn.classList.toggle("hidden", !filterQuery);
          }
        }

        // Saved Rooms compact grid/list
        if (saved.length > 0 && !this.savedRoomsCollapsed) {
          gridEl.classList.remove("hidden");
          if (filteredSaved.length === 0) {
            gridEl.innerHTML = `
              <div class="saved-rooms-empty-filter">
                <span>No saved rooms match "${escapeHtml(this.savedRoomsFilter.trim())}"</span>
                <button type="button" class="lobby-room-sub-btn" data-saved-clear-filter>Clear Filter</button>
              </div>
            `;
            const clr = gridEl.querySelector("[data-saved-clear-filter]");
            if (clr) {
              clr.addEventListener("click", () => {
                this.savedRoomsFilter = "";
                if (this.el["lobby-saved-filter"]) this.el["lobby-saved-filter"].value = "";
                this.renderSavedRooms();
              });
            }
          } else {
            gridEl.innerHTML = filteredSaved
              .map((room) => {
                const idx = saved.indexOf(room);
                const isEditing = this.editingSavedRoomTopic === room.topic;
                const isLast = Boolean(last && last.topic === room.topic);
                const accentCls = this._savedRoomAccentClass(room.topic);
                const relTime = this._formatRelativeRoomTime(room.lastJoinedAt || room.savedAt);
                const lockTag = room.encrypted
                  ? '<span class="lobby-room-tag is-lock">Passphrase</span>'
                  : "";
                const lastTag = isLast
                  ? '<span class="lobby-room-tag is-last-pill">Recent</span>'
                  : "";
                const titleBlock = isEditing
                  ? `
                    <form class="saved-room-rename-form" data-rename-form="${idx}">
                      <input
                        type="text"
                        class="saved-room-rename-input"
                        data-rename-input="${idx}"
                        maxlength="40"
                        value="${escapeHtml(room.name)}"
                        aria-label="Room name"
                      />
                      <button type="submit" class="lobby-room-sub-btn" title="Save name">✓</button>
                      <button type="button" class="lobby-room-sub-btn" data-rename-cancel="${idx}" title="Cancel rename">✕</button>
                    </form>
                  `
                  : `<div class="saved-room-name-line">
                      <span class="saved-room-star" aria-hidden="true">★</span>
                      <span class="lobby-room-name" title="${escapeHtml(room.name)}">${escapeHtml(room.name)}</span>
                      ${lastTag}
                      ${lockTag}
                    </div>`;

                return `
                  <article class="saved-room-card ${accentCls}${isLast ? " is-last-joined" : ""}" data-saved-room-topic="${escapeHtml(room.topic)}">
                    <div class="lobby-room-main">
                      ${titleBlock}
                      <span class="lobby-room-meta">${relTime ? `${escapeHtml(relTime)} · ` : ""}#${escapeHtml(room.topic.slice(0, 8))}</span>
                    </div>
                    <div class="lobby-room-actions">
                      <button type="button" class="lobby-room-join-btn" data-saved-join="${idx}">▶ Join</button>
                      <button type="button" class="lobby-room-sub-btn" data-saved-copy="${idx}" title="Copy room invite link">Copy</button>
                      <button type="button" class="lobby-room-sub-btn" data-saved-rename="${idx}" title="Rename saved room" aria-label="Rename saved room">✎</button>
                      <button type="button" class="lobby-room-sub-btn is-danger" data-saved-remove="${idx}" title="Remove from saved rooms" aria-label="Remove saved room">×</button>
                    </div>
                  </article>
                `;
              })
              .join("");

            for (const btn of gridEl.querySelectorAll("[data-saved-join]")) {
              const room = saved[Number(btn.dataset.savedJoin)];
              if (room) btn.addEventListener("click", () => this.joinSavedRoom(room));
            }
            for (const btn of gridEl.querySelectorAll("[data-saved-copy]")) {
              const room = saved[Number(btn.dataset.savedCopy)];
              if (room) {
                btn.addEventListener("click", () => {
                  const copyUrl = room.url || `${shareableBaseUrl()}#room=${room.code}`;
                  this.copyText(copyUrl, `Copied link for "${room.name}"`);
                });
              }
            }
            for (const btn of gridEl.querySelectorAll("[data-saved-rename]")) {
              const room = saved[Number(btn.dataset.savedRename)];
              if (room) {
                btn.addEventListener("click", () => {
                  this.editingSavedRoomTopic =
                    this.editingSavedRoomTopic === room.topic ? null : room.topic;
                  this.renderSavedRooms();
                });
              }
            }
            for (const btn of gridEl.querySelectorAll("[data-saved-remove]")) {
              const room = saved[Number(btn.dataset.savedRemove)];
              if (room) btn.addEventListener("click", () => this.removeSavedRoomByTopic(room.topic));
            }
            for (const form of gridEl.querySelectorAll("[data-rename-form]")) {
              const idx = Number(form.dataset.renameForm);
              const room = saved[idx];
              const input = form.querySelector(`[data-rename-input="${idx}"]`);
              const cancelBtn = form.querySelector(`[data-rename-cancel="${idx}"]`);
              if (input) {
                input.focus();
                input.select();
                input.addEventListener("keydown", (ev) => {
                  if (ev.key === "Escape") {
                    ev.preventDefault();
                    this.editingSavedRoomTopic = null;
                    this.renderSavedRooms();
                  }
                });
              }
              if (cancelBtn) {
                cancelBtn.addEventListener("click", () => {
                  this.editingSavedRoomTopic = null;
                  this.renderSavedRooms();
                });
              }
              if (room && input) {
                form.addEventListener("submit", (ev) => {
                  ev.preventDefault();
                  this.renameSavedRoomByTopic(room.topic, input.value);
                });
              }
            }
          }
        } else {
          gridEl.classList.add("hidden");
          gridEl.innerHTML = "";
        }
      } else {
        if (toggleBtn) toggleBtn.classList.add("hidden");
        if (filterWrap) filterWrap.classList.add("hidden");
        lastWrap.classList.add("hidden");
        lastWrap.innerHTML = "";
        gridEl.classList.add("hidden");
        gridEl.innerHTML = "";
      }
    }

    // 4. Render Compact Saved Rooms Switcher in Advanced Connect Peer Rail
    const advCard = this.el["adv-saved-rooms-card"];
    const advList = this.el["adv-saved-rooms-list"];
    const advCount = this.el["adv-saved-rooms-count"];
    const advFilterWrap = this.el["adv-saved-filter-wrap"];
    if (advCard && advList) {
      advCard.classList.toggle("hidden", saved.length === 0);
      if (advFilterWrap) {
        advFilterWrap.classList.toggle("hidden", saved.length < 4);
      }
      const advQ = (this.advSavedRoomsFilter || "").trim().toLowerCase();
      const advFiltered = advQ
        ? saved.filter(
            (r) =>
              String(r.name || "").toLowerCase().includes(advQ) ||
              String(r.topic || "").toLowerCase().includes(advQ)
          )
        : saved;

      if (advCount) {
        advCount.textContent = advQ ? `${advFiltered.length} / ${saved.length}` : String(saved.length);
      }
      if (saved.length > 0) {
        if (advFiltered.length === 0) {
          advList.innerHTML = `<div class="adv-saved-empty">No rooms match "${escapeHtml(this.advSavedRoomsFilter.trim())}"</div>`;
        } else {
          advList.innerHTML = advFiltered
            .map((room) => {
              const idx = saved.indexOf(room);
              const isCurrent = Boolean(activeTopic && activeTopic === room.topic);
              const isLast = Boolean(last && last.topic === room.topic);
              const subParts = [
                isCurrent ? "Active" : this._formatRelativeRoomTime(room.lastJoinedAt || room.savedAt),
                isLast && !isCurrent ? "Recent" : "",
                room.encrypted ? "Passphrase" : "",
              ].filter(Boolean);
              return `
                <div class="adv-saved-room-row${isCurrent ? " is-current" : ""}" data-adv-saved-topic="${escapeHtml(room.topic)}">
                  <div class="adv-saved-room-info">
                    <span class="adv-saved-room-name" title="${escapeHtml(room.name)}">${escapeHtml(room.name)}</span>
                    <span class="adv-saved-room-sub">${escapeHtml(subParts.join(" · "))}</span>
                  </div>
                  <div class="adv-saved-room-actions">
                    ${
                      isCurrent
                        ? '<span class="badge auto">Here</span>'
                        : `<button type="button" class="btn btn-sm btn-primary" data-adv-saved-join="${idx}">Join</button>`
                    }
                    <button type="button" class="btn btn-sm" data-adv-saved-remove="${idx}" title="Remove saved room" aria-label="Remove saved room">×</button>
                  </div>
                </div>
              `;
            })
            .join("");

          for (const btn of advList.querySelectorAll("[data-adv-saved-join]")) {
            const room = saved[Number(btn.dataset.advSavedJoin)];
            if (room) btn.addEventListener("click", () => this.joinSavedRoom(room));
          }
          for (const btn of advList.querySelectorAll("[data-adv-saved-remove]")) {
            const room = saved[Number(btn.dataset.advSavedRemove)];
            if (room) btn.addEventListener("click", () => this.removeSavedRoomByTopic(room.topic));
          }
        }
      } else {
        advList.innerHTML = "";
      }
    }

    this.syncMobileAdvNav();
  }

  _resetRoomRelayState() {
    for (const entry of this.roomDialing.values()) {
      if (entry.trickleTimer) clearTimeout(entry.trickleTimer);
      if (entry.fallbackTimer) clearTimeout(entry.fallbackTimer);
      if (entry.hardTimer) clearTimeout(entry.hardTimer);
      try {
        entry.pc.close();
      } catch {
        // ignore
      }
    }
    this.roomDialing.clear();
    this.earlyRoomIce.clear();
    for (const pending of this.relayPendingOpens.values()) {
      if (pending.retryTimer) clearTimeout(pending.retryTimer);
    }
    this.relayPendingOpens.clear();
    for (const pending of this.peerHopPending.values()) {
      if (pending.timer) clearTimeout(pending.timer);
    }
    this.peerHopPending.clear();
    this.peerDirectNeighbors.clear();
    this.peerHopMediated.clear();
    this.electedHostPeerId = null;
    this.signalingParkedForHost = false;
    this.peerHopCapable.clear();
    this.peerHostCapable.clear();
    this.peerConnectedAt.clear();
    this.roomMyTag = null;
    this.roomKnownPeers.clear();
    this.roomTagToPeerId.clear();
    this.earlyRelayDataFrames.clear();
    this.relayChunkAssemblies.clear();
    this.seenRelayChunkKeys.clear();
    this._clearRelayVoiceReorder();
    this.directUpgradeState.clear();
    this._resetAllMediaSyncState();
  }

  async _ensureRoomMyTag() {
    if (!this.activeRoom || !this.status) return null;
    const topic = this.activeRoom.topic;
    const peerId = this.status.peerId;
    if (this.roomMyTag && this.roomMyTag.topic === topic && this.roomMyTag.peerId === peerId) {
      return this.roomMyTag;
    }
    const shaFn = this.wasm ? (b) => this.wasm.sha256(b) : null;
    const tag = await computePeerTag(topic, peerId, shaFn);
    this.roomMyTag = { topic, peerId, bytes: tag.bytes, hex: tag.hex };
    return this.roomMyTag;
  }

  async _registerKnownRoomPeer(peerId, name, pk, relays = null) {
    if (!this.activeRoom || !peerId || peerId === this.status?.peerId) return null;
    let info = this.roomKnownPeers.get(peerId);
    if (!info) {
      const shaFn = this.wasm ? (b) => this.wasm.sha256(b) : null;
      const tag = await computePeerTag(this.activeRoom.topic, peerId, shaFn);
      info = {
        peerId,
        name: name || "Peer",
        pk: pk || "",
        relays: Array.isArray(relays) ? relays.slice() : [],
        tagBytes: tag.bytes,
        tagHex: tag.hex,
        lastSeenMs: Date.now(),
      };
      this.roomKnownPeers.set(peerId, info);
      this.roomTagToPeerId.set(tag.hex, peerId);
    } else {
      if (name) info.name = name;
      if (pk) info.pk = pk;
      if (Array.isArray(relays) && relays.length > 0) {
        info.relays = relays.slice();
      }
      info.lastSeenMs = Date.now();
    }
    return info;
  }

  notifyRelayPeersClosing() {
    if (!this.status) return;
    for (const [pid, peer] of this.directPeers.entries()) {
      if (peer.transport === "relay" && this.activeRoom && this.roomRendezvous) {
        this.sendRoomSignal({
          t: "relay-close",
          from: this.status.peerId,
          to: pid,
        });
      } else if (peer.transport === "peer-hop" && peer.hopViaPeerId) {
        this._sendHopCtrlToDirectPeer(peer.hopViaPeerId, {
          op: "close",
          from: this.status.peerId,
          to: pid,
        });
      }
    }
  }

  checkRelayPeersHealth(now) {
    for (const [pid, peer] of Array.from(this.directPeers.entries())) {
      if (peer.superseded) continue;
      if (peer.transport === "peer-hop") {
        const med = peer.hopViaPeerId ? this.directPeers.get(peer.hopViaPeerId) : null;
        if (!med || med.superseded || med.transport !== "direct" || med.dc?.readyState !== "open") {
          this.addTelemetry("room", `Peer-Hop mediator offline for ${peer.authorName} — re-evaluating Direct P2P`);
          try {
            peer.dc.close(true);
          } catch {
            // ignore
          }
          continue;
        }
      }
      if ((peer.transport === "relay" || peer.transport === "peer-hop") && now - (peer.lastActivityMs || 0) > RELAY_INACTIVITY_TIMEOUT_MS) {
        this.addTelemetry(
          "room",
          `${peer.transport === "peer-hop" ? "Peer-Hop" : "E2EE Relay"} peer ${peer.authorName} timed out — removing`
        );
        try {
          peer.dc.close(true);
        } catch {
          // ignore
        }
      }
    }
  }

  tryBackgroundDirectUpgrades(now, forceNow = false) {
    if (!this.status) return;
    const hasRoomSignaling = Boolean(
      this.activeRoom &&
        this.roomRendezvous &&
        (this.roomRendezvous.getStatus?.().connectedCount || 0) > 0
    );

    for (const [pid, peer] of this.directPeers.entries()) {
      if (peer.transport === "direct" || peer.superseded) continue;
      if (this.localDialing.has(pid)) continue;
      const existingDial = this.roomDialing.get(pid);
      if (existingDial) {
        if (forceNow && (!existingDial.isUpgradeProbe || now - existingDial.startedAt > 2500)) {
          this._cleanupRoomDialingEntry(pid, existingDial, null);
        } else {
          continue;
        }
      }
      // Only lower peerId initiates periodic direct-upgrade probes to avoid glare
      // (forceNow e.g. on mic permission unmasking or manual Try Direct can initiate from either side)
      if (!forceNow && this.status.peerId > pid) continue;

      const state = this.directUpgradeState.get(pid) || {
        connectedAt: 0,
        lastAttemptAt: 0,
        attempts: 0,
      };
      const intervalMs = computeDirectUpgradeDelayMs(state.attempts, peer.transport);
      if (!forceNow) {
        const lastMarker = Math.max(state.connectedAt || 0, state.lastAttemptAt || 0);
        if (now - lastMarker < intervalMs) continue;
      } else if (state.lastAttemptAt && now - state.lastAttemptAt < 2500) {
        continue;
      }

      const known = this.roomKnownPeers.get(pid);
      const pk = known?.pk || peer.peerPubKey;
      if (!pk) continue;

      const hasPeerHopSig =
        peer.transport === "peer-hop" &&
        Boolean(peer.hopViaPeerId) &&
        this.directPeers.get(peer.hopViaPeerId)?.transport === "direct" &&
        this.directPeers.get(peer.hopViaPeerId)?.dc?.readyState === "open";

      if (hasRoomSignaling || hasPeerHopSig) {
        state.lastAttemptAt = now;
        if (!forceNow) state.attempts += 1;
        this.directUpgradeState.set(pid, state);
        this.startRoomOffer(pid, peer.authorName || known?.name || "Peer", pk, /* isUpgradeProbe = */ true);
      }
    }
  }

  /* ================= Zero-Server Intra-Room E2EE Peer-Hopping ================= */

  _getOpenDirectPeerIds() {
    const ids = [];
    for (const [pid, entry] of this.directPeers.entries()) {
      if (entry && !entry.superseded && entry.transport === "direct" && entry.dc?.readyState === "open") {
        ids.push(pid);
      }
    }
    return ids;
  }

  _isPeerHopCapable(peerId) {
    return this.peerHopCapable.get(peerId) !== false;
  }

  _recordPeerHopCapsFromSignal(msg) {
    const pid = msg?.from;
    if (!pid) return;
    const supportsHop =
      msg.phop === true || Array.isArray(msg.directPeers) || typeof msg.canHost === "boolean";
    if (supportsHop) {
      const prev = this.peerHopCapable.get(pid);
      this.peerHopCapable.set(pid, true);
      if (typeof msg.canHost === "boolean") {
        this.peerHostCapable.set(pid, msg.canHost);
      } else if (prev === false && this.peerHostCapable.get(pid) === false) {
        this.peerHostCapable.delete(pid);
      }
      if (prev === false) {
        const entry = this.directPeers.get(pid);
        if (entry && !entry.superseded && entry.transport === "direct" && entry.dc?.readyState === "open") {
          this._sendHopCtrlToDirectPeer(pid, {
            op: "neighbors",
            peers: this._getOpenDirectPeerIds(),
            canHost: this._canSelfHostSignaling(),
          });
        }
        this._retryBlockedPeersWithPeerHop();
        this.reconcileHostSignalingRole();
      }
      return;
    }
    if (!this.peerHopCapable.has(pid)) {
      this.peerHopCapable.set(pid, false);
      if (!this.peerHostCapable.has(pid)) {
        this.peerHostCapable.set(pid, false);
      }
    }
  }

  _sendHopCtrlToDirectPeer(directPeerId, ctrlFields) {
    if (!this._isPeerHopCapable(directPeerId)) return false;
    const entry = this.directPeers.get(directPeerId);
    if (!entry || entry.superseded || entry.transport !== "direct" || entry.dc?.readyState !== "open") {
      return false;
    }
    try {
      entry.dc.send(encodeHopCtrl(ctrlFields));
      return true;
    } catch {
      return false;
    }
  }

  _broadcastDirectNeighborsToDirectPeers() {
    if (!this.status) return;
    const peers = this._getOpenDirectPeerIds();
    const payload = encodeHopCtrl({
      op: "neighbors",
      peers,
      canHost: this._canSelfHostSignaling(),
    });
    for (const pid of peers) {
      if (!this._isPeerHopCapable(pid)) continue;
      const entry = this.directPeers.get(pid);
      if (entry && entry.dc?.readyState === "open") {
        try {
          entry.dc.send(payload);
        } catch {
          // ignore transient send errors
        }
      }
    }
  }

  _getPeerHopBotIds() {
    const bots = new Set();
    for (const p of this.status?.peers || []) {
      if (p?.isBot && p.peerId) bots.add(p.peerId);
    }
    return bots;
  }

  _pickPeerHopMediators(targetPeerId, excludeMediators = null) {
    if (!this.status) return [];
    const excluded = excludeMediators ? new Set(excludeMediators) : new Set();
    for (const [pid, capable] of this.peerHopCapable.entries()) {
      if (capable === false) excluded.add(pid);
    }
    return selectPeerHopMediators({
      selfPeerId: this.status.peerId,
      targetPeerId,
      directPeers: this.directPeers,
      peerNeighbors: this.peerDirectNeighbors,
      indirectPeers: this.status.indirectPeers || [],
      botPeerIds: this._getPeerHopBotIds(),
      excludeMediators: excluded,
    });
  }

  _clearPeerHopPending(targetPeerId) {
    const p = this.peerHopPending.get(targetPeerId);
    if (p) {
      if (p.timer) clearTimeout(p.timer);
      this.peerHopPending.delete(targetPeerId);
    }
  }

  tryPeerHopFallback(targetPeerId, targetName, targetPubKey, reasonLabel = "direct ICE blocked", excludeMediators = null) {
    if (!this.status || !targetPeerId || targetPeerId === this.status.peerId) return false;
    const existing = this.directPeers.get(targetPeerId);
    if (existing && existing.dc?.readyState === "open" && !canReplaceTransport(existing.transport, "peer-hop")) {
      return false;
    }
    if (existing && existing.transport === "peer-hop" && existing.dc?.readyState === "open") {
      return true;
    }

    const tried = excludeMediators ? new Set(excludeMediators) : new Set();
    const prevPending = this.peerHopPending.get(targetPeerId);
    if (prevPending) {
      if (prevPending.timer) clearTimeout(prevPending.timer);
      for (const m of prevPending.triedMediators) tried.add(m);
    }

    const mediators = this._pickPeerHopMediators(targetPeerId, tried);
    if (mediators.length === 0) {
      this.peerHopPending.delete(targetPeerId);
      return false;
    }

    const mediatorPeerId = mediators[0];
    tried.add(mediatorPeerId);
    const mediatorEntry = this.directPeers.get(mediatorPeerId);
    const medName = mediatorEntry?.authorName || mediatorPeerId;

    const sent = this._sendHopCtrlToDirectPeer(mediatorPeerId, {
      op: "open",
      from: this.status.peerId,
      to: targetPeerId,
      name: this.status.authorName,
      pk: this.status.e2ee.publicKey,
      vcodec: this.getLocalVoiceCodec(),
      v2pcm: true,
    });
    if (!sent) {
      return this.tryPeerHopFallback(targetPeerId, targetName, targetPubKey, reasonLabel, tried);
    }

    this.addTelemetry(
      "room",
      `Direct P2P to ${targetName || targetPeerId} blocked (${reasonLabel}) — trying zero-server Peer-Hop via ${medName} (will keep trying Direct P2P)`
    );

    const pending = {
      mediatorPeerId,
      triedMediators: tried,
      targetName: targetName || "Peer",
      targetPubKey: targetPubKey || "",
      reasonLabel,
      timer: setTimeout(() => {
        if (this.peerHopPending.get(targetPeerId) !== pending) return;
        this.peerHopPending.delete(targetPeerId);
        const cur = this.directPeers.get(targetPeerId);
        if (cur && cur.dc?.readyState === "open") return;
        const retried = this.tryPeerHopFallback(
          targetPeerId,
          pending.targetName,
          pending.targetPubKey,
          `${pending.reasonLabel} · hop timeout`,
          pending.triedMediators
        );
        if (!retried) {
          this._finishFallbackAfterPeerHopExhausted(
            targetPeerId,
            pending.targetName,
            pending.targetPubKey,
            pending.reasonLabel
          );
        }
      }, 2600),
    };
    this.peerHopPending.set(targetPeerId, pending);
    return true;
  }

  _retryBlockedPeersWithPeerHop() {
    if (!this.status) return;
    // 1. Any peer currently stuck in RELAY NEEDED -> try Peer-Hop immediately if a mediator just appeared!
    for (const item of Array.from(this.relayNeededPeers.values())) {
      const cur = this.directPeers.get(item.peerId);
      if (cur && cur.dc?.readyState === "open") continue;
      if (this.peerHopPending.has(item.peerId)) continue;
      const known = this.roomKnownPeers.get(item.peerId);
      const pk = item.pk || known?.pk || "";
      if (!pk) continue;
      this.tryPeerHopFallback(item.peerId, item.name || known?.name || "Peer", pk, "mediator joined");
    }
    // 2. Any peer currently on BYOR relay -> upgrade to zero-server Peer-Hop (lower peerId initiates to avoid glare)
    for (const [pid, peer] of this.directPeers.entries()) {
      if (peer.transport !== "relay" || peer.superseded) continue;
      if (this.status.peerId > pid || this.peerHopPending.has(pid)) continue;
      const pk = peer.peerPubKey || this.roomKnownPeers.get(pid)?.pk || "";
      if (!pk) continue;
      this.tryPeerHopFallback(pid, peer.authorName, pk, "upgrade relay to peer-hop");
    }
  }

  _handleMediatorDisconnected(deadPeerId) {
    if (!deadPeerId) return;
    // Remove `deadPeerId` as a mediator candidate for us, but preserve OTHER peers'
    // advertised neighbor sets (they may still have a live direct link to `deadPeerId`!).
    this.peerDirectNeighbors.delete(deadPeerId);

    // Notify any mediated pairs that were routing through us when one endpoint dropped
    for (const [pairKey, pair] of Array.from(this.peerHopMediated.entries())) {
      if (pair.a === deadPeerId || pair.b === deadPeerId) {
        const other = pair.a === deadPeerId ? pair.b : pair.a;
        this.peerHopMediated.delete(pairKey);
        this._sendHopCtrlToDirectPeer(other, {
          op: "close",
          from: deadPeerId,
          to: other,
        });
      }
    }

    // Tear down any local Peer-Hop peers using `deadPeerId` and re-dial Direct P2P first!
    for (const [pid, peer] of Array.from(this.directPeers.entries())) {
      if (peer.transport === "peer-hop" && peer.hopViaPeerId === deadPeerId && !peer.superseded) {
        const savedName = peer.authorName;
        const savedPk = peer.peerPubKey || this.roomKnownPeers.get(pid)?.pk || "";
        this.addTelemetry("room", `Peer-Hop mediator dropped for ${savedName} — retrying Direct P2P first`);
        try {
          peer.dc.close(true);
        } catch {
          // ignore
        }
        if (savedPk) {
          setTimeout(() => {
            const cur = this.directPeers.get(pid);
            if (cur && cur.dc?.readyState === "open") return;
            const hasSignaling = Boolean(
              this.activeRoom &&
                this.roomRendezvous &&
                (this.roomRendezvous.getStatus?.().connectedCount || 0) > 0
            );
            if (hasSignaling) {
              if (!this.roomDialing.has(pid)) {
                this.startRoomOffer(pid, savedName, savedPk, false);
              }
            } else {
              this.tryPeerHopFallback(pid, savedName, savedPk, "mediator dropped", new Set([deadPeerId]));
            }
          }, 250);
        }
      }
    }
  }

  _handleIncomingHopFrame(fromDirectEntry, hop, kind = "data") {
    if (!this.status || !fromDirectEntry || fromDirectEntry.transport !== "direct") return;
    const selfId = this.status.peerId;
    const fromDirectId = fromDirectEntry.peerId;

    const prevHopCapable = this.peerHopCapable.get(fromDirectId);
    this.peerHopCapable.set(fromDirectId, true);
    if (prevHopCapable === false) {
      if (
        this.peerHostCapable.get(fromDirectId) === false &&
        !(hop.kind === "hop_ctrl" && hop.op === "neighbors" && typeof hop.canHost === "boolean")
      ) {
        this.peerHostCapable.delete(fromDirectId);
      }
      this._sendHopCtrlToDirectPeer(fromDirectId, {
        op: "neighbors",
        peers: this._getOpenDirectPeerIds(),
        canHost: this._canSelfHostSignaling(),
      });
    }

    if (hop.kind === "hop_ctrl") {
      const op = String(hop.op || "");
      if (op === "neighbors") {
        const list = Array.isArray(hop.peers) ? hop.peers.filter((p) => typeof p === "string" && p) : [];
        this.peerDirectNeighbors.set(fromDirectId, new Set(list));
        if (typeof hop.canHost === "boolean") {
          this.peerHostCapable.set(fromDirectId, hop.canHost);
        }
        this._retryBlockedPeersWithPeerHop();
        this.reconcileHostSignalingRole();
        return;
      }

      const srcId = String(hop.from || "");
      const dstId = String(hop.to || "");
      if (!srcId || !dstId) return;

      if (op === "open") {
        if (dstId === selfId) {
          // Destination endpoint received Peer-Hop open request via `fromDirectId`
          if (!hop.pk || srcId === selfId) return;
          const neighbors = this.peerDirectNeighbors.get(fromDirectId) || new Set();
          neighbors.add(srcId);
          this.peerDirectNeighbors.set(fromDirectId, neighbors);
          this.recordPeerVoiceCodec(srcId, hop.vcodec === "opus48" ? "opus48" : "adpcm16");

          const existing = this.directPeers.get(srcId);
          if (existing && existing.transport === "direct" && existing.dc?.readyState === "open") {
            // NEVER downgrade an open Direct P2P connection!
            this._sendHopCtrlToDirectPeer(fromDirectId, {
              op: "reject",
              from: selfId,
              to: srcId,
              reason: "already-direct",
            });
            return;
          }

          this.openPeerHopVirtualPeer(srcId, hop.name || "Peer", hop.pk, fromDirectId);
          this._sendHopCtrlToDirectPeer(fromDirectId, {
            op: "ack",
            from: selfId,
            to: srcId,
            name: this.status.authorName,
            pk: this.status.e2ee.publicKey,
            vcodec: this.getLocalVoiceCodec(),
            v2pcm: true,
          });
          return;
        }

        // Mediator role: verify anti-spoof (`srcId === fromDirectId`) and forward ONLY over direct link
        if (srcId !== fromDirectId || dstId === fromDirectId) return;
        const dstEntry = this.directPeers.get(dstId);
        if (!dstEntry || dstEntry.superseded || dstEntry.transport !== "direct" || dstEntry.dc?.readyState !== "open") {
          this._sendHopCtrlToDirectPeer(fromDirectId, {
            op: "reject",
            from: dstId,
            to: srcId,
            reason: "no-direct-link",
          });
          return;
        }
        if (!this._isPeerHopCapable(dstId)) {
          this._sendHopCtrlToDirectPeer(fromDirectId, {
            op: "reject",
            from: dstId,
            to: srcId,
            reason: "unsupported",
          });
          return;
        }
        const pairKey = srcId < dstId ? `${srcId}|${dstId}` : `${dstId}|${srcId}`;
        this.peerHopMediated.set(pairKey, { a: srcId, b: dstId, startedAt: Date.now() });
        this._sendHopCtrlToDirectPeer(dstId, {
          op: "open",
          from: srcId,
          to: dstId,
          via: selfId,
          name: hop.name || fromDirectEntry.authorName || "Peer",
          pk: hop.pk || fromDirectEntry.peerPubKey || "",
          vcodec: hop.vcodec || "opus48",
          v2pcm: hop.v2pcm !== false,
        });
        return;
      }

      if (op === "ack") {
        if (dstId === selfId) {
          this._clearPeerHopPending(srcId);
          if (!hop.pk || srcId === selfId) return;
          this.recordPeerVoiceCodec(srcId, hop.vcodec === "opus48" ? "opus48" : "adpcm16");
          const existing = this.directPeers.get(srcId);
          if (existing && existing.transport === "direct" && existing.dc?.readyState === "open") {
            return;
          }
          this.openPeerHopVirtualPeer(srcId, hop.name || "Peer", hop.pk, fromDirectId);
          return;
        }
        if (srcId !== fromDirectId) return;
        this._sendHopCtrlToDirectPeer(dstId, {
          op: "ack",
          from: srcId,
          to: dstId,
          via: selfId,
          name: hop.name || fromDirectEntry.authorName || "Peer",
          pk: hop.pk || fromDirectEntry.peerPubKey || "",
          vcodec: hop.vcodec || "opus48",
          v2pcm: hop.v2pcm !== false,
        });
        return;
      }

      if (op === "reject") {
        if (dstId === selfId) {
          const pending = this.peerHopPending.get(srcId);
          if (!pending) return;
          this._clearPeerHopPending(srcId);
          if (hop.reason === "already-direct") return;
          const retried = this.tryPeerHopFallback(
            srcId,
            pending.targetName,
            pending.targetPubKey,
            pending.reasonLabel,
            pending.triedMediators
          );
          if (!retried) {
            this._finishFallbackAfterPeerHopExhausted(
              srcId,
              pending.targetName,
              pending.targetPubKey,
              pending.reasonLabel
            );
          }
          return;
        }
        if (srcId !== fromDirectId) return;
        this._sendHopCtrlToDirectPeer(dstId, {
          op: "reject",
          from: srcId,
          to: dstId,
          via: selfId,
          reason: hop.reason || "rejected",
        });
        return;
      }

      if (op === "close") {
        if (dstId === selfId) {
          const existing = this.directPeers.get(srcId);
          if (existing && existing.transport === "peer-hop" && existing.hopViaPeerId === fromDirectId) {
            try {
              existing.dc.close(true);
            } catch {
              // ignore
            }
          }
          return;
        }
        if (srcId !== fromDirectId) return;
        const pairKey = srcId < dstId ? `${srcId}|${dstId}` : `${dstId}|${srcId}`;
        this.peerHopMediated.delete(pairKey);
        this._sendHopCtrlToDirectPeer(dstId, { op: "close", from: srcId, to: dstId, via: selfId });
        return;
      }

      if (op === "sig" && typeof hop.sealed === "string" && hop.sealed) {
        if (dstId === selfId) {
          this.handleSealedRoomSignal(hop.sealed, /* allowViaPeerHop = */ true);
          return;
        }
        if (srcId !== fromDirectId || dstId === fromDirectId) return;
        this._sendHopCtrlToDirectPeer(dstId, {
          op: "sig",
          from: srcId,
          to: dstId,
          via: selfId,
          sealed: hop.sealed,
        });
        return;
      }
      return;
    }

    if (hop.kind === "hop_data") {
      const srcId = String(hop.from || "");
      const dstId = String(hop.to || "");
      if (!srcId || !dstId || typeof hop.d !== "string") return;

      if (dstId === selfId) {
        // Endpoint: deliver opaque E2EE string into virtual Peer-Hop DataChannel
        const vPeer = this.directPeers.get(srcId);
        if (!vPeer || vPeer.superseded || vPeer.transport !== "peer-hop") return;
        vPeer.lastActivityMs = Date.now();
        if (hop.ch === "bulk" && vPeer.bulkDc && typeof vPeer.bulkDc.onmessage === "function") {
          vPeer.bulkDc.onmessage({ data: hop.d });
        } else if (vPeer.dc && typeof vPeer.dc.onmessage === "function") {
          vPeer.dc.onmessage({ data: hop.d });
        }
        return;
      }

      // Mediator: anti-spoof + forward opaque E2EE envelope over direct link to `dstId`
      if (srcId !== fromDirectId || dstId === fromDirectId) return;
      if (!this._isPeerHopCapable(dstId)) return;
      const dstEntry = this.directPeers.get(dstId);
      if (!dstEntry || dstEntry.superseded || dstEntry.transport !== "direct" || dstEntry.dc?.readyState !== "open") {
        return;
      }
      const fwdStr = encodeHopData({ ch: hop.ch === "bulk" ? "bulk" : "data", from: srcId, to: dstId, d: hop.d });
      const targetDc =
        hop.ch === "bulk" && dstEntry.bulkDc && dstEntry.bulkDc.readyState === "open"
          ? dstEntry.bulkDc
          : dstEntry.dc;
      if ((targetDc.bufferedAmount || 0) < 262144) {
        try {
          targetDc.send(fwdStr);
          this.recordTopologyPacket(dstId, "tx", hop.ch === "bulk" ? "bulk" : "data", fwdStr.length);
        } catch {
          // ignore transient congestion
        }
      }
    }
  }

  openPeerHopVirtualPeer(peerId, peerName, peerPubKey, mediatorPeerId) {
    if (!this.status || !peerId || !peerPubKey || !mediatorPeerId) return;
    const med = this.directPeers.get(mediatorPeerId);
    if (!med || med.superseded || med.transport !== "direct" || med.dc?.readyState !== "open") return;

    const existing = this.directPeers.get(peerId);
    if (existing && existing.dc?.readyState === "open") {
      if (!canReplaceTransport(existing.transport, "peer-hop")) {
        return; // NEVER downgrade Direct P2P!
      }
      if (existing.transport === "peer-hop" && existing.hopViaPeerId === mediatorPeerId) {
        return; // already connected via this exact mediator
      }
    }

    const app = this;
    const selfId = this.status.peerId;
    const medName = med.authorName || mediatorPeerId;

    const virtualPc = {
      connectionState: "connected",
      iceConnectionState: "connected",
      onconnectionstatechange: null,
      oniceconnectionstatechange: null,
      close() {
        this.connectionState = "closed";
        this.iceConnectionState = "closed";
      },
    };

    const sendViaMediator = (chKind, frameStr) => {
      const liveMed = app.directPeers.get(mediatorPeerId);
      if (!liveMed || liveMed.superseded || liveMed.transport !== "direct" || liveMed.dc?.readyState !== "open") {
        return false;
      }
      const outDc =
        chKind === "bulk" && liveMed.bulkDc && liveMed.bulkDc.readyState === "open"
          ? liveMed.bulkDc
          : liveMed.dc;
      const sendEnvelope = (innerStr) => {
        const env = encodeHopData({ ch: chKind, from: selfId, to: peerId, d: innerStr });
        outDc.send(env);
        app.recordTopologyPacket(mediatorPeerId, "tx", chKind, env.length);
      };
      if (frameStr.length <= PEER_HOP_DATA_CHUNK_SIZE) {
        sendEnvelope(frameStr);
        return true;
      }
      // Chunk large E2EE frames below 16 KB SCTP cap before wrapping in hop_data
      const chunkId = (app.dcChunkSeq = (app.dcChunkSeq + 1) >>> 0) || 1;
      const total = Math.ceil(frameStr.length / PEER_HOP_DATA_CHUNK_SIZE);
      for (let i = 0; i < total; i++) {
        const piece = frameStr.slice(i * PEER_HOP_DATA_CHUNK_SIZE, (i + 1) * PEER_HOP_DATA_CHUNK_SIZE);
        const chunkJson = JSON.stringify({ kind: "dc_chunk", id: chunkId, i, n: total, d: piece });
        sendEnvelope(chunkJson);
      }
      return true;
    };

    const virtualDc = {
      label: "p2p-mesh",
      transport: "peer-hop",
      hopViaPeerId: mediatorPeerId,
      readyState: "open",
      bufferedAmount: 0,
      onmessage: null,
      onopen: null,
      onclose: null,
      onerror: null,
      send(frameStr) {
        if (this.readyState !== "open" || typeof frameStr !== "string") return;
        if (!sendViaMediator("data", frameStr)) {
          this.close(true);
        }
      },
      close(silentRemote = false) {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        const entry = app.directPeers.get(peerId);
        const superseded = Boolean(entry && entry.dc === this && entry.superseded);
        if (!silentRemote && !superseded) {
          app._sendHopCtrlToDirectPeer(mediatorPeerId, {
            op: "close",
            from: selfId,
            to: peerId,
          });
        }
        if (typeof this.onclose === "function") {
          const cb = this.onclose;
          this.onclose = null;
          cb();
        }
      },
    };

    const virtualBulkDc = {
      label: "p2p-bulk",
      transport: "peer-hop",
      hopViaPeerId: mediatorPeerId,
      readyState: "open",
      bufferedAmount: 0,
      onmessage: null,
      onopen: null,
      onclose: null,
      onerror: null,
      send(frameStr) {
        if (this.readyState !== "open" || typeof frameStr !== "string") return;
        sendViaMediator("bulk", frameStr);
      },
      close() {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        if (typeof this.onclose === "function") {
          const cb = this.onclose;
          this.onclose = null;
          cb();
        }
      },
    };

    const virtualVoiceDc = {
      label: "p2p-voice",
      transport: "peer-hop",
      hopViaPeerId: mediatorPeerId,
      priority: "high",
      binaryType: "arraybuffer",
      readyState: "open",
      bufferedAmount: 0,
      onmessage: null,
      onopen: null,
      onclose: null,
      onerror: null,
      send(packetBytes) {
        if (this.readyState !== "open" || !packetBytes) return;
        const medVdc = app.voiceChannels.get(mediatorPeerId);
        if (!medVdc || medVdc.readyState !== "open" || (medVdc.bufferedAmount || 0) >= 24576) {
          return;
        }
        const env = encodePeerHopVoicePacket({
          srcPeerId: selfId,
          dstPeerId: peerId,
          payload: packetBytes,
          ttl: 1,
        });
        if (env) {
          try {
            medVdc.send(env);
            app.recordTopologyPacket(mediatorPeerId, "tx", "voice", env.byteLength);
          } catch {
            // drop voice frame cleanly under congestion
          }
        }
      },
      close() {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        if (typeof this.onclose === "function") {
          const cb = this.onclose;
          this.onclose = null;
          cb();
        }
      },
    };

    this.attachVoiceDataChannel(peerId, virtualVoiceDc);
    this.attachBulkDataChannel(peerId, virtualBulkDc);
    this.attachDataChannel(
      virtualPc,
      virtualDc,
      peerId,
      peerName || this.roomKnownPeers.get(peerId)?.name || "Peer",
      peerPubKey,
      false,
      mediatorPeerId,
      false
    );

    this.directUpgradeState.set(peerId, { connectedAt: Date.now(), lastAttemptAt: 0, attempts: 0 });
    this.addTelemetry(
      "room",
      `Connected to ${peerName || peerId} via zero-server E2EE Peer-Hop (${medName}) — will auto-upgrade to Direct P2P`
    );
  }

  /* ================= Optional Elected Host Signaling ================= */

  _canSelfHostSignaling() {
    const effectiveInput = this._getEffectiveRelayInput(this.activeRoom?.relay);
    const allowPublicSignaling = !Boolean(this.networkSettings?.blockThirdPartySignaling);
    return resolveRelayUrls(effectiveInput, { allowPublicSignaling }).length > 0;
  }

  getElectedHostInfo() {
    if (!this.status) {
      return {
        hostPeerId: null,
        hostName: "",
        isSelfHost: false,
        hostIsBot: false,
        hostCanHost: false,
        candidates: [],
      };
    }
    const res = electRoomSignalingHost({
      selfPeerId: this.status.peerId,
      selfIsBot: false,
      selfCanHost: this._canSelfHostSignaling(),
      directPeers: this.directPeers,
      statusPeers: this.status.peers || [],
      peerHostCapable: this.peerHostCapable,
    });
    let hostName = this.status.authorName || "You";
    if (res.hostPeerId && !res.isSelfHost) {
      const live = this.directPeers.get(res.hostPeerId);
      const sp = (this.status.peers || []).find((p) => p.peerId === res.hostPeerId);
      hostName = live?.authorName || sp?.authorName || res.hostPeerId;
    }
    return { ...res, hostName };
  }

  _parkSignalingForHost(hostInfo) {
    if (!this.activeRoom || this.signalingParkedForHost) return;
    if (this.roomRendezvous) {
      try {
        this.roomRendezvous.stop();
      } catch {
        // ignore
      }
      this.roomRendezvous = null;
    }
    this.signalingParkedForHost = true;
    this.roomRelayStatus = { state: "parked", connectedCount: 0, totalCount: 0, connectedUrls: [] };
    this.addTelemetry(
      "room",
      `Elected ${hostInfo.hostName} as Room Host — disconnected from signaling broker (0 server sockets; auto-promotes on disconnect)`
    );
    this.renderRoomCard();
    this.renderPeers();
    this.renderTopologyInspector();
    this.syncNetworkSettingsUi();
  }

  _resumeSignalingFromHostPark(reason = "promoted to Room Host") {
    if (!this.signalingParkedForHost) return;
    this.signalingParkedForHost = false;
    if (!this.activeRoom) return;
    this.addTelemetry("room", `Resuming signaling broker (${reason})`);
    this.startRoomRendezvous(this.activeRoom.topic, this.activeRoom.relay, {
      preserveMeshState: true,
    });
    this.renderRoomCard();
    this.renderPeers();
    this.renderTopologyInspector();
    this.syncNetworkSettingsUi();
  }

  reconcileHostSignalingRole(now = Date.now()) {
    if (!this.status) return;
    const enabled = Boolean(this.networkSettings?.electedHostSignaling);
    if (!enabled || !this.activeRoom) {
      const hadHost = Boolean(this.electedHostPeerId);
      this.electedHostPeerId = null;
      if (this.signalingParkedForHost) {
        this._resumeSignalingFromHostPark(enabled ? "room closed" : "elected host signaling disabled");
      } else if (hadHost) {
        this.renderRoomCard();
        this.renderPeers();
        this.syncNetworkSettingsUi();
      }
      return;
    }

    const prevHostId = this.electedHostPeerId;
    const hostInfo = this.getElectedHostInfo();
    this.electedHostPeerId = hostInfo.hostPeerId;
    const hostChanged = prevHostId !== hostInfo.hostPeerId;

    const decision = shouldDisconnectSignalingBroker({
      enabled,
      hasActiveRoom: Boolean(this.activeRoom),
      selfPeerId: this.status.peerId,
      hostPeerId: hostInfo.hostPeerId,
      hostCanHost: hostInfo.hostCanHost,
      directPeers: this.directPeers,
      roomDialing: this.roomDialing,
      pendingAutoMeshCount: (this.status.pendingAutoMesh || []).length,
      relayNeededCount: this.relayNeededPeers?.size || 0,
      peerHopPendingCount: this.peerHopPending?.size || 0,
      hostConnectedAtMs: hostInfo.hostPeerId ? this.peerConnectedAt.get(hostInfo.hostPeerId) || 0 : 0,
      nowMs: now,
      settleMs: HOST_SIGNALING_SETTLE_MS,
    });

    if (decision.shouldPark) {
      if (!this.signalingParkedForHost) {
        this._parkSignalingForHost(hostInfo);
        return;
      }
    } else if (this.signalingParkedForHost) {
      const wasPromoted = hostInfo.isSelfHost;
      this._resumeSignalingFromHostPark(
        wasPromoted ? "promoted to Room Host" : `mesh needs signaling (${decision.reason})`
      );
      if (wasPromoted) {
        this.showToast("Promoted to Room Host — greeting new joiners");
      }
      return;
    }

    if (hostChanged) {
      this.renderRoomCard();
      this.renderPeers();
      this.renderTopologyInspector();
      this.syncNetworkSettingsUi();
    }
  }

  startRoomRendezvous(roomTopic, customRelay, { preserveMeshState = false } = {}) {
    const effectiveInput = this._getEffectiveRelayInput(customRelay);
    const allowPublicSignaling = !Boolean(this.networkSettings?.blockThirdPartySignaling);
    const urls = resolveRelayUrls(effectiveInput, { allowPublicSignaling });
    this.roomUsesCustomRelay = hasUserOwnedRelay(urls);
    this.signalingParkedForHost = false;

    if (
      this.roomRendezvous &&
      this.roomRendezvous.roomTopic === roomTopic &&
      JSON.stringify(this.roomRendezvous.urls) === JSON.stringify(urls)
    ) {
      this._ensureRoomMyTag();
      if (urls.length > 0) this.announceRoomHello(true);
      this.renderRelayNeededBanner();
      return;
    }
    if (this.roomRendezvous) {
      this.notifyRelayPeersClosing();
      this.roomRendezvous.stop();
      this.roomRendezvous = null;
    }
    if (!preserveMeshState) {
      this._resetRoomRelayState();
    }

    if (urls.length === 0) {
      this.roomRelayStatus = { state: "stopped", connectedCount: 0, totalCount: 0, connectedUrls: [] };
      this.addTelemetry(
        "room",
        "3rd-party signaling blocked and no custom relay configured — add your own relay in Settings → Network"
      );
      this.renderRoomCard();
      this.renderRelayNeededBanner();
      return;
    }

    this.roomRendezvous = new MultiRelayRendezvous({
      roomTopic,
      urls,
      onMessage: (sealedPayload) => {
        this.handleSealedRoomSignal(sealedPayload);
      },
      onBinaryMessage: (bytes, brokerUrl) => {
        this.handleIncomingRelayBinary(bytes, brokerUrl);
      },
      onBrokerReady: (client, status) => {
        this.roomRelayStatus = status;
        this.renderRoomCard();
        this.renderRelayNeededBanner();
        try {
          const host = new URL(client.url).host;
          this.addTelemetry(
            "room",
            `${this.roomUsesCustomRelay ? "Your relay" : "Signaling"} ready (${status.connectedCount}/${status.totalCount}): ${host}`
          );
        } catch {
          // ignore invalid URL formatting
        }
        this._ensureRoomMyTag();
        this.announceRoomHello(true);
      },
      onStatusChange: (status) => {
        this.roomRelayStatus = status;
        this.renderRoomCard();
      },
    });
    this._ensureRoomMyTag();
    this.roomRendezvous.start();
    this.renderRelayNeededBanner();
  }

  sendRoomSignal(msgObj) {
    if (!this.wasm || !this.status) return;
    const hasBroker = Boolean(
      this.activeRoom &&
        this.roomRendezvous &&
        (this.roomRendezvous.getStatus?.().connectedCount || 0) > 0
    );
    const hopPeer = msgObj?.to ? this.directPeers.get(msgObj.to) : null;
    const hopMed =
      hopPeer && hopPeer.transport === "peer-hop" && !hopPeer.superseded && hopPeer.hopViaPeerId
        ? hopPeer.hopViaPeerId
        : null;
    if (!hasBroker && !hopMed) return;
    try {
      const enriched = msgObj.sid ? msgObj : { ...msgObj, sid: randomId("rs") };
      const sealedRes = this.wasm.call({
        cmd: "seal_room_signal",
        payload: JSON.stringify(enriched),
        entropy: randomBase64Url(16),
      });
      if (hasBroker) {
        this.roomRendezvous.publish(sealedRes.sealed);
      } else if (hopMed) {
        this._sendHopCtrlToDirectPeer(hopMed, {
          op: "sig",
          from: this.status.peerId,
          to: msgObj.to,
          sealed: sealedRes.sealed,
        });
      }
    } catch {
      // ignore serialization/seal errors during teardown
    }
  }

  announceRoomHello(requestReply) {
    if (!this.activeRoom || !this.roomRendezvous || !this.status) return;
    const status = this.roomRendezvous.getStatus();
    this.sendRoomSignal({
      t: "hello",
      from: this.status.peerId,
      name: this.status.authorName,
      pk: this.status.e2ee.publicKey,
      peers: Array.from(this.directPeers.keys()),
      directPeers: this._getOpenDirectPeerIds(),
      canHost: this._canSelfHostSignaling(),
      relays: status.connectedUrls || [],
      vcodec: this.getLocalVoiceCodec(),
      v2pcm: true,
      phop: true,
      reply: Boolean(requestReply),
      ts: Date.now(),
    });
  }

  async handleSealedRoomSignal(sealedPayload, allowViaPeerHop = false) {
    if ((!this.activeRoom && !allowViaPeerHop) || !this.wasm || !this.status) return;
    let msg;
    try {
      const opened = this.wasm.call({
        cmd: "open_room_signal",
        sealed: sealedPayload,
      });
      msg = JSON.parse(opened.payload);
    } catch {
      // Ignore undecryptable or tampered packets from unrelated peers
      return;
    }

    if (!msg || typeof msg !== "object" || !msg.t || msg.from === this.status.peerId) {
      return;
    }
    if (msg.to && msg.to !== this.status.peerId) {
      return;
    }
    if (msg.sid) {
      if (this.seenRoomSignalIds.has(msg.sid)) {
        return;
      }
      this.seenRoomSignalIds.set(msg.sid, Date.now());
    }

    switch (msg.t) {
      case "hello": {
        if (!msg.from || !msg.pk) return;
        this.recordPeerVoiceCodec(msg.from, msg.vcodec === "opus48" ? "opus48" : "adpcm16");
        this._recordPeerHopCapsFromSignal(msg);
        await this._ensureRoomMyTag();
        await this._registerKnownRoomPeer(msg.from, msg.name, msg.pk, msg.relays);
        if (typeof msg.canHost === "boolean") {
          this.peerHostCapable.set(msg.from, msg.canHost);
        }
        if (Array.isArray(msg.directPeers)) {
          this.peerDirectNeighbors.set(
            msg.from,
            new Set(msg.directPeers.filter((p) => typeof p === "string" && p))
          );
          this._retryBlockedPeersWithPeerHop();
        }

        const existing = this.directPeers.get(msg.from);
        const remoteConnectedToUs =
          Array.isArray(msg.peers) && msg.peers.includes(this.status.peerId);
        const freshlyOpenedSameSession = Boolean(
          existing &&
            existing.transport === "direct" &&
            existing.peerPubKey === msg.pk &&
            Date.now() - (this.peerConnectedAt.get(msg.from) || 0) < 8000
        );
        const isHealthy =
          existing &&
          existing.dc &&
          existing.dc.readyState === "open" &&
          (remoteConnectedToUs || freshlyOpenedSameSession);

        const now = Date.now();
        const lastReply = this.lastHelloReplyPerPeer.get(msg.from) || 0;
        if ((msg.reply || (!isHealthy && this.status.peerId > msg.from)) && now - lastReply >= 1400) {
          this.lastHelloReplyPerPeer.set(msg.from, now);
          this.announceRoomHello(false);
        }

        if (
          !isHealthy &&
          !this.roomDialing.has(msg.from) &&
          !this.localDialing.has(msg.from) &&
          !this.relayPeers.has(msg.from)
        ) {
          if (this.status.peerId < msg.from) {
            this.startRoomOffer(msg.from, msg.name || "Peer", msg.pk, false);
          }
        }
        break;
      }

      case "offer": {
        await this._ensureRoomMyTag();
        if (msg.from && msg.pk) {
          this.recordPeerVoiceCodec(msg.from, msg.vcodec === "opus48" ? "opus48" : "adpcm16");
          this._recordPeerHopCapsFromSignal(msg);
          await this._registerKnownRoomPeer(msg.from, msg.name, msg.pk, msg.relays);
        }
        await this.acceptRoomOffer(msg);
        break;
      }

      case "answer": {
        if (msg.from) {
          this.recordPeerVoiceCodec(msg.from, msg.vcodec === "opus48" ? "opus48" : "adpcm16");
          this._recordPeerHopCapsFromSignal(msg);
        }
        await this.applyRoomAnswer(msg);
        break;
      }

      case "ice": {
        await this.applyRoomIce(msg.from, msg.cand);
        break;
      }

      case "ice-batch": {
        if (Array.isArray(msg.cands)) {
          for (const cand of msg.cands) {
            await this.applyRoomIce(msg.from, cand);
          }
        }
        break;
      }

      case "relay-open": {
        if (!msg.from || !msg.pk) return;
        this.recordPeerVoiceCodec(msg.from, msg.vcodec === "opus48" ? "opus48" : "adpcm16");
        this._recordPeerHopCapsFromSignal(msg);
        await this._ensureRoomMyTag();
        await this._registerKnownRoomPeer(msg.from, msg.name, msg.pk, msg.relays);
        const existing = this.directPeers.get(msg.from);
        if (existing && existing.dc?.readyState === "open" && !canReplaceTransport(existing.transport, "relay")) {
          return;
        }
        if (!this.canUseRelayFallback()) {
          // Prefer zero-server Peer-Hop if a mutual direct peer exists before flagging RELAY NEEDED
          if (this.tryPeerHopFallback(msg.from, msg.name || "Peer", msg.pk, "peer requested relay")) {
            return;
          }
          this.markPeerRelayNeeded(msg.from, msg.name || "Peer", msg.pk, "peer requested relay");
          this.sendRoomSignal({
            t: "relay-unavailable",
            from: this.status.peerId,
            to: msg.from,
            name: this.status.authorName,
            reason: "no-custom-relay",
          });
          this.addTelemetry(
            "room",
            `Blocked 3rd-party relay request from ${msg.name || msg.from} — configure your own relay in Settings → Network`
          );
          return;
        }
        const status = this.roomRendezvous?.getStatus();
        this.sendRoomSignal({
          t: "relay-ack",
          from: this.status.peerId,
          to: msg.from,
          name: this.status.authorName,
          pk: this.status.e2ee.publicKey,
          relays: status?.connectedUrls || [],
          vcodec: this.getLocalVoiceCodec(),
          v2pcm: true,
          phop: true,
        });
        await this.openRelayVirtualPeer(msg.from, msg.name || "Peer", msg.pk);
        break;
      }

      case "relay-ack": {
        if (!msg.from || !msg.pk) return;
        this.recordPeerVoiceCodec(msg.from, msg.vcodec === "opus48" ? "opus48" : "adpcm16");
        this._recordPeerHopCapsFromSignal(msg);
        await this._ensureRoomMyTag();
        await this._registerKnownRoomPeer(msg.from, msg.name, msg.pk, msg.relays);
        const pending = this.relayPendingOpens.get(msg.from);
        if (pending) {
          if (pending.retryTimer) clearTimeout(pending.retryTimer);
          this.relayPendingOpens.delete(msg.from);
        }
        if (!this.canUseRelayFallback()) {
          this.markPeerRelayNeeded(msg.from, msg.name || "Peer", msg.pk, "no custom relay");
          return;
        }
        const existing = this.directPeers.get(msg.from);
        if (existing && existing.dc?.readyState === "open" && !canReplaceTransport(existing.transport, "relay")) {
          return;
        }
        await this.openRelayVirtualPeer(msg.from, msg.name || "Peer", msg.pk);
        break;
      }

      case "relay-unavailable": {
        if (!msg.from) return;
        const pending = this.relayPendingOpens.get(msg.from);
        if (pending) {
          if (pending.retryTimer) clearTimeout(pending.retryTimer);
          this.relayPendingOpens.delete(msg.from);
        }
        const known = this.roomKnownPeers.get(msg.from);
        const name = msg.name || known?.name || "Peer";
        const pk = known?.pk || "";
        if (pk && this.tryPeerHopFallback(msg.from, name, pk, "relay unavailable")) {
          break;
        }
        this.markPeerRelayNeeded(msg.from, name, pk, msg.reason || "no custom relay");
        break;
      }

      case "relay-close": {
        const existing = this.directPeers.get(msg.from);
        if (existing && existing.transport === "relay") {
          try {
            existing.dc.close(true);
          } catch {
            // ignore
          }
        }
        break;
      }

      default:
        break;
    }
  }

  async requestRelayFallback(targetPeerId, targetName, targetPubKey, reasonLabel = "direct ICE blocked") {
    if (!this.status) return;
    const existing = this.directPeers.get(targetPeerId);
    if (existing && existing.dc && existing.dc.readyState === "open") {
      return;
    }

    if (this.activeRoom) {
      await this._ensureRoomMyTag();
    }
    const known = this.activeRoom
      ? await this._registerKnownRoomPeer(targetPeerId, targetName, targetPubKey)
      : this.roomKnownPeers.get(targetPeerId);
    const name = targetName || known?.name || "Peer";
    const pk = targetPubKey || known?.pk || "";
    if (!pk) return;

    // Priority 2 (after Direct P2P): try zero-server Intra-Room E2EE Peer-Hop first!
    if (this.tryPeerHopFallback(targetPeerId, name, pk, reasonLabel)) {
      return;
    }

    // Priority 3: User-configured Bring-Your-Own-Relay (zero 3rd-party relays) or RELAY NEEDED alert
    this._finishFallbackAfterPeerHopExhausted(targetPeerId, name, pk, reasonLabel);
  }

  _finishFallbackAfterPeerHopExhausted(targetPeerId, name, pk, reasonLabel = "direct ICE blocked") {
    if (!this.status) return;
    const existing = this.directPeers.get(targetPeerId);
    if (existing && existing.dc && existing.dc.readyState === "open") {
      return;
    }

    if (!this.activeRoom || !this.roomRendezvous || !this.canUseRelayFallback()) {
      this.markPeerRelayNeeded(targetPeerId, name, pk, reasonLabel);
      this.addTelemetry(
        "room",
        `Direct P2P to ${name} failed (${reasonLabel}) — no Peer-Hop mediator & 3rd-party relays disabled (add your own relay in Settings → Network)`
      );
      return;
    }

    if (this.relayPendingOpens.has(targetPeerId)) {
      return;
    }

    this.addTelemetry(
      "room",
      `Direct P2P to ${name} did not connect (${reasonLabel}) — switching to your E2EE Relay`
    );

    const sendOpen = () => {
      const cur = this.directPeers.get(targetPeerId);
      if (cur && cur.dc && cur.dc.readyState === "open") {
        const p = this.relayPendingOpens.get(targetPeerId);
        if (p?.retryTimer) clearTimeout(p.retryTimer);
        this.relayPendingOpens.delete(targetPeerId);
        return;
      }
      const status = this.roomRendezvous?.getStatus();
      this.sendRoomSignal({
        t: "relay-open",
        from: this.status.peerId,
        to: targetPeerId,
        name: this.status.authorName,
        pk: this.status.e2ee.publicKey,
        relays: status?.connectedUrls || [],
        vcodec: this.getLocalVoiceCodec(),
        v2pcm: true,
        phop: true,
      });
    };

    const pending = {
      startedAt: Date.now(),
      retryTimer: setTimeout(() => {
        if (this.relayPendingOpens.get(targetPeerId) !== pending) return;
        sendOpen();
        pending.retryTimer = setTimeout(() => {
          if (this.relayPendingOpens.get(targetPeerId) === pending) {
            this.relayPendingOpens.delete(targetPeerId);
          }
        }, 3500);
      }, 2000),
    };
    this.relayPendingOpens.set(targetPeerId, pending);
    sendOpen();
  }

  async openRelayVirtualPeer(peerId, peerName, peerPubKey) {
    if (!this.activeRoom || !this.roomRendezvous || !this.status) return;
    const existing = this.directPeers.get(peerId);
    if (existing && existing.dc && existing.dc.readyState === "open") {
      // Never downgrade an already-open direct WebRTC channel, and avoid duplicate relay opens
      return;
    }

    const myTag = await this._ensureRoomMyTag();
    const peerInfo = await this._registerKnownRoomPeer(peerId, peerName, peerPubKey);
    if (!myTag || !peerInfo) return;

    const app = this;

    const virtualPc = {
      connectionState: "connected",
      iceConnectionState: "connected",
      onconnectionstatechange: null,
      oniceconnectionstatechange: null,
      close() {
        this.connectionState = "closed";
        this.iceConnectionState = "closed";
      },
    };

    let lastVoiceFlushMs = 0;

    // Medium-priority control & small chat relay queue (never waits behind large GIF/video bulk frames)
    const ctrlQueue = [];
    let ctrlPumpTimer = null;
    const pumpCtrlQueue = () => {
      if (ctrlPumpTimer) {
        clearTimeout(ctrlPumpTimer);
        ctrlPumpTimer = null;
      }
      if (virtualDc.readyState !== "open" || !app.roomRendezvous || !app.activeRoom) {
        ctrlQueue.length = 0;
        return;
      }
      const preferredUrls = peerInfo.relays && peerInfo.relays.length > 0 ? peerInfo.relays : null;
      const voiceBusy = app.isVoiceChannelBusy();
      let sentThisTick = 0;
      while (ctrlQueue.length > 0 && sentThisTick < 4) {
        const nextPkt = ctrlQueue[0];
        const sent = app.roomRendezvous.publishBinary(nextPkt, {
          preferredUrls,
          maxBrokers: voiceBusy ? 1 : 2,
          queueIfOffline: true,
          priority: "normal",
        });
        if (sent === 0 && ctrlQueue.length > 1) {
          ctrlPumpTimer = setTimeout(pumpCtrlQueue, 25);
          return;
        }
        ctrlQueue.shift();
        sentThisTick += 1;
      }
      if (ctrlQueue.length > 0) {
        ctrlPumpTimer = setTimeout(pumpCtrlQueue, 15);
      }
    };

    const virtualDc = {
      label: "p2p-mesh",
      transport: "relay",
      priority: "medium",
      readyState: "open",
      bufferedAmount: 0,
      onmessage: null,
      onopen: null,
      onclose: null,
      onerror: null,
      send(frameStr) {
        if (this.readyState !== "open" || !app.roomRendezvous || !app.activeRoom) return;
        const msgId = (app.relayDataMsgSeq = (app.relayDataMsgSeq + 1) >>> 0) || 1;
        const chunks = encodeRelayDataChunks(
          myTag.bytes,
          peerInfo.tagBytes,
          msgId,
          String(frameStr),
          RELAY_DATA_CHUNK_SIZE
        );
        const voiceBusy = app.isVoiceChannelBusy();
        if (chunks.length <= 2 && ctrlQueue.length === 0) {
          const preferredUrls = peerInfo.relays && peerInfo.relays.length > 0 ? peerInfo.relays : null;
          for (const chunkPkt of chunks) {
            app.roomRendezvous.publishBinary(chunkPkt, {
              preferredUrls,
              maxBrokers: voiceBusy ? 1 : 2,
              queueIfOffline: true,
              priority: "normal",
            });
          }
          return;
        }
        for (const chunkPkt of chunks) {
          ctrlQueue.push(chunkPkt);
        }
        pumpCtrlQueue();
      },
      close(silentRemote = false) {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        ctrlQueue.length = 0;
        if (ctrlPumpTimer) {
          clearTimeout(ctrlPumpTimer);
          ctrlPumpTimer = null;
        }
        const entry = app.directPeers.get(peerId);
        const superseded = Boolean(entry && entry.dc === this && entry.superseded);
        if (!silentRemote && !superseded && app.activeRoom && app.roomRendezvous && app.status) {
          app.sendRoomSignal({
            t: "relay-close",
            from: app.status.peerId,
            to: peerId,
          });
        }
        if (typeof this.onclose === "function") {
          const cb = this.onclose;
          this.onclose = null;
          cb();
        }
      },
    };

    // Low-priority bulk relay queue for GIFs, images, videos & large frames (> 16 KB)
    // Yields to voice bundles, lazily slices 12-14 KB DF chunks on demand, and steers onto a secondary broker
    const bulkDfQueue = [];
    let bulkPumpTimer = null;
    let bulkQueuedBytes = 0;
    const pumpBulkDfQueue = () => {
      if (bulkPumpTimer) {
        clearTimeout(bulkPumpTimer);
        bulkPumpTimer = null;
      }
      if (virtualBulkDc.readyState !== "open" || !app.roomRendezvous || !app.activeRoom) {
        bulkDfQueue.length = 0;
        bulkQueuedBytes = 0;
        virtualBulkDc.bufferedAmount = 0;
        return;
      }
      const voiceBusy = app.isVoiceChannelBusy();
      // Always yield if a high-priority voice bundle was flushed within the last 15ms
      if (voiceBusy && Date.now() - lastVoiceFlushMs < 15) {
        bulkPumpTimer = setTimeout(pumpBulkDfQueue, 20);
        return;
      }
      const preferredUrls = peerInfo.relays && peerInfo.relays.length > 0 ? peerInfo.relays : null;
      const maxPerTick = voiceBusy ? 1 : 3;
      const tickMs = voiceBusy ? RELAY_BULK_TICK_VOICE_MS : RELAY_BULK_TICK_IDLE_MS;
      let sentThisTick = 0;
      while (bulkDfQueue.length > 0 && sentThisTick < maxPerTick) {
        const head = bulkDfQueue[0];
        // Reuse cached packet if previous tick backed off on socket water-mark
        const nextPkt =
          head.cachedPkt ||
          encodeSingleRelayDataChunk(
            myTag.bytes,
            peerInfo.tagBytes,
            head.msgId,
            head.payloadBytes,
            head.idx,
            head.total,
            head.chunkSize
          );
        const sent = app.roomRendezvous.publishBinary(nextPkt, {
          preferredUrls,
          maxBrokers: 1,
          queueIfOffline: false,
          priority: "low",
          avoidPrimaryVoiceBroker: voiceBusy,
        });
        if (sent === 0) {
          head.cachedPkt = nextPkt;
          // Secondary relay socket briefly above 8 KB cap — retry next tick without dropping chunks
          bulkPumpTimer = setTimeout(pumpBulkDfQueue, voiceBusy ? 45 : 30);
          return;
        }
        head.cachedPkt = null;
        head.idx += 1;
        if (head.idx >= head.total) {
          bulkDfQueue.shift();
        }
        bulkQueuedBytes = Math.max(0, bulkQueuedBytes - nextPkt.byteLength);
        virtualBulkDc.bufferedAmount = bulkQueuedBytes;
        app.recordTopologyPacket(peerId, "tx", "bulk", nextPkt.byteLength);
        sentThisTick += 1;
      }
      if (bulkDfQueue.length > 0) {
        bulkPumpTimer = setTimeout(pumpBulkDfQueue, tickMs);
      }
    };

    const virtualBulkDc = {
      label: "p2p-bulk",
      transport: "relay",
      priority: "very-low",
      readyState: "open",
      bufferedAmount: 0,
      onmessage: null,
      onopen: null,
      onclose: null,
      onerror: null,
      send(frameStr) {
        if (this.readyState !== "open" || !app.roomRendezvous || !app.activeRoom) return;
        const msgId = (app.relayDataMsgSeq = (app.relayDataMsgSeq + 1) >>> 0) || 1;
        const chunkSize = app.isVoiceChannelBusy()
          ? RELAY_BULK_CHUNK_SIZE_VOICE
          : RELAY_DATA_CHUNK_SIZE;
        const payloadBytes = TEXT_ENCODER.encode(String(frameStr));
        const total = Math.max(1, Math.ceil(payloadBytes.length / chunkSize));
        bulkDfQueue.push({
          msgId,
          payloadBytes,
          chunkSize,
          idx: 0,
          total,
          cachedPkt: null,
        });
        bulkQueuedBytes += payloadBytes.length + total * 26;
        this.bufferedAmount = bulkQueuedBytes;
        pumpBulkDfQueue();
      },
      close() {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        bulkDfQueue.length = 0;
        bulkQueuedBytes = 0;
        this.bufferedAmount = 0;
        if (bulkPumpTimer) {
          clearTimeout(bulkPumpTimer);
          bulkPumpTimer = null;
        }
        if (typeof this.onclose === "function") {
          const cb = this.onclose;
          this.onclose = null;
          cb();
        }
      },
    };

    const voiceQueue = [];
    let voiceQueuedBytes = 0;
    let voiceFlushTimer = null;
    let peerVoiceBundleSeq = 0;
    const flushVoiceQueue = () => {
      if (voiceFlushTimer) {
        clearTimeout(voiceFlushTimer);
        voiceFlushTimer = null;
      }
      if (voiceQueue.length === 0 || !app.roomRendezvous || !app.activeRoom) {
        voiceQueue.length = 0;
        voiceQueuedBytes = 0;
        virtualVoiceDc.bufferedAmount = 0;
        return;
      }
      const batch = voiceQueue.splice(0, VOICE_RELAY_MAX_FRAMES);
      for (const pkt of batch) {
        voiceQueuedBytes = Math.max(0, voiceQueuedBytes - pkt.byteLength);
      }
      virtualVoiceDc.bufferedAmount = voiceQueuedBytes;
      peerVoiceBundleSeq = ((peerVoiceBundleSeq + 1) >>> 0) || 1;
      const bundle = encodeRelayVoiceBundle(myTag.bytes, peerInfo.tagBytes, peerVoiceBundleSeq, batch);
      const preferredUrls = peerInfo.relays && peerInfo.relays.length > 0 ? peerInfo.relays : null;
      lastVoiceFlushMs = Date.now();
      app.noteVoiceTraffic();
      app.roomRendezvous.publishBinary(bundle, {
        preferredUrls,
        maxBrokers: 1,
        queueIfOffline: false,
        stripe: true,
        priority: "high",
      });
      if (voiceQueue.length > 0) {
        voiceFlushTimer = setTimeout(flushVoiceQueue, VOICE_RELAY_BATCH_MS + 15);
      }
    };

    const virtualVoiceDc = {
      label: "p2p-voice",
      transport: "relay",
      priority: "high",
      binaryType: "arraybuffer",
      readyState: "open",
      bufferedAmount: 0,
      onmessage: null,
      onopen: null,
      onclose: null,
      onerror: null,
      send(packetBytes) {
        if (this.readyState !== "open" || !packetBytes) return;
        const copy =
          packetBytes instanceof Uint8Array
            ? packetBytes.slice()
            : new Uint8Array(packetBytes).slice();
        voiceQueue.push(copy);
        voiceQueuedBytes += copy.byteLength;
        this.bufferedAmount = voiceQueuedBytes;
        if (voiceQueue.length >= VOICE_RELAY_MAX_FRAMES) {
          flushVoiceQueue();
        } else if (!voiceFlushTimer) {
          voiceFlushTimer = setTimeout(flushVoiceQueue, VOICE_RELAY_BATCH_MS + 15);
        }
      },
      close() {
        if (this.readyState === "closed") return;
        this.readyState = "closed";
        voiceQueue.length = 0;
        voiceQueuedBytes = 0;
        this.bufferedAmount = 0;
        if (voiceFlushTimer) {
          clearTimeout(voiceFlushTimer);
          voiceFlushTimer = null;
        }
        if (typeof this.onclose === "function") {
          const cb = this.onclose;
          this.onclose = null;
          cb();
        }
      },
    };

    this.attachVoiceDataChannel(peerId, virtualVoiceDc);
    this.attachBulkDataChannel(peerId, virtualBulkDc);
    this.attachDataChannel(
      virtualPc,
      virtualDc,
      peerId,
      peerInfo.name || peerName || "Peer",
      peerInfo.pk || peerPubKey,
      false,
      null,
      false
    );

    const earlyFrames = this.earlyRelayDataFrames.get(peerInfo.tagHex);
    if (earlyFrames && earlyFrames.length > 0) {
      this.earlyRelayDataFrames.delete(peerInfo.tagHex);
      for (const item of earlyFrames) {
        if (virtualDc.readyState === "open" && typeof virtualDc.onmessage === "function") {
          virtualDc.onmessage({ data: item.frame });
        }
      }
    }

    this.directUpgradeState.set(peerId, { connectedAt: Date.now(), lastAttemptAt: 0, attempts: 0 });
    this.addTelemetry(
      "room",
      `Connected to ${peerInfo.name} via E2EE Relay fallback (zero TURN; will auto-upgrade if Direct P2P opens)`
    );
  }

  _clearRelayVoiceReorder() {
    for (const st of this.relayVoiceReorder.values()) {
      if (st.flushTimer) {
        clearTimeout(st.flushTimer);
        st.flushTimer = null;
      }
      st.pending.clear();
    }
    this.relayVoiceReorder.clear();
  }

  _clearRelayVoiceReorderForPeer(peerId) {
    const known = this.roomKnownPeers.get(peerId);
    if (!known?.tagHex) return;
    const st = this.relayVoiceReorder.get(known.tagHex);
    if (st) {
      if (st.flushTimer) {
        clearTimeout(st.flushTimer);
        st.flushTimer = null;
      }
      st.pending.clear();
      this.relayVoiceReorder.delete(known.tagHex);
    }
  }

  _enqueueOrderedRelayVoiceBundle(fromHex, senderPeerId, seq, frames) {
    let st = this.relayVoiceReorder.get(fromHex);
    if (!st) {
      st = {
        expectedSeq: null,
        pending: new Map(),
        seen: new Set(),
        flushTimer: null,
        reorderedCount: 0,
        skippedCount: 0,
        lateDropCount: 0,
      };
      this.relayVoiceReorder.set(fromHex, st);
    }

    if (st.seen.has(seq)) return;
    st.seen.add(seq);
    if (st.seen.size > 64) {
      const oldest = st.seen.values().next().value;
      if (oldest !== undefined) {
        st.seen.delete(oldest);
      }
    }

    const nextSeq = (s) => ((s + 1) >>> 0) || 1;
    const deliver = (bundleFrames) => {
      for (const frameBytes of bundleFrames) {
        this.handleIncomingVoicePacket(senderPeerId, frameBytes);
      }
    };
    const drain = () => {
      while (st.expectedSeq !== null && st.pending.has(st.expectedSeq)) {
        const item = st.pending.get(st.expectedSeq);
        st.pending.delete(st.expectedSeq);
        st.expectedSeq = nextSeq(st.expectedSeq);
        deliver(item.frames);
      }
      if (st.pending.size === 0 && st.flushTimer) {
        clearTimeout(st.flushTimer);
        st.flushTimer = null;
      }
    };
    const flushLowestPending = () => {
      if (st.flushTimer) {
        clearTimeout(st.flushTimer);
        st.flushTimer = null;
      }
      if (this.relayVoiceReorder.get(fromHex) !== st || !this.voice.inVoice) {
        st.pending.clear();
        return;
      }
      if (st.pending.size === 0) return;
      let lowest = null;
      for (const k of st.pending.keys()) {
        if (lowest === null || ((k - lowest) | 0) < 0) {
          lowest = k;
        }
      }
      if (lowest !== null) {
        if (st.expectedSeq !== null) {
          const gap = (lowest - st.expectedSeq) | 0;
          if (gap > 0) {
            st.skippedCount += gap;
          }
        }
        st.expectedSeq = lowest;
        drain();
        if (st.pending.size > 0) {
          st.flushTimer = setTimeout(flushLowestPending, 60);
        }
      }
    };

    if (st.expectedSeq === null || Math.abs((seq - st.expectedSeq) | 0) > 16) {
      if (st.flushTimer) {
        clearTimeout(st.flushTimer);
        st.flushTimer = null;
      }
      st.pending.clear();
      st.expectedSeq = nextSeq(seq);
      deliver(frames);
      return;
    }

    const diff = (seq - st.expectedSeq) | 0;
    if (diff === 0) {
      st.expectedSeq = nextSeq(seq);
      deliver(frames);
      drain();
      return;
    }
    if (diff < 0) {
      // Stale late bundle already skipped after timeout; drop cleanly to avoid out-of-order glitches
      st.lateDropCount += 1;
      return;
    }

    st.reorderedCount += 1;
    st.pending.set(seq, {
      frames: frames.map((f) => f.slice()),
      receivedAt: Date.now(),
    });
    if (st.pending.size >= 6) {
      flushLowestPending();
    } else if (!st.flushTimer) {
      st.flushTimer = setTimeout(flushLowestPending, 60);
    }
  }

  handleIncomingRelayBinary(bytes, brokerUrl) {
    if (!this.activeRoom || !this.roomMyTag || !bytes || bytes.length < 2) return;
    const myTagBytes = this.roomMyTag.bytes;

    if (bytes[0] === 0x44 && bytes[1] === 0x46) {
      // "DF" E2EE Data Frame / Chunk (filters non-matching & echo packets in 8 byte compares before hex alloc)
      const decoded = decodeRelayDataChunk(bytes, myTagBytes, myTagBytes);
      if (!decoded) return;

      const dedupeKey = `${decoded.fromHex}:${decoded.msgId}:${decoded.idx}`;
      if (this.seenRelayChunkKeys.has(dedupeKey)) return;
      this.seenRelayChunkKeys.set(dedupeKey, Date.now());

      const senderPeerId = this.roomTagToPeerId.get(decoded.fromHex);
      if (senderPeerId && brokerUrl) {
        const known = this.roomKnownPeers.get(senderPeerId);
        if (known && !known.relays.includes(brokerUrl)) {
          known.relays.unshift(brokerUrl);
        }
      }

      let fullFrameStr = null;
      if (decoded.total === 1) {
        fullFrameStr = TEXT_DECODER.decode(decoded.chunkBytes);
      } else {
        const asmKey = `${decoded.fromHex}:${decoded.msgId}`;
        let asm = this.relayChunkAssemblies.get(asmKey);
        if (!asm) {
          asm = {
            total: decoded.total,
            parts: new Array(decoded.total),
            received: 0,
            ts: Date.now(),
          };
          this.relayChunkAssemblies.set(asmKey, asm);
        }
        if (!asm.parts[decoded.idx]) {
          asm.parts[decoded.idx] = decoded.chunkBytes.slice();
          asm.received += 1;
          asm.ts = Date.now();
        }
        if (asm.received === asm.total) {
          this.relayChunkAssemblies.delete(asmKey);
          let totalBytes = 0;
          for (const part of asm.parts) {
            totalBytes += part.length;
          }
          const merged = new Uint8Array(totalBytes);
          let offset = 0;
          for (const part of asm.parts) {
            merged.set(part, offset);
            offset += part.length;
          }
          fullFrameStr = TEXT_DECODER.decode(merged);
        }
      }

      if (fullFrameStr === null) return;

      if (!senderPeerId) {
        const early = this.earlyRelayDataFrames.get(decoded.fromHex) || [];
        if (early.length < 12) {
          early.push({ frame: fullFrameStr, ts: Date.now() });
          this.earlyRelayDataFrames.set(decoded.fromHex, early);
        }
        return;
      }

      const peerEntry = this.directPeers.get(senderPeerId);
      if (!peerEntry) {
        const early = this.earlyRelayDataFrames.get(decoded.fromHex) || [];
        if (early.length < 12) {
          early.push({ frame: fullFrameStr, ts: Date.now() });
          this.earlyRelayDataFrames.set(decoded.fromHex, early);
        }
        return;
      }

      // Accept even during the brief relay->direct handoff window so zero frames drop
      if (peerEntry.transport === "relay" && typeof peerEntry.dc?.onmessage === "function") {
        peerEntry.dc.onmessage({ data: fullFrameStr });
      } else {
        peerEntry.lastActivityMs = Date.now();
        this._deliverWireFrameSmart(peerEntry, senderPeerId, fullFrameStr, true);
      }
      return;
    }

    if (bytes[0] === 0x56 && bytes[1] === 0x42) {
      // "VB" E2EE Voice Bundle (striped across multiple low-RTT brokers; reordered & deduped per peer)
      if (!this.voice.inVoice) return;
      const bundle = decodeRelayVoiceBundle(bytes, myTagBytes, myTagBytes);
      if (!bundle) return;

      const senderPeerId = this.roomTagToPeerId.get(bundle.fromHex);
      if (!senderPeerId) return;
      const peerEntry = this.directPeers.get(senderPeerId);
      if (!peerEntry) return;

      if (brokerUrl) {
        const known = this.roomKnownPeers.get(senderPeerId);
        if (known && !known.relays.includes(brokerUrl)) {
          known.relays.push(brokerUrl);
        }
      }

      this._enqueueOrderedRelayVoiceBundle(bundle.fromHex, senderPeerId, bundle.seq, bundle.frames);
    }
  }

  _waitForInitialIce(pc, entry, maxWaitMs = 900) {
    if (pc.iceGatheringState === "complete") {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      let settled = false;
      let graceTimer = null;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(hardTimer);
        if (graceTimer) clearTimeout(graceTimer);
        pc.removeEventListener("icegatheringstatechange", onState);
        entry.onInitialCandidate = null;
        resolve();
      };
      const onState = () => {
        if (pc.iceGatheringState === "complete") {
          finish();
        }
      };
      entry.onInitialCandidate = () => {
        // Ship SDP promptly once we have srflx or direct IPv4/IPv6 host candidates
        if (
          entry.gatheredTypes.has("srflx") ||
          entry.gatheredTypes.has("host(ipv4)") ||
          entry.gatheredTypes.has("host(ipv6)")
        ) {
          if (!graceTimer) graceTimer = setTimeout(finish, 220);
        }
      };
      pc.addEventListener("icegatheringstatechange", onState);
      const hardTimer = setTimeout(finish, maxWaitMs);
    });
  }

  _createBatchedIceSender(targetPeerId, entry) {
    const flush = () => {
      if (entry.trickleTimer) {
        clearTimeout(entry.trickleTimer);
        entry.trickleTimer = null;
      }
      if (!entry.trickleBuffer || entry.trickleBuffer.length === 0) return;
      const batch = entry.trickleBuffer.splice(0, entry.trickleBuffer.length);
      this.sendRoomSignal({
        t: "ice-batch",
        from: this.status.peerId,
        to: targetPeerId,
        cands: batch,
      });
    };
    entry.flushTrickle = flush;
    return (candJson) => {
      if (!candJson) {
        flush();
        return;
      }
      entry.trickleBuffer.push(candJson);
      if (entry.trickleBuffer.length >= 6) {
        flush();
      } else if (!entry.trickleTimer) {
        entry.trickleTimer = setTimeout(flush, 180);
      }
    };
  }

  _cleanupRoomDialingEntry(peerId, entry, reason) {
    if (entry.trickleTimer) {
      clearTimeout(entry.trickleTimer);
      entry.trickleTimer = null;
    }
    if (entry.fallbackTimer) {
      clearTimeout(entry.fallbackTimer);
      entry.fallbackTimer = null;
    }
    if (entry.hardTimer) {
      clearTimeout(entry.hardTimer);
      entry.hardTimer = null;
    }
    if (this.roomDialing.get(peerId) === entry) {
      this.roomDialing.delete(peerId);
    }
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    if (reason && !entry.isUpgradeProbe) {
      const types = Array.from(entry.gatheredTypes || []).join(",") || "none";
      this.addTelemetry("room", `Direct WebRTC ${reason} for ${peerId} (ICE: ${types})`);
    }
  }

  async startRoomOffer(targetPeerId, targetName, targetPubKey, isUpgradeProbe = false) {
    if (this.roomDialing.has(targetPeerId) || this.localDialing.has(targetPeerId)) return;
    let entry = null;
    try {
      const pc = this.createPeerConnection();
      const { dc, voiceDc, bulkDc } = this.createPeerDataChannels(pc);
      const early = this.earlyRoomIce.get(targetPeerId) || [];
      this.earlyRoomIce.delete(targetPeerId);

      entry = {
        pc,
        dc,
        voiceDc,
        bulkDc,
        targetName,
        targetPubKey,
        isUpgradeProbe: Boolean(isUpgradeProbe),
        remoteDescSet: false,
        sdpSent: false,
        gatheredTypes: new Set(),
        trickleBuffer: [],
        trickleTimer: null,
        fallbackTimer: null,
        hardTimer: null,
        flushTrickle: null,
        onInitialCandidate: null,
        pendingIce: early,
        startedAt: Date.now(),
      };
      this.roomDialing.set(targetPeerId, entry);
      this.attachVoiceDataChannel(targetPeerId, voiceDc);
      this.attachBulkDataChannel(targetPeerId, bulkDc);
      this.attachDataChannel(pc, dc, targetPeerId, targetName, targetPubKey, false, null, true);

      const enqueueTrickle = this._createBatchedIceSender(targetPeerId, entry);

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) {
          if (entry.sdpSent) enqueueTrickle(null);
          return;
        }
        const candJson = ev.candidate.toJSON();
        entry.gatheredTypes.add(classifyIceCandidateType(candJson.candidate));
        if (!entry.sdpSent) {
          if (entry.onInitialCandidate) entry.onInitialCandidate();
          return;
        }
        enqueueTrickle(candJson);
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await this._waitForInitialIce(pc, entry, 900);

      if (this.roomDialing.get(targetPeerId) !== entry) return;
      const fullSdp = pc.localDescription?.sdp || offer.sdp;
      const status = this.roomRendezvous?.getStatus();

      this.sendRoomSignal({
        t: "offer",
        from: this.status.peerId,
        to: targetPeerId,
        name: this.status.authorName,
        pk: this.status.e2ee.publicKey,
        relays: status?.connectedUrls || [],
        vcodec: this.getLocalVoiceCodec(),
        v2pcm: true,
        phop: true,
        sdp: fullSdp,
      });

      entry.sdpSent = true;
      const gatheredList = Array.from(entry.gatheredTypes).join(",") || "none";
      if (!entry.isUpgradeProbe) {
        this.addTelemetry(
          "room",
          `Dialing ${targetName} (${targetPeerId}) — direct ICE [${gatheredList}]`
        );
        // If direct P2P doesn't open quickly (e.g. mobile CGNAT / isolated WiFi),
        // activate zero-TURN E2EE Relay fallback while keeping direct ICE checking in background
        entry.fallbackTimer = setTimeout(() => {
          if (this.roomDialing.get(targetPeerId) !== entry) return;
          const cur = this.directPeers.get(targetPeerId);
          if (cur && cur.transport === "direct" && cur.dc?.readyState === "open") return;
          this.requestRelayFallback(targetPeerId, targetName, targetPubKey, "direct ICE timeout");
        }, DIRECT_FALLBACK_TIMEOUT_MS);
      }

      entry.hardTimer = setTimeout(() => {
        if (this.roomDialing.get(targetPeerId) !== entry) return;
        this._cleanupRoomDialingEntry(targetPeerId, entry, null);
      }, DIRECT_HARD_TIMEOUT_MS);
    } catch (err) {
      if (entry) {
        this._cleanupRoomDialingEntry(targetPeerId, entry, err?.message || "offer failed");
        if (!entry.isUpgradeProbe) {
          this.requestRelayFallback(targetPeerId, targetName, targetPubKey, "offer error");
        }
      } else {
        this.roomDialing.delete(targetPeerId);
      }
    }
  }

  async acceptRoomOffer(msg) {
    if (!msg.from || !msg.sdp || !msg.pk) return;
    const prev = this.roomDialing.get(msg.from);
    if (prev) {
      this._cleanupRoomDialingEntry(msg.from, prev, null);
    }
    const curPeer = this.directPeers.get(msg.from);
    const existingLowerTransport = Boolean(
      curPeer && curPeer.transport !== "direct" && curPeer.dc?.readyState === "open"
    );
    let entry = null;
    try {
      const pc = this.createPeerConnection();
      const early = this.earlyRoomIce.get(msg.from) || [];
      this.earlyRoomIce.delete(msg.from);

      entry = {
        pc,
        dc: null,
        targetName: msg.name || "Peer",
        targetPubKey: msg.pk,
        isUpgradeProbe: existingLowerTransport,
        remoteDescSet: false,
        sdpSent: false,
        gatheredTypes: new Set(),
        trickleBuffer: [],
        trickleTimer: null,
        fallbackTimer: null,
        hardTimer: null,
        flushTrickle: null,
        onInitialCandidate: null,
        pendingIce: early,
        startedAt: Date.now(),
      };
      this.roomDialing.set(msg.from, entry);

      // Monitor pre-datachannel ICE failure immediately on the answerer side too
      const monitorAnswerIce = () => {
        if (this.roomDialing.get(msg.from) !== entry) return;
        const ics = pc.iceConnectionState;
        const cs = pc.connectionState;
        if (ics === "failed" || cs === "failed" || cs === "closed") {
          this._cleanupRoomDialingEntry(msg.from, entry, `answer ICE ${ics}/${cs}`);
          if (!entry.isUpgradeProbe) {
            this.requestRelayFallback(msg.from, msg.name || "Peer", msg.pk, `answer ICE ${ics}`);
          }
        }
      };
      pc.oniceconnectionstatechange = monitorAnswerIce;
      pc.onconnectionstatechange = monitorAnswerIce;

      pc.ondatachannel = (ev) => {
        if (ev.channel.label === "p2p-voice") {
          this.attachVoiceDataChannel(msg.from, ev.channel);
          return;
        }
        if (ev.channel.label === "p2p-bulk") {
          this.attachBulkDataChannel(msg.from, ev.channel);
          return;
        }
        entry.dc = ev.channel;
        this.attachDataChannel(
          pc,
          ev.channel,
          msg.from,
          msg.name || "Peer",
          msg.pk,
          false,
          null,
          true,
          true
        );
      };

      const enqueueTrickle = this._createBatchedIceSender(msg.from, entry);

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) {
          if (entry.sdpSent) enqueueTrickle(null);
          return;
        }
        const candJson = ev.candidate.toJSON();
        entry.gatheredTypes.add(classifyIceCandidateType(candJson.candidate));
        if (!entry.sdpSent) {
          if (entry.onInitialCandidate) entry.onInitialCandidate();
          return;
        }
        enqueueTrickle(candJson);
      };

      await pc.setRemoteDescription({ type: "offer", sdp: msg.sdp });
      entry.remoteDescSet = true;
      await this.flushPendingIce(entry);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await this._waitForInitialIce(pc, entry, 900);

      if (this.roomDialing.get(msg.from) !== entry) return;
      const fullSdp = pc.localDescription?.sdp || answer.sdp;
      const status = this.roomRendezvous?.getStatus();

      this.sendRoomSignal({
        t: "answer",
        from: this.status.peerId,
        to: msg.from,
        name: this.status.authorName,
        pk: this.status.e2ee.publicKey,
        relays: status?.connectedUrls || [],
        vcodec: this.getLocalVoiceCodec(),
        v2pcm: true,
        phop: true,
        sdp: fullSdp,
      });

      entry.sdpSent = true;
      const gatheredList = Array.from(entry.gatheredTypes).join(",") || "none";
      if (!entry.isUpgradeProbe) {
        this.addTelemetry(
          "room",
          `Answered ${msg.name || msg.from} — direct ICE [${gatheredList}]`
        );
        entry.fallbackTimer = setTimeout(() => {
          if (this.roomDialing.get(msg.from) !== entry) return;
          const cur = this.directPeers.get(msg.from);
          if (cur && cur.dc?.readyState === "open") return;
          this.requestRelayFallback(msg.from, msg.name || "Peer", msg.pk, "answer ICE timeout");
        }, ANSWER_FALLBACK_TIMEOUT_MS);
      }

      entry.hardTimer = setTimeout(() => {
        if (this.roomDialing.get(msg.from) !== entry) return;
        this._cleanupRoomDialingEntry(msg.from, entry, null);
      }, DIRECT_HARD_TIMEOUT_MS);
    } catch (err) {
      if (entry) {
        this._cleanupRoomDialingEntry(msg.from, entry, err?.message || "answer failed");
        if (!entry.isUpgradeProbe) {
          this.requestRelayFallback(msg.from, msg.name || "Peer", msg.pk, "answer error");
        }
      } else {
        this.roomDialing.delete(msg.from);
      }
    }
  }

  async applyRoomAnswer(msg) {
    const entry = this.roomDialing.get(msg.from);
    if (!entry || !msg.sdp) return;
    if (msg.from && msg.relays) {
      await this._registerKnownRoomPeer(msg.from, msg.name, msg.pk, msg.relays);
    }
    try {
      if (entry.pc.signalingState === "have-local-offer") {
        await entry.pc.setRemoteDescription({ type: "answer", sdp: msg.sdp });
        entry.remoteDescSet = true;
        await this.flushPendingIce(entry);
      }
    } catch (err) {
      this.addTelemetry("error", `Room answer apply failed for ${msg.from}: ${err?.message || err}`);
    }
  }

  async applyRoomIce(fromPeerId, candidate) {
    if (!fromPeerId || !candidate) return;
    const entry = this.roomDialing.get(fromPeerId);
    if (!entry) {
      const direct = this.directPeers.get(fromPeerId);
      if (direct && direct.pc && typeof direct.pc.addIceCandidate === "function") {
        try {
          await direct.pc.addIceCandidate(candidate);
        } catch {
          // ignore late ICE
        }
        return;
      }
      const list = this.earlyRoomIce.get(fromPeerId) || [];
      list.push(candidate);
      this.earlyRoomIce.set(fromPeerId, list);
      return;
    }
    if (!entry.remoteDescSet) {
      entry.pendingIce.push(candidate);
      return;
    }
    try {
      await entry.pc.addIceCandidate(candidate);
    } catch {
      // ignore benign ICE errors
    }
  }

  /* ================= URL Fragments & Guided Signal Handling ================= */

  async handleUrlHashFragment() {
    const hash = window.location.hash;
    if (!hash || hash.length < 4) return;
    try {
      const frag = this.wasm.call({ cmd: "extract_fragment", hash });
      if (!frag.found) return;

      if (frag.kind === "room") {
        await this.joinLongLivedRoomLink(frag.code);
        return;
      }

      try {
        history.replaceState(null, "", basePageUrl());
      } catch {
        // ignore restricted history API
      }

      if (frag.kind === "offer") {
        if (!this.advancedMode) {
          this.setAdvancedMode(true);
        }
        this.setAdvPanelOpen("connect", true);
        this.openJoinWizard();
        await this.acceptManualOffer(frag.code);
      } else if (frag.kind === "answer") {
        if (!this.advancedMode) {
          this.setAdvancedMode(true);
        }
        this.setAdvPanelOpen("connect", true);
        await this.handleIncomingAnswerUrlOrCode(frag.code, /* fromHash = */ true);
      }
    } catch (err) {
      this.addTelemetry("error", `Fragment parse failed: ${err.message}`);
    }
  }

  async handleHostAnswerSubmit(rawInput) {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) {
      this.showNotice("connect-notice", "warn", "Paste your peer's #answer= reply link or P2P1: reply code first.");
      return;
    }
    let decoded;
    try {
      const passInput = this.el["e2ee-passphrase-input"].value;
      decoded = this.wasm.call({
        cmd: "decode_signal",
        input: trimmed,
        passphrase: passInput || undefined,
      });
    } catch (err) {
      this.handleDecodeFailure(err, trimmed);
      return;
    }

    if (decoded.signal.kind === "room") {
      this.resetWizard();
      await this.joinLongLivedRoomLink(trimmed);
      return;
    }

    if (decoded.signal.kind === "offer") {
      this.showNotice(
        "connect-notice",
        "warn",
        "That looks like an Invite (#offer=), not a Reply. Switching to 'Join with Invite' to accept it…"
      );
      this.openJoinWizard();
      await this.acceptManualOffer(trimmed);
      return;
    }
    await this.completeManualOffer(trimmed);
  }

  async handleJoinOfferSubmit(rawInput) {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) {
      this.showNotice("connect-notice", "warn", "Paste a room link, #offer= link, or P2P1: code first.");
      return;
    }
    let decoded;
    try {
      const passInput = this.el["e2ee-passphrase-input"].value;
      decoded = this.wasm.call({
        cmd: "decode_signal",
        input: trimmed,
        passphrase: passInput || undefined,
      });
    } catch (err) {
      this.handleDecodeFailure(err, trimmed);
      return;
    }

    if (decoded.signal.kind === "room") {
      this.resetWizard();
      await this.joinLongLivedRoomLink(trimmed);
      return;
    }

    if (decoded.signal.kind === "answer") {
      await this.handleIncomingAnswerUrlOrCode(trimmed, false);
      return;
    }
    await this.acceptManualOffer(trimmed);
  }

  async handleIncomingAnswerUrlOrCode(trimmed, fromHash) {
    let sig;
    try {
      const passInput = this.el["e2ee-passphrase-input"].value;
      const decoded = this.wasm.call({
        cmd: "decode_signal",
        input: trimmed,
        passphrase: passInput || undefined,
      });
      sig = decoded.signal;
    } catch (err) {
      this.handleDecodeFailure(err);
      return;
    }

    const hasLocalPending =
      (sig.inviteId && this.pendingOffers.has(sig.inviteId)) ||
      this.pendingOffers.size === 1 ||
      (this.latestOffer && this.pendingOffers.has(this.latestOffer.inviteId));

    if (hasLocalPending) {
      this.wizard.mode = "host";
      this.wizard.hostCopied = true;
      this.wizard.step = 2;
      this.renderWizard();
      await this.completeManualOffer(trimmed);
    } else if (this.bc) {
      this.postBroadcast({
        type: "deliver-answer",
        inviteId: sig.inviteId || "",
        code: trimmed,
        fromPeerId: this.status.peerId,
      });
      this.showNotice(
        "connect-notice",
        "info",
        fromHash
          ? "Forwarding reply link to your original inviter tab…"
          : "That's a Reply (#answer=) for another tab — forwarded it to open tabs in this browser."
      );
    } else {
      this.showNotice(
        "connect-notice",
        "warn",
        "That's a Reply (#answer=). Paste it into Step 2 of the tab that created the invite."
      );
    }
  }

  handleDecodeFailure(err, rawInput = "") {
    const msg = err?.message || "Invalid P2P1 signal code";
    if (msg.toLowerCase().includes("passphrase")) {
      if (rawInput && (rawInput.includes("#room=") || rawInput.includes("#join="))) {
        this.pendingRoomCode = rawInput;
      }
      this.el["e2ee-key-details"].open = true;
      this.el["e2ee-passphrase-input"].focus();
    }
    this.showNotice("connect-notice", "error", msg);
  }

  /* ================= Manual Out-of-Band E2EE P2P1 Handshake ================= */

  async createManualInvite(isRejoin = false) {
    this.el["btn-wizard-start-host"].disabled = true;
    this.latestOffer = null;
    this.wizard = {
      mode: "host",
      step: 1,
      hostCopied: false,
      joinCopied: false,
      peerName: "",
      offerMeta: "preparing…",
      answerMeta: "",
      offerHint: "Preparing direct invite link…",
      answerHint: "",
    };
    this.el["host-offer-code"].value = "";
    this.el["host-answer-input"].value = "";
    this.el["connect-notice"].classList.add("hidden");
    this.renderWizard();
    this.renderConnectBanners();

    try {
      const inviteId = randomId("inv");
      const pc = this.createPeerConnection();
      const { dc, voiceDc, bulkDc } = this.createPeerDataChannels(pc);
      const pending = { inviteId, pc, dc, voiceDc, bulkDc, code: "", url: "" };
      this.pendingOffers.set(inviteId, pending);

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await waitForIceGathering(pc, 1400);

      const encoded = this.wasm.call({
        cmd: "encode_signal",
        kind: "offer",
        inviteId,
        sdp: pc.localDescription.sdp,
        baseUrl: basePageUrl(),
        entropy: randomBase64Url(16),
      });

      pending.code = encoded.code;
      pending.url = encoded.url;
      this.latestOffer = pending;

      this.wizard.offerMeta = `${encoded.rawBytes}B → ${encoded.codeChars} chars${encoded.encrypted ? " · AEAD" : ""}`;
      this.wizard.offerHint = encoded.encrypted
        ? "Passphrase-encrypted invite ready. Copy and send it to your peer."
        : isRejoin
          ? `Send this rejoin invite to any surviving peer in your mesh (FP ${this.status.e2ee.keyFingerprint}).`
          : `Copy and send this invite link to your peer (FP ${this.status.e2ee.keyFingerprint}).`;
      this.el["host-offer-code"].value = encoded.code;
      this.renderWizard();
      this.addTelemetry(
        "signal",
        `Generated ${isRejoin ? "rejoin " : ""}${encoded.encrypted ? "passphrase-encrypted " : ""}P2P1 offer ${inviteId} (${encoded.codeChars} chars)`
      );
    } catch (err) {
      this.showNotice("connect-notice", "error", `Failed to create invite: ${err.message}`);
    } finally {
      this.el["btn-wizard-start-host"].disabled = false;
    }
  }

  async acceptManualOffer(rawInput, silentUi = false) {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) {
      if (!silentUi) {
        this.showNotice("connect-notice", "warn", "Paste a P2P1: invite code or #offer= link first.");
      }
      return null;
    }
    this.el["btn-join-create-reply"].disabled = true;
    this.latestAnswer = null;
    if (!silentUi) {
      this.showNotice("connect-notice", "info", "Decoding invite and preparing reply link…");
    }
    try {
      const passInput = this.el["e2ee-passphrase-input"].value;
      const decoded = this.wasm.call({
        cmd: "decode_signal",
        input: trimmed,
        passphrase: passInput || undefined,
      });
      const sig = decoded.signal;
      if (sig.kind !== "offer") {
        throw new Error(`Expected an offer code, got '${sig.kind}'`);
      }
      if (sig.peerId === this.status.peerId) {
        throw new Error("Cannot connect a node to itself (open a second tab or device).");
      }

      if (sig.meshKey && !sig.encrypted && sig.meshKey !== this.profile.meshKey) {
        const keyRes = this.wasm.call({
          cmd: "set_mesh_key",
          meshKey: sig.meshKey,
          passphraseMode: false,
          entropy: randomBase64Url(16),
        });
        this.status = keyRes.status;
        this.profile.meshKey = sig.meshKey;
        this.profile.passphraseMode = false;
        this.renderHeader();
        this.addTelemetry(
          "e2ee",
          `Adopted inviter E2EE mesh key (FP ${this.status.e2ee.keyFingerprint})`
        );
      } else if (sig.encrypted && passInput && !this.status.e2ee.passphraseMode) {
        const passRes = this.wasm.call({
          cmd: "set_passphrase",
          passphrase: passInput,
          entropy: randomBase64Url(16),
        });
        this.status = passRes.status;
        this.profile.meshKey = passRes.meshKey;
        this.profile.passphraseMode = true;
        this.renderHeader();
      }

      const pc = this.createPeerConnection();
      pc.ondatachannel = (ev) => {
        if (ev.channel.label === "p2p-voice") {
          this.attachVoiceDataChannel(sig.peerId, ev.channel);
          return;
        }
        if (ev.channel.label === "p2p-bulk") {
          this.attachBulkDataChannel(sig.peerId, ev.channel);
          return;
        }
        this.attachDataChannel(
          pc,
          ev.channel,
          sig.peerId,
          sig.authorName,
          sig.pubKey,
          false,
          null,
          true,
          true
        );
      };

      await pc.setRemoteDescription({ type: "offer", sdp: sig.sdp });
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await waitForIceGathering(pc, 1400);

      const encoded = this.wasm.call({
        cmd: "encode_signal",
        kind: "answer",
        inviteId: sig.inviteId || "",
        sdp: pc.localDescription.sdp,
        baseUrl: basePageUrl(),
        entropy: randomBase64Url(16),
      });

      const result = {
        code: encoded.code,
        url: encoded.url,
        peerId: sig.peerId,
        peerName: sig.authorName,
        inviteId: sig.inviteId || "",
      };
      this.pendingAnswers.set(sig.peerId, { pc, ...result });
      this.latestAnswer = result;

      if (!silentUi) {
        this.wizard.mode = "join";
        this.wizard.step = 2;
        this.wizard.joinCopied = false;
        this.wizard.peerName = sig.authorName || sig.peerId;
        this.wizard.answerMeta = `${encoded.rawBytes}B → ${encoded.codeChars} chars${encoded.encrypted ? " · AEAD" : ""}`;
        this.wizard.answerHint = `Copy and send this reply link back to ${sig.authorName}. As soon as they paste or click it, you'll connect automatically.`;
        this.el["join-answer-code"].value = encoded.code;
        this.el["join-offer-input"].value = "";
        this.el["connect-notice"].classList.add("hidden");
        this.renderWizard();
        this.renderConnectBanners();
      }
      this.addTelemetry("signal", `Created E2EE P2P1 reply for ${sig.authorName} (${sig.peerId})`);
      return result;
    } catch (err) {
      if (!silentUi) {
        this.handleDecodeFailure(err);
      }
      return null;
    } finally {
      this.el["btn-join-create-reply"].disabled = false;
    }
  }

  async completeManualOffer(rawInput) {
    const trimmed = (rawInput || "").trim();
    if (!trimmed) {
      this.showNotice("connect-notice", "warn", "Paste the peer's P2P1: reply code or #answer= link first.");
      return false;
    }
    this.el["btn-host-apply-answer"].disabled = true;
    try {
      const passInput = this.el["e2ee-passphrase-input"].value;
      const decoded = this.wasm.call({
        cmd: "decode_signal",
        input: trimmed,
        passphrase: passInput || undefined,
      });
      const sig = decoded.signal;
      if (sig.kind !== "answer") {
        throw new Error(`Expected an answer code, got '${sig.kind}'`);
      }

      let pending = sig.inviteId ? this.pendingOffers.get(sig.inviteId) : null;
      if (!pending && this.pendingOffers.size === 1) {
        pending = this.pendingOffers.values().next().value;
      }
      if (!pending && this.latestOffer && this.pendingOffers.has(this.latestOffer.inviteId)) {
        pending = this.latestOffer;
      }
      if (!pending) {
        throw new Error("No matching pending invite found. Click 'Invite a Peer' first.");
      }

      this.pendingOffers.delete(pending.inviteId);
      if (this.latestOffer && this.latestOffer.inviteId === pending.inviteId) {
        this.latestOffer = null;
      }

      if (pending.voiceDc) {
        this.attachVoiceDataChannel(sig.peerId, pending.voiceDc);
      }
      if (pending.bulkDc) {
        this.attachBulkDataChannel(sig.peerId, pending.bulkDc);
      }
      this.attachDataChannel(
        pending.pc,
        pending.dc,
        sig.peerId,
        sig.authorName,
        sig.pubKey,
        false,
        null,
        true
      );
      await pending.pc.setRemoteDescription({ type: "answer", sdp: sig.sdp });

      this.el["host-answer-input"].value = "";
      this.showNotice(
        "connect-notice",
        "info",
        `Connecting directly to ${sig.authorName}…`
      );
      this.addTelemetry("signal", `Applied P2P1 answer from ${sig.authorName} (${sig.peerId})`);
      return true;
    } catch (err) {
      this.handleDecodeFailure(err);
      return false;
    } finally {
      this.el["btn-host-apply-answer"].disabled = false;
    }
  }

  /* ================= Personal Audio Settings & DSP Pipeline ================= */

  toggleAudioSettingsDrawer(forceOpen) {
    const next = typeof forceOpen === "boolean" ? forceOpen : !this.voice.settingsOpen;
    this.voice.settingsOpen = next;
    if (this.el["voice-settings-drawer"]) {
      this.el["voice-settings-drawer"].classList.toggle("hidden", !next);
    }
    if (this.el["btn-voice-settings"]) {
      this.el["btn-voice-settings"].setAttribute("aria-expanded", next ? "true" : "false");
    }
    if (next) {
      this.syncAudioSettingsUI();
      if (!this.voice.inVoice && !this.voice.preCallMonitor) {
        this.updateAudioMeterUi(0, false, "Idle");
      }
      this.refreshAudioInputDevices();
    } else if (!this.voice.inVoice && this.voice.monitorActive) {
      this.stopPreCallMicMonitor();
    }
  }

  detectMatchingAudioPreset(settings) {
    for (const [name, p] of Object.entries(AUDIO_PRESETS)) {
      if (
        settings.micGain === p.micGain &&
        settings.noiseGate === p.noiseGate &&
        settings.highPassHz === p.highPassHz &&
        settings.presenceDb === p.presenceDb &&
        Boolean(settings.compressor) === Boolean(p.compressor) &&
        Boolean(settings.echoCancellation) === Boolean(p.echoCancellation) &&
        Boolean(settings.noiseSuppression) === Boolean(p.noiseSuppression) &&
        Boolean(settings.autoGainControl) === Boolean(p.autoGainControl)
      ) {
        return name;
      }
    }
    return "custom";
  }

  syncAudioSettingsUI() {
    const s = this.audioSettings;
    if (this.el["audio-mic-gain"]) {
      this.el["audio-mic-gain"].value = String(s.micGain);
    }
    if (this.el["audio-mic-gain-val"]) {
      this.el["audio-mic-gain-val"].textContent = `${s.micGain}%`;
    }
    if (this.el["audio-output-gain"]) {
      this.el["audio-output-gain"].value = String(s.outputGain);
    }
    if (this.el["audio-output-gain-val"]) {
      this.el["audio-output-gain-val"].textContent = `${s.outputGain}%`;
    }
    if (this.el["audio-noise-gate"]) {
      this.el["audio-noise-gate"].value = String(s.noiseGate);
    }
    if (this.el["audio-noise-gate-val"]) {
      this.el["audio-noise-gate-val"].textContent = s.noiseGate === 0 ? "Off" : `${s.noiseGate}%`;
    }
    // Exact 1:1 alignment with Rust VoiceCaptureDsp48k gate threshold and updateAudioMeterUi (0..4900 RMS)
    const markerPct = Math.min(100, Math.round((s.noiseGate / 35) * 100));
    if (this.el["audio-gate-marker"]) {
      this.el["audio-gate-marker"].style.left = `${markerPct}%`;
      this.el["audio-gate-marker"].classList.toggle("hidden", s.noiseGate === 0);
    }
    if (this.el["audio-gate-zone"]) {
      this.el["audio-gate-zone"].style.width = `${markerPct}%`;
      this.el["audio-gate-zone"].classList.toggle("hidden", s.noiseGate === 0);
    }
    if (this.el["audio-highpass"]) {
      this.el["audio-highpass"].value = String(s.highPassHz);
    }
    if (this.el["audio-highpass-val"]) {
      this.el["audio-highpass-val"].textContent = s.highPassHz === 0 ? "Off" : `${s.highPassHz} Hz`;
    }
    if (this.el["audio-presence"]) {
      this.el["audio-presence"].value = String(s.presenceDb);
    }
    if (this.el["audio-presence-val"]) {
      const sign = s.presenceDb > 0 ? "+" : "";
      this.el["audio-presence-val"].textContent = `${sign}${s.presenceDb} dB`;
    }
    if (this.el["audio-compressor"]) {
      this.el["audio-compressor"].checked = Boolean(s.compressor);
    }
    if (this.el["audio-ec"]) {
      this.el["audio-ec"].checked = Boolean(s.echoCancellation);
    }
    if (this.el["audio-ns"]) {
      this.el["audio-ns"].checked = Boolean(s.noiseSuppression);
    }
    if (this.el["audio-agc"]) {
      this.el["audio-agc"].checked = Boolean(s.autoGainControl);
    }
    if (this.el["audio-ui-sounds"]) {
      this.el["audio-ui-sounds"].checked = s.uiSounds !== false;
    }
    for (const btn of document.querySelectorAll("[data-audio-preset]")) {
      btn.classList.toggle("active", btn.dataset.audioPreset === s.preset);
    }
    if (this.el["audio-custom-badge"]) {
      this.el["audio-custom-badge"].classList.toggle("hidden", s.preset !== "custom");
    }
    if (this.el["audio-monitor-hint"]) {
      this.el["audio-monitor-hint"].classList.toggle("hidden", !this.voice.monitorActive);
    }
    if (this.el["btn-audio-monitor"]) {
      this.el["btn-audio-monitor"].classList.toggle("is-active", this.voice.monitorActive);
      this.el["btn-audio-monitor"].setAttribute(
        "aria-pressed",
        this.voice.monitorActive ? "true" : "false"
      );
      this.el["btn-audio-monitor"].textContent = this.voice.monitorActive ? "Stop Mic Test" : "Test Mic";
    }
    if (this.el["audio-output-select"]) {
      const targetOut = s.outputDeviceId || "";
      const hasOpt = Array.from(this.el["audio-output-select"].options).some(
        (opt) => opt.value === targetOut
      );
      this.el["audio-output-select"].value = hasOpt ? targetOut : "";
    }
    if (this.advancedMode && this.voice.inVoice) {
      this.updateVoiceAdvancedStats();
    }
  }

  async refreshAudioInputDevices() {
    const select = this.el["audio-input-select"];
    if (!select) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== "function") {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const mics = devices.filter((d) => d.kind === "audioinput");
      this.voice.audioDevices = mics;
      const current = this.audioSettings.deviceId || "";
      const opts = ['<option value="">Default Microphone</option>'];
      mics.forEach((d, idx) => {
        if (!d.deviceId || d.deviceId === "default") return;
        const label = d.label && d.label.trim() ? d.label.trim() : `Microphone ${idx + 1}`;
        opts.push(`<option value="${escapeHtml(d.deviceId)}">${escapeHtml(label)}</option>`);
      });
      select.innerHTML = opts.join("");
      if (current && mics.some((d) => d.deviceId === current)) {
        select.value = current;
      } else {
        select.value = "";
      }

      // Optional Speaker / Headphones selector (shown when browser supports AudioContext.setSinkId)
      const outSelect = this.el["audio-output-select"];
      const outField = this.el["audio-output-field"];
      const supportsSinkId =
        typeof AudioContext !== "undefined" && typeof AudioContext.prototype.setSinkId === "function";
      if (outSelect && outField) {
        const outputs = supportsSinkId
          ? devices.filter((d) => d.kind === "audiooutput" && d.deviceId && d.deviceId !== "default")
          : [];
        if (outputs.length > 0) {
          const currentOut = this.audioSettings.outputDeviceId || "";
          const outOpts = ['<option value="">Default Output</option>'];
          outputs.forEach((d, idx) => {
            const label = d.label && d.label.trim() ? d.label.trim() : `Speaker / Output ${idx + 1}`;
            outOpts.push(`<option value="${escapeHtml(d.deviceId)}">${escapeHtml(label)}</option>`);
          });
          outSelect.innerHTML = outOpts.join("");
          outSelect.value =
            currentOut && outputs.some((d) => d.deviceId === currentOut) ? currentOut : "";
          outField.classList.remove("hidden");
        } else {
          outField.classList.add("hidden");
        }
      }
    } catch {
      // ignore permission/device enumeration errors
    }
  }

  async applyOutputAudioDevice(targetCtx = null, announce = false) {
    const sinkId = this.audioSettings.outputDeviceId || "";
    const contexts = targetCtx
      ? [targetCtx]
      : [this.voice.audioCtx, this.voice.preCallMonitor?.ctx].filter(Boolean);
    let applied = false;
    for (const ctx of contexts) {
      if (typeof ctx.setSinkId === "function") {
        try {
          await ctx.setSinkId(sinkId);
          applied = true;
        } catch {
          // ignore disconnected or unsupported sinkId
        }
      }
    }
    if (announce && (applied || contexts.length === 0)) {
      this.showToast(sinkId ? "Switched speaker / headphones output" : "Using default audio output");
    }
  }

  applyAudioPreset(presetName) {
    const preset = AUDIO_PRESETS[presetName];
    if (!preset) return;
    this._userCustomizedAudio = true;
    this.audioSettings = saveSessionAudioSettings({
      ...this.audioSettings,
      ...preset,
    });
    this.syncAudioSettingsUI();
    this.applyLiveAudioDspParams(true);
    this.applyMicTrackConstraints();
    this.updateVoiceCodecMeta();
    this.broadcastTabState({ audioSettings: this.audioSettings });
    this.showToast(
      `Audio profile: ${presetName === "raw" ? "Raw / Music" : presetName[0].toUpperCase() + presetName.slice(1)}`
    );
  }

  resetAudioSettings() {
    this._userCustomizedAudio = true;
    this.audioSettings = saveSessionAudioSettings({
      ...DEFAULT_AUDIO_SETTINGS,
      deviceId: this.audioSettings.deviceId || "",
      outputDeviceId: this.audioSettings.outputDeviceId || "",
    });
    this.syncAudioSettingsUI();
    this.applyLiveAudioDspParams(true);
    this.applyMicTrackConstraints();
    this.updateVoiceCodecMeta();
    this.broadcastTabState({ audioSettings: this.audioSettings });
    this.showToast("Audio settings reset to defaults");
  }

  updateAudioSetting(
    key,
    value,
    {
      reconnectMic = false,
      applyOutputDevice = false,
      rewireGraph = false,
      applyTrackConstraints = false,
      keepPreset = false,
    } = {}
  ) {
    const prevPreset = this.audioSettings.preset;
    const next = {
      ...this.audioSettings,
      [key]: value,
    };
    if (!keepPreset) {
      next.preset = this.detectMatchingAudioPreset(next);
    }
    this._userCustomizedAudio = true;
    this.audioSettings = saveSessionAudioSettings(next);
    this.syncAudioSettingsUI();
    this.applyLiveAudioDspParams(rewireGraph);
    this.broadcastTabState({ audioSettings: this.audioSettings });
    if (prevPreset !== this.audioSettings.preset && (prevPreset === "raw" || this.audioSettings.preset === "raw")) {
      this.updateVoiceCodecMeta();
    }
    if (applyTrackConstraints) {
      this.applyMicTrackConstraints();
    }
    if (reconnectMic) {
      this.switchActiveMicrophone();
    }
    if (applyOutputDevice) {
      this.applyOutputAudioDevice(null, true);
    }
  }

  buildMicConstraints() {
    const s = this.audioSettings;
    const audio = {
      echoCancellation: Boolean(s.echoCancellation),
      noiseSuppression: Boolean(s.noiseSuppression),
      autoGainControl: Boolean(s.autoGainControl),
      channelCount: { ideal: 1 },
      sampleRate: { ideal: VOICE_HD_SAMPLE_RATE },
    };
    if (s.deviceId) {
      audio.deviceId = { ideal: s.deviceId };
    }
    return { audio, video: false };
  }

  async applyMicTrackConstraints() {
    const streams = [this.voice.micStream, this.voice.preCallMonitor?.stream].filter(Boolean);
    const s = this.audioSettings;
    for (const stream of streams) {
      for (const track of stream.getAudioTracks()) {
        if (typeof track.applyConstraints === "function") {
          try {
            await track.applyConstraints({
              echoCancellation: Boolean(s.echoCancellation),
              noiseSuppression: Boolean(s.noiseSuppression),
              autoGainControl: Boolean(s.autoGainControl),
            });
          } catch {
            // some browsers ignore live constraint updates cleanly
          }
        }
      }
    }
  }

  async switchActiveMicrophone() {
    if (this.voice.inVoice && !this.voice.listenOnly && this.voice.audioCtx) {
      try {
        const nextStream = await navigator.mediaDevices.getUserMedia(this.buildMicConstraints());
        for (const track of nextStream.getAudioTracks()) {
          track.enabled = !this.voice.muted;
        }
        const prevStream = this.voice.micStream;
        this.teardownMicCaptureGraph();
        this.voice.micStream = nextStream;
        await this.startMicCaptureGraph(this.voice.audioCtx, nextStream);
        if (prevStream) {
          for (const t of prevStream.getTracks()) {
            try {
              t.stop();
            } catch {
              // ignore
            }
          }
        }
        this.refreshAudioInputDevices();
        this.showToast("Switched microphone input");
      } catch (err) {
        this.showToast(`Could not switch microphone: ${err.message}`);
      }
    } else if (this.voice.preCallMonitor) {
      this.stopPreCallMicMonitor();
      await this.startPreCallMicMonitor();
    }
  }

  createMicDspNodes(ctx, source) {
    const highPass = ctx.createBiquadFilter();
    highPass.type = "highpass";
    highPass.Q.value = 0.707;

    const s = this.audioSettings;
    if (s.highPassHz > 0) {
      highPass.type = "highpass";
      highPass.frequency.value = s.highPassHz;
    } else {
      highPass.type = "allpass";
      highPass.frequency.value = 20;
    }

    const presence = ctx.createBiquadFilter();
    presence.type = "peaking";
    presence.frequency.value = 2800;
    presence.Q.value = 1.1;
    presence.gain.value = s.presenceDb;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -20;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.12;

    const micGain = ctx.createGain();
    micGain.gain.value = s.micGain / 100;
    const monitorGain = ctx.createGain();
    monitorGain.gain.value = 0;

    return { source, highPass, presence, compressor, micGain, monitorGain };
  }

  wireDspChain(nodes, destinationNode, ctxDestination, enableMonitor) {
    const s = this.audioSettings;
    const { source, highPass, presence, compressor, micGain, monitorGain } = nodes;
    for (const n of [source, highPass, presence, compressor, micGain, monitorGain]) {
      try {
        n.disconnect();
      } catch {
        // ignore
      }
    }

    if (s.highPassHz > 0) {
      highPass.type = "highpass";
      highPass.frequency.value = s.highPassHz;
    } else {
      highPass.type = "allpass";
      highPass.frequency.value = 20;
    }

    presence.gain.value = s.presenceDb;
    micGain.gain.value = s.micGain / 100;
    monitorGain.gain.value = enableMonitor ? 0.7 : 0;

    source.connect(highPass);
    highPass.connect(presence);
    if (s.compressor) {
      presence.connect(compressor);
      compressor.connect(micGain);
    } else {
      presence.connect(micGain);
    }

    if (destinationNode) {
      micGain.connect(destinationNode);
    }
    if (ctxDestination) {
      micGain.connect(monitorGain);
      monitorGain.connect(ctxDestination);
    }
  }

  applyLiveAudioDspParams(rewire = false) {
    const s = this.audioSettings;
    if (this.voice.masterGain) {
      this.voice.masterGain.gain.value = this.voice.deafened ? 0 : s.outputGain / 100;
    }

    if (this.voice.micSource && this.voice.micGainNode && this.voice.audioCtx) {
      const nodes = {
        source: this.voice.micSource,
        highPass: this.voice.highPassFilter,
        presence: this.voice.presenceFilter,
        compressor: this.voice.compressorNode,
        micGain: this.voice.micGainNode,
        monitorGain: this.voice.monitorGain,
      };
      if (rewire) {
        this.wireDspChain(
          nodes,
          this.voice.captureNode,
          this.voice.audioCtx.destination,
          this.voice.monitorActive
        );
      } else {
        if (s.highPassHz > 0) {
          nodes.highPass.type = "highpass";
          nodes.highPass.frequency.value = s.highPassHz;
        } else {
          nodes.highPass.type = "allpass";
          nodes.highPass.frequency.value = 20;
        }
        nodes.presence.gain.value = s.presenceDb;
        nodes.micGain.gain.value = s.micGain / 100;
        nodes.monitorGain.gain.value = this.voice.monitorActive ? 0.7 : 0;
      }
    }

    const mon = this.voice.preCallMonitor;
    if (mon) {
      if (rewire) {
        this.wireDspChain(mon, mon.analyser, mon.ctx.destination, true);
      } else {
        if (s.highPassHz > 0) {
          mon.highPass.type = "highpass";
          mon.highPass.frequency.value = s.highPassHz;
        } else {
          mon.highPass.type = "allpass";
          mon.highPass.frequency.value = 20;
        }
        mon.presence.gain.value = s.presenceDb;
        mon.micGain.gain.value = s.micGain / 100;
        mon.monitorGain.gain.value = 0.7;
      }
    }
  }

  async toggleMicMonitor() {
    if (this.voice.inVoice) {
      if (this.voice.listenOnly || !this.voice.monitorGain) {
        this.showToast("Microphone test is unavailable in Listen-Only mode");
        return;
      }
      this.voice.monitorActive = !this.voice.monitorActive;
      this.voice.monitorGain.gain.value = this.voice.monitorActive ? 0.7 : 0;
      this.syncAudioSettingsUI();
      return;
    }

    if (this.voice.preCallMonitor) {
      this.stopPreCallMicMonitor();
    } else {
      await this.startPreCallMicMonitor();
    }
  }

  async startPreCallMicMonitor() {
    if (this.voice.preCallMonitor) return;
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      this.showToast("Microphone capture is unavailable in this browser context");
      return;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error("Web Audio API unsupported");
      const stream = await navigator.mediaDevices.getUserMedia(this.buildMicConstraints());
      const ctx = new AudioCtx();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      await this.applyOutputAudioDevice(ctx, false);
      const source = ctx.createMediaStreamSource(stream);
      const nodes = this.createMicDspNodes(ctx, source);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      this.wireDspChain(nodes, analyser, ctx.destination, true);

      const sampleBuf = new Float32Array(analyser.fftSize);
      const timer = setInterval(() => {
        if (!this.voice.preCallMonitor) return;
        analyser.getFloatTimeDomainData(sampleBuf);
        let sumSq = 0;
        for (let i = 0; i < sampleBuf.length; i++) {
          sumSq += sampleBuf[i] * sampleBuf[i];
        }
        const rmsInt16 = Math.round(Math.sqrt(sumSq / sampleBuf.length) * 32767);
        const gateThreshold = (this.audioSettings.noiseGate / 100) * 14000;
        const gated = this.audioSettings.noiseGate > 0 && rmsInt16 < gateThreshold;
        this.updateAudioMeterUi(rmsInt16, gated, "Testing");
      }, 65);

      this.voice.preCallMonitor = { ...nodes, ctx, stream, analyser, timer };
      this.voice.monitorActive = true;
      this.syncAudioSettingsUI();
      this.refreshAudioInputDevices();
    } catch (err) {
      this.stopPreCallMicMonitor();
      this.showToast(`Mic test error: ${err.message}`);
    }
  }

  stopPreCallMicMonitor() {
    const mon = this.voice.preCallMonitor;
    this.voice.preCallMonitor = null;
    if (!this.voice.inVoice) {
      this.voice.monitorActive = false;
    }
    if (mon) {
      if (mon.timer) clearInterval(mon.timer);
      for (const n of [
        mon.source,
        mon.highPass,
        mon.presence,
        mon.compressor,
        mon.micGain,
        mon.monitorGain,
        mon.analyser,
      ]) {
        try {
          n?.disconnect();
        } catch {
          // ignore
        }
      }
      if (mon.stream) {
        for (const t of mon.stream.getTracks()) {
          try {
            t.stop();
          } catch {
            // ignore
          }
        }
      }
      try {
        mon.ctx?.close();
      } catch {
        // ignore
      }
    }
    this.updateAudioMeterUi(0, false, "Idle");
    this.syncAudioSettingsUI();
  }

  updateAudioMeterUi(rmsInt16, gated, activeLabel = "Live") {
    const fill = this.el["audio-mic-meter-fill"];
    const status = this.el["audio-mic-meter-status"];
    if (!fill && !status) return;
    // Exact 1:1 alignment with Rust VoiceCaptureDsp48k gate open_threshold:
    // noiseGate max 35% -> 0.35 * 14000 = 4900 RMS Int16 -> 100% bar width.
    const pct = Math.min(100, Math.round((rmsInt16 / 4900) * 100));
    const isHot = !gated && pct > 85;
    if (fill) {
      fill.style.width = `${pct}%`;
      fill.classList.toggle("is-gated", Boolean(gated));
      fill.classList.toggle("is-hot", isHot);
    }
    if (status) {
      if (!this.voice.inVoice && !this.voice.preCallMonitor) {
        status.textContent = "Idle — click Test Mic";
        status.className = "audio-meter-status";
      } else if (this.voice.inVoice && (this.voice.muted || this.voice.listenOnly)) {
        status.textContent = this.voice.listenOnly ? "Listen-Only" : "Muted";
        status.className = "audio-meter-status";
      } else if (gated) {
        status.textContent = "Blocked (too quiet)";
        status.className = "audio-meter-status is-gated";
      } else if (isHot) {
        status.textContent = "Too loud!";
        status.className = "audio-meter-status is-hot";
      } else {
        status.textContent = activeLabel === "Testing" ? "Hearing you" : "Transmitting";
        status.className = "audio-meter-status is-live";
      }
    }
  }

  /* ================= Real-Time Multi-Peer E2EE Voice Chat ================= */

  attachVoiceDataChannel(peerId, voiceDc) {
    if (!voiceDc) return;
    voiceDc.binaryType = "arraybuffer";
    const incomingTransport = normalizeTransportKind(voiceDc.transport);
    const prev = this.voiceChannels.get(peerId);
    // During a background Direct P2P upgrade probe, keep the active open voice channel alive
    // until the new WebRTC voice channel actually opens so voice never drops mid-call.
    if (prev && prev !== voiceDc && prev.readyState === "open" && voiceDc.readyState !== "open") {
      voiceDc.onopen = () => {
        if (voiceDc.readyState === "open") {
          this.attachVoiceDataChannel(peerId, voiceDc);
        }
      };
      return;
    }
    if (prev && prev !== voiceDc) {
      const prevTransport = normalizeTransportKind(prev.transport);
      // Never downgrade an open higher-priority voice channel (Direct > Peer-Hop > Relay)
      if (!canReplaceTransport(prevTransport, incomingTransport) && prev.readyState === "open") {
        try {
          voiceDc.close();
        } catch {
          // ignore
        }
        return;
      }
      try {
        prev.onmessage = null;
        prev.onclose = null;
        prev.onerror = null;
        prev.close();
      } catch {
        // ignore
      }
    }
    this.voiceChannels.set(peerId, voiceDc);
    const direct = this.directPeers.get(peerId);
    if (direct && canReplaceTransport(normalizeTransportKind(direct.transport), incomingTransport)) {
      direct.voiceDc = voiceDc;
    }

    voiceDc.onmessage = (ev) => {
      this.handleIncomingVoicePacket(peerId, ev.data);
    };
    voiceDc.onclose = () => {
      if (this.voiceChannels.get(peerId) === voiceDc) {
        this.voiceChannels.delete(peerId);
      }
    };
    voiceDc.onerror = () => {
      // Unordered channel errors are non-fatal; close handler cleans up if needed
    };
  }

  async probeVoiceOpusSupport() {
    this.voice.opusSupported = false;
    this.voice.opusUseRichConfig = false;
    if (
      typeof AudioEncoder !== "function" ||
      typeof AudioDecoder !== "function" ||
      typeof AudioData !== "function" ||
      typeof EncodedAudioChunk !== "function" ||
      typeof AudioEncoder.isConfigSupported !== "function" ||
      typeof AudioDecoder.isConfigSupported !== "function"
    ) {
      return false;
    }
    try {
      const decSupport = await AudioDecoder.isConfigSupported({
        codec: "opus",
        sampleRate: VOICE_HD_SAMPLE_RATE,
        numberOfChannels: 1,
      });
      if (!decSupport || !decSupport.supported) {
        return false;
      }
      const richCfg = {
        codec: "opus",
        sampleRate: VOICE_HD_SAMPLE_RATE,
        numberOfChannels: 1,
        bitrate: VOICE_OPUS_BITRATE_DIRECT,
        bitrateMode: "variable",
        opus: {
          frameDuration: 20000,
          application: "audio",
          complexity: 8,
          useinbandfec: true,
        },
      };
      try {
        const richSupport = await AudioEncoder.isConfigSupported(richCfg);
        if (richSupport && richSupport.supported) {
          this.voice.opusSupported = true;
          this.voice.opusUseRichConfig = true;
          return true;
        }
      } catch {
        // Older WebCodecs implementations may reject nested opus options; fall through to basic config
      }
      const basicSupport = await AudioEncoder.isConfigSupported({
        codec: "opus",
        sampleRate: VOICE_HD_SAMPLE_RATE,
        numberOfChannels: 1,
        bitrate: VOICE_OPUS_BITRATE_DIRECT,
      });
      if (basicSupport && basicSupport.supported) {
        this.voice.opusSupported = true;
        this.voice.opusUseRichConfig = false;
        return true;
      }
    } catch {
      this.voice.opusSupported = false;
    }
    return false;
  }

  getLocalVoiceCodec() {
    return this.voice.opusSupported ? "opus48" : "adpcm16";
  }

  recordPeerVoiceCodec(peerId, codec) {
    if (!peerId) return;
    const normalized = codec === "opus48" ? "opus48" : "adpcm16";
    this.peerVoiceCodec.set(peerId, normalized);
  }

  getPeerVoiceCodec(peerId) {
    const known = this.peerVoiceCodec.get(peerId);
    if (known) return known;
    const peerInfo = this.status?.peers?.find((p) => p.peerId === peerId);
    if (peerInfo?.isBot) return "adpcm16";
    return this.voice.opusSupported ? "opus48" : "adpcm16";
  }

  computeDesiredOpusBitrate() {
    const voicePeers = (this.status?.peers || []).filter((p) => p.inVoice);
    let anyOpusOnRelay = false;
    for (const p of voicePeers) {
      if (this.getPeerVoiceCodec(p.peerId) !== "opus48") continue;
      const direct = this.directPeers.get(p.peerId);
      if (direct && direct.transport === "relay") {
        anyOpusOnRelay = true;
        break;
      }
    }
    if (anyOpusOnRelay) return VOICE_OPUS_BITRATE_RELAY;
    if (this.audioSettings.preset === "raw") return VOICE_OPUS_BITRATE_RAW;
    return VOICE_OPUS_BITRATE_DIRECT;
  }

  updateVoiceCodecMeta() {
    const el = this.el["voice-codec-meta"];
    if (!el) return;
    if (!this.voice.opusSupported) {
      el.textContent = "End-to-end encrypted · 16 kHz ADPCM (fallback)";
      return;
    }
    const bitrate = this.voice.opusEncoderBitrate || this.computeDesiredOpusBitrate();
    const kbps = Math.round(bitrate / 1000);
    const suffix = bitrate === VOICE_OPUS_BITRATE_RELAY ? " (Relay)" : "";
    el.textContent = `End-to-end encrypted · 48 kHz Opus · ${kbps} kbps${suffix}`;
  }

  ensureVoiceAudioContext() {
    if (!this.voice.audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) {
        throw new Error("Web Audio API is not supported in this browser.");
      }
      let ctx;
      try {
        ctx = new AudioCtx({
          latencyHint: "interactive",
          sampleRate: VOICE_HD_SAMPLE_RATE,
        });
      } catch {
        try {
          ctx = new AudioCtx({ latencyHint: "interactive" });
        } catch {
          ctx = new AudioCtx();
        }
      }
      const masterGain = ctx.createGain();
      masterGain.gain.value = this.voice.deafened ? 0 : this.audioSettings.outputGain / 100;

      // Transparent brickwall safety limiter prevents multi-speaker digital clipping
      let masterLimiter = null;
      if (typeof ctx.createDynamicsCompressor === "function") {
        masterLimiter = ctx.createDynamicsCompressor();
        masterLimiter.threshold.value = -2.0;
        masterLimiter.knee.value = 6.0;
        masterLimiter.ratio.value = 12.0;
        masterLimiter.attack.value = 0.002;
        masterLimiter.release.value = 0.06;
        masterGain.connect(masterLimiter);
        masterLimiter.connect(ctx.destination);
      } else {
        masterGain.connect(ctx.destination);
      }

      this.voice.audioCtx = ctx;
      this.voice.masterGain = masterGain;
      this.voice.masterLimiter = masterLimiter;
      this.voice.workletsLoaded = false;
      this.voice.workletsLoadingPromise = null;
      if (this.audioSettings.outputDeviceId) {
        this.applyOutputAudioDevice(ctx, false);
      }
    }
    if (this.voice.audioCtx.state === "suspended") {
      this.voice.audioCtx.resume().catch(() => {});
    }
    return this.voice.audioCtx;
  }

  async ensureVoiceWorkletsLoaded(ctx) {
    if (!ctx || !ctx.audioWorklet || typeof AudioWorkletNode !== "function") {
      return false;
    }
    if (this.voice.workletsLoaded && this.voice.audioCtx === ctx) {
      return true;
    }
    if (this.voice.workletsLoadingPromise) {
      return this.voice.workletsLoadingPromise;
    }
    this.voice.workletsLoadingPromise = (async () => {
      try {
        const blob = new Blob([VOICE_WORKLETS_CODE], { type: "application/javascript" });
        const url = URL.createObjectURL(blob);
        try {
          await ctx.audioWorklet.addModule(url);
        } finally {
          URL.revokeObjectURL(url);
        }
        if (this.voice.audioCtx === ctx) {
          this.voice.workletsLoaded = true;
          return true;
        }
        return false;
      } catch {
        return false;
      } finally {
        this.voice.workletsLoadingPromise = null;
      }
    })();
    return this.voice.workletsLoadingPromise;
  }

  _recordRateSample(win, bytes, now = performance.now()) {
    win.push([now, bytes]);
    const cutoff = now - 1000;
    while (win.length > 0 && win[0][0] < cutoff) {
      win.shift();
    }
    if (win.length > 160) {
      win.splice(0, win.length - 160);
    }
  }

  _computeRateWindow(win, now = performance.now()) {
    if (!win || win.length === 0) return { kbps: 0, pps: 0 };
    const cutoff = now - 1000;
    while (win.length > 0 && win[0][0] < cutoff) {
      win.shift();
    }
    if (win.length === 0) return { kbps: 0, pps: 0 };
    let bytes = 0;
    for (let i = 0; i < win.length; i++) {
      bytes += win[i][1];
    }
    return {
      kbps: Math.round(((bytes * 8) / 1000) * 10) / 10,
      pps: win.length,
    };
  }

  _attachPlaybackWorklet(ctx, mixer, isRelayed) {
    if (mixer.playbackNode || !this.voice.workletsLoaded || typeof AudioWorkletNode !== "function") {
      return Boolean(mixer.playbackNode);
    }
    try {
      const node = new AudioWorkletNode(ctx, "p2p-voice-playback", {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [1],
      });
      node.port.onmessage = (ev) => {
        const msg = ev.data;
        if (msg && msg.type === "stats") {
          mixer.workletStats = msg;
        }
      };
      node.connect(mixer.gainNode);
      node.port.postMessage({
        type: "config",
        targetMs: isRelayed ? 60 : 20,
        startMs: isRelayed ? 100 : 26,
        maxMs: isRelayed ? 420 : 150,
      });
      mixer.playbackNode = node;
      mixer.isRelayed = Boolean(isRelayed);
      return true;
    } catch {
      return false;
    }
  }

  ensurePeerVoiceMixer(peerId) {
    let mixer = this.voice.peerMixers.get(peerId);
    if (!mixer) {
      const ctx = this.ensureVoiceAudioContext();
      const gainNode = ctx.createGain();
      gainNode.gain.value = 1.0;
      gainNode.connect(this.voice.masterGain);
      const direct = this.directPeers.get(peerId);
      const isRelayed = direct?.transport === "relay";
      mixer = {
        gainNode,
        playbackNode: null,
        opusDecoder: null,
        codec: this.getPeerVoiceCodec(peerId),
        isRelayed: Boolean(isRelayed),
        volume: 1.0,
        muted: false,
        nextPlayTime: 0,
        rms: 0,
        peakRms: 0,
        smoothLevel: 0,
        lastAudioAt: 0,
        packetsReceived: 0,
        decodedFrames: 0,
        workletStats: null,
        rxWindow: [],
        lastPktBytes: 0,
        lastTsSamples: null,
        lastTsAt: 0,
        lostFrames: 0,
        decodeErrors: 0,
      };
      this._attachPlaybackWorklet(ctx, mixer, isRelayed);
      this.voice.peerMixers.set(peerId, mixer);
    }
    return mixer;
  }

  disposePeerVoiceMixer(peerId) {
    const mixer = this.voice.peerMixers.get(peerId);
    if (!mixer) return;
    if (mixer.opusDecoder) {
      try {
        if (mixer.opusDecoder.state !== "closed") {
          mixer.opusDecoder.close();
        }
      } catch {
        // ignore
      }
      mixer.opusDecoder = null;
    }
    if (mixer.playbackNode) {
      try {
        mixer.playbackNode.port.postMessage({ type: "reset" });
        mixer.playbackNode.disconnect();
      } catch {
        // ignore
      }
      mixer.playbackNode = null;
    }
    try {
      mixer.gainNode.disconnect();
    } catch {
      // ignore
    }
    this.voice.peerMixers.delete(peerId);
  }

  _buildOpusEncoderConfig(bitrate) {
    if (this.voice.opusUseRichConfig) {
      return {
        codec: "opus",
        sampleRate: VOICE_HD_SAMPLE_RATE,
        numberOfChannels: 1,
        bitrate,
        bitrateMode: "variable",
        opus: {
          frameDuration: 20000,
          application: "audio",
          complexity: 8,
          useinbandfec: true,
        },
      };
    }
    return {
      codec: "opus",
      sampleRate: VOICE_HD_SAMPLE_RATE,
      numberOfChannels: 1,
      bitrate,
    };
  }

  ensureLocalOpusEncoder() {
    if (!this.voice.opusSupported) return null;
    const desiredBitrate = this.computeDesiredOpusBitrate();
    let enc = this.voice.opusEncoder;

    if (enc && enc.state === "configured") {
      if (this.voice.opusEncoderBitrate !== desiredBitrate) {
        try {
          enc.configure(this._buildOpusEncoderConfig(desiredBitrate));
          this.voice.opusEncoderBitrate = desiredBitrate;
          this.updateVoiceCodecMeta();
        } catch {
          // keep current bitrate if live reconfigure unsupported
        }
      }
      return enc;
    }

    if (enc) {
      try {
        if (enc.state !== "closed") enc.close();
      } catch {
        // ignore
      }
      this.voice.opusEncoder = null;
    }

    try {
      this.voice.opusPendingMeta = [];
      enc = new AudioEncoder({
        output: (chunk) => {
          this._onEncodedOpusChunk(chunk);
        },
        error: () => {
          this.voice.opusEncoder = null;
          this.voice.opusEncoderBitrate = 0;
          this.voice.opusPendingMeta = [];
        },
      });
      enc.configure(this._buildOpusEncoderConfig(desiredBitrate));
      this.voice.opusEncoder = enc;
      this.voice.opusEncoderBitrate = desiredBitrate;
      this.updateVoiceCodecMeta();
      return enc;
    } catch {
      this.voice.opusEncoder = null;
      this.voice.opusEncoderBitrate = 0;
      return null;
    }
  }

  _onEncodedOpusChunk(chunk) {
    if (!this.voice.inVoice || this.voice.muted || !this.wasm || !chunk || chunk.byteLength === 0) {
      return;
    }
    let meta = null;
    const queue = this.voice.opusPendingMeta;
    if (queue.length > 0) {
      const idx = queue.findIndex((m) => m.tsUs === chunk.timestamp);
      if (idx >= 0) {
        meta = queue.splice(0, idx + 1)[idx];
      } else {
        meta = queue.shift();
      }
    }
    const rms = meta ? meta.rms : this.voice.localRms;
    const tsSamples = meta ? meta.tsSamples : 0;

    const totalLen = VOICE_V2_HEADER_BYTES + chunk.byteLength;
    let buf = this.voice.opusTxBuf;
    if (!buf || buf.length < totalLen) {
      buf = new Uint8Array(Math.max(2048, totalLen));
      this.voice.opusTxBuf = buf;
    }
    const clampedRms = Math.min(65535, rms) | 0;
    const tsU32 = tsSamples >>> 0;
    buf[0] = VOICE_V2_CODEC_OPUS48;
    buf[1] = 48;
    buf[2] = clampedRms & 0xff;
    buf[3] = (clampedRms >>> 8) & 0xff;
    buf[4] = tsU32 & 0xff;
    buf[5] = (tsU32 >>> 8) & 0xff;
    buf[6] = (tsU32 >>> 16) & 0xff;
    buf[7] = (tsU32 >>> 24) & 0xff;
    try {
      chunk.copyTo(buf.subarray(VOICE_V2_HEADER_BYTES, totalLen));
    } catch {
      return;
    }

    const packets = this.wasm.sealVoiceRaw(buf.subarray(0, totalLen));
    const nowPerf = performance.now();
    for (const { peerId, data } of packets) {
      if (this.getPeerVoiceCodec(peerId) !== "opus48") continue;
      const vdc = this.voiceChannels.get(peerId);
      if (vdc && vdc.readyState === "open" && vdc.bufferedAmount < 16384) {
        try {
          vdc.send(data);
          this._recordRateSample(this.voice.txWindow, data.byteLength, nowPerf);
          this.recordTopologyPacket(peerId, "tx", "voice", data.byteLength);
        } catch {
          this.voice.txDropped += 1;
        }
      } else if (vdc && vdc.readyState === "open") {
        this.voice.txDropped += 1;
      }
    }
  }

  ensurePeerOpusDecoder(peerId, mixer) {
    if (!this.voice.opusSupported) return null;
    if (mixer.opusDecoder && mixer.opusDecoder.state === "configured") {
      return mixer.opusDecoder;
    }
    if (mixer.opusDecoder) {
      try {
        if (mixer.opusDecoder.state !== "closed") mixer.opusDecoder.close();
      } catch {
        // ignore
      }
      mixer.opusDecoder = null;
    }
    try {
      const dec = new AudioDecoder({
        output: (audioData) => {
          try {
            if (!this.voice.inVoice || !this.voice.audioCtx) return;
            const liveMixer = this.voice.peerMixers.get(peerId);
            if (!liveMixer || this.voice.deafened || liveMixer.muted) return;
            const float32 = extractFloat32FromAudioData(audioData);
            const rate = audioData.sampleRate || VOICE_HD_SAMPLE_RATE;
            liveMixer.decodedFrames += 1;
            // V2 header already supplies exact Rust-computed RMS; only scan PCM on main thread as fallback
            if (liveMixer.rms === 0) {
              const decRms = computeFloat32RmsI16Scale(float32);
              if (decRms > 0) {
                liveMixer.rms = decRms;
              }
            }
            const direct = this.directPeers.get(peerId);
            const isRelayed = direct?.transport === "relay";
            this._pushDecodedPcmToMixer(liveMixer, float32, rate, isRelayed);
          } catch {
            // ignore frame extraction error
          } finally {
            try {
              audioData.close();
            } catch {
              // ignore
            }
          }
        },
        error: () => {
          const liveMixer = this.voice.peerMixers.get(peerId);
          if (liveMixer) {
            liveMixer.decodeErrors = (liveMixer.decodeErrors || 0) + 1;
            if (liveMixer.opusDecoder === dec) {
              liveMixer.opusDecoder = null;
            }
          }
        },
      });
      dec.configure({
        codec: "opus",
        sampleRate: VOICE_HD_SAMPLE_RATE,
        numberOfChannels: 1,
      });
      mixer.opusDecoder = dec;
      return dec;
    } catch {
      mixer.opusDecoder = null;
      return null;
    }
  }

  _pushDecodedPcmToMixer(mixer, float32, sampleRate, isRelayed) {
    const ctx = this.voice.audioCtx;
    if (!ctx || !float32 || float32.length === 0) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (!mixer.playbackNode && this.voice.workletsLoaded) {
      this._attachPlaybackWorklet(ctx, mixer, isRelayed);
    }
    if (mixer.playbackNode) {
      if (mixer.isRelayed !== Boolean(isRelayed)) {
        mixer.isRelayed = Boolean(isRelayed);
        mixer.playbackNode.port.postMessage({
          type: "config",
          targetMs: isRelayed ? 60 : 20,
          startMs: isRelayed ? 100 : 26,
          maxMs: isRelayed ? 420 : 150,
        });
      }
      mixer.playbackNode.port.postMessage(
        { type: "pcm", samples: float32, rate: sampleRate },
        [float32.buffer]
      );
      return;
    }

    // Fallback when AudioWorklet is unavailable: soft-edged AudioBufferSourceNode
    const len = float32.length;
    const edge = Math.min(32, Math.floor(len / 8));
    const buf = ctx.createBuffer(1, len, sampleRate);
    const ch = buf.getChannelData(0);
    ch.set(float32);
    for (let i = 0; i < edge; i++) {
      const w = i / edge;
      ch[i] *= w;
      ch[len - 1 - i] *= w;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(mixer.gainNode);
    const now = ctx.currentTime;
    const targetBufferSec = isRelayed ? 0.11 : 0.032;
    const maxDriftSec = isRelayed ? 0.42 : 0.16;
    if (mixer.nextPlayTime < now + 0.004 || mixer.nextPlayTime > now + maxDriftSec) {
      mixer.nextPlayTime = now + targetBufferSec;
    }
    src.start(mixer.nextPlayTime);
    mixer.nextPlayTime += buf.duration;
  }

  async joinVoiceChat({ listenOnly = false } = {}) {
    if (this.voice.inVoice) return;
    this.stopPreCallMicMonitor();
    this.el["btn-voice-join"].disabled = true;
    this.el["btn-voice-listen"].disabled = true;
    this.el["voice-notice"].classList.add("hidden");

    try {
      const ctx = this.ensureVoiceAudioContext();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      // Register both capture & playback AudioWorkletProcessors once per AudioContext
      // (ensures Listen-Only mode also gets the smooth off-main-thread playback jitter buffer)
      await this.ensureVoiceWorkletsLoaded(ctx);

      let micStream = null;
      let effectiveListenOnly = listenOnly;

      if (!listenOnly) {
        if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
          throw new Error("Microphone capture is unavailable in this browser context. Try Listen Only.");
        }
        micStream = await navigator.mediaDevices.getUserMedia(this.buildMicConstraints());
      }

      this.voice.micStream = micStream;
      this.voice.listenOnly = effectiveListenOnly;
      this.voice.muted = effectiveListenOnly;
      this.voice.deafened = false;
      this.voice.inVoice = true;
      this.voice.monitorActive = false;
      this.voice.localRms = 0;
      this.voice.rawMicRms = 0;
      this.voice.peakMicRms = 0;
      this.voice.localSmoothLevel = 0;
      this.voice.localSpeakingAt = 0;
      this.voice.txWindow = [];
      this.voice.txKbps = 0;
      this.voice.txPps = 0;
      this.voice.txDropped = 0;
      this.voice.gateClosed = false;
      this.voice.opusTxSampleCounter = 0;
      this.voice.opusPendingMeta = [];
      this.voice.meterTicks = 0;

      if (this.voice.masterGain) {
        this.voice.masterGain.gain.value = this.audioSettings.outputGain / 100;
      }

      if (micStream) {
        await this.startMicCaptureGraph(ctx, micStream);
        this.refreshAudioInputDevices();
        // Granting mic permission unmasks real LAN host(ipv4) ICE candidates on same-WiFi networks
        if (this.activeRoom && this.roomRendezvous) {
          if (this.directPeers.size === 0 && this.roomDialing.size === 0) {
            this.announceRoomHello(true);
          } else {
            this.tryBackgroundDirectUpgrades(Date.now(), true);
          }
        }
      }

      const res = this.wasm.call({
        cmd: "set_voice_state",
        inVoice: true,
        muted: this.voice.muted,
      });
      this.status = res.status;
      this.executeActions(res.actions);

      if (!this.voice.meterTimer) {
        this.voice.meterTimer = setInterval(() => this.updateVoiceMeters(), 70);
      }

      this.updateVoiceCodecMeta();
      this.syncAudioSettingsUI();
      this.renderAll();
      this.uiSounds?.play("self_join");
      this.showToast(
        effectiveListenOnly
          ? "Joined voice channel (listen-only)"
          : this.voice.opusSupported
            ? "Joined voice channel (48 kHz Opus HD)"
            : "Joined voice channel"
      );
    } catch (err) {
      this.cleanupVoiceAudioResources();
      this.voice.inVoice = false;
      this.showNotice(
        "voice-notice",
        "warn",
        `Could not start microphone: ${err.message}. You can still click "Listen Only" to hear peers.`
      );
      this.addTelemetry("error", `Voice join error: ${err.message}`);
    } finally {
      this.el["btn-voice-join"].disabled = false;
      this.el["btn-voice-listen"].disabled = false;
    }
  }

  teardownMicCaptureGraph() {
    if (this.voice.captureNode) {
      try {
        if (this.voice.captureNode.port) {
          this.voice.captureNode.port.onmessage = null;
        }
        this.voice.captureNode.disconnect();
      } catch {
        // ignore
      }
      this.voice.captureNode = null;
    }
    for (const key of [
      "micSource",
      "highPassFilter",
      "presenceFilter",
      "compressorNode",
      "micGainNode",
      "monitorGain",
      "silentGain",
    ]) {
      if (this.voice[key]) {
        try {
          this.voice[key].disconnect();
        } catch {
          // ignore
        }
        this.voice[key] = null;
      }
    }
  }

  async startMicCaptureGraph(ctx, micStream) {
    const source = ctx.createMediaStreamSource(micStream);
    const dspNodes = this.createMicDspNodes(ctx, source);
    const silentGain = ctx.createGain();
    silentGain.gain.value = 0;
    silentGain.connect(ctx.destination);

    this.voice.micSource = dspNodes.source;
    this.voice.highPassFilter = dspNodes.highPass;
    this.voice.presenceFilter = dspNodes.presence;
    this.voice.compressorNode = dspNodes.compressor;
    this.voice.micGainNode = dspNodes.micGain;
    this.voice.monitorGain = dspNodes.monitorGain;
    this.voice.silentGain = silentGain;

    // Prefer modern off-main-thread AudioWorkletProcessor; fall back to ScriptProcessorNode cleanly
    let workletOk = false;
    const loaded = await this.ensureVoiceWorkletsLoaded(ctx);
    if (loaded && typeof AudioWorkletNode === "function") {
      try {
        const workletNode = new AudioWorkletNode(ctx, "p2p-voice-capture");
        workletNode.port.onmessage = (ev) => {
          if (ev.data instanceof Float32Array) {
            this.onCapturedFloat32Frame(ev.data);
          } else if (ev.data && ev.data.buffer) {
            this.onCapturedFloat32Frame(new Float32Array(ev.data.buffer));
          }
        };
        this.wireDspChain(dspNodes, workletNode, ctx.destination, this.voice.monitorActive);
        workletNode.connect(silentGain);
        this.voice.captureNode = workletNode;
        workletOk = true;
      } catch {
        workletOk = false;
      }
    }

    if (!workletOk && typeof ctx.createScriptProcessor === "function") {
      const proc = ctx.createScriptProcessor(1024, 1, 1);
      const step = ctx.sampleRate / VOICE_HD_SAMPLE_RATE;
      const ringCap = 8192;
      const ringMask = ringCap - 1;
      const ring = new Float32Array(ringCap);
      let writeIdx = 0;
      let readPos = 0;
      const frame = new Float32Array(VOICE_HD_FRAME_SAMPLES);
      let frameIdx = 0;

      proc.onaudioprocess = (ev) => {
        if (!this.voice.inVoice) return;
        const ch = ev.inputBuffer.getChannelData(0);
        for (let i = 0; i < ch.length; i++) {
          ring[writeIdx & ringMask] = ch[i];
          writeIdx++;
        }
        while (readPos + 1 < writeIdx) {
          const idx = Math.floor(readPos);
          const frac = readPos - idx;
          const s0 = ring[idx & ringMask];
          const s1 = ring[(idx + 1) & ringMask];
          frame[frameIdx++] = s0 + (s1 - s0) * frac;
          readPos += step;
          if (frameIdx >= VOICE_HD_FRAME_SAMPLES) {
            this.onCapturedFloat32Frame(frame.slice());
            frameIdx = 0;
          }
        }
        if (readPos > 1048576) {
          const shift = Math.floor(readPos / ringCap) * ringCap;
          readPos -= shift;
          writeIdx -= shift;
        }
      };
      this.wireDspChain(dspNodes, proc, ctx.destination, this.voice.monitorActive);
      proc.connect(silentGain);
      this.voice.captureNode = proc;
    }
  }

  onCapturedFloat32Frame(float32Pcm) {
    if (!this.voice.inVoice || !this.wasm || !float32Pcm || float32Pcm.length === 0) return;

    // Partition active voice peers into HD 48 kHz Opus (V2) vs legacy/bot 16 kHz ADPCM (V1)
    const remoteVoicePeers = (this.status?.peers || []).filter((p) => p.inVoice);
    let needOpusV2 = false;
    let needAdpcmV1 = false;
    for (const p of remoteVoicePeers) {
      if (this.voice.opusSupported && this.getPeerVoiceCodec(p.peerId) === "opus48") {
        needOpusV2 = true;
      } else {
        needAdpcmV1 = true;
      }
    }

    let opusEnc = null;
    if (needOpusV2) {
      opusEnc = this.ensureLocalOpusEncoder();
      if (!opusEnc || opusEnc.state !== "configured") {
        needOpusV2 = false;
        needAdpcmV1 = remoteVoicePeers.length > 0;
      }
    }

    // Execute full 48 kHz capture DSP in compiled safe Rust WASM:
    // DC blocker -> RMS meter -> smooth hysteresis noise gate (5ms fade-in / 280ms hold /
    // 20ms cosine fade-out) -> soft-knee peak safety limiter -> optional 15-tap FIR + V1 ADPCM E2EE
    const dsp = this.wasm.processCapture48k(float32Pcm, {
      gatePct: this.audioSettings.noiseGate,
      needV1: needAdpcmV1,
      returnProcessed48k: needOpusV2,
    });

    this.voice.rawMicRms = dsp.rawRms || 0;
    this.voice.peakMicRms = Math.max(
      this.voice.rawMicRms,
      Math.round((this.voice.peakMicRms || 0) * 0.88)
    );
    this.voice.gateClosed = dsp.gated;
    if (this.voice.settingsOpen) {
      this.updateAudioMeterUi(dsp.rawRms, dsp.gated, "Live");
    }

    if (dsp.gated || this.voice.muted) {
      this.voice.localRms = 0;
      return;
    }

    const activeRms = dsp.activeRms;
    this.voice.localRms = activeRms;
    if (activeRms > 220) {
      this.voice.localSpeakingAt = Date.now();
    }

    if (remoteVoicePeers.length === 0) {
      return;
    }

    let v1Packets = dsp.v1Packets || [];
    let sendV1ToOpusFallback = !needOpusV2;

    // Fast path 1: Studio 48 kHz Opus V2 via native browser WebCodecs + Rust ChaCha20-Poly1305 AEAD
    if (needOpusV2 && opusEnc && dsp.processed48k && dsp.processed48k.length > 0) {
      if (opusEnc.encodeQueueSize <= 4) {
        const processed = dsp.processed48k;
        const tsSamples = this.voice.opusTxSampleCounter >>> 0;
        const tsUs = Math.round((this.voice.opusTxSampleCounter * 1_000_000) / VOICE_HD_SAMPLE_RATE);
        this.voice.opusTxSampleCounter += processed.length;
        if (this.voice.opusPendingMeta.length >= 12) {
          this.voice.opusPendingMeta.shift();
        }
        this.voice.opusPendingMeta.push({ tsUs, tsSamples, rms: activeRms });
        let audioData = null;
        try {
          audioData = new AudioData({
            format: "f32-planar",
            sampleRate: VOICE_HD_SAMPLE_RATE,
            numberOfFrames: processed.length,
            numberOfChannels: 1,
            timestamp: tsUs,
            data: processed,
          });
          opusEnc.encode(audioData);
        } catch {
          sendV1ToOpusFallback = true;
          if (v1Packets.length === 0) {
            const fallbackDsp = this.wasm.processCapture48k(processed, {
              gatePct: 0,
              needV1: true,
              returnProcessed48k: false,
            });
            v1Packets = fallbackDsp.v1Packets || [];
          }
        } finally {
          if (audioData) {
            try {
              audioData.close();
            } catch {
              // ignore
            }
          }
        }
      } else {
        this.voice.txDropped += 1;
      }
    }

    // Fast path 2: Anti-aliased 16 kHz V1 ADPCM (downsampled & E2EE sealed in Rust) for bots/legacy peers
    if (v1Packets.length > 0) {
      const nowPerf = performance.now();
      for (const { peerId, data } of v1Packets) {
        if (!sendV1ToOpusFallback && this.getPeerVoiceCodec(peerId) === "opus48") continue;
        const vdc = this.voiceChannels.get(peerId);
        if (vdc && vdc.readyState === "open" && vdc.bufferedAmount < 16384) {
          try {
            vdc.send(data);
            this._recordRateSample(this.voice.txWindow, data.byteLength, nowPerf);
            this.recordTopologyPacket(peerId, "tx", "voice", data.byteLength);
          } catch {
            this.voice.txDropped += 1;
          }
        } else if (vdc && vdc.readyState === "open") {
          this.voice.txDropped += 1;
        }
      }
    }
  }

  handleIncomingVoicePacket(peerId, rawData) {
    const direct = this.directPeers.get(peerId);
    if (direct) {
      direct.lastActivityMs = Date.now();
    }

    const processBytes = (pktBytes) => {
      if (!pktBytes || pktBytes.byteLength < 4) return;

      // Binary "PH" v1 Peer-Hop Voice envelope: unwrap for destination or forward as mediator
      // (runs BEFORE `if (!this.voice.inVoice)` so chat-only mediators still forward E2EE voice!)
      if (!this._inPeerHopVoiceUnwrap && isPeerHopVoicePacket(pktBytes)) {
        const ph = decodePeerHopVoicePacket(pktBytes);
        if (!ph) return;
        const selfId = this.status?.peerId;
        if (!selfId) return;
        if (ph.dstPeerId === selfId) {
          const vPeer = this.directPeers.get(ph.srcPeerId);
          if (!vPeer || vPeer.superseded) return;
          this.recordTopologyPacket(peerId, "rx", "voice", pktBytes.byteLength);
          this._inPeerHopVoiceUnwrap = true;
          try {
            this.handleIncomingVoicePacket(ph.srcPeerId, ph.payload);
          } finally {
            this._inPeerHopVoiceUnwrap = false;
          }
          return;
        }
        // Mediator forwarding: anti-spoof + direct-only + TTL decrement (prevents routing loops)
        if (!direct || direct.transport !== "direct" || ph.srcPeerId !== peerId || ph.ttl === 0 || ph.dstPeerId === peerId) {
          return;
        }
        const dstEntry = this.directPeers.get(ph.dstPeerId);
        if (!dstEntry || dstEntry.superseded || dstEntry.transport !== "direct") return;
        const dstVdc = this.voiceChannels.get(ph.dstPeerId);
        if (
          !dstVdc ||
          dstVdc.readyState !== "open" ||
          normalizeTransportKind(dstVdc.transport) !== "direct" ||
          (dstVdc.bufferedAmount || 0) >= 24576
        ) {
          return;
        }
        const fwd = decrementPeerHopVoiceTtl(pktBytes);
        if (!fwd) return;
        try {
          dstVdc.send(fwd);
          this.recordTopologyPacket(peerId, "rx", "voice", pktBytes.byteLength);
          this.recordTopologyPacket(ph.dstPeerId, "tx", "voice", fwd.byteLength);
        } catch {
          // drop voice packet cleanly on transient congestion
        }
        return;
      }

      if (!this.voice.inVoice || !this.wasm) return;
      const isRelayed = direct?.transport === "relay";

      // V2 High-Definition E2EE packet ("V2": 48 kHz Opus or Lossless 16/24/48 kHz PCM16)
      if (pktBytes[0] === 0x56 && pktBytes[1] === 0x32) {
        const plain = this.wasm.openVoiceRaw(peerId, pktBytes);
        if (!plain || plain.byteLength <= VOICE_V2_HEADER_BYTES) return;
        const codecId = plain[0];

        if (codecId === VOICE_V2_CODEC_PCM16) {
          // IMPORTANT: Do NOT call recordPeerVoiceCodec(peerId, "opus48") here!
          // Keep the peer's negotiated TX codec unchanged (e.g. "adpcm16" for bots)
          // so browser mic capture stays on 16 kHz V1 ADPCM for Wyoming wake-word/STT.
          const decoded = decodeVoiceV2Pcm16Payload(plain);
          if (!decoded) return;

          const mixer = this.ensurePeerVoiceMixer(peerId);
          const nowPerf = performance.now();
          const frameSamples = Math.max(160, Math.round(decoded.sampleRate * 0.02));
          if (mixer.lastTsSamples !== null && nowPerf - mixer.lastTsAt < 260) {
            const delta = (decoded.tsSamples - mixer.lastTsSamples) | 0;
            if (delta > frameSamples * 1.5 && delta < frameSamples * 25) {
              mixer.lostFrames += Math.max(0, Math.round(delta / frameSamples) - 1);
            } else if (delta < 0 && delta > -frameSamples * 25) {
              mixer.lostFrames = Math.max(0, mixer.lostFrames - 1);
            }
          }
          if (
            mixer.lastTsSamples === null ||
            ((decoded.tsSamples - mixer.lastTsSamples) | 0) > 0 ||
            nowPerf - mixer.lastTsAt >= 260
          ) {
            mixer.lastTsSamples = decoded.tsSamples;
          }
          mixer.lastTsAt = nowPerf;
          const prevCodec = mixer.codec;
          mixer.codec = decoded.codec;
          mixer.rms = decoded.rms;
          mixer.peakRms = Math.max(decoded.rms, Math.round((mixer.peakRms || 0) * 0.88));
          mixer.packetsReceived += 1;
          mixer.decodedFrames += 1;
          mixer.lastPktBytes = pktBytes.byteLength;
          mixer.lastAudioAt = Date.now();
          this._recordRateSample(mixer.rxWindow, pktBytes.byteLength, nowPerf);
          this.recordTopologyPacket(peerId, "rx", "voice", pktBytes.byteLength);

          if (prevCodec !== decoded.codec) {
            if (this.el?.["peer-list"]) this.renderPeers();
            if (this.el?.["topology-inspector"]) this.renderTopologyInspector();
          }

          if (!this.voice.deafened && !mixer.muted && this.voice.audioCtx) {
            this._pushDecodedPcmToMixer(mixer, decoded.float32, decoded.sampleRate, isRelayed);
          }
          return;
        }

        if (codecId !== VOICE_V2_CODEC_OPUS48) return;
        this.recordPeerVoiceCodec(peerId, "opus48");

        const dv = new DataView(plain.buffer, plain.byteOffset, VOICE_V2_HEADER_BYTES);
        const sampleRate = (plain[1] || 48) * 1000;
        const headerRms = dv.getUint16(2, true);
        const tsSamples = dv.getUint32(4, true);
        const opusData = plain.subarray(VOICE_V2_HEADER_BYTES);

        const mixer = this.ensurePeerVoiceMixer(peerId);
        const nowPerf = performance.now();
        const frameSamples = Math.max(160, Math.round(sampleRate * 0.02));
        if (mixer.lastTsSamples !== null && nowPerf - mixer.lastTsAt < 260) {
          const delta = (tsSamples - mixer.lastTsSamples) | 0;
          if (delta > frameSamples * 1.5 && delta < frameSamples * 25) {
            mixer.lostFrames += Math.max(0, Math.round(delta / frameSamples) - 1);
          } else if (delta < 0 && delta > -frameSamples * 25) {
            mixer.lostFrames = Math.max(0, mixer.lostFrames - 1);
          }
        }
        if (
          mixer.lastTsSamples === null ||
          ((tsSamples - mixer.lastTsSamples) | 0) > 0 ||
          nowPerf - mixer.lastTsAt >= 260
        ) {
          mixer.lastTsSamples = tsSamples;
        }
        mixer.lastTsAt = nowPerf;
        mixer.codec = "opus48";
        mixer.rms = headerRms;
        mixer.peakRms = Math.max(headerRms, Math.round((mixer.peakRms || 0) * 0.88));
        mixer.packetsReceived += 1;
        mixer.lastPktBytes = pktBytes.byteLength;
        mixer.lastAudioAt = Date.now();
        this._recordRateSample(mixer.rxWindow, pktBytes.byteLength, nowPerf);
        this.recordTopologyPacket(peerId, "rx", "voice", pktBytes.byteLength);

        if (this.voice.deafened || mixer.muted || !this.voice.audioCtx) {
          return;
        }
        const dec = this.ensurePeerOpusDecoder(peerId, mixer);
        if (!dec || dec.state !== "configured" || dec.decodeQueueSize > 6) {
          if (dec && dec.decodeQueueSize > 6) {
            mixer.decodeErrors += 1;
          }
          return;
        }
        try {
          dec.decode(
            new EncodedAudioChunk({
              type: "key",
              timestamp: Math.round((tsSamples * 1_000_000) / sampleRate),
              data: opusData,
            })
          );
        } catch {
          mixer.decodeErrors += 1;
          // Reset decoder cleanly if a damaged stream frame occurred
          if (mixer.opusDecoder === dec) {
            try {
              if (dec.state !== "closed") dec.close();
            } catch {
              // ignore
            }
            mixer.opusDecoder = null;
          }
        }
        return;
      }

      // V1 Legacy / Node.js Bot 16 kHz IMA-ADPCM E2EE packet ("V1")
      const decoded = this.wasm.openVoicePacket(peerId, pktBytes);
      if (!decoded || !decoded.pcm || decoded.pcm.length === 0) return;

      if (!this.peerVoiceCodec.has(peerId)) {
        this.recordPeerVoiceCodec(peerId, "adpcm16");
      }

      const mixer = this.ensurePeerVoiceMixer(peerId);
      const nowPerf = performance.now();
      mixer.codec = "adpcm16";
      mixer.rms = decoded.rms;
      mixer.peakRms = Math.max(decoded.rms || 0, Math.round((mixer.peakRms || 0) * 0.88));
      mixer.packetsReceived += 1;
      mixer.decodedFrames += 1;
      mixer.lastPktBytes = pktBytes.byteLength;
      mixer.lastAudioAt = Date.now();
      this._recordRateSample(mixer.rxWindow, pktBytes.byteLength, nowPerf);
      this.recordTopologyPacket(peerId, "rx", "voice", pktBytes.byteLength);

      if (this.voice.deafened || mixer.muted || !this.voice.audioCtx) {
        return;
      }

      const float32 = new Float32Array(decoded.pcm.length);
      for (let i = 0; i < decoded.pcm.length; i++) {
        float32[i] = decoded.pcm[i] / 32768;
      }
      this._pushDecodedPcmToMixer(mixer, float32, VOICE_SAMPLE_RATE, isRelayed);
    };

    if (rawData instanceof ArrayBuffer) {
      processBytes(new Uint8Array(rawData));
    } else if (ArrayBuffer.isView(rawData)) {
      processBytes(new Uint8Array(rawData.buffer, rawData.byteOffset, rawData.byteLength));
    } else if (typeof Blob !== "undefined" && rawData instanceof Blob) {
      rawData.arrayBuffer().then((ab) => processBytes(new Uint8Array(ab))).catch(() => {});
    }
  }

  toggleVoiceMute() {
    if (!this.voice.inVoice) return;
    if (this.voice.listenOnly) {
      this.showToast("Joined in Listen-Only mode — leave and click Join Voice to enable microphone");
      return;
    }
    this.voice.muted = !this.voice.muted;
    if (this.voice.micStream) {
      for (const track of this.voice.micStream.getAudioTracks()) {
        track.enabled = !this.voice.muted;
      }
    }
    if (this.voice.muted) {
      this.voice.localRms = 0;
      this.voice.localSmoothLevel = 0;
    }
    if (this.wasm) {
      const res = this.wasm.call({
        cmd: "set_voice_state",
        inVoice: true,
        muted: this.voice.muted,
      });
      this.status = res.status;
      this.executeActions(res.actions);
    }
    this.renderVoicePanel(true);
    this.renderHeader();
    this.updateVoiceMeters();
    this.uiSounds?.play(this.voice.muted ? "mute" : "unmute");
  }

  toggleVoiceDeafen() {
    if (!this.voice.inVoice) return;
    const nextDeafened = !this.voice.deafened;
    this.voice.deafened = nextDeafened;
    if (this.voice.masterGain) {
      this.voice.masterGain.gain.value = nextDeafened ? 0 : this.audioSettings.outputGain / 100;
    }
    if (nextDeafened) {
      for (const mixer of this.voice.peerMixers.values()) {
        if (mixer.playbackNode) {
          try {
            mixer.playbackNode.port.postMessage({ type: "reset" });
          } catch {
            // ignore
          }
        }
      }
    }
    this.renderVoicePanel(true);
    this.renderHeader();
    this.updateVoiceMeters();
    this.uiSounds?.play(this.voice.deafened ? "deafen" : "undeafen");
  }

  setPeerVoiceVolume(peerId, vol) {
    const mixer = this.voice.peerMixers.get(peerId) || (this.voice.inVoice ? this.ensurePeerVoiceMixer(peerId) : null);
    if (!mixer) return;
    mixer.volume = Math.max(0, Math.min(1.5, Number(vol) || 0));
    mixer.gainNode.gain.value = mixer.muted ? 0 : mixer.volume;
  }

  togglePeerVoiceMute(peerId) {
    const mixer = this.voice.peerMixers.get(peerId) || (this.voice.inVoice ? this.ensurePeerVoiceMixer(peerId) : null);
    if (!mixer) return;
    mixer.muted = !mixer.muted;
    mixer.gainNode.gain.value = mixer.muted ? 0 : mixer.volume;
    if (mixer.muted && mixer.playbackNode) {
      try {
        mixer.playbackNode.port.postMessage({ type: "reset" });
      } catch {
        // ignore
      }
    }
    this.renderVoicePanel(true);
    this.updateVoiceMeters();
  }

  cleanupVoiceAudioResources() {
    this._clearRelayVoiceReorder();
    if (this.voice.meterTimer) {
      clearInterval(this.voice.meterTimer);
      this.voice.meterTimer = null;
    }
    this.teardownMicCaptureGraph();
    if (this.voice.opusEncoder) {
      try {
        if (this.voice.opusEncoder.state !== "closed") {
          this.voice.opusEncoder.close();
        }
      } catch {
        // ignore
      }
      this.voice.opusEncoder = null;
      this.voice.opusEncoderBitrate = 0;
    }
    this.voice.opusPendingMeta = [];
    this.voice.monitorActive = false;
    if (this.voice.micStream) {
      for (const track of this.voice.micStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.voice.micStream = null;
    }
    for (const pid of Array.from(this.voice.peerMixers.keys())) {
      this.disposePeerVoiceMixer(pid);
    }
    this.voice.peerMixers.clear();
    if (this.voice.masterLimiter) {
      try {
        this.voice.masterLimiter.disconnect();
      } catch {
        // ignore
      }
      this.voice.masterLimiter = null;
    }
    if (this.voice.masterGain) {
      try {
        this.voice.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.voice.masterGain = null;
    }
    if (this.voice.audioCtx) {
      try {
        this.voice.audioCtx.close();
      } catch {
        // ignore
      }
      this.voice.audioCtx = null;
    }
    this.voice.workletsLoaded = false;
    this.voice.workletsLoadingPromise = null;
    this.updateVoiceCodecMeta();
    this.updateAudioMeterUi(0, false, "Idle");
    this.syncAudioSettingsUI();
  }

  leaveVoiceChat(silent = false) {
    if (!this.voice.inVoice) return;
    this.cleanupVoiceAudioResources();
    this.voice.inVoice = false;
    this.voice.muted = false;
    this.voice.deafened = false;
    this.voice.listenOnly = false;
    this.voice.localRms = 0;
    this.voice.rawMicRms = 0;
    this.voice.peakMicRms = 0;
    this.voice.localSmoothLevel = 0;
    this.voice.txWindow = [];
    this.voice.txKbps = 0;
    this.voice.txPps = 0;
    this.voice.txDropped = 0;
    this.voice.gateClosed = false;
    this.voice.joinOrder = this.voice.joinOrder.filter((id) => id !== "self");
    this.voice.renderedKeys.delete("self");
    this.voice.lastRosterKey = "";

    if (this.wasm) {
      try {
        const res = this.wasm.call({
          cmd: "set_voice_state",
          inVoice: false,
          muted: false,
        });
        this.status = res.status;
        this.executeActions(res.actions);
      } catch {
        // ignore during teardown
      }
    }
    if (!silent) {
      this.el["voice-notice"].classList.add("hidden");
      this.renderAll();
      this.uiSounds?.play("self_leave");
      this.showToast("Left voice channel");
    }
  }

  _applySpeakerVisualizer(rowKey, level, defaultStateLabel, tickPhase) {
    let entry = this.voice.cardCache.get(rowKey);
    if (!entry || !entry.card.isConnected) {
      const list = this.el["voice-participant-list"];
      const selector = rowKey === "self" ? "self" : CSS.escape(rowKey);
      const card = list.querySelector(`[data-voice-row="${selector}"]`);
      if (!card) return;
      const bars = Array.from(card.querySelectorAll(".voice-eq-bar"));
      entry = {
        card,
        stateEl: card.querySelector("[data-voice-state]"),
        advStatsEl: card.querySelector("[data-voice-adv-stats]"),
        lastAdvHtml: "",
        bars,
        lastSpeaking: null,
        lastLevelStr: "",
        lastStateText: "",
        lastBarH: new Int16Array(bars.length),
      };
      this.voice.cardCache.set(rowKey, entry);
    }

    const speaking = level > 0.09;
    const levelStr = level <= 0.001 ? "0" : level.toFixed(3);
    if (entry.lastLevelStr !== levelStr) {
      entry.lastLevelStr = levelStr;
      entry.card.style.setProperty("--voice-level", levelStr);
    }
    if (entry.lastSpeaking !== speaking) {
      entry.lastSpeaking = speaking;
      entry.card.classList.toggle("is-speaking", speaking);
    }

    const nextStateText = speaking ? "Speaking" : defaultStateLabel;
    if (entry.stateEl && entry.lastStateText !== nextStateText) {
      entry.lastStateText = nextStateText;
      entry.stateEl.textContent = nextStateText;
    }

    const bars = entry.bars;
    const lastH = entry.lastBarH;
    const silent = level <= 0.04;
    for (let i = 0; i < bars.length; i++) {
      let h;
      if (silent) {
        h = 4;
      } else {
        const w = VOICE_EQ_WEIGHTS[i] || 0.5;
        const wobble = 0.72 + 0.28 * Math.sin(tickPhase * 0.9 + i * 1.15);
        h = Math.max(4, Math.min(30, Math.round(4 + level * 26 * w * wobble)));
      }
      if (lastH[i] !== h) {
        lastH[i] = h;
        bars[i].style.height = `${h}px`;
      }
    }
  }

  updateVoiceMeters() {
    if (!this.voice.inVoice || !this.wasm) return;
    const now = Date.now();
    this.voice.meterTicks = (this.voice.meterTicks + 1) % 100000;
    const phase = this.voice.meterTicks;

    // Local speaker smoothing (fast attack, smooth release)
    const selfSilenced = this.voice.muted || this.voice.listenOnly;
    const localFresh = !selfSilenced && now - this.voice.localSpeakingAt < 320;
    const localTarget = localFresh ? rmsToLevel(this.voice.localRms) : 0;
    this.voice.localSmoothLevel = selfSilenced
      ? 0
      : localTarget > this.voice.localSmoothLevel
        ? this.voice.localSmoothLevel * 0.4 + localTarget * 0.6
        : this.voice.localSmoothLevel * 0.72 + localTarget * 0.28;
    if (this.voice.localSmoothLevel < 0.015) this.voice.localSmoothLevel = 0;

    const selfDefault = this.voice.listenOnly
      ? this.voice.deafened
        ? "Deafened"
        : "Listen-Only"
      : this.voice.muted
        ? this.voice.deafened
          ? "Muted · Deaf"
          : "Muted"
        : this.voice.deafened
          ? "Deafened"
          : "Live";
    this._applySpeakerVisualizer("self", this.voice.localSmoothLevel, selfDefault, phase);

    // Remote speaker smoothing & live visualizer update
    // Always preserve each remote peer's actual Muted / Local Mute / Live / Speaking state even while you are deafened
    const peers = this.status?.peers;
    if (peers) {
      for (let i = 0; i < peers.length; i++) {
        const p = peers[i];
        if (!p.inVoice) continue;
        const mixer = this.voice.peerMixers.get(p.peerId);
        const localMuted = Boolean(mixer && mixer.muted);
        const peerSilenced = localMuted || Boolean(p.voiceMuted);
        const fresh = !peerSilenced && mixer && now - mixer.lastAudioAt < 340;
        const target = fresh ? rmsToLevel(mixer.rms) : 0;
        if (mixer) {
          mixer.smoothLevel = peerSilenced
            ? 0
            : target > (mixer.smoothLevel || 0)
              ? (mixer.smoothLevel || 0) * 0.4 + target * 0.6
              : (mixer.smoothLevel || 0) * 0.72 + target * 0.28;
          if (mixer.smoothLevel < 0.015) mixer.smoothLevel = 0;
        }
        const level = peerSilenced ? 0 : mixer ? mixer.smoothLevel : 0;
        const defaultState = p.voiceMuted
          ? "Muted"
          : localMuted
            ? "Local Mute"
            : "Live";
        this._applySpeakerVisualizer(p.peerId, level, defaultState, phase + p.peerId.charCodeAt(2));
      }
    }

    // Refresh packet counters every ~4th visualizer frame (~280ms) via zero-JSON binary OP_GET_COUNTERS (~1.7 us)
    if (this.voice.meterTicks % 4 === 0) {
      try {
        const cnt = this.wasm.getCounters();
        if (cnt && this.status?.stats) {
          const s = this.status.stats;
          s.voicePacketsSent = cnt.voicePacketsSent;
          s.voicePacketsReceived = cnt.voicePacketsReceived;
          s.framesSent = cnt.framesSent;
          s.framesReceived = cnt.framesReceived;
          s.e2eeFramesEncrypted = cnt.e2eeFramesEncrypted;
          s.e2eeFramesDecrypted = cnt.e2eeFramesDecrypted;
          s.e2eeAuthFailures = cnt.e2eeAuthFailures;
          s.gossipForwards = cnt.gossipForwards;
          s.gossipDuplicatesDropped = cnt.gossipDuplicatesDropped;
          const sig = `${cnt.voicePacketsSent}:${cnt.voicePacketsReceived}:${cnt.e2eeFramesEncrypted}:${cnt.e2eeFramesDecrypted}`;
          if (sig !== this.voice.lastCounterSig) {
            this.voice.lastCounterSig = sig;
            this.renderStats();
            this.el["voice-packet-stats"].textContent =
              `TX ${cnt.voicePacketsSent} / RX ${cnt.voicePacketsReceived}`;
          }
        }
      } catch {
        // ignore
      }

      if (this.advancedMode) {
        if (this.voice.meterTicks % 16 === 0) {
          try {
            const st = this.wasm.call({ cmd: "get_status" });
            if (st && st.status) {
              this.status = st.status;
            }
          } catch {
            // ignore
          }
        }
        this.updateVoiceAdvancedStats();
      }
    }
  }

  /* ================= Direct E2EE DataChannel & Relayed Auto-Mesh ================= */

  attachBulkDataChannel(peerId, bulkDc) {
    if (!bulkDc) return;
    const incomingTransport = normalizeTransportKind(bulkDc.transport);
    const prev = this.bulkChannels.get(peerId);
    // Keep existing open bulk channel alive during background Direct P2P upgrade probes
    if (prev && prev !== bulkDc && prev.readyState === "open" && bulkDc.readyState !== "open") {
      bulkDc.onopen = () => {
        if (bulkDc.readyState === "open") {
          this.attachBulkDataChannel(peerId, bulkDc);
        }
      };
      return;
    }
    if (prev && prev !== bulkDc) {
      const prevTransport = normalizeTransportKind(prev.transport);
      // Never downgrade an open higher-priority bulk channel (Direct > Peer-Hop > Relay)
      if (!canReplaceTransport(prevTransport, incomingTransport) && prev.readyState === "open") {
        try {
          bulkDc.close();
        } catch {
          // ignore
        }
        return;
      }
      try {
        prev.onmessage = null;
        prev.onopen = null;
        prev.onclose = null;
        prev.onerror = null;
        prev.onbufferedamountlow = null;
        prev.close();
      } catch {
        // ignore
      }
    }
    this.bulkChannels.set(peerId, bulkDc);
    const direct = this.directPeers.get(peerId);
    if (direct && normalizeTransportKind(direct.transport) === incomingTransport) {
      direct.bulkDc = bulkDc;
    }

    if (incomingTransport === "direct" && typeof bulkDc === "object") {
      try {
        bulkDc.bufferedAmountLowThreshold = this.isVoiceChannelBusy() ? 8192 : 65536;
        bulkDc.onbufferedamountlow = () => {
          const live = this.directPeers.get(peerId);
          if (live && live.bulkDc === bulkDc) {
            this._pumpBulkDirectSendQueue(live);
          }
        };
      } catch {
        // ignore if unsupported
      }
    }

    bulkDc.onmessage = (ev) => {
      if (typeof ev.data !== "string") return;
      const live = this.directPeers.get(peerId);
      if (!live || live.superseded) return;
      this._handleIncomingDataPayload(live, ev.data, "bulk");
    };

    const onBulkReady = () => {
      const live = this.directPeers.get(peerId);
      if (live && normalizeTransportKind(live.transport) === incomingTransport) {
        live.bulkDc = bulkDc;
        if (live.bulkSendQueue && live.bulkSendQueue.length > 0) {
          this._pumpBulkDirectSendQueue(live);
        }
      }
    };
    if (bulkDc.readyState === "open") {
      onBulkReady();
    } else {
      bulkDc.onopen = onBulkReady;
    }

    bulkDc.onclose = () => {
      if (this.bulkChannels.get(peerId) === bulkDc) {
        this.bulkChannels.delete(peerId);
      }
      const live = this.directPeers.get(peerId);
      if (live && live.bulkDc === bulkDc) {
        live.bulkDc = null;
      }
    };
    bulkDc.onerror = () => {
      // Non-fatal: primary p2p-mesh channel remains healthy as fallback
    };
  }

  _handleIncomingDataPayload(peerEntry, rawStr, kind = "data") {
    if (!peerEntry || peerEntry.superseded || typeof rawStr !== "string") return;
    peerEntry.lastActivityMs = Date.now();
    this.recordTopologyPacket(peerEntry.peerId, "rx", kind, rawStr.length);

    if (peerEntry.transport === "direct") {
      const hop = tryParseHopFrame(rawStr);
      if (hop) {
        this._handleIncomingHopFrame(peerEntry, hop, kind);
        return;
      }
    }

    if (rawStr.startsWith('{"kind":"dc_chunk"')) {
      try {
        const ch = JSON.parse(rawStr);
        if (
          ch &&
          ch.kind === "dc_chunk" &&
          typeof ch.id === "number" &&
          typeof ch.i === "number" &&
          typeof ch.n === "number" &&
          typeof ch.d === "string" &&
          ch.n > 0 &&
          ch.n <= DC_CHUNK_MAX_PARTS &&
          ch.i >= 0 &&
          ch.i < ch.n
        ) {
          const asmMap =
            kind === "bulk" ? peerEntry.bulkChunkAssemblies : peerEntry.dcChunkAssemblies;
          let asm = asmMap.get(ch.id);
          if (!asm) {
            if (asmMap.size >= 16) {
              const oldestKey = asmMap.keys().next().value;
              if (oldestKey !== undefined) asmMap.delete(oldestKey);
            }
            asm = { n: ch.n, parts: new Array(ch.n), received: 0 };
            asmMap.set(ch.id, asm);
          }
          if (asm.parts[ch.i] === undefined) {
            asm.parts[ch.i] = ch.d;
            asm.received += 1;
          }
          if (asm.received === asm.n) {
            asmMap.delete(ch.id);
            if (typeof peerEntry.deliverWireFrame === "function") {
              peerEntry.deliverWireFrame(asm.parts.join(""));
            }
          }
          return;
        }
      } catch {
        return;
      }
    }

    if (typeof peerEntry.deliverWireFrame === "function") {
      peerEntry.deliverWireFrame(rawStr);
    }
  }

  attachDataChannel(
    pc,
    dc,
    peerId,
    authorName,
    peerPubKey,
    viaAutoMesh,
    introducedBy,
    replaceExisting = false,
    isAnswerer = false
  ) {
    let opened = false;
    let closed = false;
    let disconnectTimer = null;
    let openDeferTimer = null;

    const clearDisconnectTimer = () => {
      if (disconnectTimer) {
        clearTimeout(disconnectTimer);
        disconnectTimer = null;
      }
    };

    const clearOpenDeferTimer = () => {
      if (openDeferTimer) {
        clearTimeout(openDeferTimer);
        openDeferTimer = null;
      }
    };

    const transport = normalizeTransportKind(dc?.transport);
    const hopViaPeerId = transport === "peer-hop" ? dc?.hopViaPeerId || introducedBy || null : null;
    const curVoice = this.voiceChannels.get(peerId);
    const matchedVoice =
      curVoice && normalizeTransportKind(curVoice.transport) === transport ? curVoice : null;
    const curBulk = this.bulkChannels.get(peerId);
    const matchedBulk =
      curBulk && normalizeTransportKind(curBulk.transport) === transport ? curBulk : null;

    const peerEntry = {
      peerId,
      authorName: authorName || "Peer",
      peerPubKey,
      pc,
      dc,
      transport,
      hopViaPeerId,
      voiceDc: matchedVoice,
      bulkDc: matchedBulk,
      viaAutoMesh,
      introducedBy,
      lastActivityMs: Date.now(),
      superseded: false,
      dcSendQueue: [],
      dcSendTimer: null,
      dcChunkAssemblies: new Map(),
      bulkSendQueue: [],
      bulkSendTimer: null,
      bulkChunkAssemblies: new Map(),
      deliverWireFrame: null,
    };

    const clearPeerSendQueue = () => {
      if (peerEntry.dcSendTimer) {
        clearTimeout(peerEntry.dcSendTimer);
        peerEntry.dcSendTimer = null;
      }
      if (peerEntry.bulkSendTimer) {
        clearTimeout(peerEntry.bulkSendTimer);
        peerEntry.bulkSendTimer = null;
      }
      peerEntry.dcSendQueue.length = 0;
      peerEntry.dcChunkAssemblies.clear();
      peerEntry.bulkSendQueue.length = 0;
      peerEntry.bulkChunkAssemblies.clear();
    };

    if (transport === "direct" && dc && typeof dc === "object") {
      try {
        dc.bufferedAmountLowThreshold = 32768;
        dc.onbufferedamountlow = () => {
          this._pumpDirectSendQueue(peerEntry);
          if (!peerEntry.bulkDc || peerEntry.bulkDc.readyState !== "open") {
            this._pumpBulkDirectSendQueue(peerEntry);
          }
        };
      } catch {
        // ignore if unsupported
      }
    }

    const handleOpen = () => {
      if (opened || closed || peerEntry.superseded) return;
      opened = true;
      clearOpenDeferTimer();
      this.clearPeerRelayNeeded(peerId);
      this._clearPeerHopPending(peerId);
      const existing = this.directPeers.get(peerId);
      let upgradingFromLower = false;
      let switchingHopMediator = false;
      let prevTransport = existing?.transport || null;

      if (existing && existing.dc !== dc) {
        // Strictly enforce Direct > Peer-Hop > Relay: never downgrade an open higher-priority channel
        if (existing.dc?.readyState === "open" && !canReplaceTransport(existing.transport, transport)) {
          peerEntry.superseded = true;
          try {
            if (transport === "relay" || transport === "peer-hop") {
              dc.close(true);
            } else {
              dc.close();
            }
            pc.close();
          } catch {
            // ignore
          }
          return;
        }
        upgradingFromLower =
          isTransportUpgrade(existing.transport, transport) &&
          Boolean(existing.dc && existing.dc.readyState === "open");
        switchingHopMediator =
          existing.transport === "peer-hop" &&
          transport === "peer-hop" &&
          existing.hopViaPeerId !== hopViaPeerId &&
          Boolean(existing.dc && existing.dc.readyState === "open");

        if (
          !replaceExisting &&
          !upgradingFromLower &&
          !switchingHopMediator &&
          existing.dc &&
          existing.dc.readyState === "open"
        ) {
          const recentlyActive = Date.now() - (existing.lastActivityMs || 0) < 12_000;
          if (recentlyActive) {
            peerEntry.superseded = true;
            try {
              if (transport === "relay" || transport === "peer-hop") {
                dc.close(true);
              } else {
                dc.close();
              }
              pc.close();
            } catch {
              // ignore
            }
            return;
          }
        }
        existing.superseded = true;
        if (existing.dcSendTimer) {
          clearTimeout(existing.dcSendTimer);
          existing.dcSendTimer = null;
        }
        if (existing.bulkSendTimer) {
          clearTimeout(existing.bulkSendTimer);
          existing.bulkSendTimer = null;
        }
        if (existing.dcSendQueue) existing.dcSendQueue.length = 0;
        if (existing.dcChunkAssemblies) existing.dcChunkAssemblies.clear();
        if (existing.bulkSendQueue) existing.bulkSendQueue.length = 0;
        if (existing.bulkChunkAssemblies) existing.bulkChunkAssemblies.clear();
        try {
          existing.dc.onclose = null;
          existing.dc.onerror = null;
          existing.pc.onconnectionstatechange = null;
          existing.pc.oniceconnectionstatechange = null;
          if (existing.bulkDc) {
            existing.bulkDc.onclose = null;
            existing.bulkDc.onerror = null;
            existing.bulkDc.close();
          }
          if (existing.transport === "relay" || existing.transport === "peer-hop") {
            existing.dc.close(true);
          } else {
            existing.dc.close();
          }
          existing.pc.close();
        } catch {
          // ignore
        }
      }

      peerEntry.lastActivityMs = Date.now();
      const latestVoice = this.voiceChannels.get(peerId);
      if (latestVoice && normalizeTransportKind(latestVoice.transport) === transport) {
        peerEntry.voiceDc = latestVoice;
      }
      const latestBulk = this.bulkChannels.get(peerId);
      if (latestBulk && normalizeTransportKind(latestBulk.transport) === transport) {
        peerEntry.bulkDc = latestBulk;
      }

      const pendingOpen = this.relayPendingOpens.get(peerId);
      if (pendingOpen) {
        if (pendingOpen.retryTimer) clearTimeout(pendingOpen.retryTimer);
        this.relayPendingOpens.delete(peerId);
      }

      if (transport === "direct") {
        const relEntry = this.relayPeers.get(peerId);
        if (relEntry?.fallbackTimer) clearTimeout(relEntry.fallbackTimer);
        this.relayPeers.delete(peerId);
        this.earlyRelayIce.delete(peerId);
        this.localDialing.delete(peerId);
        this.earlyLocalIce.delete(peerId);
        const dialingEntry = this.roomDialing.get(peerId);
        if (dialingEntry) {
          if (dialingEntry.trickleTimer) clearTimeout(dialingEntry.trickleTimer);
          if (dialingEntry.fallbackTimer) clearTimeout(dialingEntry.fallbackTimer);
          if (dialingEntry.hardTimer) clearTimeout(dialingEntry.hardTimer);
          if (dialingEntry.voiceDc && dialingEntry.voiceDc.readyState === "open") {
            this.attachVoiceDataChannel(peerId, dialingEntry.voiceDc);
            peerEntry.voiceDc = dialingEntry.voiceDc;
          }
          if (dialingEntry.bulkDc && dialingEntry.bulkDc.readyState === "open") {
            this.attachBulkDataChannel(peerId, dialingEntry.bulkDc);
            peerEntry.bulkDc = dialingEntry.bulkDc;
          }
          this.roomDialing.delete(peerId);
        }
        this.earlyRoomIce.delete(peerId);
        this.directUpgradeState.delete(peerId);
      }

      this.pendingAnswers.delete(peerId);
      if (this.latestAnswer && this.latestAnswer.peerId === peerId) {
        this.latestAnswer = null;
      }
      this.discoveredLocalMeshes.delete(peerId);
      if (!this.peerConnectedAt.has(peerId)) {
        this.peerConnectedAt.set(peerId, Date.now());
      }
      this.directPeers.set(peerId, peerEntry);

      if (typeof pc.getStats === "function") {
        pc.getStats()
          .then((stats) => {
            let pair = null;
            stats.forEach((r) => {
              if (r.type === "candidate-pair" && (r.nominated || r.state === "succeeded")) {
                pair = r;
              }
            });
            if (pair) {
              const local = stats.get(pair.localCandidateId);
              const remote = stats.get(pair.remoteCandidateId);
              if (local || remote) {
                const lt = local?.candidateType || "?";
                const rt = remote?.candidateType || "?";
                const proto = local?.protocol || "";
                this._storeDirectPeerTech(peerId, local, remote, pair);
                const prevLabel = prevTransport === "peer-hop" ? "Peer-Hop" : "E2EE Relay";
                const prefix = upgradingFromLower
                  ? `Upgraded ${peerEntry.authorName} from ${prevLabel} → Direct P2P`
                  : `WebRTC path to ${peerEntry.authorName}`;
                this.addTelemetry(
                  "room",
                  `${prefix}: ${lt} ↔ ${rt}${proto ? ` (${proto})` : ""}`
                );
                this.renderPeers();
                this.renderTopology();
              }
            }
          })
          .catch(() => {});
      }

      if (upgradingFromLower || switchingHopMediator) {
        // Keep existing WASM X25519 + ChaCha20-Poly1305 session and monotonic counters alive
        // for a zero-drop seamless upgrade (Peer-Hop / Relay → Direct P2P, or Relay → Peer-Hop).
        if (transport === "direct") {
          this._broadcastDirectNeighborsToDirectPeers();
          this._retryBlockedPeersWithPeerHop();
        }
        this.reconcileHostSignalingRole();
        this.renderPeers();
        this.renderTopology();
        this.renderStats();
        if (transport === "direct") {
          this.showToast(`Upgraded ${peerEntry.authorName} to Direct P2P`);
        } else if (transport === "peer-hop") {
          this.showToast(`Switched ${peerEntry.authorName} to Zero-Server Peer-Hop`);
        }
        return;
      }

      const res = this.wasm.call({
        cmd: "peer_connected",
        peerId,
        authorName: peerEntry.authorName,
        peerPubKey,
        viaAutoMesh,
        introducedBy,
      });
      this.status = res.status;
      this.executeActions(res.actions);
      if (transport === "direct") {
        this._broadcastDirectNeighborsToDirectPeers();
        this._retryBlockedPeersWithPeerHop();
      }
      this.reconcileHostSignalingRole();

      if (!viaAutoMesh) {
        if (this.wizard.mode === "host" || this.wizard.mode === "join") {
          this.wizard.step = 3;
          this.wizard.peerName = peerEntry.authorName;
        }
        this.el["connect-notice"].classList.add("hidden");
      }
      this.renderAll();
      this.showToast(
        transport === "relay"
          ? `Connected to ${peerEntry.authorName} (E2EE Relay)`
          : transport === "peer-hop"
            ? `Connected to ${peerEntry.authorName} (Peer-Hop)`
            : viaAutoMesh
              ? `Connected directly with ${peerEntry.authorName}`
              : `Connected to ${peerEntry.authorName}`
      );
    };

    const handleClose = () => {
      if (closed) return;
      closed = true;
      clearOpenDeferTimer();
      clearDisconnectTimer();
      clearPeerSendQueue();
      const current = this.directPeers.get(peerId);
      const isOwningPeer = Boolean(current && current.dc === dc);
      try {
        dc.close();
        if (
          peerEntry.voiceDc &&
          (isOwningPeer || normalizeTransportKind(peerEntry.voiceDc.transport) === transport)
        ) {
          peerEntry.voiceDc.close();
        }
        if (
          peerEntry.bulkDc &&
          (isOwningPeer || normalizeTransportKind(peerEntry.bulkDc.transport) === transport)
        ) {
          peerEntry.bulkDc.close();
        }
        pc.close();
      } catch {
        // ignore
      }
      if (peerEntry.superseded) {
        return;
      }
      if (isOwningPeer) {
        this.directPeers.delete(peerId);
        this.peerConnectedAt.delete(peerId);
        this.peerHopCapable.delete(peerId);
        this.peerHostCapable.delete(peerId);
        if (this.voiceChannels.get(peerId) === peerEntry.voiceDc) {
          this.voiceChannels.delete(peerId);
        }
        if (this.bulkChannels.get(peerId) === peerEntry.bulkDc) {
          this.bulkChannels.delete(peerId);
        }
        this.disposePeerVoiceMixer(peerId);
        this._clearRelayVoiceReorderForPeer(peerId);
        this._cleanupPeerTopologyState(peerId);
        if (transport === "direct") {
          this._handleMediatorDisconnected(peerId);
          this._broadcastDirectNeighborsToDirectPeers();
        }
        const res = this.wasm.call({ cmd: "peer_disconnected", peerId });
        this.status = res.status;
        this.executeActions(res.actions);
        this.reconcileHostSignalingRole();
        this.renderAll();
      }
      const rel = this.relayPeers.get(peerId);
      if (rel && rel.pc === pc) {
        if (rel.fallbackTimer) clearTimeout(rel.fallbackTimer);
        this.relayPeers.delete(peerId);
      }
      const loc = this.localDialing.get(peerId);
      if (loc && loc.pc === pc) {
        this.localDialing.delete(peerId);
      }
      const rm = this.roomDialing.get(peerId);
      if (rm && rm.pc === pc) {
        this._cleanupRoomDialingEntry(peerId, rm, "offer ICE failed");
        if (!rm.isUpgradeProbe && !this.directPeers.has(peerId)) {
          this.requestRelayFallback(peerId, authorName, peerPubKey, "offer ICE failed");
        }
      }
    };

    const evaluateConnectionState = () => {
      if (closed || peerEntry.superseded) return;
      const cs = pc.connectionState;
      const ics = pc.iceConnectionState;
      if (cs === "failed" || cs === "closed" || ics === "failed" || ics === "closed") {
        handleClose();
      } else if (cs === "disconnected" || ics === "disconnected") {
        if (!disconnectTimer) {
          disconnectTimer = setTimeout(() => {
            disconnectTimer = null;
            if (closed || peerEntry.superseded) return;
            const healthyState =
              pc.connectionState === "connected" ||
              pc.iceConnectionState === "connected" ||
              pc.iceConnectionState === "completed";
            const recentEncryptedTraffic =
              Date.now() - peerEntry.lastActivityMs < DISCONNECT_GRACE_MS - 500;
            if (healthyState || recentEncryptedTraffic) {
              if (!healthyState) {
                evaluateConnectionState();
              }
              return;
            }
            handleClose();
          }, DISCONNECT_GRACE_MS);
        }
      } else if (cs === "connected" || ics === "connected" || ics === "completed") {
        clearDisconnectTimer();
      }
    };

    const deliverWireFrame = (frameStr) => {
      this._deliverWireFrameSmart(peerEntry, peerId, frameStr, false);
    };
    peerEntry.deliverWireFrame = deliverWireFrame;

    dc.onmessage = (ev) => {
      if (typeof ev.data !== "string" || closed || peerEntry.superseded) return;
      if (!opened) {
        // Receiving any frame from the remote peer confirms its DataChannel is open
        // and its peer_connected handshake has already completed (RFC 8832 §6).
        handleOpen();
        if (closed || peerEntry.superseded) return;
      }
      this._handleIncomingDataPayload(peerEntry, ev.data, "data");
    };

    dc.onclose = handleClose;
    dc.onerror = () => handleClose();
    pc.onconnectionstatechange = evaluateConnectionState;
    pc.oniceconnectionstatechange = evaluateConnectionState;

    const scheduleAnswererOpen = () => {
      if (opened || closed || peerEntry.superseded || openDeferTimer) return;
      // On Direct WebRTC answerer `ondatachannel`, let SCTP flush DCEP DATA_CHANNEL_ACK
      // cleanly before sending our initial E2EE frame (Firefox can otherwise deliver user
      // data ahead of DATA_CHANNEL_ACK while legacy `werift` bots are still `connecting`
      // before `peer_connected`). As soon as the offerer's first wire frame arrives (~1-20ms),
      // `dc.onmessage` triggers `handleOpen()` immediately; this timer is only a fallback.
      openDeferTimer = setTimeout(() => {
        openDeferTimer = null;
        handleOpen();
      }, 250);
    };

    if (dc.readyState === "open") {
      if (isAnswerer && transport === "direct") {
        scheduleAnswererOpen();
      } else {
        handleOpen();
      }
    } else {
      dc.onopen = isAnswerer && transport === "direct" ? scheduleAnswererOpen : handleOpen;
    }
  }

  disconnectPeer(peerId) {
    const entry = this.directPeers.get(peerId);
    if (!entry) return;
    if (entry.transport === "peer-hop" && entry.hopViaPeerId && this.status) {
      this._sendHopCtrlToDirectPeer(entry.hopViaPeerId, {
        op: "close",
        from: this.status.peerId,
        to: peerId,
      });
    }
    entry.superseded = true;
    if (entry.dcSendTimer) {
      clearTimeout(entry.dcSendTimer);
      entry.dcSendTimer = null;
    }
    if (entry.bulkSendTimer) {
      clearTimeout(entry.bulkSendTimer);
      entry.bulkSendTimer = null;
    }
    if (entry.dcSendQueue) entry.dcSendQueue.length = 0;
    if (entry.dcChunkAssemblies) entry.dcChunkAssemblies.clear();
    if (entry.bulkSendQueue) entry.bulkSendQueue.length = 0;
    if (entry.bulkChunkAssemblies) entry.bulkChunkAssemblies.clear();
    this.directPeers.delete(peerId);
    this.peerConnectedAt.delete(peerId);
    this.peerHopCapable.delete(peerId);
    this.peerHostCapable.delete(peerId);
    const vdc = this.voiceChannels.get(peerId);
    if (vdc) {
      this.voiceChannels.delete(peerId);
      try {
        vdc.close();
      } catch {
        // ignore
      }
    }
    const bdc = this.bulkChannels.get(peerId);
    if (bdc) {
      this.bulkChannels.delete(peerId);
      try {
        bdc.close();
      } catch {
        // ignore
      }
    }
    this.disposePeerVoiceMixer(peerId);
    this._clearRelayVoiceReorderForPeer(peerId);
    this._cleanupPeerTopologyState(peerId);
    try {
      if (entry.transport === "peer-hop" || entry.transport === "relay") {
        entry.dc.close(true);
      } else {
        entry.dc.close();
      }
      entry.pc.close();
    } catch {
      // ignore
    }
    if (entry.transport === "direct") {
      this._handleMediatorDisconnected(peerId);
      this._broadcastDirectNeighborsToDirectPeers();
    }
    const res = this.wasm.call({ cmd: "peer_disconnected", peerId });
    this.status = res.status;
    this.executeActions(res.actions);
    this.reconcileHostSignalingRole();
    this.renderAll();
    this.showToast(`Disconnected from ${entry.authorName || peerId}`);
  }

  _pumpDirectSendQueue(peer) {
    if (!peer || peer.superseded || !peer.dc || peer.dc.readyState !== "open") {
      if (peer?.dcSendTimer) {
        clearTimeout(peer.dcSendTimer);
        peer.dcSendTimer = null;
      }
      if (peer?.dcSendQueue) peer.dcSendQueue.length = 0;
      return;
    }
    if (peer.dcSendTimer) {
      clearTimeout(peer.dcSendTimer);
      peer.dcSendTimer = null;
    }
    const maxBuf = this.isVoiceChannelBusy() ? 65536 : 262144;
    while (peer.dcSendQueue.length > 0) {
      if ((peer.dc.bufferedAmount || 0) >= maxBuf) {
        peer.dcSendTimer = setTimeout(() => this._pumpDirectSendQueue(peer), 15);
        return;
      }
      const pkt = peer.dcSendQueue.shift();
      try {
        peer.dc.send(pkt);
        this.recordTopologyPacket(peer.peerId, "tx", "data", pkt.length);
      } catch (err) {
        this.addTelemetry("error", `Send failed to ${peer.peerId}: ${err.message}`);
        peer.dcSendQueue.length = 0;
        return;
      }
    }
  }

  /**
   * Voice-First Traffic Shaper for the low-priority `p2p-bulk` DataChannel (GIFs, videos, large frames).
   * - While voice is active: caps SCTP buffer to 24 KB, sends at most 1 × 16 KB chunk every 25 ms,
   *   and yields immediately whenever `p2p-voice` has queued bytes or `p2p-mesh` has pending control traffic.
   * - When voice is idle: opens up to 192 KB / 4 chunks per 8 ms for fast full-speed delivery.
   */
  _pumpBulkDirectSendQueue(peer) {
    if (!peer || peer.superseded) {
      if (peer?.bulkSendTimer) {
        clearTimeout(peer.bulkSendTimer);
        peer.bulkSendTimer = null;
      }
      if (peer?.bulkSendQueue) peer.bulkSendQueue.length = 0;
      return;
    }
    if (peer.bulkSendTimer) {
      clearTimeout(peer.bulkSendTimer);
      peer.bulkSendTimer = null;
    }
    const q = peer.bulkSendQueue;
    if (!q || q.length === 0) return;

    const useBulkDc = Boolean(peer.bulkDc && peer.bulkDc.readyState === "open");
    const ch = useBulkDc ? peer.bulkDc : peer.dc;
    if (!ch || ch.readyState !== "open") {
      q.length = 0;
      return;
    }

    const voiceBusy = this.isVoiceChannelBusy();
    const maxBuf = voiceBusy ? BULK_DIRECT_MAX_BUFFERED_VOICE : BULK_DIRECT_MAX_BUFFERED_IDLE;
    const maxPerTick = voiceBusy ? 1 : 4;
    const tickMs = voiceBusy ? BULK_DIRECT_TICK_VOICE_MS : BULK_DIRECT_TICK_IDLE_MS;

    try {
      ch.bufferedAmountLowThreshold = voiceBusy ? 8192 : 65536;
    } catch {
      // ignore if unsupported
    }

    // Strict voice-first preemption: yield immediately if high-prio voice or medium-prio chat has queued bytes
    if (voiceBusy) {
      const voiceBacklog = peer.voiceDc && (peer.voiceDc.bufferedAmount || 0) > 0;
      const ctrlBacklog = peer.dc && peer.dc !== ch && (peer.dc.bufferedAmount || 0) > 8192;
      if (voiceBacklog || ctrlBacklog) {
        peer.bulkSendTimer = setTimeout(() => this._pumpBulkDirectSendQueue(peer), 20);
        return;
      }
    }

    let sentThisTick = 0;
    while (q.length > 0 && sentThisTick < maxPerTick) {
      if ((ch.bufferedAmount || 0) >= maxBuf) {
        peer.bulkSendTimer = setTimeout(() => this._pumpBulkDirectSendQueue(peer), voiceBusy ? 25 : 12);
        return;
      }
      const head = q[0];
      let pkt;
      if (typeof head === "string") {
        pkt = q.shift();
      } else {
        // Lazy on-demand 16 KB chunk slicing (zero upfront multi-MB burst allocation;
        // interior e2ee ciphertext chunks are pure base64url ASCII so skip JSON.stringify escaping)
        const start = head.i * DC_CHUNK_SIZE;
        const end = Math.min(head.frameStr.length, start + DC_CHUNK_SIZE);
        const d = head.frameStr.slice(start, end);
        if (head.pureB64Start > 0 && start >= head.pureB64Start && end <= head.pureB64End) {
          pkt = `{"kind":"dc_chunk","id":${head.id},"i":${head.i},"n":${head.total},"d":"${d}"}`;
        } else {
          pkt = JSON.stringify({ kind: "dc_chunk", id: head.id, i: head.i, n: head.total, d });
        }
        head.i += 1;
        if (head.i >= head.total) {
          q.shift();
        }
      }
      try {
        ch.send(pkt);
        this.recordTopologyPacket(peer.peerId, "tx", useBulkDc ? "bulk" : "data", pkt.length);
        sentThisTick += 1;
      } catch (err) {
        this.addTelemetry("error", `Bulk send failed to ${peer.peerId}: ${err.message}`);
        q.length = 0;
        return;
      }
    }

    if (q.length > 0) {
      peer.bulkSendTimer = setTimeout(() => this._pumpBulkDirectSendQueue(peer), tickMs);
    }
  }

  _deliverWireFrameSync(peerEntry, peerId, frameStr, silentOnError = false) {
    try {
      const res = this.wasm.wireMessage(peerId, frameStr, Date.now());
      this.status = res.status;
      const liveInfo = this.status.peers.find((p) => p.peerId === peerId);
      if (liveInfo && liveInfo.authorName && liveInfo.authorName !== peerEntry.authorName) {
        peerEntry.authorName = liveInfo.authorName;
      }
      if (liveInfo?.isBot && this.networkSettings?.electedHostSignaling && this.electedHostPeerId !== peerId) {
        this.reconcileHostSignalingRole();
      }
      this.executeActions(res.actions);
      const onlyMsgUpdate =
        Array.isArray(res.actions) &&
        res.actions.some((a) => a.action === "log_updated") &&
        res.actions.every(
          (a) => a.action === "log_updated" || a.action === "send_wire" || a.action === "telemetry"
        );
      if (onlyMsgUpdate) {
        this.renderMessageUpdate();
      } else {
        this.renderAll();
      }
    } catch (err) {
      if (!silentOnError) {
        this.addTelemetry("error", `E2EE wire rejection from ${peerId}: ${err.message}`);
        this.renderStats();
      }
    }
  }

  async _deliverWireFrameBulkOffThread(peerEntry, peerId, frameStr, silentOnError = false) {
    const seqMatch = /"s"\s*:\s*(\d+)/.exec(frameStr.slice(0, 128));
    if (!seqMatch) {
      this._deliverWireFrameSync(peerEntry, peerId, frameStr, silentOnError);
      return;
    }
    const seq = Number(seqMatch[1]);
    let rxPrep;
    try {
      rxPrep = this.wasm.call({
        cmd: "prepare_bulk_rx",
        fromPeer: peerId,
        seq,
      });
    } catch (err) {
      if (!silentOnError) {
        this.addTelemetry("error", `E2EE wire rejection from ${peerId}: ${err.message}`);
        this.renderStats();
      }
      return;
    }

    try {
      const opened = await this.wasm.openBulkAsync(
        {
          fromPeer: peerId,
          selfPeerId: rxPrep.selfPeerId,
          rxKey: rxPrep.rxKey,
          logKey: rxPrep.logKey,
        },
        frameStr
      );

      if (opened.kind !== "msg") {
        // SyncBatch / msg-delete / bot-update / control frames fall back cleanly to MeshNode
        this._deliverWireFrameSync(peerEntry, peerId, frameStr, silentOnError);
        return;
      }

      const mr = opened.metaResp;
      const commitRes = this.wasm.commitBulkRx(
        {
          fromPeer: peerId,
          seq: mr.seq,
          ttl: mr.ttl,
          path: mr.path,
          meta: mr.meta,
          sealedNonce: mr.sealedNonce,
        },
        opened.sealedCt
      );
      this.status = commitRes.status;

      if (commitRes.inserted) {
        const msgObj = JSON.parse(opened.msgJsonStr);
        this._insertLocalMessageOrdered(msgObj);
        setTimeout(() => this.renderMessageUpdate(), 0);
      } else {
        this.renderStats();
      }

      // Multi-hop 3+ peer gossip forwarding also seals off the main thread!
      if (Array.isArray(commitRes.forwardTargets) && commitRes.forwardTargets.length > 0) {
        const fwdPeerRefs = new Map();
        for (const t of commitRes.forwardTargets) {
          const p = this.directPeers.get(t.peerId);
          if (p) fwdPeerRefs.set(t.peerId, p);
        }
        const fwdFrames = await this.wasm.sealForwardAsync(
          {
            selfPeerId: rxPrep.selfPeerId,
            origin: mr.origin,
            ttl: commitRes.nextTtl,
            path: commitRes.nextPath,
            recordMeta: {
              id: mr.meta.id,
              lamport: mr.meta.lamport,
              ts: mr.meta.ts,
              nonce: mr.sealedNonce,
            },
            targets: commitRes.forwardTargets,
          },
          opened.sealedCt
        );
        for (const wf of fwdFrames) {
          const expected = fwdPeerRefs.get(wf.peerId);
          const live = this.directPeers.get(wf.peerId);
          if (live && live === expected && live.dc?.readyState === "open") {
            this._sendWireFrameToPeer(live, wf.frame);
          }
        }
      }
    } catch (err) {
      if (!silentOnError) {
        this.addTelemetry("error", `E2EE wire rejection from ${peerId}: ${err.message}`);
        this.renderStats();
      }
    }
  }

  _deliverWireFrameSmart(peerEntry, peerId, frameStr, silentOnError = false) {
    if (
      frameStr &&
      frameStr.length > BULK_FRAME_THRESHOLD &&
      this.wasm &&
      this.wasm.hasBulkWorker()
    ) {
      this._deliverWireFrameBulkOffThread(peerEntry, peerId, frameStr, silentOnError);
      return;
    }
    this._deliverWireFrameSync(peerEntry, peerId, frameStr, silentOnError);
  }

  _sendWireFrameToPeer(peer, frameStr) {
    if (!peer || !peer.dc || peer.dc.readyState !== "open") return;
    const isBulk = frameStr.length > BULK_FRAME_THRESHOLD;

    if (peer.transport === "relay" || peer.transport === "peer-hop") {
      try {
        if (isBulk && peer.bulkDc && peer.bulkDc.readyState === "open") {
          peer.bulkDc.send(frameStr);
          if (peer.transport === "peer-hop") {
            this.recordTopologyPacket(peer.peerId, "tx", "bulk", frameStr.length);
          }
        } else {
          peer.dc.send(frameStr);
          this.recordTopologyPacket(peer.peerId, "tx", "data", frameStr.length);
        }
      } catch (err) {
        this.addTelemetry("error", `Send failed to ${peer.peerId}: ${err.message}`);
      }
      return;
    }

    // Large frames (GIFs, images, videos, big sync batches > 16 KB) ALWAYS go over the low-prio bulk queue
    if (isBulk) {
      const bq = peer.bulkSendQueue || (peer.bulkSendQueue = []);
      const id = (this.dcChunkSeq = (this.dcChunkSeq + 1) >>> 0) || 1;
      const total = Math.ceil(frameStr.length / DC_CHUNK_SIZE);
      let pureB64Start = 0;
      let pureB64End = 0;
      if (frameStr.startsWith('{"kind":"e2ee",') && frameStr.endsWith('"}')) {
        const cPos = frameStr.indexOf(',"c":"', 20);
        if (cPos > 0 && cPos < 160) {
          pureB64Start = cPos + 6;
          pureB64End = frameStr.length - 2;
        }
      }
      bq.push({ id, frameStr, i: 0, total, pureB64Start, pureB64End });
      this._pumpBulkDirectSendQueue(peer);
      return;
    }

    // Small chat / presence / sync / keepalive frames go straight on medium-prio p2p-mesh (never blocked by GIFs)
    const q = peer.dcSendQueue || (peer.dcSendQueue = []);
    const fastBufLimit = this.isVoiceChannelBusy() ? 32768 : 131072;
    if (q.length === 0 && (peer.dc.bufferedAmount || 0) < fastBufLimit) {
      try {
        peer.dc.send(frameStr);
        this.recordTopologyPacket(peer.peerId, "tx", "data", frameStr.length);
      } catch (err) {
        this.addTelemetry("error", `Send failed to ${peer.peerId}: ${err.message}`);
      }
      return;
    }

    q.push(frameStr);
    this._pumpDirectSendQueue(peer);
  }

  executeActions(actions, opts = {}) {
    if (!Array.isArray(actions)) return;
    let logChanged = false;

    for (const act of actions) {
      switch (act.action) {
        case "send_wire": {
          const peer = this.directPeers.get(act.peerId);
          if (peer && peer.dc && peer.dc.readyState === "open") {
            this._sendWireFrameToPeer(peer, act.frame);
          }
          break;
        }
        case "log_updated": {
          logChanged = true;
          break;
        }
        case "auto_mesh_create_offer": {
          this.startRelayedOffer(act.targetPeerId, act.targetName, act.targetPubKey, act.viaPeerId);
          break;
        }
        case "auto_mesh_accept_offer": {
          this.acceptRelayedOffer(
            act.fromPeerId,
            act.fromName,
            act.fromPubKey,
            act.viaPeerId,
            act.sdp
          );
          break;
        }
        case "auto_mesh_apply_answer": {
          this.applyRelayedAnswer(act.fromPeerId, act.sdp);
          break;
        }
        case "auto_mesh_add_ice": {
          this.applyRelayedIce(act.fromPeerId, act.candidate);
          break;
        }
        case "bot_action": {
          this.addTelemetry(
            "bot_action",
            `${act.fromName || act.fromPeerId} clicked "${act.label || act.actionId}"`
          );
          if (this.warframeBot.settings.enabled && parseWarframeAction(act.actionId)) {
            this.handleWarframeBotAction(
              act.messageId,
              act.actionId,
              act.fromName || act.fromPeerId || "Peer"
            );
          } else {
            const targetMsg = act.messageId
              ? this.logMessages.find((m) => m.id === act.messageId)
              : null;
            const parsedBuiltin = targetMsg
              ? this.parseAnyBuiltinBotAction(targetMsg, act.actionId)
              : null;
            if (parsedBuiltin) {
              this.handleBuiltinBotAction(parsedBuiltin.botId, act.messageId, act.actionId, {
                actorPeerId: act.fromPeerId || null,
                actorName: act.fromName || act.fromPeerId || "Peer",
                value: act.value ?? null,
              });
            }
          }
          break;
        }
        case "media_sync": {
          if (act.state) {
            this.handleIncomingMediaSync(act.state);
          }
          break;
        }
        case "peer_colors": {
          if (act.colors && typeof act.colors === "object") {
            if (this._syncPeerColorsFromMap(act.colors)) {
              this._refreshPeerColorDom();
            }
          }
          break;
        }
        case "telemetry": {
          this.addTelemetry(act.event, act.detail);
          break;
        }
        default:
          break;
      }
    }

    if (logChanged && !opts.skipLogRefresh) {
      this.refreshLogFromWasm();
    }
  }

  _sendLocalIce(targetPeerId, viaPeerId, candidateJson) {
    try {
      const res = this.wasm.call({
        cmd: "send_relay_signal",
        toPeerId: targetPeerId,
        signalType: "ice",
        candidate: candidateJson,
        viaPeerId,
      });
      this.status = res.status;
      this.executeActions(res.actions);
    } catch {
      // ignore if relay closed
    }
  }

  async startRelayedOffer(targetPeerId, targetName, targetPubKey, viaPeerId) {
    const existingPeer = this.directPeers.get(targetPeerId);
    if (
      (existingPeer && existingPeer.transport === "direct" && existingPeer.dc?.readyState === "open") ||
      this.relayPeers.has(targetPeerId) ||
      this.roomDialing.has(targetPeerId) ||
      this.localDialing.has(targetPeerId)
    ) {
      return;
    }
    try {
      const pc = this.createPeerConnection();
      const { dc, voiceDc, bulkDc } = this.createPeerDataChannels(pc);
      const early = this.earlyRelayIce.get(targetPeerId) || [];
      this.earlyRelayIce.delete(targetPeerId);
      const entry = {
        peerId: targetPeerId,
        authorName: targetName || "Peer",
        peerPubKey: targetPubKey,
        viaPeerId,
        pc,
        dc,
        voiceDc,
        bulkDc,
        remoteDescSet: false,
        sdpSent: false,
        localIceQueue: [],
        pendingIce: early,
        fallbackTimer: null,
      };
      this.relayPeers.set(targetPeerId, entry);
      this.attachVoiceDataChannel(targetPeerId, voiceDc);
      this.attachBulkDataChannel(targetPeerId, bulkDc);
      this.attachDataChannel(pc, dc, targetPeerId, targetName, targetPubKey, true, viaPeerId, false);

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        const candJson = ev.candidate.toJSON();
        if (!entry.sdpSent) {
          entry.localIceQueue.push(candJson);
          return;
        }
        this._sendLocalIce(targetPeerId, viaPeerId, candJson);
      };

      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      if (this.relayPeers.get(targetPeerId) !== entry) {
        try {
          pc.close();
        } catch {
          // ignore
        }
        return;
      }

      const res = this.wasm.call({
        cmd: "send_relay_signal",
        toPeerId: targetPeerId,
        signalType: "offer",
        sdp: offer.sdp,
        viaPeerId,
      });
      this.status = res.status;
      this.executeActions(res.actions);

      entry.sdpSent = true;
      while (entry.localIceQueue.length > 0) {
        this._sendLocalIce(targetPeerId, viaPeerId, entry.localIceQueue.shift());
      }

      // If Direct WebRTC ICE through auto-mesh is blocked (e.g. phone VPN), fall back to Zero-Server Peer-Hop
      entry.fallbackTimer = setTimeout(() => {
        entry.fallbackTimer = null;
        if (this.relayPeers.get(targetPeerId) !== entry) return;
        const cur = this.directPeers.get(targetPeerId);
        if (cur && cur.dc?.readyState === "open") return;
        this.tryPeerHopFallback(targetPeerId, targetName, targetPubKey, "auto-mesh ICE timeout");
      }, DIRECT_FALLBACK_TIMEOUT_MS);

      this.renderAll();
    } catch (err) {
      const cur = this.relayPeers.get(targetPeerId);
      if (cur?.fallbackTimer) clearTimeout(cur.fallbackTimer);
      this.relayPeers.delete(targetPeerId);
      this.addTelemetry("error", `Auto-mesh offer to ${targetPeerId} failed: ${err.message}`);
    }
  }

  async acceptRelayedOffer(fromPeerId, fromName, fromPubKey, viaPeerId, sdp) {
    const existingPeer = this.directPeers.get(fromPeerId);
    if (existingPeer && existingPeer.transport === "direct" && existingPeer.dc?.readyState === "open") {
      return;
    }
    const prev = this.relayPeers.get(fromPeerId);
    if (prev) {
      if (prev.fallbackTimer) clearTimeout(prev.fallbackTimer);
      try {
        prev.pc.close();
      } catch {
        // ignore
      }
      this.relayPeers.delete(fromPeerId);
    }

    try {
      const pc = this.createPeerConnection();
      const early = this.earlyRelayIce.get(fromPeerId) || [];
      this.earlyRelayIce.delete(fromPeerId);
      const entry = {
        peerId: fromPeerId,
        authorName: fromName || "Peer",
        peerPubKey: fromPubKey,
        viaPeerId,
        pc,
        dc: null,
        remoteDescSet: false,
        sdpSent: false,
        localIceQueue: [],
        pendingIce: early,
      };
      this.relayPeers.set(fromPeerId, entry);

      pc.ondatachannel = (ev) => {
        if (ev.channel.label === "p2p-voice") {
          this.attachVoiceDataChannel(fromPeerId, ev.channel);
          return;
        }
        if (ev.channel.label === "p2p-bulk") {
          this.attachBulkDataChannel(fromPeerId, ev.channel);
          return;
        }
        entry.dc = ev.channel;
        this.attachDataChannel(
          pc,
          ev.channel,
          fromPeerId,
          fromName,
          fromPubKey,
          true,
          viaPeerId,
          false,
          true
        );
      };

      pc.onicecandidate = (ev) => {
        if (!ev.candidate) return;
        const candJson = ev.candidate.toJSON();
        if (!entry.sdpSent) {
          entry.localIceQueue.push(candJson);
          return;
        }
        this._sendLocalIce(fromPeerId, viaPeerId, candJson);
      };

      await pc.setRemoteDescription({ type: "offer", sdp });
      entry.remoteDescSet = true;
      await this.flushPendingIce(entry);

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);

      const res = this.wasm.call({
        cmd: "send_relay_signal",
        toPeerId: fromPeerId,
        signalType: "answer",
        sdp: answer.sdp,
        viaPeerId,
      });
      this.status = res.status;
      this.executeActions(res.actions);

      entry.sdpSent = true;
      while (entry.localIceQueue.length > 0) {
        this._sendLocalIce(fromPeerId, viaPeerId, entry.localIceQueue.shift());
      }
      this.renderAll();
    } catch (err) {
      this.relayPeers.delete(fromPeerId);
      this.addTelemetry("error", `Auto-mesh answer for ${fromPeerId} failed: ${err.message}`);
    }
  }

  async applyRelayedAnswer(fromPeerId, sdp) {
    const entry = this.relayPeers.get(fromPeerId);
    if (!entry) return;
    try {
      if (entry.pc.signalingState === "have-local-offer") {
        await entry.pc.setRemoteDescription({ type: "answer", sdp });
        entry.remoteDescSet = true;
        await this.flushPendingIce(entry);
      }
    } catch (err) {
      this.addTelemetry("error", `Auto-mesh apply answer from ${fromPeerId} failed: ${err.message}`);
    }
  }

  async applyRelayedIce(fromPeerId, candidate) {
    const entry = this.relayPeers.get(fromPeerId);
    if (!entry) {
      const direct = this.directPeers.get(fromPeerId);
      if (direct && direct.pc) {
        try {
          await direct.pc.addIceCandidate(candidate);
        } catch {
          // ignore late ICE
        }
        return;
      }
      const list = this.earlyRelayIce.get(fromPeerId) || [];
      list.push(candidate);
      this.earlyRelayIce.set(fromPeerId, list);
      return;
    }
    if (!entry.remoteDescSet) {
      entry.pendingIce.push(candidate);
      return;
    }
    try {
      await entry.pc.addIceCandidate(candidate);
    } catch {
      // ignore benign ICE error
    }
  }

  async flushPendingIce(entry) {
    while (entry.pendingIce.length > 0) {
      const cand = entry.pendingIce.shift();
      try {
        await entry.pc.addIceCandidate(cand);
      } catch {
        // ignore
      }
    }
  }

  /* ================= Synced Peer Color Registry ================= */

  _syncPeerColorsFromMap(colorsObj) {
    if (!colorsObj || typeof colorsObj !== "object") return false;
    const entries = Object.entries(colorsObj);
    let changed = entries.length !== this.peerColors.size;
    if (!changed) {
      for (const [pid, idx] of entries) {
        if (this.peerColors.get(pid) !== idx) {
          changed = true;
          break;
        }
      }
    }
    if (!changed) return false;
    this.peerColors.clear();
    for (const [pid, idx] of entries) {
      if (typeof idx === "number" && Number.isInteger(idx) && idx >= 0) {
        this.peerColors.set(pid, idx);
      }
    }
    return true;
  }

  _syncPeerColorsFromStatus() {
    if (!this.status || !this.status.peerColors) return false;
    return this._syncPeerColorsFromMap(this.status.peerColors);
  }

  getPeerColorIndex(peerId) {
    if (peerId && this.peerColors.has(peerId)) {
      return this.peerColors.get(peerId);
    }
    if (
      peerId &&
      this.status &&
      this.status.peerColors &&
      typeof this.status.peerColors[peerId] === "number"
    ) {
      return this.status.peerColors[peerId];
    }
    return fallbackPeerColorIndex(peerId);
  }

  getPeerColorSpec(peerId) {
    return colorSpecForIndex(this.getPeerColorIndex(peerId));
  }

  _refreshPeerColorDom() {
    if (!this.status) return;
    // 1. Update top-bar NAME tag to match self's synced room color (default Mint in Lobby)
    const nameTag = document.querySelector(".name-hero-tag");
    if (nameTag) {
      const inSession = Boolean(this.activeRoom || (this.status.peers && this.status.peers.length > 0));
      const selfSpec = inSession
        ? this.getPeerColorSpec(this.status.peerId)
        : colorSpecForIndex(0);
      applyPeerColorToElement(nameTag, selfSpec);
    }

    // 2. Update all existing chat message stripes & editor swatches in place (never rebuilds video/GIF DOM nodes)
    const logFeed = this.el["log-feed"];
    if (logFeed) {
      for (const stripe of logFeed.querySelectorAll(".msg-stripe[data-msg-author]")) {
        const authorId = stripe.getAttribute("data-msg-author");
        if (authorId) {
          applyPeerColorToElement(stripe, this.getPeerColorSpec(authorId));
        }
      }
      for (const sw of logFeed.querySelectorAll(".msg-editor-swatch[data-peer-color-id]")) {
        const pid = sw.getAttribute("data-peer-color-id");
        if (pid) {
          applyPeerColorToElement(sw, this.getPeerColorSpec(pid));
        }
      }
    }

    // 3. Update active voice tiles in place without losing slider focus or interrupting audio
    const voiceList = this.el["voice-participant-list"];
    if (voiceList) {
      for (const card of voiceList.querySelectorAll(".voice-card[data-voice-row]")) {
        const rowKey = card.getAttribute("data-voice-row");
        if (!rowKey) continue;
        const pid = rowKey === "self" ? this.status.peerId : rowKey;
        applyPeerColorToElement(card, this.getPeerColorSpec(pid));
      }
    }

    // 4. Update Advanced Peer List color swatches in place
    const peerList = this.el["peer-list"];
    if (peerList) {
      for (const swatch of peerList.querySelectorAll(".peer-color-swatch[data-peer-color-id]")) {
        const pid = swatch.getAttribute("data-peer-color-id");
        if (pid) {
          applyPeerColorToElement(swatch, this.getPeerColorSpec(pid));
        }
      }
    }
  }

  /* ================= Rendering ================= */

  _resetPeerPresenceSoundState(suppressMs = 1500) {
    this._soundKnownRoomPeers = new Set();
    this._soundKnownVoicePeers = new Set();
    this._soundSuppressUntilMs = Date.now() + Math.max(0, Number(suppressMs) || 0);
  }

  _syncPeerPresenceSounds(nowMs = Date.now()) {
    const peers = Array.isArray(this.status?.peers) ? this.status.peers : [];
    const selfId = this.status?.peerId || "";
    const nextRoomIds = new Set();
    const nextVoiceIds = new Set();
    for (const p of peers) {
      if (!p || !p.peerId || p.peerId === selfId) continue;
      nextRoomIds.add(p.peerId);
      if (p.inVoice) nextVoiceIds.add(p.peerId);
    }

    const prevRoom = this._soundKnownRoomPeers || new Set();
    const prevVoice = this._soundKnownVoicePeers || new Set();
    this._soundKnownRoomPeers = nextRoomIds;
    this._soundKnownVoicePeers = nextVoiceIds;

    if (nowMs < (this._soundSuppressUntilMs || 0)) return;
    if (this.voice?.deafened) return;

    let hasNewVoiceJoin = false;
    for (const id of nextVoiceIds) {
      if (!prevVoice.has(id)) {
        hasNewVoiceJoin = true;
        break;
      }
    }
    let hasVoiceLeave = false;
    for (const id of prevVoice) {
      if (!nextVoiceIds.has(id)) {
        hasVoiceLeave = true;
        break;
      }
    }
    let hasNewRoomJoin = false;
    for (const id of nextRoomIds) {
      if (!prevRoom.has(id)) {
        hasNewRoomJoin = true;
        break;
      }
    }

    if (hasNewVoiceJoin) {
      this.uiSounds?.play("voice_join");
    } else if (hasNewRoomJoin) {
      this.uiSounds?.play("peer_join");
    } else if (hasVoiceLeave) {
      this.uiSounds?.play("voice_leave");
    }
  }

  syncAssistantComposerUi() {
    const messages = this._getMessagesForVoiceControls();
    const peers = this.status?.peers || [];
    const assistant = detectRoomAssistant(messages, peers);
    this._detectedAssistant = assistant;
    if (!assistant && this.composerAgentMode) {
      this.composerAgentMode = false;
    }

    const active = Boolean(assistant && this.composerAgentMode);
    const aiBtn = this.el?.["btn-composer-ai"];
    const pill = this.el?.["composer-agent-pill"];
    const form = this.el?.["chat-composer-form"];
    const input = this.el?.["chat-text-input"];
    const thinkingBar = this.el?.["chat-thinking-bar"];

    if (aiBtn) {
      aiBtn.classList.toggle("hidden", !assistant);
      aiBtn.classList.toggle("is-active", active);
      if (typeof aiBtn.setAttribute === "function") {
        aiBtn.setAttribute("aria-pressed", active ? "true" : "false");
      }
      if (assistant) {
        const pipe = assistant.pipelineName ? ` (${assistant.pipelineName})` : "";
        aiBtn.title = active
          ? `Direct /ai mode active (${assistant.name}${pipe}) — click or press Esc to return to normal chat`
          : `Toggle /ai mode — ask ${assistant.name}${pipe} in voice + chat`;
      }
    }
    if (pill) {
      pill.classList.toggle("hidden", !active);
    }
    if (form) {
      form.classList.toggle("is-agent-mode", active);
    }
    if (input) {
      if (active && assistant) {
        const pipePart = assistant.pipelineName
          ? `${assistant.pipelineName} · voice + chat`
          : "voice + chat";
        input.placeholder = `Ask ${assistant.name} (${pipePart})…`;
      } else {
        input.placeholder = "Write a message…";
      }
    }

    if (thinkingBar) {
      let thinkingBot = null;
      for (const p of peers) {
        if (!p || !p.peerId) continue;
        const vc = extractPeerVoiceControls(messages, p.peerId);
        if (vc && vc.activity === "thinking") {
          const isDetected = assistant && assistant.peerId === p.peerId;
          thinkingBot = {
            name: normalizeAiLabelText(p.authorName || (isDetected ? assistant.name : "AI"), "AI").trim() || "AI",
            pipelineName: isDetected ? assistant.pipelineName : "",
          };
          break;
        }
      }
      if (thinkingBot) {
        const pipeHtml = thinkingBot.pipelineName
          ? `<span class="chat-thinking-pipeline">${escapeHtml(thinkingBot.pipelineName)}</span>`
          : "";
        const nextHtml =
          `<span class="voice-bot-thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>` +
          `<span class="chat-thinking-label"><strong>${escapeHtml(thinkingBot.name)}</strong> is thinking</span>` +
          pipeHtml;
        if (thinkingBar.innerHTML !== nextHtml) {
          thinkingBar.innerHTML = nextHtml;
        }
        thinkingBar.classList.remove("hidden");
      } else {
        thinkingBar.classList.add("hidden");
        if (thinkingBar.innerHTML !== "") {
          thinkingBar.innerHTML = "";
        }
      }
    }
  }

  setComposerAgentMode(active, { focus = false } = {}) {
    const hasAssistant = Boolean(
      this._detectedAssistant ||
        detectRoomAssistant(this._getMessagesForVoiceControls(), this.status?.peers || [])
    );
    this.composerAgentMode = Boolean(active && hasAssistant);
    this.closeSlashMenu();
    this.syncAssistantComposerUi();
    if (focus && this.el?.["chat-text-input"] && typeof this.el["chat-text-input"].focus === "function") {
      this.el["chat-text-input"].focus();
    }
  }

  /**
   * Automatically activates `/ai` composer mode as soon as the user types `/ai ` (or pastes `/ai <msg>`)
   * in the chat input, matching clicking the `/ai` badge.
   */
  tryAutoActivateAgentModeFromInput() {
    const input = this.el?.["chat-text-input"];
    if (!input || this.composerAgentMode) return false;
    const raw = String(input.value ?? "");
    const match = raw.match(/^\s*\/(ai|assist|ha)\s+([\s\S]*)$/i);
    if (!match) return false;
    const assistant =
      this._detectedAssistant ||
      detectRoomAssistant(this._getMessagesForVoiceControls(), this.status?.peers || []);
    if (!assistant) return false;
    const remainder = match[2] || "";
    input.value = remainder;
    this.setComposerAgentMode(true, { focus: true });
    if (typeof input.setSelectionRange === "function") {
      try {
        input.setSelectionRange(remainder.length, remainder.length);
      } catch {
        // ignore
      }
    }
    return true;
  }

  closeSlashMenu() {
    this._slashMenuItems = [];
    this.slashMenuIndex = 0;
    const menu = this.el?.["chat-slash-menu"];
    if (menu) {
      menu.classList.add("hidden");
      menu.innerHTML = "";
    }
  }

  _highlightSlashMenuSelection() {
    const menu = this.el?.["chat-slash-menu"];
    if (!menu) return;
    for (const el of menu.querySelectorAll("[data-slash-idx]")) {
      const idx = Number(el.dataset.slashIdx);
      const isAct = idx === this.slashMenuIndex;
      el.classList.toggle("is-active", isAct);
      el.setAttribute("aria-selected", isAct ? "true" : "false");
    }
  }

  renderSlashMenu() {
    const menu = this.el?.["chat-slash-menu"];
    const input = this.el?.["chat-text-input"];
    if (!menu || !input) return;

    const assistant =
      this._detectedAssistant ||
      detectRoomAssistant(this._getMessagesForVoiceControls(), this.status?.peers || []);
    const items = getSlashCommandSuggestions(input.value || "", {
      assistant,
      warframeEnabled: Boolean(this.warframeBot?.settings?.enabled),
    });

    if (items.length === 0) {
      this.closeSlashMenu();
      return;
    }

    this._slashMenuItems = items;
    if (this.slashMenuIndex >= items.length || this.slashMenuIndex < 0) {
      this.slashMenuIndex = 0;
    }

    menu.innerHTML = items
      .map((item, idx) => {
        const isAct = idx === this.slashMenuIndex;
        const iconSvg =
          item.icon && hasIcon(item.icon)
            ? renderIconSvg(item.icon, { size: 13, className: "chat-slash-icon" })
            : "";
        return (
          `<button type="button" class="chat-slash-item${isAct ? " is-active" : ""}" role="option" aria-selected="${isAct ? "true" : "false"}" data-slash-idx="${idx}">` +
          `${iconSvg}` +
          `<span class="chat-slash-cmd">${escapeHtml(item.label)}</span>` +
          `<span class="chat-slash-desc">${escapeHtml(item.desc)}</span>` +
          `</button>`
        );
      })
      .join("");
    menu.classList.remove("hidden");
  }

  applySlashCommand(item) {
    if (!item) return;
    const input = this.el?.["chat-text-input"];
    const form = this.el?.["chat-composer-form"];
    this.closeSlashMenu();
    if (!input) return;

    if (item.enterAgentMode) {
      input.value = "";
      this.setComposerAgentMode(true, { focus: true });
      return;
    }

    input.value = item.command;
    if (item.submit && form) {
      if (typeof form.requestSubmit === "function") {
        form.requestSubmit();
      } else if (typeof form.dispatchEvent === "function") {
        form.dispatchEvent(new Event("submit", { cancelable: true }));
      }
      return;
    }
    if (typeof input.focus === "function") {
      input.focus();
    }
    if (typeof input.setSelectionRange === "function") {
      try {
        input.setSelectionRange(input.value.length, input.value.length);
      } catch {
        // ignore
      }
    }
  }

  _pinnedStorageKey() {
    const scope = this.activeRoom?.topic || this.activeRoom?.name || "default";
    return `p2p-direct-pinned-msgs-v1:${scope}`;
  }

  _loadSessionPinnedMessages() {
    this.pinnedMessageIds = new Set();
    this._lastPinnedSig = "";
    try {
      if (typeof sessionStorage === "undefined") return;
      const raw = sessionStorage.getItem(this._pinnedStorageKey());
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (typeof id === "string" && id.trim()) {
            this.pinnedMessageIds.add(id);
          }
        }
      }
    } catch {
      // ignore storage errors
    }
  }

  _saveSessionPinnedMessages() {
    try {
      if (typeof sessionStorage === "undefined") return;
      const key = this._pinnedStorageKey();
      const arr = Array.from(this.pinnedMessageIds);
      if (arr.length === 0) {
        sessionStorage.removeItem(key);
      } else {
        sessionStorage.setItem(key, JSON.stringify(arr));
      }
    } catch {
      // ignore storage errors
    }
  }

  setChatFilter(filter) {
    const normalized = filter === "ai" || filter === "pinned" ? filter : "all";
    this.chatFilter = this.chatFilter === normalized ? "all" : normalized;
    this.renderChatFilterPills();
    this.renderLog();
  }

  togglePinMessage(msgId) {
    const cleanId = String(msgId || "").trim();
    if (!cleanId) return false;
    let pinned;
    if (this.pinnedMessageIds.has(cleanId)) {
      this.pinnedMessageIds.delete(cleanId);
      pinned = false;
    } else {
      this.pinnedMessageIds.add(cleanId);
      pinned = true;
    }
    if (this.chatFilter === "pinned" && this.pinnedMessageIds.size === 0) {
      this.chatFilter = "all";
    }
    this._saveSessionPinnedMessages();
    this._lastPinnedSig = "";
    this.renderChatFilterPills();
    this.renderPinnedMessagesBar();
    this.renderLog();
    return pinned;
  }

  jumpToMessage(msgId) {
    const cleanId = String(msgId || "").trim();
    if (!cleanId) return false;
    if (this.settingsOpen) {
      this.toggleSettingsModal(false);
    }
    if (this.rawJsonMode) {
      this.rawJsonMode = false;
      if (this.el["btn-toggle-raw"]) {
        this.el["btn-toggle-raw"].textContent = "Raw JSON";
      }
    }
    const feed = this.el?.["log-feed"];
    if (!feed) return false;
    let targetEl = feed.querySelector(`.log-entry[data-msg-id="${CSS.escape(cleanId)}"]`);
    if (!targetEl && this.chatFilter !== "all") {
      this.chatFilter = "all";
      this.renderChatFilterPills();
      this.renderLog();
      targetEl = feed.querySelector(`.log-entry[data-msg-id="${CSS.escape(cleanId)}"]`);
    }
    if (!targetEl) return false;
    targetEl.scrollIntoView({ behavior: "smooth", block: "center" });
    targetEl.classList.remove("is-wf-highlight");
    void targetEl.offsetWidth;
    targetEl.classList.add("is-wf-highlight");
    setTimeout(() => {
      if (targetEl.isConnected) targetEl.classList.remove("is-wf-highlight");
    }, 1500);
    return true;
  }

  _getValidPinnedMessages() {
    if (!this.pinnedMessageIds || this.pinnedMessageIds.size === 0) return [];
    const byId = new Map();
    for (const m of this.logMessages) {
      if (m && m.id && !m.deleted && !isHiddenChatMessage(m)) byId.set(m.id, m);
    }
    const out = [];
    let pruned = false;
    for (const id of Array.from(this.pinnedMessageIds)) {
      const msg = byId.get(id);
      if (msg) {
        out.push(msg);
      } else if (this.logMessages.length > 0) {
        this.pinnedMessageIds.delete(id);
        pruned = true;
      }
    }
    if (pruned) {
      this._saveSessionPinnedMessages();
    }
    return out;
  }

  renderChatFilterPills() {
    const aiBtn = this.el?.["btn-chat-ai-filter"];
    const pinnedBtn = this.el?.["btn-chat-pinned-filter"];
    const assistant =
      this._detectedAssistant ||
      detectRoomAssistant(this._getMessagesForVoiceControls(), this.status?.peers || []);
    const assistantPeerId = assistant?.peerId || "";

    let aiCount = 0;
    for (const m of this.logMessages) {
      if (isAiRelatedMessage(m, assistantPeerId)) aiCount++;
    }
    const showAiPill = Boolean(assistant || aiCount > 0);
    if (!showAiPill && this.chatFilter === "ai") {
      this.chatFilter = "all";
    }
    if (aiBtn) {
      aiBtn.classList.toggle("hidden", !showAiPill);
      const aiActive = this.chatFilter === "ai";
      aiBtn.classList.toggle("is-active", aiActive);
      aiBtn.setAttribute("aria-pressed", aiActive ? "true" : "false");
      const aiIcon = renderIconSvg("ai", { size: 11, className: "metro-icon" });
      const countText = aiCount > 0 ? ` · ${aiCount}` : "";
      aiBtn.innerHTML = `${aiIcon}<span>AI${countText}</span>`;
      aiBtn.title = aiActive
        ? "Showing AI messages — click to show all chat"
        : "Filter chat to show /ai prompts and AI responses";
    }

    const pinnedList = this._getValidPinnedMessages();
    const showPinnedPill = pinnedList.length > 0;
    if (!showPinnedPill && this.chatFilter === "pinned") {
      this.chatFilter = "all";
    }
    if (pinnedBtn) {
      pinnedBtn.classList.toggle("hidden", !showPinnedPill);
      const pinActive = this.chatFilter === "pinned";
      pinnedBtn.classList.toggle("is-active", pinActive);
      pinnedBtn.setAttribute("aria-pressed", pinActive ? "true" : "false");
      const pinIcon = renderIconSvg("pin", { size: 11, className: "metro-icon" });
      pinnedBtn.innerHTML = `${pinIcon}<span>PINNED · ${pinnedList.length}</span>`;
      pinnedBtn.title = pinActive
        ? "Showing pinned messages — click to show all chat"
        : "Filter chat to show pinned messages";
    }
  }

  _summarizePinnedMessagePreview(m) {
    if (!m || !m.payload) return { prompt: "", body: "" };
    if (m.type === "bot" && typeof m.payload === "object") {
      const card = normalizeAssistantCardPayload(m.payload);
      const title = stripBotEmojis(card.title || m.authorName || "Bot").trim();
      const badge = stripBotEmojis(card.badge || "").trim();
      let exchangeSummary = "";
      if (Array.isArray(card.blocks)) {
        for (const blk of card.blocks) {
          const ex = parseLastExchangeBlock(blk);
          if (ex) {
            const reqPart = ex.prompt ? `${ex.speaker}: ${ex.prompt}` : "";
            const resPart = ex.response ? `${ex.responder}: ${ex.response}` : "";
            exchangeSummary = [reqPart, resPart].filter(Boolean).join(" → ");
            break;
          }
        }
      }
      const fallbackText = stripBotEmojis(card.text || "").replace(/\s+/g, " ").trim();
      const headerPart = badge ? `${title} [${badge}]` : title;
      return {
        prompt: "",
        body: (exchangeSummary || fallbackText || headerPart).slice(0, 220),
      };
    }
    if (m.type === "chat" && typeof m.payload === "object") {
      const isReply = Boolean(m.payload.assistant || m.payload.replyTo?.pipeline);
      const prompt = isReply
        ? findPromptForAssistantReply(this.logMessages, m.id, m.payload.replyTo)
        : "";
      let text = String(m.payload.text || "")
        .replace(/```[\s\S]*?```/g, "[code]")
        .replace(/\[([^\]\n]+)\]\(https?:\/\/[^\s)]+\)/gi, "$1")
        .replace(/^[ \t]*#{1,6}[ \t]+/gm, "")
        .replace(/^[ \t]*>[ \t]?/gm, "")
        .replace(/[*_~`]+/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (!text) {
        const imgs = Array.isArray(m.payload.images) ? m.payload.images.length : 0;
        const vids = Array.isArray(m.payload.videos) ? m.payload.videos.length : 0;
        if (vids > 0) text = `[${vids} video${vids > 1 ? "s" : ""}]`;
        else if (imgs > 0) text = `[${imgs} image${imgs > 1 ? "s" : ""}]`;
        else text = "(empty message)";
      }
      return {
        prompt: prompt.slice(0, 140),
        body: text.slice(0, 220),
      };
    }
    return {
      prompt: "",
      body: JSON.stringify(m.payload).slice(0, 180),
    };
  }

  renderPinnedMessagesBar() {
    const bar = this.el?.["chat-pinned-bar"];
    const listEl = this.el?.["chat-pinned-list"];
    const countEl = this.el?.["chat-pinned-count"];
    const toggleBtn = this.el?.["btn-chat-pinned-toggle"];
    if (!bar || !listEl) return;

    const pinnedMsgs = this._getValidPinnedMessages();
    if (pinnedMsgs.length === 0) {
      bar.classList.add("hidden");
      if (this._lastPinnedSig !== "empty") {
        listEl.innerHTML = "";
        this._lastPinnedSig = "empty";
      }
      return;
    }

    bar.classList.remove("hidden");
    bar.classList.toggle("is-collapsed", this.pinnedBarCollapsed);
    if (countEl) countEl.textContent = String(pinnedMsgs.length);
    if (toggleBtn) {
      toggleBtn.textContent = this.pinnedBarCollapsed ? "Show" : "Hide";
      toggleBtn.setAttribute("aria-expanded", this.pinnedBarCollapsed ? "false" : "true");
    }

    const sig = `${this.pinnedBarCollapsed ? "c1" : "c0"}:${pinnedMsgs
      .map((m) => `${m.id}|${messageEditRev(m)}`)
      .join(",")}`;
    if (sig === this._lastPinnedSig) return;
    this._lastPinnedSig = sig;

    if (this.pinnedBarCollapsed) {
      listEl.classList.add("hidden");
      return;
    }
    listEl.classList.remove("hidden");

    const rowsHtml = pinnedMsgs
      .map((m) => {
        const stripeColor = this.getPeerColorSpec(m.author);
        const stripeStyle = stripeColor.styleAttr ? ` style="${stripeColor.styleAttr}"` : "";
        const preview = this._summarizePinnedMessagePreview(m);
        const author = escapeHtml(normalizeAiLabelText(m.authorName || "Peer", "Peer"));
        const aiTag = isAiRelatedMessage(m, this._detectedAssistant?.peerId || "")
          ? '<span class="chat-pinned-tag">AI</span>'
          : m.type === "bot"
            ? '<span class="chat-pinned-tag">BOT</span>'
            : "";
        const promptHtml = preview.prompt
          ? `<span class="chat-pinned-prompt"><span class="chat-pinned-prompt-lbl">REQ</span> ${escapeHtml(preview.prompt)}</span>`
          : "";
        return `
          <div class="chat-pinned-item" role="listitem" data-pinned-item-id="${escapeHtml(m.id)}">
            <span class="chat-pinned-stripe ${stripeColor.className}"${stripeStyle} aria-hidden="true"></span>
            <button type="button" class="chat-pinned-jump" data-jump-pinned="${escapeHtml(m.id)}" title="Jump to pinned message in chat">
              <span class="chat-pinned-meta">
                <strong class="chat-pinned-author">${author}</strong>
                ${aiTag}
                <span class="chat-pinned-time">${escapeHtml(formatTime(m.ts))}</span>
              </span>
              ${promptHtml}
              <span class="chat-pinned-body">${escapeHtml(preview.body)}</span>
            </button>
            <button type="button" class="chat-pinned-unpin" data-unpin-msg="${escapeHtml(m.id)}" title="Unpin message" aria-label="Unpin message">×</button>
          </div>
        `;
      })
      .join("");

    listEl.innerHTML = rowsHtml;
    for (const jumpBtn of listEl.querySelectorAll("[data-jump-pinned]")) {
      jumpBtn.addEventListener("click", () => this.jumpToMessage(jumpBtn.dataset.jumpPinned));
    }
    for (const unpinBtn of listEl.querySelectorAll("[data-unpin-msg]")) {
      unpinBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.togglePinMessage(unpinBtn.dataset.unpinMsg);
      });
    }
  }

  renderAll() {
    const colorsChanged = this._syncPeerColorsFromStatus();
    this._syncPeerPresenceSounds();
    this.syncLayoutAttributes();
    this.renderHeader();
    this.renderRoomCard();
    this.renderWizard();
    this.renderConnectBanners();
    this.renderVoicePanel();
    this.renderRoomTimers();
    this.syncAssistantComposerUi();
    this.renderPeers();
    this.renderTopology();
    this.renderStats();
    this.renderTypeFilterOptions();
    this.renderLog();
    if (colorsChanged) {
      this._refreshPeerColorDom();
    }
  }

  /**
   * Fast-path render for chat/GIF/video messages: skips full SVG topology / voice / wizard
   * rebuilds so incoming/outgoing media paints in ~1-3 ms without perturbing live audio.
   */
  renderMessageUpdate() {
    const colorsChanged = this._syncPeerColorsFromStatus();
    this.renderStats();
    this.renderTypeFilterOptions();
    this.renderLog();
    this.renderRoomTimers();
    this.syncAssistantComposerUi();
    if (this.status?.peers?.some((p) => p.inVoice)) {
      this.renderVoicePanel();
    }
    if (colorsChanged) {
      this._refreshPeerColorDom();
    }
  }

  buildBotCliCommand() {
    const roomUrl = this.activeRoom?.url || "<paste-room-link>";
    const passFlag = this.activeRoom?.encrypted ? ' --passphrase "<room-passphrase>"' : "";
    return `node bot/bridge.mjs --room "${roomUrl}" --name "MyBot" --port 8765${passFlag}`;
  }

  renderRoomCard() {
    const isActive = Boolean(this.activeRoom);
    const peerCount = this.status?.peers?.length || 0;
    const relayState = this.roomRelayStatus?.state || "connecting";
    const relayCount = this.roomRelayStatus?.connectedCount || 0;

    if (this.el["bot-cli-command"]) {
      this.el["bot-cli-command"].value = this.buildBotCliCommand();
    }

    let badgeText = "Connecting…";
    let badgeClass = "badge pending";
    let statusTitle = "Connecting to room…";
    let isLive = false;
    const blockedCount = this.relayNeededPeers?.size || 0;
    const strictNoRelay =
      isActive && Boolean(this.networkSettings?.blockThirdPartySignaling) && !this.roomUsesCustomRelay;
    const hostModeOn = isActive && Boolean(this.networkSettings?.electedHostSignaling);
    const hostInfo = hostModeOn ? this.getElectedHostInfo() : null;
    if (peerCount > 0) {
      const hostSuffix =
        blockedCount > 0
          ? " · Relay Needed"
          : hostModeOn && hostInfo?.isSelfHost
            ? " · Host"
            : hostModeOn && this.signalingParkedForHost
              ? " · Via Host"
              : "";
      badgeText = `Live · ${peerCount} ${peerCount === 1 ? "peer" : "peers"}${hostSuffix}`;
      badgeClass = blockedCount > 0 ? "badge pending" : "badge auto";
      statusTitle =
        blockedCount > 0
          ? `${peerCount} connected, ${blockedCount} blocked (needs your own relay)`
          : hostModeOn && hostInfo?.isSelfHost
            ? `Room online (${peerCount} ${peerCount === 1 ? "peer" : "peers"}) — you are the elected Host signaling for new joiners`
            : hostModeOn && this.signalingParkedForHost
              ? `Room online (${peerCount} ${peerCount === 1 ? "peer" : "peers"}) — signaling delegated to Host ${hostInfo?.hostName || "Peer"} (0 broker sockets)`
              : `Room online — ${peerCount} ${peerCount === 1 ? "peer" : "peers"} connected`;
      isLive = true;
    } else if (blockedCount > 0) {
      badgeText = "Relay Needed";
      badgeClass = "badge pending";
      statusTitle = "Direct P2P failed — add your own relay in Settings → Network";
      isLive = false;
    } else if (strictNoRelay) {
      badgeText = "No Relay";
      badgeClass = "badge pending";
      statusTitle = "3rd-party signaling blocked — add your own relay in Settings → Network";
      isLive = false;
    } else if (isActive && relayState === "live" && relayCount > 0) {
      badgeText = this.roomUsesCustomRelay
        ? hostModeOn
          ? "Ready · Host (Your Relay)"
          : "Ready · Your Relay"
        : hostModeOn
          ? "Ready · Host"
          : "Ready";
      badgeClass = "badge auto";
      statusTitle = this.roomUsesCustomRelay
        ? "Room ready on your own relay — waiting for peers"
        : hostModeOn
          ? "Room Host ready — listening for new joiners"
          : "Room ready — waiting for peers";
      isLive = true;
    }

    // Update Simple Mode architectural room ribbon
    if (this.el["simple-room-bar"]) {
      const displayName = isActive
        ? this.activeRoom.name || "Shared Room"
        : this.status?.room && this.status.room !== "mesh-main" && this.status.room !== "default"
          ? this.status.room
          : "Direct Room";
      this.el["simple-room-name"].textContent = displayName;
      this.el["simple-room-badge"].textContent = badgeText;
      this.el["simple-room-badge"].className = badgeClass;
      if (this.el["simple-room-status-wrap"]) {
        this.el["simple-room-status-wrap"].classList.toggle("is-live", isLive);
        this.el["simple-room-status-wrap"].title = statusTitle;
        this.el["simple-room-status-wrap"].setAttribute("aria-label", statusTitle);
      }
      this.el["btn-simple-copy-link"].classList.toggle("hidden", !isActive);
    }

    this.renderSavedRooms();

    if (!this.el["room-link-card"]) return;
    this.el["room-link-card"].classList.toggle("is-active", isActive);
    this.el["room-link-setup"].classList.toggle("hidden", isActive);
    this.el["room-link-active"].classList.toggle("hidden", !isActive);

    if (!isActive) return;

    this.el["room-active-name"].textContent = this.activeRoom.name || "Shared Room";
    this.el["room-link-output"].value = this.activeRoom.url;
    this.el["btn-room-share"].classList.toggle("hidden", typeof navigator.share !== "function");

    const badge = this.el["room-relay-badge"];
    badge.textContent = badgeText;
    badge.className = badgeClass;

    if (peerCount > 0) {
      this.el["room-active-hint"].textContent =
        "Share this link anytime — new people who open it join this room automatically.";
    } else if (this.activeRoom.encrypted) {
      this.el["room-active-hint"].textContent =
        "Passphrase-protected room ready. Share this link and your passphrase — anyone who opens it joins automatically.";
    } else {
      this.el["room-active-hint"].textContent =
        "You're the first one here. Share this link — everyone who opens it will join you automatically.";
    }
  }

  renderHeader() {
    if (!this.status) return;
    this._syncPeerColorsFromStatus();
    const nameTag = document.querySelector(".name-hero-tag");
    if (nameTag) {
      const inSession = Boolean(this.activeRoom || (this.status.peers && this.status.peers.length > 0));
      applyPeerColorToElement(
        nameTag,
        inSession ? this.getPeerColorSpec(this.status.peerId) : colorSpecForIndex(0)
      );
    }
    this.el["peer-id-display"].textContent = this.status.peerId;
    this.el["lamport-display"].textContent = String(this.status.lamport);
    this.el["peer-count-display"].textContent = String(this.status.peers.length);
    this.el["log-count-display"].textContent = String(this.status.logCount);
    this.el["next-lamport-preview"].textContent =
      this.composerMode === "chat"
        ? "URLs & images supported"
        : `next lamport: ${this.status.lamport + 1}`;

    if (this.status.e2ee) {
      const shortFp = this.status.e2ee.keyFingerprint.slice(0, 9);
      this.el["key-fp-display"].textContent = shortFp;
      this.el["key-fp-display"].parentElement.title =
        `End-to-End Encrypted Room Key · Fingerprint: ${this.status.e2ee.keyFingerprint}`;
      this.el["e2ee-mode-label"].textContent = this.status.e2ee.passphraseMode
        ? `Passphrase · ${shortFp}`
        : `Auto · ${shortFp}`;
    }

    const isOnline = this.status.peers.length > 0;
    this.el["mesh-status-chip"].classList.toggle("live", isOnline);
    this.el["mesh-status-dot"].classList.toggle("online", isOnline);

    const remoteInVoice = (this.status.peers || []).filter((p) => p.inVoice).length;
    const totalInVoice = remoteInVoice + (this.voice.inVoice ? 1 : 0);
    this.el["voice-header-chip"].classList.toggle("hidden", totalInVoice === 0);
    this.el["voice-header-chip"].classList.toggle("live", this.voice.inVoice);
    this.el["voice-header-count"].textContent = String(totalInVoice);
  }

  renderConnectBanners() {
    if (!this.status) return;

    const localTarget =
      !this.activeRoom && this.directPeers.size === 0 && this.logMessages.length === 0
        ? this.discoveredLocalMeshes.values().next().value
        : null;
    if (localTarget) {
      this.el["local-mesh-banner"].classList.remove("hidden");
      this.el["local-mesh-fp"].textContent = `Key ${localTarget.keyFingerprint.slice(0, 9)}`;
      this.el["local-mesh-desc"].textContent =
        `${localTarget.authorName} is open in another tab (${localTarget.logCount} messages). Connect directly in 1 click.`;
      this.el["btn-join-local-mesh"].textContent = `Join ${localTarget.authorName}`;
    } else {
      this.el["local-mesh-banner"].classList.add("hidden");
    }
  }

  _getMessagesForVoiceControls() {
    if (Array.isArray(this.logMessages) && this.logMessages.length > 0) {
      return this.logMessages;
    }
    if (Array.isArray(this.status?.messages) && this.status.messages.length > 0) {
      return this.status.messages;
    }
    return [];
  }

  getPeerVoiceControls(peerId) {
    return extractPeerVoiceControls(this._getMessagesForVoiceControls(), peerId);
  }

  handleVoiceBotButtonClick(btnEl) {
    if (!btnEl || btnEl.disabled) return;
    const msgId =
      btnEl.dataset?.voiceBotMsgId || btnEl.getAttribute?.("data-voice-bot-msg-id") || "";
    const actionId =
      btnEl.dataset?.voiceBotActionId || btnEl.getAttribute?.("data-voice-bot-action-id") || "";
    const peerId =
      btnEl.dataset?.voiceBotPeerId || btnEl.getAttribute?.("data-voice-bot-peer-id") || "";
    const idxAttr =
      btnEl.dataset?.voiceBotBtnIdx ?? btnEl.getAttribute?.("data-voice-bot-btn-idx");
    const btnIdx =
      idxAttr !== undefined && idxAttr !== null && idxAttr !== "" ? Number(idxAttr) : -1;
    if (!msgId || !actionId) return;

    const messages = this._getMessagesForVoiceControls();
    let isDeleted = false;
    let targetMsg = null;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (!m || typeof m !== "object") continue;
      if (m.type === "msg-delete" && m.payload?.targetId === msgId) {
        isDeleted = true;
        break;
      }
      if (!targetMsg && m.id === msgId) {
        targetMsg = m;
      }
    }
    if (isDeleted || !targetMsg || targetMsg.deleted) return;
    if (peerId && targetMsg.author && targetMsg.author !== peerId) return;

    const rawVc = getRawVoiceControlsFromMessage(targetMsg);
    const vc = sanitizeBotVoiceControls(rawVc);
    if (!vc || vc.buttons.length === 0) return;

    const btnObj =
      (btnIdx >= 0 && vc.buttons[btnIdx] && vc.buttons[btnIdx].id === actionId
        ? vc.buttons[btnIdx]
        : vc.buttons.find((b) => b.id === actionId)) || null;
    if (!btnObj || btnObj.disabled) return;

    this.handleBotButtonClick(targetMsg, btnObj, btnEl);
  }

  renderVoicePanel(forceRebuild = false) {
    if (!this.status) return;
    const peersInVoice = (this.status.peers || []).filter((p) => p.inVoice);
    const peerMap = new Map(peersInVoice.map((p) => [p.peerId, p]));
    const totalInVoice = peersInVoice.length + (this.voice.inVoice ? 1 : 0);

    // Maintain stable participant order so existing cards stay put and joining adds you cleanly
    const activeKeys = new Set(peerMap.keys());
    if (this.voice.inVoice) {
      activeKeys.add("self");
    }
    const ordered = this.voice.joinOrder.filter((k) => activeKeys.has(k));
    const sortedRemoteIds = Array.from(peerMap.keys()).sort();
    for (const pid of sortedRemoteIds) {
      if (!ordered.includes(pid)) {
        ordered.push(pid);
      }
    }
    if (this.voice.inVoice && !ordered.includes("self")) {
      ordered.push("self");
    }
    this.voice.joinOrder = ordered;

    this.el["voice-panel"].classList.toggle("has-participants", totalInVoice > 0);
    this.el["voice-panel"].classList.toggle("is-live", this.voice.inVoice);

    const badge = this.el["voice-status-badge"];
    if (totalInVoice === 0) {
      badge.textContent = "Empty";
      badge.className = "badge";
    } else if (this.voice.inVoice) {
      badge.textContent = `${totalInVoice} in call`;
      badge.className = "badge auto";
    } else {
      badge.textContent = `${totalInVoice} in channel`;
      badge.className = "badge auto";
    }

    this.el["voice-join-card"].classList.toggle("hidden", this.voice.inVoice);
    this.el["voice-participant-list"].classList.toggle("hidden", totalInVoice === 0);

    if (this.voice.inVoice) {
      if (this.el["voice-join-hint"]) {
        this.el["voice-join-hint"].classList.add("hidden");
      }
      if (this.status.stats) {
        this.el["voice-packet-stats"].textContent =
          `TX ${this.status.stats.voicePacketsSent} / RX ${this.status.stats.voicePacketsReceived}`;
      }
    } else if (totalInVoice > 0) {
      if (this.el["voice-join-hint"]) {
        this.el["voice-join-hint"].classList.remove("hidden");
      }
      this.el["voice-packet-stats"].textContent = "";
    } else {
      if (this.el["voice-join-hint"]) {
        this.el["voice-join-hint"].classList.add("hidden");
      }
      this.el["voice-packet-stats"].textContent = "";
    }

    if (totalInVoice === 0) {
      this.voice.lastRosterKey = "";
      this.voice.renderedKeys.clear();
      this.voice.cardCache.clear();
      this.el["voice-participant-list"].innerHTML = "";
      return;
    }

    const selfColorSpec = this.getPeerColorSpec(this.status.peerId);
    const voiceControlsByPeer = new Map();
    for (const id of ordered) {
      if (id === "self") continue;
      const vc = this.getPeerVoiceControls(id);
      if (vc) {
        voiceControlsByPeer.set(id, vc);
      }
    }
    const rosterKey = JSON.stringify({
      inVoice: this.voice.inVoice,
      order: ordered,
      selfId: this.status.peerId,
      selfName: this.status.authorName,
      selfColor: selfColorSpec.idx,
      muted: this.voice.muted,
      listenOnly: this.voice.listenOnly,
      deafened: this.voice.deafened,
      peers: ordered
        .filter((k) => k !== "self")
        .map((id) => {
          const p = peerMap.get(id);
          const mx = this.voice.peerMixers.get(id);
          const vc = voiceControlsByPeer.get(id) || null;
          return [
            id,
            p ? p.authorName : "",
            p ? p.voiceMuted : false,
            mx ? mx.muted : false,
            Boolean(p && p.isBot),
            this.getPeerColorIndex(id),
            buildVoiceControlsSignature(vc),
          ];
        }),
    });

    if (!forceRebuild && rosterKey === this.voice.lastRosterKey) {
      if (this.advancedMode) {
        this.updateVoiceAdvancedStats();
      }
      return;
    }
    this.voice.lastRosterKey = rosterKey;

    const prevRendered = this.voice.renderedKeys;
    const eqBarsHtml = Array.from(
      { length: VOICE_EQ_WEIGHTS.length },
      () => '<span class="voice-eq-bar"></span>'
    ).join("");

    const items = [];
    for (const key of ordered) {
      const enteringClass = prevRendered.has(key) ? "" : " is-entering";

      if (key === "self") {
        const selfTheme = `${selfColorSpec.className}${selfColorSpec.extraClass}`;
        const selfStyle = selfColorSpec.styleAttr ? ` style="${selfColorSpec.styleAttr}"` : "";
        const selfInitials = escapeHtml(avatarInitials(this.status.authorName));
        const selfMuted = this.voice.muted || this.voice.listenOnly;
        const selfStateText = this.voice.listenOnly
          ? this.voice.deafened
            ? "Deafened"
            : "Listen-Only"
          : this.voice.muted
            ? this.voice.deafened
              ? "Muted · Deaf"
              : "Muted"
            : this.voice.deafened
              ? "Deafened"
              : "Live";
        const muteLabel = this.voice.listenOnly
          ? "Listen-only mode"
          : this.voice.muted
            ? "Unmute microphone"
            : "Mute microphone";
        const deafenLabel = this.voice.deafened ? "Undeafen audio" : "Deafen audio";

        items.push(`
          <li class="voice-card is-self ${selfTheme}${selfMuted ? " is-color-muted" : ""}${this.voice.deafened ? " is-deafened" : ""}${enteringClass}" data-voice-row="self"${selfStyle}>
            <div class="voice-tile-top">
              <span class="tile-mono">${selfInitials}</span>
              <span class="tile-status-tag">${selfMuted ? MIC_OFF_TINY_SVG : SPEAK_STAR_SVG}<span data-voice-state="self">${selfStateText}</span></span>
            </div>
            <div class="tile-lower">
              <div class="voice-tile-mid">
                <span class="voice-card-name">${escapeHtml(this.status.authorName)}</span>
                <span class="voice-you-pill">You</span>
              </div>
              <div class="tile-control-slot">
                <div class="self-card-controls">
                  <div class="self-audio-group">
                    <button
                      type="button"
                      id="btn-voice-mute"
                      class="self-ctrl-icon${selfMuted ? " is-toggled" : ""}"
                      aria-pressed="${selfMuted ? "true" : "false"}"
                      aria-label="${muteLabel}"
                      title="${muteLabel}"
                    >${selfMuted ? MIC_OFF_SVG : MIC_ON_SVG}</button>
                    <button
                      type="button"
                      id="btn-voice-deafen"
                      class="self-ctrl-icon${this.voice.deafened ? " is-toggled" : ""}"
                      aria-pressed="${this.voice.deafened ? "true" : "false"}"
                      aria-label="${deafenLabel}"
                      title="${deafenLabel}"
                    >${this.voice.deafened ? HEAD_OFF_SVG : HEAD_ON_SVG}</button>
                  </div>
                  <button
                    type="button"
                    id="btn-voice-leave"
                    class="self-ctrl-leave"
                    title="Leave voice channel (stays in room)"
                  >${EXIT_VOICE_SVG}<span>Leave Voice</span></button>
                </div>
              </div>
              <div class="voice-eq" aria-hidden="true">${eqBarsHtml}</div>
              <div class="voice-adv-stats advanced-only" data-voice-adv-stats="self"></div>
            </div>
          </li>
        `);
        continue;
      }

      const p = peerMap.get(key);
      if (!p) continue;
      const peerColorSpec = this.getPeerColorSpec(p.peerId);
      const peerTheme = `${peerColorSpec.className}${peerColorSpec.extraClass}`;
      const peerStyle = peerColorSpec.styleAttr ? ` style="${peerColorSpec.styleAttr}"` : "";
      const displayPeerName = p.isBot ? normalizeAiLabelText(p.authorName, "AI") : p.authorName;
      const initials = escapeHtml(avatarInitials(displayPeerName));
      const botPill = p.isBot ? '<span class="voice-bot-pill">BOT</span>' : "";
      const voiceControls = voiceControlsByPeer.get(p.peerId) || null;
      const botControlsHtml = voiceControls
        ? renderVoiceBotControlsHtml(p.peerId, voiceControls)
        : "";
      const botControlsCls = botControlsHtml ? " has-bot-controls" : "";
      const botThinkingCls =
        voiceControls && voiceControls.activity === "thinking" ? " is-bot-thinking" : "";

      if (this.voice.inVoice) {
        const mixer = this.voice.peerMixers.get(p.peerId);
        const localMuted = Boolean(mixer && mixer.muted);
        const volPct = mixer ? Math.round(mixer.volume * 100) : 100;
        const peerSelfMuted = Boolean(p.voiceMuted);
        const peerColorMuted = localMuted || peerSelfMuted;
        const peerStateText = peerSelfMuted
          ? "Muted"
          : localMuted
            ? "Local Mute"
            : "Live";
        const peerStatusIcon = peerSelfMuted ? MIC_OFF_TINY_SVG : SPEAK_STAR_SVG;

        items.push(`
          <li class="voice-card ${peerTheme}${peerColorMuted ? " is-color-muted" : ""}${peerSelfMuted ? " is-remote-muted" : ""}${botControlsCls}${botThinkingCls}${enteringClass}" data-voice-row="${escapeHtml(p.peerId)}"${peerStyle}>
            <div class="voice-tile-top">
              <span class="tile-mono">${initials}</span>
              <span class="tile-status-tag">${peerStatusIcon}<span data-voice-state="${escapeHtml(p.peerId)}">${peerStateText}</span></span>
            </div>
            <div class="tile-lower">
              <div class="voice-tile-mid">
                <span class="voice-card-name">${escapeHtml(displayPeerName)}</span>
                ${botPill}
              </div>
              ${botControlsHtml}
              <div class="tile-control-slot">
                <div class="voice-peer-mixer">
                  <button
                    type="button"
                    class="tile-mute-btn${localMuted ? " is-muted" : ""}"
                    data-peer-voice-mute="${escapeHtml(p.peerId)}"
                  >${localMuted ? "Unmute" : "Mute"}</button>
                  <input
                    type="range"
                    class="voice-volume-slider"
                    min="0"
                    max="150"
                    value="${volPct}"
                    data-peer-voice-vol="${escapeHtml(p.peerId)}"
                    aria-label="Volume for ${escapeHtml(displayPeerName)}"
                  />
                </div>
              </div>
              <div class="voice-eq" aria-hidden="true">${eqBarsHtml}</div>
              <div class="voice-adv-stats advanced-only" data-voice-adv-stats="${escapeHtml(p.peerId)}"></div>
            </div>
          </li>
        `);
      } else {
        const previewStateText = p.voiceMuted ? "Muted" : "In Voice";
        const previewStatusIcon = p.voiceMuted ? MIC_OFF_TINY_SVG : SPEAK_STAR_SVG;
        items.push(`
          <li class="voice-card is-channel-preview ${peerTheme}${p.voiceMuted ? " is-color-muted" : ""}${botControlsCls}${botThinkingCls}${enteringClass}" data-voice-row="${escapeHtml(p.peerId)}"${peerStyle}>
            <div class="voice-tile-top">
              <span class="tile-mono">${initials}</span>
              <span class="tile-status-tag">${previewStatusIcon}<span data-voice-state="${escapeHtml(p.peerId)}">${previewStateText}</span></span>
            </div>
            <div class="tile-lower">
              <div class="voice-tile-mid">
                <span class="voice-card-name">${escapeHtml(displayPeerName)}</span>
                ${botPill}
              </div>
              ${botControlsHtml}
              <div class="tile-control-slot">
                <span class="tile-prejoin-hint">Active in voice channel</span>
              </div>
              <div class="voice-eq${p.voiceMuted ? "" : " is-preview"}" aria-hidden="true">${eqBarsHtml}</div>
              <div class="voice-adv-stats advanced-only" data-voice-adv-stats="${escapeHtml(p.peerId)}"></div>
            </div>
          </li>
        `);
      }
    }

    this.voice.renderedKeys = new Set(ordered);
    const listEl = this.el["voice-participant-list"];
    listEl.innerHTML = items.join("");
    this.voice.cardCache.clear();
    for (const card of listEl.querySelectorAll("[data-voice-row]")) {
      const rowKey = card.getAttribute("data-voice-row");
      if (!rowKey) continue;
      const bars = Array.from(card.querySelectorAll(".voice-eq-bar"));
      this.voice.cardCache.set(rowKey, {
        card,
        stateEl: card.querySelector("[data-voice-state]"),
        advStatsEl: card.querySelector("[data-voice-adv-stats]"),
        lastAdvHtml: "",
        bars,
        lastSpeaking: false,
        lastLevelStr: "",
        lastStateText: "",
        lastBarH: new Int16Array(bars.length),
      });
    }

    if (this.voice.inVoice) {
      const selfMuteBtn = listEl.querySelector("#btn-voice-mute");
      if (selfMuteBtn) {
        selfMuteBtn.addEventListener("click", () => this.toggleVoiceMute());
      }
      const selfDeafBtn = listEl.querySelector("#btn-voice-deafen");
      if (selfDeafBtn) {
        selfDeafBtn.addEventListener("click", () => this.toggleVoiceDeafen());
      }
      const selfLeaveBtn = listEl.querySelector("#btn-voice-leave");
      if (selfLeaveBtn) {
        selfLeaveBtn.addEventListener("click", () => this.leaveVoiceChat());
      }
      for (const btn of listEl.querySelectorAll("[data-peer-voice-mute]")) {
        btn.addEventListener("click", () => this.togglePeerVoiceMute(btn.dataset.peerVoiceMute));
      }
      for (const slider of listEl.querySelectorAll("[data-peer-voice-vol]")) {
        slider.addEventListener("input", () => {
          this.setPeerVoiceVolume(slider.dataset.peerVoiceVol, Number(slider.value) / 100);
          if (this.advancedMode) {
            this.updateVoiceAdvancedStats();
          }
        });
      }
    }

    this._syncVoiceStatsCollapseUi();
    if (this.advancedMode) {
      this.updateVoiceAdvancedStats();
    }
  }

  _rmsToDbfs(rms) {
    if (!rms || rms <= 0) return null;
    const clamped = Math.min(32768, Math.max(1, rms));
    return Math.max(-60, Math.round(20 * Math.log10(clamped / 32768)));
  }

  _formatBytesCompact(bytes) {
    const b = Math.max(0, Number(bytes) || 0);
    if (b < 1024) return `${Math.round(b)}B`;
    if (b < 1048576) return `${(b / 1024).toFixed(1)}K`;
    return `${(b / 1048576).toFixed(1)}M`;
  }

  _buildSelfVoiceAdvStatsHtml(nowPerf) {
    const s = this.audioSettings;
    const ctx = this.voice.audioCtx;
    const presetLabel = String(s.preset || "voice").toUpperCase();
    const targetBitrate = this.voice.opusEncoderBitrate || this.computeDesiredOpusBitrate();
    const targetKbps = Math.round(targetBitrate / 1000);
    const codecLabel = this.voice.opusSupported ? `OPUS 48K · ${targetKbps}K` : "ADPCM 16K";

    let stateLabel = "OPEN";
    let stateTone = "is-ok";
    if (this.voice.listenOnly) {
      stateLabel = "LISTEN";
      stateTone = "is-muted";
    } else if (this.voice.muted) {
      stateLabel = "MUTED";
      stateTone = "is-bad";
    } else if (this.voice.gateClosed) {
      stateLabel = "GATED";
      stateTone = "is-warn";
    }

    const rawRms =
      this.voice.muted || this.voice.listenOnly
        ? 0
        : Math.round(this.voice.peakMicRms || this.voice.rawMicRms || this.voice.localRms || 0);
    const dbfs = this._rmsToDbfs(rawRms);
    const dbfsStr = dbfs === null ? "-∞" : `${dbfs}`;
    const barPct = dbfs === null ? 0 : Math.max(0, Math.min(100, Math.round(((dbfs + 60) / 60) * 100)));
    const gatePct = Number(s.noiseGate) || 0;
    const gateTickPct =
      gatePct > 0
        ? Math.max(
            2,
            Math.min(
              98,
              Math.round(
                ((Math.max(-60, 20 * Math.log10(((gatePct / 100) * 14000) / 32768)) + 60) / 60) * 100
              )
            )
          )
        : 0;
    const barTone =
      this.voice.muted || this.voice.listenOnly || this.voice.gateClosed
        ? "is-muted"
        : dbfs !== null && dbfs >= -3
          ? "is-bad"
          : "is-ok";

    const baseLatMs =
      ctx && typeof ctx.baseLatency === "number" && Number.isFinite(ctx.baseLatency)
        ? Math.round(ctx.baseLatency * 1000 * 10) / 10
        : null;
    const outLatMs =
      ctx && typeof ctx.outputLatency === "number" && Number.isFinite(ctx.outputLatency) && ctx.outputLatency > 0
        ? Math.round(ctx.outputLatency * 1000 * 10) / 10
        : null;
    const hwLatStr = `${baseLatMs !== null ? `${baseLatMs}ms` : "—"} · out ${outLatMs !== null ? `${outLatMs}ms` : "—"}`;

    const sampleRateKhz = ctx?.sampleRate ? (ctx.sampleRate / 1000).toFixed(1).replace(/\.0$/, "") : "48";
    const ctxState = ctx?.state || "idle";
    const txRate = this._computeRateWindow(this.voice.txWindow, nowPerf);
    this.voice.txKbps = txRate.kbps;
    this.voice.txPps = txRate.pps;

    const encQ = this.voice.opusEncoder ? Number(this.voice.opusEncoder.encodeQueueSize) || 0 : 0;
    const encTone = encQ > 1 || this.voice.txDropped > 0 ? "is-warn" : "";
    const stats = this.status?.stats || {};
    const txSentTotal = stats.voicePacketsSent || 0;
    const rxRecvTotal = stats.voicePacketsReceived || 0;
    const authFailures = stats.e2eeAuthFailures || 0;

    let maxVoiceBuf = 0;
    for (const vdc of this.voiceChannels.values()) {
      if (vdc && vdc.readyState === "open") {
        maxVoiceBuf = Math.max(maxVoiceBuf, Number(vdc.bufferedAmount) || 0);
      }
    }
    let maxBulkBuf = 0;
    for (const bdc of this.bulkChannels.values()) {
      if (bdc && bdc.readyState === "open") {
        maxBulkBuf = Math.max(maxBulkBuf, Number(bdc.bufferedAmount) || 0);
      }
    }
    const bufTone = maxVoiceBuf >= 8192 ? "is-warn" : "";

    const hpfStr = s.highPassHz > 0 ? `${s.highPassHz}Hz` : "OFF";
    const eqSign = s.presenceDb > 0 ? "+" : "";
    const cmpStr = s.compressor ? "CMP+LIM" : "LIM";
    const codecDetail = this.voice.opusSupported
      ? `${targetKbps}k · ${this.voice.opusUseRichConfig ? "VBR+FEC" : "VBR"}`
      : "64k · ADPCM";

    let trackSummary = "LISTEN-ONLY";
    if (!this.voice.listenOnly) {
      const micTrack = this.voice.micStream?.getAudioTracks?.()[0];
      const ts = micTrack && typeof micTrack.getSettings === "function" ? micTrack.getSettings() : null;
      const aec = ts && typeof ts.echoCancellation === "boolean" ? ts.echoCancellation : s.echoCancellation;
      const ns = ts && typeof ts.noiseSuppression === "boolean" ? ts.noiseSuppression : s.noiseSuppression;
      const agc = ts && typeof ts.autoGainControl === "boolean" ? ts.autoGainControl : s.autoGainControl;
      const flags = [aec ? "AEC" : null, ns ? "NS" : null, agc ? "AGC" : null].filter(Boolean);
      const chTag = ts?.channelCount ? `${ts.channelCount}ch` : "1ch";
      trackSummary = `${flags.length > 0 ? flags.join("/") : "RAW"} · ${chTag}`;
    }

    const activeVoicePeers = (this.status?.peers || []).filter((p) => p.inVoice).length;
    const totalMeshPeers = (this.status?.peers || []).length;
    const keyFp = String(this.status?.e2ee?.keyFingerprint || "—").slice(0, 12);

    return `
      <div class="vas-head" title="Tap to collapse or expand detailed telemetry">
        <span class="vas-pill is-accent">${escapeHtml(presetLabel)}</span>
        <span class="vas-pill">${escapeHtml(codecLabel)}</span>
        <span class="vas-pill vas-pill-right ${stateTone}">${escapeHtml(stateLabel)}</span>
        <span class="vas-chevron" aria-hidden="true">▴</span>
      </div>
      <div class="vas-bar-wrap">
        <div class="vas-bar-meta">
          <span>MIC <strong>${escapeHtml(dbfsStr)} dBFS</strong></span>
          <span>GATE ${gatePct}% · ${escapeHtml(stateLabel)}</span>
        </div>
        <div class="vas-bar-track">
          <div class="vas-bar-fill ${barTone}" style="width:${barPct}%"></div>
          ${gateTickPct > 0 ? `<span class="vas-bar-tgt" style="left:${gateTickPct}%" title="Noise gate threshold (${gatePct}%)"></span>` : ""}
        </div>
      </div>
      <div class="vas-grid">
        <div class="vas-cell"><span class="vas-k">HW LAT</span><span class="vas-v">${escapeHtml(hwLatStr)}</span></div>
        <div class="vas-cell"><span class="vas-k">AUDIO</span><span class="vas-v">${escapeHtml(`${sampleRateKhz}kHz · 20ms · ${ctxState}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">TX RATE</span><span class="vas-v">${escapeHtml(`${txRate.kbps.toFixed(1)}k · ${txRate.pps}/s`)}</span></div>
        <div class="vas-cell"><span class="vas-k">TARGET</span><span class="vas-v">${escapeHtml(codecDetail)}</span></div>
        <div class="vas-cell"><span class="vas-k">ENC Q</span><span class="vas-v ${encTone}">${escapeHtml(`q${encQ} · drop ${this.voice.txDropped}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">TX / RX</span><span class="vas-v">${escapeHtml(`${txSentTotal} / ${rxRecvTotal}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">TX BUF</span><span class="vas-v ${bufTone}">${escapeHtml(`v:${this._formatBytesCompact(maxVoiceBuf)} · b:${this._formatBytesCompact(maxBulkBuf)}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">SIGNAL</span><span class="vas-v">${escapeHtml(`${dbfsStr}dB · rms ${rawRms}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">GAIN</span><span class="vas-v">${escapeHtml(`mic ${s.micGain}% · out ${s.outputGain}%`)}</span></div>
        <div class="vas-cell"><span class="vas-k">DSP</span><span class="vas-v">${escapeHtml(`HPF ${hpfStr} · EQ${eqSign}${s.presenceDb} · ${cmpStr}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">PEERS</span><span class="vas-v">${escapeHtml(`${activeVoicePeers} voice · ${totalMeshPeers} mesh`)}</span></div>
        <div class="vas-cell"><span class="vas-k">CIPHER</span><span class="vas-v">${escapeHtml(`X25519 · AEAD${authFailures > 0 ? ` · err ${authFailures}` : ""}`)}</span></div>
      </div>
      <div class="vas-foot">
        <span>TRACK ${escapeHtml(trackSummary)}</span>
        <span>KEY ${escapeHtml(keyFp)}</span>
      </div>
    `;
  }

  _buildPeerVoiceAdvStatsHtml(peer, mixer, isPreview, nowPerf) {
    const tech = this._getPeerTechInfo(peer.peerId);
    const isRelayed = tech.transport === "relay";
    const codec = mixer?.codec || this.getPeerVoiceCodec(peer.peerId);
    const codecLabel = formatVoiceCodecLabel(codec);
    const transportTone = isRelayed ? "is-warn" : "is-ok";

    const vdc = this.voiceChannels.get(peer.peerId);
    const bdc = this.bulkChannels.get(peer.peerId);
    const vBuf = vdc && vdc.readyState === "open" ? Number(vdc.bufferedAmount) || 0 : 0;
    const bBuf = bdc && bdc.readyState === "open" ? Number(bdc.bufferedAmount) || 0 : 0;
    const vBufStr = this._formatBytesCompact(vBuf);
    const bBufStr = this._formatBytesCompact(bBuf);

    const rustRtt = typeof peer.rttMs === "number" ? peer.rttMs : null;
    const iceRtt = typeof tech.statsRttMs === "number" ? tech.statsRttMs : null;
    const effRtt = rustRtt !== null ? rustRtt : iceRtt;
    const minRtt = typeof peer.minRttMs === "number" ? peer.minRttMs : iceRtt;
    const rttMain =
      rustRtt !== null ? `${rustRtt}ms` : iceRtt !== null ? `${iceRtt}ms ICE` : "—";
    const rttStr = `${rttMain} · min ${minRtt !== null ? `${minRtt}ms` : "—"}`;
    const rttTone = effRtt === null ? "is-muted" : effRtt > 180 ? "is-bad" : effRtt > 80 ? "is-warn" : "is-ok";

    const clockOffset = typeof peer.clockOffsetMs === "number" ? peer.clockOffsetMs : null;
    const clockStr =
      clockOffset !== null ? `${clockOffset >= 0 ? "+" : ""}${clockOffset}ms` : "syncing…";

    const txSeq = Number(peer.voiceTxSeq) || 0;
    const rxSeq = Number(peer.voiceRxSeq) || 0;
    const rxOoo = Number(peer.voiceRxOutOfOrder) || 0;
    const rxRej = Number(peer.voiceRxRejected) || 0;
    const safetyCode = peer.safetyCode || "—";

    const isPeerHop = tech.transport === "peer-hop";
    const pathFoot = isRelayed
      ? `${tech.brokerHost || "WSS"} · tx ${vBufStr}`
      : isPeerHop
        ? `hop via ${tech.hopViaName || "peer"} · zero-server`
        : `${tech.localType}↔${tech.remoteType}${tech.availOutKbps ? ` · ${tech.availOutKbps}k bw` : ""}`;

    if (isPreview) {
      const link = this.topo.linkStats.get(peer.peerId);
      if (link) this._rollLinkWindow(link, nowPerf);
      const linkKbps = link ? link.kbps.toFixed(1) : "0.0";
      const linkPps = link ? (link.txPps || 0) + (link.rxPps || 0) : 0;
      return `
        <div class="vas-head" title="Tap to collapse or expand detailed telemetry">
          <span class="vas-pill ${transportTone}">${escapeHtml(tech.shortLabel)}</span>
          <span class="vas-pill">${escapeHtml(codecLabel)}</span>
          <span class="vas-pill vas-pill-right is-muted">PRE-JOIN</span>
          <span class="vas-chevron" aria-hidden="true">▴</span>
        </div>
        <div class="vas-grid">
          <div class="vas-cell"><span class="vas-k">RTT</span><span class="vas-v ${rttTone}">${escapeHtml(rttStr)}</span></div>
          <div class="vas-cell"><span class="vas-k">CLOCK Δ</span><span class="vas-v">${escapeHtml(clockStr)}</span></div>
          <div class="vas-cell"><span class="vas-k">LINK</span><span class="vas-v">${escapeHtml(`${linkKbps}k · ${linkPps}/s`)}</span></div>
          <div class="vas-cell"><span class="vas-k">QUEUE</span><span class="vas-v">${escapeHtml(`v:${vBufStr} · b:${bBufStr}`)}</span></div>
          <div class="vas-cell"><span class="vas-k">AEAD SEQ</span><span class="vas-v">${escapeHtml(`#${txSeq} / #${rxSeq}`)}</span></div>
          <div class="vas-cell"><span class="vas-k">ROUTE</span><span class="vas-v">${escapeHtml(`${peer.viaAutoMesh ? "AUTO-MESH" : "DIRECT"} · ${peer.knownCount || 0} log`)}</span></div>
        </div>
        <div class="vas-foot">
          <span>${escapeHtml(pathFoot)}</span>
          <span>SAFE ${escapeHtml(safetyCode)}</span>
        </div>
      `;
    }

    const ws = mixer?.workletStats || null;
    const cacheMs = ws ? Number(ws.cacheMs) || 0 : 0;
    const targetMs = ws ? Number(ws.targetMs) || (isRelayed ? 60 : 20) : isRelayed ? 60 : 20;
    const maxMs = ws ? Number(ws.maxMs) || (isRelayed ? 420 : 150) : isRelayed ? 420 : 150;
    const troughMs = ws ? Number(ws.troughMs) || 0 : 0;
    const jitterMs = ws ? Number(ws.jitterMs) || 0 : 0;
    const driftPpm = ws ? Number(ws.driftPpm) || 0 : 0;
    const underruns = ws ? Number(ws.underruns) || 0 : 0;
    const overruns = ws ? Number(ws.overruns) || 0 : 0;
    const burstMs = ws ? Number(ws.burstMs) || 20 : isRelayed ? 60 : 20;
    const isPlaying = Boolean(ws && ws.playing);

    let stateLabel = "IDLE";
    let stateTone = "is-muted";
    if (peer.voiceMuted) {
      stateLabel = "MUTED";
      stateTone = "is-muted";
    } else if (mixer?.muted) {
      stateLabel = "LOCAL MUTE";
      stateTone = "is-muted";
    } else if (this.voice.deafened) {
      stateLabel = "DEAF";
      stateTone = "is-muted";
    } else if (isPlaying) {
      stateLabel = "PLAY";
      stateTone = "is-ok";
    } else if (cacheMs > 0) {
      stateLabel = "BUF";
      stateTone = "is-warn";
    }

    const barPct = Math.max(0, Math.min(100, Math.round((cacheMs / Math.max(1, maxMs)) * 100)));
    const tgtPct = Math.max(4, Math.min(96, Math.round((targetMs / Math.max(1, maxMs)) * 100)));
    const cacheBarTone =
      barPct > 85
        ? "is-bad"
        : barPct > 65 || jitterMs > 25
          ? "is-warn"
          : isPlaying || cacheMs > 0
            ? "is-ok"
            : "is-muted";

    const ctx = this.voice.audioCtx;
    const hwOutMs =
      ctx && typeof ctx.outputLatency === "number" && Number.isFinite(ctx.outputLatency) && ctx.outputLatency > 0
        ? Math.round(ctx.outputLatency * 1000)
        : ctx && typeof ctx.baseLatency === "number" && Number.isFinite(ctx.baseLatency)
          ? Math.round(ctx.baseLatency * 1000)
          : 10;
    const estE2e =
      effRtt !== null
        ? Math.round(effRtt / 2 + (cacheMs > 0 ? cacheMs : targetMs) + hwOutMs + 20)
        : null;
    const e2eTone =
      estE2e === null ? "is-muted" : estE2e > 220 ? "is-bad" : estE2e > 120 ? "is-warn" : "is-ok";

    const rxRate = mixer ? this._computeRateWindow(mixer.rxWindow, nowPerf) : { kbps: 0, pps: 0 };
    const lastBytes = mixer?.lastPktBytes || 0;
    const rxRateStr = `${rxRate.kbps.toFixed(1)}k · ${rxRate.pps}/s${lastBytes ? ` · ${lastBytes}B` : ""}`;

    const pktsRx = mixer?.packetsReceived || 0;
    const decFrames = mixer?.decodedFrames || 0;
    const decQ = mixer?.opusDecoder ? Number(mixer.opusDecoder.decodeQueueSize) || 0 : 0;
    const decErr = mixer?.decodeErrors || 0;
    const lostFrames = mixer?.lostFrames || 0;
    const lossTotal = pktsRx + lostFrames;
    const lossPct = lossTotal > 0 ? (lostFrames / lossTotal) * 100 : 0;
    const lossTone =
      lossPct >= 5 || rxRej > 0 ? "is-bad" : lostFrames > 0 || rxOoo > 0 ? "is-warn" : "is-ok";

    const undOvrTone = underruns > 0 || overruns > 0 ? "is-warn" : "is-ok";
    const jitterTone = jitterMs > 25 ? "is-bad" : jitterMs > 12 ? "is-warn" : "";

    const freshAudio = mixer && Date.now() - mixer.lastAudioAt < 450 && !peer.voiceMuted && !mixer.muted;
    const peerRms = freshAudio ? Math.round(mixer.peakRms || mixer.rms || 0) : 0;
    const peerDbfs = this._rmsToDbfs(peerRms);
    const peerDbfsStr = peerDbfs === null ? "-∞" : `${peerDbfs}`;

    const known = this.roomKnownPeers.get(peer.peerId);
    const reord = known?.tagHex ? this.relayVoiceReorder.get(known.tagHex) : null;
    const queueLabel = isRelayed && reord ? "REORDER" : "QUEUE";
    const queueVal =
      isRelayed && reord
        ? `q${reord.pending.size} · ooo ${reord.reorderedCount} · skp ${reord.skippedCount}`
        : `v:${vBufStr} · b:${bBufStr}`;

    const volStr = mixer?.muted ? "MUTE" : `${mixer ? Math.round(mixer.volume * 100) : 100}%`;
    const aeadMixVal = `#${txSeq}/#${rxSeq} · ${volStr}${rxRej > 0 ? ` · rej ${rxRej}` : ""}`;

    return `
      <div class="vas-head" title="Tap to collapse or expand detailed telemetry">
        <span class="vas-pill ${transportTone}">${escapeHtml(tech.shortLabel)}</span>
        <span class="vas-pill">${escapeHtml(codecLabel)}</span>
        <span class="vas-pill vas-pill-right ${stateTone}">${escapeHtml(stateLabel)}</span>
        <span class="vas-chevron" aria-hidden="true">▴</span>
      </div>
      <div class="vas-bar-wrap">
        <div class="vas-bar-meta">
          <span>CACHE <strong>${cacheMs.toFixed(0)}ms</strong></span>
          <span>TGT ${targetMs}ms · MAX ${maxMs}ms</span>
        </div>
        <div class="vas-bar-track">
          <div class="vas-bar-fill ${cacheBarTone}" style="width:${barPct}%"></div>
          <span class="vas-bar-tgt" style="left:${tgtPct}%" title="Adaptive target trough (${targetMs}ms)"></span>
        </div>
      </div>
      <div class="vas-grid">
        <div class="vas-cell"><span class="vas-k">RTT</span><span class="vas-v ${rttTone}">${escapeHtml(rttStr)}</span></div>
        <div class="vas-cell"><span class="vas-k">EST E2E</span><span class="vas-v ${e2eTone}">${escapeHtml(estE2e !== null ? `~${estE2e}ms` : "—")}</span></div>
        <div class="vas-cell"><span class="vas-k">JITTER</span><span class="vas-v ${jitterTone}">${escapeHtml(`${jitterMs.toFixed(1)}ms · tr ${troughMs.toFixed(0)}ms`)}</span></div>
        <div class="vas-cell"><span class="vas-k">DRIFT</span><span class="vas-v">${escapeHtml(`${driftPpm >= 0 ? "+" : ""}${driftPpm}ppm · ${burstMs}ms`)}</span></div>
        <div class="vas-cell"><span class="vas-k">RX RATE</span><span class="vas-v">${escapeHtml(rxRateStr)}</span></div>
        <div class="vas-cell"><span class="vas-k">LOSS / OOO</span><span class="vas-v ${lossTone}">${escapeHtml(`${lossPct.toFixed(1)}% (${lostFrames}) · ooo ${rxOoo}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">UND / OVR</span><span class="vas-v ${undOvrTone}">${escapeHtml(`${underruns} / ${overruns}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">PKT / DEC</span><span class="vas-v">${escapeHtml(`${pktsRx} / ${decFrames} · q${decQ}${decErr > 0 ? ` · e${decErr}` : ""}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">SIGNAL</span><span class="vas-v">${escapeHtml(`${peerDbfsStr}dB · rms ${peerRms}`)}</span></div>
        <div class="vas-cell"><span class="vas-k">CLOCK Δ</span><span class="vas-v">${escapeHtml(clockStr)}</span></div>
        <div class="vas-cell"><span class="vas-k">${queueLabel}</span><span class="vas-v">${escapeHtml(queueVal)}</span></div>
        <div class="vas-cell"><span class="vas-k">AEAD / MIX</span><span class="vas-v">${escapeHtml(aeadMixVal)}</span></div>
      </div>
      <div class="vas-foot">
        <span>${escapeHtml(pathFoot)}</span>
        <span>SAFE ${escapeHtml(safetyCode)}</span>
      </div>
    `;
  }

  updateVoiceAdvancedStats() {
    this._syncVoiceStatsCollapseUi();
    if (!this.advancedMode || !this.status) return;
    const nowPerf = performance.now();
    const peerMap = new Map((this.status.peers || []).map((p) => [p.peerId, p]));

    for (const [rowKey, entry] of this.voice.cardCache.entries()) {
      if (!entry || !entry.advStatsEl || !entry.card?.isConnected) continue;
      let html = "";
      if (rowKey === "self") {
        if (!this.voice.inVoice) continue;
        html = this._buildSelfVoiceAdvStatsHtml(nowPerf);
      } else {
        const peer = peerMap.get(rowKey);
        if (!peer) continue;
        const mixer = this.voice.peerMixers.get(rowKey) || null;
        html = this._buildPeerVoiceAdvStatsHtml(peer, mixer, !this.voice.inVoice, nowPerf);
      }
      if (html !== entry.lastAdvHtml) {
        entry.lastAdvHtml = html;
        entry.advStatsEl.innerHTML = html;
      }
    }
  }

  renderStats() {
    if (!this.status?.stats) return;
    const s = this.status.stats;
    this.el["stat-e2ee"].textContent = `${s.e2eeFramesEncrypted} / ${s.e2eeFramesDecrypted}`;
    this.el["stat-batches"].textContent = `${s.syncBatchesSent} / ${s.syncBatchesReceived}`;
    this.el["stat-voice"].textContent = `${s.voicePacketsSent} / ${s.voicePacketsReceived}`;
  }

  _storeDirectPeerTech(peerId, local, remote, pair) {
    if (!peerId) return;
    const lt = local?.candidateType || "";
    const rt = remote?.candidateType || "";
    const proto = (local?.protocol || remote?.protocol || "udp").toUpperCase();
    let shortLabel = `P2P ${proto}`;
    let detailLabel = `WebRTC DataChannel · ${proto}`;
    if (lt === "host" && rt === "host") {
      shortLabel = `LAN ${proto}`;
      detailLabel = `WebRTC DataChannel · ${proto} (LAN host ↔ host)`;
    } else if (lt === "srflx" || rt === "srflx") {
      shortLabel = `STUN ${proto}`;
      detailLabel = `WebRTC DataChannel · ${proto} (STUN ${lt || "?"} ↔ ${rt || "?"})`;
    } else if (lt === "prflx" || rt === "prflx") {
      shortLabel = `P2P ${proto}`;
      detailLabel = `WebRTC DataChannel · ${proto} (Hole-punch ${lt || "?"} ↔ ${rt || "?"})`;
    } else if (lt || rt) {
      detailLabel = `WebRTC DataChannel · ${proto} (${lt || "?"} ↔ ${rt || "?"})`;
    }
    const statsRttMs =
      typeof pair?.currentRoundTripTime === "number" && Number.isFinite(pair.currentRoundTripTime)
        ? Math.max(1, Math.round(pair.currentRoundTripTime * 1000))
        : null;
    const availOutKbps =
      typeof pair?.availableOutgoingBitrate === "number" && Number.isFinite(pair.availableOutgoingBitrate)
        ? Math.round(pair.availableOutgoingBitrate / 1000)
        : null;
    this.topo.peerTech.set(peerId, {
      transport: "direct",
      shortLabel,
      detailLabel,
      protocol: proto,
      localType: lt || "?",
      remoteType: rt || "?",
      statsRttMs,
      availOutKbps,
      iceBytesSent: typeof pair?.bytesSent === "number" ? pair.bytesSent : null,
      iceBytesRecv: typeof pair?.bytesReceived === "number" ? pair.bytesReceived : null,
      brokerHost: "",
    });
  }

  _getPeerTechInfo(peerId) {
    const liveConn = this.directPeers.get(peerId);
    if (liveConn?.transport === "peer-hop") {
      const medId = liveConn.hopViaPeerId || "";
      const medEntry = medId ? this.directPeers.get(medId) : null;
      const medStatusPeer = medId ? (this.status?.peers || []).find((p) => p.peerId === medId) : null;
      const medName = medEntry?.authorName || medStatusPeer?.authorName || medId || "Peer";
      return {
        transport: "peer-hop",
        shortLabel: "PEER-HOP",
        detailLabel: `Zero-Server E2EE Peer-Hop via ${medName} (auto-upgrading to Direct P2P)`,
        protocol: "P2P HOP",
        localType: "hop",
        remoteType: medName,
        hopViaPeerId: medId,
        hopViaName: medName,
        statsRttMs: null,
        availOutKbps: null,
        brokerHost: "",
      };
    }
    if (liveConn?.transport === "relay") {
      let brokerHost = "WSS Multi-Relay";
      const known = this.roomKnownPeers.get(peerId);
      const relayStatus = this.roomRendezvous?.getStatus?.();
      const connectedUrls = relayStatus?.connectedUrls || [];
      const sharedUrls =
        known?.relays?.length > 0
          ? connectedUrls.filter((u) => known.relays.includes(u))
          : connectedUrls;
      const activePool = sharedUrls.length > 0 ? sharedUrls : connectedUrls;
      const rtts = relayStatus?.brokerRtts || {};
      const sortedPool = activePool
        .slice()
        .sort((a, b) => (rtts[a] ?? 150) - (rtts[b] ?? 150));
      const relayUrl = sortedPool[0] || known?.relays?.[0] || "";
      if (relayUrl) {
        try {
          brokerHost = new URL(relayUrl).host;
        } catch {
          brokerHost = relayUrl;
        }
      }
      const bestRtt = relayUrl && typeof rtts[relayUrl] === "number" ? rtts[relayUrl] : null;
      const stripeTag = sortedPool.length > 1 ? `${Math.min(3, sortedPool.length)}x striped` : "DF/VB";
      return {
        transport: "relay",
        shortLabel: sortedPool.length > 1 ? `WSS ${Math.min(3, sortedPool.length)}x RELAY` : "WSS RELAY",
        detailLabel: `E2EE WSS Multi-Relay (${stripeTag} · Zero TURN · ${brokerHost})`,
        protocol: "WSS/TLS",
        localType: "wss",
        remoteType: "wss",
        statsRttMs: bestRtt,
        availOutKbps: null,
        brokerHost,
      };
    }
    const cached = this.topo.peerTech.get(peerId);
    if (cached && cached.transport === "direct") {
      return cached;
    }
    return {
      transport: "direct",
      shortLabel: "WEBRTC P2P",
      detailLabel: "WebRTC DataChannel · Direct ICE (Zero TURN)",
      protocol: "UDP",
      localType: "?",
      remoteType: "?",
      statsRttMs: null,
      availOutKbps: null,
      brokerHost: "",
    };
  }

  _cleanupPeerTopologyState(peerId) {
    this.topo.linkStats.delete(peerId);
    this.topo.peerTech.delete(peerId);
    this.topo.customPositions.delete(peerId);
    this.topo.positions.delete(peerId);
    if (this.topo.selectedId === peerId) {
      this.topo.selectedId = null;
    }
    if (this.topo.customPositions.size === 0 && this.el["btn-topo-reset"]) {
      this.el["btn-topo-reset"].classList.add("hidden");
    }
  }

  async pollPeerTransportStats() {
    if (!this.status) return;
    let changed = false;
    const jobs = [];
    for (const [peerId, entry] of this.directPeers.entries()) {
      if (entry.transport !== "direct" || !entry.pc || typeof entry.pc.getStats !== "function") {
        continue;
      }
      jobs.push(
        entry.pc
          .getStats()
          .then((stats) => {
            let chosen = null;
            const cands = new Map();
            let transportSelectedId = null;
            stats.forEach((r) => {
              if (r.type === "transport" && r.selectedCandidatePairId) {
                transportSelectedId = r.selectedCandidatePairId;
              } else if (r.type === "local-candidate" || r.type === "remote-candidate") {
                cands.set(r.id, r);
              }
            });
            stats.forEach((r) => {
              if (r.type !== "candidate-pair") return;
              if (transportSelectedId && r.id === transportSelectedId) {
                chosen = r;
              } else if (!chosen && (r.selected || (r.nominated && r.state === "succeeded"))) {
                chosen = r;
              }
            });
            if (chosen) {
              const local = cands.get(chosen.localCandidateId);
              const remote = cands.get(chosen.remoteCandidateId);
              const prev = this.topo.peerTech.get(peerId);
              this._storeDirectPeerTech(peerId, local, remote, chosen);
              const next = this.topo.peerTech.get(peerId);
              if (
                !prev ||
                prev.shortLabel !== next.shortLabel ||
                prev.statsRttMs !== next.statsRttMs ||
                prev.availOutKbps !== next.availOutKbps
              ) {
                changed = true;
              }
            }
          })
          .catch(() => {})
      );
    }
    if (jobs.length > 0) {
      await Promise.all(jobs);
    }
    if (changed && this.isTopologyVisible()) {
      this.renderPeers();
      this.renderTopology();
      this.renderTopologyInspector();
    }
    if (this.advancedMode) {
      this.updateVoiceAdvancedStats();
    }
  }

  _rollLinkWindow(st, now) {
    const elapsed = now - st.winStartMs;
    if (elapsed >= 1000) {
      const sec = Math.max(1, elapsed / 1000);
      st.txPps = Math.round(st.txWin / sec);
      st.rxPps = Math.round(st.rxWin / sec);
      st.kbps = Number((((st.txBytesWin + st.rxBytesWin) * 8) / (sec * 1000)).toFixed(1));
      st.txWin = 0;
      st.rxWin = 0;
      st.txBytesWin = 0;
      st.rxBytesWin = 0;
      st.winStartMs = now;
    }
  }

  recordTopologyPacket(peerId, dir, kind, bytes = 0) {
    if (kind === "voice") {
      this.noteVoiceTraffic();
    }
    if (!peerId || !this.status) return;
    const now = performance.now();
    let st = this.topo.linkStats.get(peerId);
    if (!st) {
      st = {
        txTotal: 0,
        rxTotal: 0,
        txBytes: 0,
        rxBytes: 0,
        txWin: 0,
        rxWin: 0,
        txBytesWin: 0,
        rxBytesWin: 0,
        txPps: 0,
        rxPps: 0,
        kbps: 0,
        winStartMs: now,
        lastPacketAt: now,
      };
      this.topo.linkStats.set(peerId, st);
    }
    this._rollLinkWindow(st, now);
    const sz = Math.max(0, Number(bytes) || 0);
    if (dir === "tx") {
      st.txTotal += 1;
      st.txWin += 1;
      st.txBytes += sz;
      st.txBytesWin += sz;
    } else {
      st.rxTotal += 1;
      st.rxWin += 1;
      st.rxBytes += sz;
      st.rxBytesWin += sz;
    }
    st.lastPacketAt = now;

    if (!this.isTopologyVisible()) return;

    // Coalesce rapid packet bursts cleanly so voice streams render as crisp rhythmic pulses
    const minIntervalMs = kind === "voice" ? 115 : kind === "bulk" ? 95 : 55;
    const throttleKey = `${peerId}:${dir}:${kind}`;
    const lastSpawn = this.topo.lastParticleAt.get(throttleKey) || 0;
    if (now - lastSpawn < minIntervalMs) return;
    this.topo.lastParticleAt.set(throttleKey, now);

    const selfId = this.status.peerId;
    if (!this.topo.positions.has(selfId) || !this.topo.positions.has(peerId)) return;

    const liveConn = this.directPeers.get(peerId);
    const isRelayed = liveConn?.transport === "relay";
    if (this.topo.particles.length >= 48) {
      this.topo.particles.shift();
    }
    this.topo.particles.push({
      fromId: dir === "tx" ? selfId : peerId,
      toId: dir === "tx" ? peerId : selfId,
      kind,
      t: 0,
      durationMs: isRelayed ? 620 : kind === "bulk" ? 460 : 390,
      color: kind === "voice" ? "var(--acid)" : kind === "bulk" ? "var(--ochre)" : "var(--coral)",
    });

    if (!this.topo.rafId) {
      this.topo.lastFrameMs = now;
      this.topo.rafId = requestAnimationFrame(this.topo.boundTick);
    }
  }

  _ensureTopologySvgLayers(svg) {
    if (this.topo.svgInitialized && svg.querySelector("#topo-particles")) {
      return;
    }
    svg.innerHTML = `
      <defs>
        <pattern id="topo-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <path d="M 20 0 L 0 0 0 20" fill="none" stroke="var(--rule-soft)" stroke-width="1" />
        </pattern>
      </defs>
      <rect id="topo-bg-hit" width="360" height="220" fill="url(#topo-grid)" />
      <g id="topo-edge-lines"></g>
      <g id="topo-particles"></g>
      <g id="topo-edge-pills"></g>
      <g id="topo-nodes"></g>
    `;
    const ns = "http://www.w3.org/2000/svg";
    const particleLayer = svg.querySelector("#topo-particles");
    this.topo.particlePool = [];
    for (let i = 0; i < 48; i++) {
      const rect = document.createElementNS(ns, "rect");
      rect.setAttribute("visibility", "hidden");
      rect.setAttribute("stroke", "#0e0f12");
      rect.setAttribute("stroke-width", "1.2");
      rect.style.pointerEvents = "none";
      rect._vis = false;
      rect._sz = 0;
      rect._fill = "";
      particleLayer.appendChild(rect);
      this.topo.particlePool.push(rect);
    }
    this.topo.svgInitialized = true;
  }

  _topologyTick(ts) {
    this.topo.rafId = null;
    if (!this.isTopologyVisible()) {
      for (const rect of this.topo.particlePool) {
        if (rect._vis) {
          rect._vis = false;
          rect.setAttribute("visibility", "hidden");
        }
      }
      return;
    }
    const dt = Math.min(80, Math.max(0, ts - (this.topo.lastFrameMs || ts)));
    this.topo.lastFrameMs = ts;

    // Compact live particles in-place (zero per-frame array allocation at 60 fps)
    const particles = this.topo.particles;
    let aliveCount = 0;
    for (let i = 0; i < particles.length; i++) {
      const p = particles[i];
      p.t += dt / p.durationMs;
      if (p.t < 1) {
        if (aliveCount !== i) {
          particles[aliveCount] = p;
        }
        aliveCount++;
      }
    }
    particles.length = aliveCount;

    const pool = this.topo.particlePool;
    for (let i = 0; i < pool.length; i++) {
      const rect = pool[i];
      if (i >= aliveCount) {
        if (rect._vis) {
          rect._vis = false;
          rect.setAttribute("visibility", "hidden");
        }
        continue;
      }
      const p = particles[i];
      const a = this.topo.positions.get(p.fromId);
      const b = this.topo.positions.get(p.toId);
      if (!a || !b) {
        if (rect._vis) {
          rect._vis = false;
          rect.setAttribute("visibility", "hidden");
        }
        continue;
      }
      const x = a.x + (b.x - a.x) * p.t;
      const y = a.y + (b.y - a.y) * p.t;
      const sz = p.kind === "voice" ? 6 : 7;
      if (rect._sz !== sz) {
        rect._sz = sz;
        const half = (-sz / 2).toFixed(1);
        const szStr = String(sz);
        rect.setAttribute("x", half);
        rect.setAttribute("y", half);
        rect.setAttribute("width", szStr);
        rect.setAttribute("height", szStr);
      }
      if (rect._fill !== p.color) {
        rect._fill = p.color;
        rect.setAttribute("fill", p.color);
      }
      rect.setAttribute(
        "transform",
        p.kind === "voice"
          ? `translate(${x.toFixed(1)},${y.toFixed(1)}) rotate(45)`
          : `translate(${x.toFixed(1)},${y.toFixed(1)})`
      );
      if (!rect._vis) {
        rect._vis = true;
        rect.setAttribute("visibility", "visible");
      }
    }

    // Refresh live packet rate inside inspector at ~3 Hz while traffic is active
    if (this.topo.selectedId && ts - this.topo.lastInspectorTickMs >= 350) {
      this.topo.lastInspectorTickMs = ts;
      this.renderTopologyInspector();
    }

    if (aliveCount > 0) {
      this.topo.rafId = requestAnimationFrame(this.topo.boundTick);
    }
  }

  _clientToSvgPoint(svg, clientX, clientY) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return { x: 180, y: 110 };
    const x = ((clientX - rect.left) / rect.width) * 360;
    const y = ((clientY - rect.top) / rect.height) * 220;
    return {
      x: Math.max(26, Math.min(334, x)),
      y: Math.max(24, Math.min(194, y)),
    };
  }

  setupTopologyInteractions() {
    const svg = this.el["topology-svg"];
    if (!svg) return;

    svg.addEventListener("pointerdown", (ev) => {
      const nodeEl = ev.target.closest?.("[data-topo-node]");
      if (nodeEl) {
        const nodeId = nodeEl.getAttribute("data-topo-node");
        this.topo.draggingId = nodeId;
        this.topo.dragStartClient = { x: ev.clientX, y: ev.clientY };
        this.topo.dragMoved = false;
        svg.classList.add("is-dragging");
        try {
          svg.setPointerCapture(ev.pointerId);
        } catch {
          // ignore
        }
        ev.preventDefault();
        return;
      }

      const edgeEl = ev.target.closest?.("[data-topo-edge]");
      if (edgeEl) {
        const edgePeerId = edgeEl.getAttribute("data-topo-edge");
        this.selectTopologyTarget(edgePeerId);
        return;
      }

      if (ev.target === svg || ev.target.id === "topo-bg-hit") {
        this.selectTopologyTarget(null);
      }
    });

    svg.addEventListener("pointermove", (ev) => {
      if (!this.topo.draggingId) return;
      const start = this.topo.dragStartClient;
      if (start && Math.hypot(ev.clientX - start.x, ev.clientY - start.y) >= 4) {
        this.topo.dragMoved = true;
      }
      if (!this.topo.dragMoved) return;
      const pt = this._clientToSvgPoint(svg, ev.clientX, ev.clientY);
      this.topo.customPositions.set(this.topo.draggingId, pt);
      if (this.el["btn-topo-reset"]) {
        this.el["btn-topo-reset"].classList.remove("hidden");
      }
      this.renderTopology();
    });

    const endDrag = (ev) => {
      if (!this.topo.draggingId) return;
      const nodeId = this.topo.draggingId;
      const wasMoved = this.topo.dragMoved;
      this.topo.draggingId = null;
      this.topo.dragStartClient = null;
      this.topo.dragMoved = false;
      svg.classList.remove("is-dragging");
      try {
        svg.releasePointerCapture(ev.pointerId);
      } catch {
        // ignore
      }
      if (!wasMoved) {
        this.selectTopologyTarget(this.topo.selectedId === nodeId ? null : nodeId);
      }
    };

    svg.addEventListener("pointerup", endDrag);
    svg.addEventListener("pointercancel", endDrag);
  }

  selectTopologyTarget(nodeId) {
    this.topo.selectedId = nodeId || null;
    this.renderTopology();
    this.renderPeers();
    this.renderTopologyInspector();
  }

  renderPeers() {
    if (!this.status) return;
    const list = this.el["peer-list"];
    const direct = this.status.peers || [];
    const pending = this.status.pendingAutoMesh || [];

    // Update collapsed-header live peer summary badge
    if (this.el["network-panel-meta"]) {
      let directCount = 0;
      let hopCount = 0;
      let relayCount = 0;
      for (const p of direct) {
        const t = this.directPeers.get(p.peerId)?.transport;
        if (t === "relay") relayCount++;
        else if (t === "peer-hop") hopCount++;
        else directCount++;
      }
      if (direct.length === 0) {
        this.el["network-panel-meta"].textContent =
          pending.length > 0 ? `${pending.length} connecting` : "0 peers";
      } else {
        const segs = [];
        if (directCount > 0) segs.push(`${directCount} direct`);
        if (hopCount > 0) segs.push(`${hopCount} hop`);
        if (relayCount > 0) segs.push(`${relayCount} relay`);
        this.el["network-panel-meta"].textContent = segs.join(" · ");
      }
    }

    if (direct.length === 0 && pending.length === 0) {
      list.innerHTML =
        '<li class="empty-state">No peers connected yet. Use Connect Peer above to invite or join someone.</li>';
      return;
    }

    const hostModeOn = Boolean(this.activeRoom && this.networkSettings?.electedHostSignaling);
    const activeHostId = hostModeOn ? this.getElectedHostInfo().hostPeerId : null;
    const parts = [];
    for (const p of direct) {
      const botBadge = p.isBot ? '<span class="bot-tag">BOT</span>' : "";
      const hostBadge =
        activeHostId && p.peerId === activeHostId
          ? '<span class="badge host" title="Elected Room Host signaling for new joiners">host</span>'
          : "";
      const liveConn = this.directPeers.get(p.peerId);
      const isRelayed = liveConn?.transport === "relay";
      const isPeerHop = liveConn?.transport === "peer-hop";
      const tech = this._getPeerTechInfo(p.peerId);
      const transportCls = isRelayed
        ? "transport-relay"
        : isPeerHop
          ? "transport-peer-hop"
          : "transport-direct";
      const selectedCls = this.topo.selectedId === p.peerId ? " is-selected" : "";
      const peerColorSpec = this.getPeerColorSpec(p.peerId);
      const swatchStyle = peerColorSpec.styleAttr ? ` style="${peerColorSpec.styleAttr}"` : "";
      const colorSwatch = `<span class="peer-color-swatch ${peerColorSpec.className}" data-peer-color-id="${escapeHtml(p.peerId)}"${swatchStyle} aria-hidden="true"></span>`;
      const originBadge = isRelayed
        ? `<span class="badge relay" title="${escapeHtml(tech.detailLabel)}">e2ee relay</span>`
        : isPeerHop
          ? `<span class="badge peer-hop" title="${escapeHtml(tech.detailLabel)}">hop via ${escapeHtml(tech.hopViaName || "peer")}</span>`
          : `<span class="badge direct" title="${escapeHtml(tech.detailLabel)}">${escapeHtml(tech.shortLabel.toLowerCase())}</span>`;
      const livePeerCodec = this.voice.peerMixers.get(p.peerId)?.codec || this.getPeerVoiceCodec(p.peerId);
      const voiceBadge = p.inVoice
        ? `<span class="badge voice-tag">${p.voiceMuted ? "voice · muted" : escapeHtml(formatVoiceCodecLabel(livePeerCodec, { pill: true }))}</span>`
        : "";
      const effRtt = typeof p.rttMs === "number" ? p.rttMs : tech.statsRttMs;
      const rttLabel = typeof effRtt === "number" ? ` · ${effRtt}ms` : "";
      const tryDirectBtn =
        isRelayed || isPeerHop
          ? `<button type="button" class="btn btn-sm" data-try-direct="${escapeHtml(p.peerId)}" title="Retry Direct WebRTC P2P upgrade immediately">Try Direct</button>`
          : "";
      const displayName = p.isBot ? normalizeAiLabelText(p.authorName, "AI") : p.authorName;
      parts.push(`
        <li class="peer-item ${transportCls}${selectedCls}" data-peer-id="${escapeHtml(p.peerId)}">
          <div class="peer-main">
            <div class="peer-name">${colorSwatch}${escapeHtml(displayName)} ${botBadge} ${hostBadge} ${originBadge} ${voiceBadge}</div>
            <div class="peer-id">${escapeHtml(p.peerId)} · code ${escapeHtml(p.safetyCode || "—")}${rttLabel}</div>
          </div>
          <div class="peer-item-actions">
            ${tryDirectBtn}
            <button type="button" class="btn btn-sm btn-danger" data-disconnect="${escapeHtml(p.peerId)}">Drop</button>
          </div>
        </li>
      `);
    }

    for (const pend of pending) {
      parts.push(`
        <li class="peer-item is-pending">
          <div class="peer-main">
            <div class="peer-name">${escapeHtml(pend.authorName)} <span class="badge pending">connecting via ${escapeHtml(pend.viaPeerId)}</span></div>
            <div class="peer-id">${escapeHtml(pend.peerId)}</div>
          </div>
        </li>
      `);
    }

    list.innerHTML = parts.join("");
    for (const row of list.querySelectorAll(".peer-item[data-peer-id]")) {
      row.addEventListener("click", (ev) => {
        if (ev.target.closest("[data-disconnect], [data-try-direct]")) return;
        const pid = row.dataset.peerId;
        this.selectTopologyTarget(this.topo.selectedId === pid ? null : pid);
      });
    }
    for (const btn of list.querySelectorAll("[data-try-direct]")) {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const pid = btn.dataset.tryDirect;
        const peer = this.directPeers.get(pid);
        this.tryBackgroundDirectUpgrades(Date.now(), true);
        this.showToast(`Probing Direct P2P to ${peer?.authorName || pid}…`);
      });
    }
    for (const btn of list.querySelectorAll("[data-disconnect]")) {
      btn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        this.disconnectPeer(btn.dataset.disconnect);
      });
    }
  }

  renderTopology() {
    if (!this.status) return;
    const svg = this.el["topology-svg"];
    if (!svg) return;
    this._ensureTopologySvgLayers(svg);

    const connected = this.status.peers || [];
    const pendingAuto = this.status.pendingAutoMesh || [];

    const nodes = [
      {
        id: this.status.peerId,
        label: `${this.status.authorName} (you)`,
        kind: "self",
        transport: "self",
        inVoice: this.voice.inVoice,
        speaking: Date.now() - this.voice.localSpeakingAt < 650,
        isBot: false,
      },
    ];
    const nodeMap = new Map();
    nodeMap.set(this.status.peerId, nodes[0]);

    let directCount = 0;
    let hopCount = 0;
    let relayCount = 0;
    let pendingCount = 0;

    for (const p of connected) {
      const liveConn = this.directPeers.get(p.peerId);
      const t = liveConn?.transport;
      const isRelayed = t === "relay";
      const isPeerHop = t === "peer-hop";
      if (isRelayed) relayCount++;
      else if (isPeerHop) hopCount++;
      else directCount++;
      const kind = isRelayed ? "relay" : isPeerHop ? "peer-hop" : "direct";
      const mixer = this.voice.peerMixers.get(p.peerId);
      const topoLabel = p.isBot ? normalizeAiLabelText(p.authorName, "AI") : p.authorName;
      const n = {
        id: p.peerId,
        label: p.isBot ? `[BOT] ${topoLabel}` : topoLabel,
        kind,
        transport: kind,
        inVoice: Boolean(p.inVoice),
        speaking: Boolean(mixer && Date.now() - mixer.lastAudioAt < 650 && mixer.rms > 180),
        isBot: Boolean(p.isBot),
        rttMs: typeof p.rttMs === "number" ? p.rttMs : this._getPeerTechInfo(p.peerId).statsRttMs,
      };
      nodes.push(n);
      nodeMap.set(p.peerId, n);
    }

    for (const p of pendingAuto) {
      if (!nodeMap.has(p.peerId)) {
        pendingCount++;
        const n = {
          id: p.peerId,
          label: p.authorName,
          kind: "pending",
          transport: "pending",
          inVoice: false,
          speaking: false,
          isBot: false,
        };
        nodes.push(n);
        nodeMap.set(p.peerId, n);
      }
    }

    // Also show actively dialing room peers (ICE handshake in progress) in Amber
    for (const [pid, dial] of this.roomDialing.entries()) {
      if (!nodeMap.has(pid) && !dial.isUpgradeProbe) {
        pendingCount++;
        const n = {
          id: pid,
          label: dial.targetName || pid,
          kind: "pending",
          transport: "pending",
          inVoice: false,
          speaking: false,
          isBot: false,
        };
        nodes.push(n);
        nodeMap.set(pid, n);
      }
    }

    // Update live topology toolbar summary
    if (this.el["topology-summary"]) {
      const summaryParts = [];
      if (directCount > 0) summaryParts.push(`${directCount} Direct P2P`);
      if (hopCount > 0) summaryParts.push(`${hopCount} Peer-Hop`);
      if (relayCount > 0) summaryParts.push(`${relayCount} E2EE Relay`);
      if (pendingCount > 0) summaryParts.push(`${pendingCount} Connecting`);
      if (this.voice.inVoice) {
        summaryParts.push(this.voice.opusSupported ? "Opus 48k" : "ADPCM 16k");
      }
      this.el["topology-summary"].textContent =
        summaryParts.length > 0 ? summaryParts.join(" · ") : "Standalone · Waiting for peers";
    }

    // Position nodes (centered YOU at top/center, peers evenly distributed, honoring dragged coordinates)
    const cx = 180;
    const cy = 110;
    const rx = 122;
    const ry = 68;
    if (nodes.length === 1) {
      const custom = this.topo.customPositions.get(nodes[0].id);
      nodes[0].x = custom ? custom.x : cx;
      nodes[0].y = custom ? custom.y : cy;
    } else if (nodes.length === 2) {
      const defaults = [
        { x: 90, y: cy },
        { x: 270, y: cy },
      ];
      for (let i = 0; i < 2; i++) {
        const custom = this.topo.customPositions.get(nodes[i].id);
        nodes[i].x = custom ? custom.x : defaults[i].x;
        nodes[i].y = custom ? custom.y : defaults[i].y;
      }
    } else {
      for (let i = 0; i < nodes.length; i++) {
        const custom = this.topo.customPositions.get(nodes[i].id);
        if (custom) {
          nodes[i].x = custom.x;
          nodes[i].y = custom.y;
        } else {
          const angle = -Math.PI / 2 + (2 * Math.PI * i) / nodes.length;
          nodes[i].x = cx + rx * Math.cos(angle);
          nodes[i].y = cy + ry * Math.sin(angle);
        }
      }
    }

    // Persist live coordinates so the 60fps packet animation tracks nodes smoothly
    const liveIds = new Set();
    for (const n of nodes) {
      liveIds.add(n.id);
      this.topo.positions.set(n.id, { x: n.x, y: n.y });
    }
    for (const id of Array.from(this.topo.positions.keys())) {
      if (!liveIds.has(id)) this.topo.positions.delete(id);
    }

    const edgeSet = new Set();
    const edgeLineParts = [];
    const edgePillParts = [];
    const addEdge = (aId, bId, style, peerIdForSelect = null, pillText = "") => {
      const a = nodeMap.get(aId);
      const b = nodeMap.get(bId);
      if (!a || !b || aId === bId) return;
      const key = aId < bId ? `${aId}|${bId}` : `${bId}|${aId}`;
      if (edgeSet.has(key)) return;
      edgeSet.add(key);

      const isSelected = Boolean(peerIdForSelect && this.topo.selectedId === peerIdForSelect);
      let stroke = "var(--mint)";
      let width = isSelected ? "3.4" : "2.6";
      let dash = "";
      let opacity = "1";
      let pillStroke = "var(--mint)";

      if (style === "peer-hop") {
        stroke = "var(--cobalt)";
        dash = ' stroke-dasharray="8 3"';
        pillStroke = "var(--cobalt)";
      } else if (style === "relay") {
        stroke = "var(--cyan)";
        dash = ' stroke-dasharray="6 4"';
        pillStroke = "var(--cyan)";
      } else if (style === "pending") {
        stroke = "var(--ochre)";
        width = "2.2";
        dash = ' stroke-dasharray="3 4"';
        pillStroke = "var(--ochre)";
      } else if (style === "remote") {
        stroke = "var(--ink-muted)";
        width = "1.4";
        dash = ' stroke-dasharray="3 3"';
        opacity = "0.5";
      }

      const x1 = a.x.toFixed(1);
      const y1 = a.y.toFixed(1);
      const x2 = b.x.toFixed(1);
      const y2 = b.y.toFixed(1);
      const hitAttr = peerIdForSelect
        ? ` class="topo-edge-hit" data-topo-edge="${escapeHtml(peerIdForSelect)}"`
        : "";

      edgeLineParts.push(`
        <g${hitAttr}>
          ${peerIdForSelect ? `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="transparent" stroke-width="14" />` : ""}
          <line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-opacity="${opacity}" stroke-width="${width}"${dash} />
        </g>
      `);

      if (pillText && style !== "remote") {
        const pw = Math.max(46, pillText.length * 5.3 + 10);
        const ph = 14;
        const mx = Math.max(pw / 2 + 4, Math.min(356 - pw / 2, (a.x + b.x) / 2));
        const my = Math.max(ph / 2 + 4, Math.min(216 - ph / 2, (a.y + b.y) / 2));
        edgePillParts.push(`
          <g${hitAttr}>
            <rect x="${(mx - pw / 2).toFixed(1)}" y="${(my - ph / 2).toFixed(1)}" width="${pw.toFixed(1)}" height="${ph}" fill="var(--bg-surface)" stroke="${isSelected ? "var(--cobalt)" : pillStroke}" stroke-width="${isSelected ? "2" : "1.4"}" />
            <text x="${mx.toFixed(1)}" y="${(my + 3.2).toFixed(1)}" text-anchor="middle" font-family="var(--font-mono)" font-size="8" font-weight="700" letter-spacing="0.04em" fill="var(--ink-primary)">${escapeHtml(pillText)}</text>
          </g>
        `);
      }
    };

    for (const p of connected) {
      const tech = this._getPeerTechInfo(p.peerId);
      const rtt = typeof p.rttMs === "number" ? p.rttMs : tech.statsRttMs;
      const rttPart = typeof rtt === "number" ? ` · ${rtt}ms` : "";
      const pill = `${tech.shortLabel}${rttPart}`;
      addEdge(this.status.peerId, p.peerId, tech.transport, p.peerId, pill);
      for (const rp of p.remotePeers || []) {
        if (nodeMap.has(rp.peerId)) {
          addEdge(p.peerId, rp.peerId, "remote", null, "");
        }
      }
    }
    for (const pend of pendingAuto) {
      addEdge(this.status.peerId, pend.peerId, "pending", pend.peerId, "DIALING…");
      addEdge(pend.viaPeerId, pend.peerId, "remote", null, "");
    }
    for (const [pid, dial] of this.roomDialing.entries()) {
      if (!this.directPeers.has(pid) && !dial.isUpgradeProbe) {
        addEdge(this.status.peerId, pid, "pending", pid, "ICE STUN…");
      }
    }

    const nodeParts = nodes.map((n) => {
      const fill =
        n.kind === "self"
          ? "var(--ink-primary)"
          : n.kind === "peer-hop"
            ? "var(--cobalt)"
            : n.kind === "relay"
              ? "var(--cyan)"
              : n.kind === "pending"
                ? "var(--ochre)"
                : "var(--mint)";
      const size = n.kind === "self" ? 18 : n.kind === "pending" ? 14 : 16;
      const half = size / 2;
      const shortLabel = (n.label.length > 16 ? `${n.label.slice(0, 15)}…` : n.label).toUpperCase();
      const labelY = n.y > cy ? n.y + 23 : n.y - 15;
      const isSelected = this.topo.selectedId === n.id;

      const voiceStroke =
        n.kind === "peer-hop"
          ? "var(--cobalt)"
          : n.kind === "relay"
            ? "var(--cyan)"
            : n.kind === "self"
              ? "var(--ink-primary)"
              : "var(--mint)";
      const voiceFrameSize = size + 8;
      const voiceFrameHalf = voiceFrameSize / 2;
      const voiceFrame = n.inVoice
        ? `<rect x="${(n.x - voiceFrameHalf).toFixed(1)}" y="${(n.y - voiceFrameHalf).toFixed(1)}" width="${voiceFrameSize}" height="${voiceFrameSize}" fill="none" stroke="${voiceStroke}" stroke-width="${n.speaking ? "2.6" : "1.8"}" />`
        : "";

      const selSize = size + 14;
      const selHalf = selSize / 2;
      const selFrame = isSelected
        ? `<rect x="${(n.x - selHalf).toFixed(1)}" y="${(n.y - selHalf).toFixed(1)}" width="${selSize}" height="${selSize}" fill="none" stroke="var(--cobalt)" stroke-width="2" stroke-dasharray="4 2" />`
        : "";

      return `
        <g class="topo-node-group" data-topo-node="${escapeHtml(n.id)}">
          ${selFrame}
          ${voiceFrame}
          <rect x="${(n.x - half).toFixed(1)}" y="${(n.y - half).toFixed(1)}" width="${size}" height="${size}" fill="${fill}" stroke="var(--bg-surface)" stroke-width="2" />
          <text x="${n.x.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-family="var(--font-mono)" font-size="9" font-weight="700" letter-spacing="0.06em" fill="var(--ink-primary)">${escapeHtml(shortLabel)}</text>
        </g>
      `;
    });

    const edgeLinesLayer = svg.querySelector("#topo-edge-lines");
    const edgePillsLayer = svg.querySelector("#topo-edge-pills");
    const nodesLayer = svg.querySelector("#topo-nodes");
    if (edgeLinesLayer) edgeLinesLayer.innerHTML = edgeLineParts.join("");
    if (edgePillsLayer) edgePillsLayer.innerHTML = edgePillParts.join("");
    if (nodesLayer) nodesLayer.innerHTML = nodeParts.join("");

    this.renderTopologyInspector();
  }

  renderTopologyInspector() {
    const box = this.el["topology-inspector"];
    if (!box || !this.status) return;

    const selId = this.topo.selectedId;
    if (!selId) {
      box.innerHTML =
        '<div class="topo-insp-empty">Click any peer or link to inspect protocol, cipher &amp; live packets · Drag nodes to arrange</div>';
      return;
    }

    // Local self node selected
    if (selId === this.status.peerId) {
      const hostModeOn = Boolean(this.activeRoom && this.networkSettings?.electedHostSignaling);
      const hostInfo = hostModeOn ? this.getElectedHostInfo() : null;
      const relayStatus = this.roomRendezvous?.getStatus?.();
      const relayInfo = this.signalingParkedForHost
        ? `Parked (Host: ${hostInfo?.hostName || "Peer"} · 0 sockets)`
        : relayStatus
          ? `${hostModeOn && hostInfo?.isSelfHost ? "Host · " : ""}${relayStatus.connectedCount}/${relayStatus.totalCount} WSS brokers online`
          : "No room relay active";
      const localCodec = this.voice.opusSupported
        ? `48 kHz Opus (${Math.round((this.voice.opusEncoderBitrate || this.computeDesiredOpusBitrate()) / 1000)} kbps)`
        : "16 kHz ADPCM (fallback)";
      box.innerHTML = `
        <div class="topo-insp-head">
          <div class="topo-insp-title">
            <span>${escapeHtml(this.status.authorName)}</span>
            <span class="badge">YOU</span>
            ${hostModeOn && hostInfo?.isSelfHost ? '<span class="badge host">HOST</span>' : ""}
          </div>
          <button type="button" class="btn-link" data-topo-close>✕</button>
        </div>
        <div class="topo-insp-grid">
          <div class="topo-insp-cell">
            <span class="topo-insp-k">Peer ID</span>
            <span class="topo-insp-v">${escapeHtml(this.status.peerId)}</span>
          </div>
          <div class="topo-insp-cell">
            <span class="topo-insp-k">Key Fingerprint</span>
            <span class="topo-insp-v">${escapeHtml(this.status.e2ee?.keyFingerprint || "—")}</span>
          </div>
          <div class="topo-insp-cell">
            <span class="topo-insp-k">Voice Engine</span>
            <span class="topo-insp-v">${escapeHtml(localCodec)}</span>
          </div>
          <div class="topo-insp-cell">
            <span class="topo-insp-k">Signaling Relays</span>
            <span class="topo-insp-v">${escapeHtml(relayInfo)}</span>
          </div>
        </div>
      `;
      box.querySelector("[data-topo-close]")?.addEventListener("click", () => this.selectTopologyTarget(null));
      return;
    }

    const peer = (this.status.peers || []).find((p) => p.peerId === selId);
    if (!peer) {
      // Pending / dialing peer
      const dial = this.roomDialing.get(selId);
      const pend = (this.status.pendingAutoMesh || []).find((p) => p.peerId === selId);
      const label = dial?.targetName || pend?.authorName || selId;
      const gathered = dial ? Array.from(dial.gatheredTypes || []).join(", ") || "gathering…" : "relayed offer";
      box.innerHTML = `
        <div class="topo-insp-head">
          <div class="topo-insp-title">
            <span>${escapeHtml(label)}</span>
            <span class="badge pending">CONNECTING</span>
          </div>
          <button type="button" class="btn-link" data-topo-close>✕</button>
        </div>
        <div class="topo-insp-grid">
          <div class="topo-insp-cell span-2">
            <span class="topo-insp-k">Handshake Progress</span>
            <span class="topo-insp-v">WebRTC ICE STUN (${escapeHtml(gathered)}) · auto-fallback to Zero-Server Peer-Hop or your Relay if blocked</span>
          </div>
        </div>
      `;
      box.querySelector("[data-topo-close]")?.addEventListener("click", () => this.selectTopologyTarget(null));
      return;
    }

    const tech = this._getPeerTechInfo(selId);
    const isRelayed = tech.transport === "relay";
    const isPeerHop = tech.transport === "peer-hop";
    const st = this.topo.linkStats.get(selId);
    const now = performance.now();
    if (st) this._rollLinkWindow(st, now);

    const effRtt = typeof peer.rttMs === "number" ? peer.rttMs : tech.statsRttMs;
    const rttText = typeof effRtt === "number" ? `${effRtt} ms` : "measuring…";
    const peerCodec = this.voice.peerMixers.get(selId)?.codec || this.getPeerVoiceCodec(selId);
    const opusBitrateKbps = Math.round(
      (isRelayed
        ? VOICE_OPUS_BITRATE_RELAY
        : this.audioSettings.preset === "raw"
          ? VOICE_OPUS_BITRATE_RAW
          : VOICE_OPUS_BITRATE_DIRECT) / 1000
    );
    const voiceText = peer.inVoice
      ? formatVoiceCodecLabel(peerCodec, { verbose: true, isRelayed, opusBitrateKbps })
      : "Not in voice";
    const flowText = st
      ? `TX ${st.txPps}/s · RX ${st.rxPps}/s (${st.kbps} kbps)`
      : "Idle (0 pkt/s)";
    const totalText = st ? `TX ${st.txTotal} · RX ${st.rxTotal} pkts` : "0 / 0 pkts";

    const livePeerEntry = this.directPeers.get(selId);
    const hasBulkLane = Boolean(livePeerEntry?.bulkDc && livePeerEntry.bulkDc.readyState === "open");
    const qosSummary = hasBulkLane
      ? "Voice [High] · Chat [Med] · Bulk GIF/Media [Low]"
      : "Voice [High] · Data [Med]";
    const isElectedHost = Boolean(
      this.activeRoom &&
        this.networkSettings?.electedHostSignaling &&
        this.getElectedHostInfo().hostPeerId === selId
    );

    box.innerHTML = `
      <div class="topo-insp-head">
        <div class="topo-insp-title">
          <span>${escapeHtml(peer.isBot ? normalizeAiLabelText(peer.authorName, "AI") : peer.authorName)}</span>
          ${peer.isBot ? '<span class="bot-tag">BOT</span>' : ""}
          ${isElectedHost ? '<span class="badge host">HOST</span>' : ""}
          <span class="badge ${isRelayed ? "relay" : isPeerHop ? "peer-hop" : "direct"}">${escapeHtml(tech.shortLabel)}</span>
        </div>
        <button type="button" class="btn-link" data-topo-close>✕</button>
      </div>
      <div class="topo-insp-grid">
        <div class="topo-insp-cell span-2">
          <span class="topo-insp-k">Transport &amp; Technology</span>
          <span class="topo-insp-v">${escapeHtml(tech.detailLabel)} · ${escapeHtml(qosSummary)}</span>
        </div>
        <div class="topo-insp-cell">
          <span class="topo-insp-k">Encryption</span>
          <span class="topo-insp-v">X25519 + ChaCha20-Poly1305</span>
        </div>
        <div class="topo-insp-cell">
          <span class="topo-insp-k">Latency / Safety Code</span>
          <span class="topo-insp-v">${escapeHtml(rttText)} · ${escapeHtml(peer.safetyCode || "—")}</span>
        </div>
        <div class="topo-insp-cell">
          <span class="topo-insp-k">Voice Stream</span>
          <span class="topo-insp-v">${escapeHtml(voiceText)}</span>
        </div>
        <div class="topo-insp-cell">
          <span class="topo-insp-k">Live Flow (${escapeHtml(totalText)})</span>
          <span class="topo-insp-v">${escapeHtml(flowText)}</span>
        </div>
      </div>
      <div class="topo-insp-actions">
        ${isRelayed || isPeerHop ? '<button type="button" class="btn btn-sm btn-primary" data-topo-upgrade>Try Direct P2P</button>' : ""}
        <button type="button" class="btn btn-sm" data-topo-sync>Sync</button>
        <button type="button" class="btn btn-sm btn-danger" data-topo-drop>Drop</button>
      </div>
    `;

    box.querySelector("[data-topo-close]")?.addEventListener("click", () => this.selectTopologyTarget(null));
    box.querySelector("[data-topo-upgrade]")?.addEventListener("click", () => {
      this.tryBackgroundDirectUpgrades(Date.now(), true);
      this.showToast(`Probing Direct WebRTC P2P upgrade to ${peer.authorName}…`);
    });
    box.querySelector("[data-topo-sync]")?.addEventListener("click", () => {
      this.el["btn-sync-now"]?.click();
    });
    box.querySelector("[data-topo-drop]")?.addEventListener("click", () => {
      this.disconnectPeer(selId);
    });
  }

  renderTelemetry() {
    const box = this.el["telemetry-log"];
    if (this.telemetry.length === 0) return;
    box.innerHTML = this.telemetry
      .map((item) => {
        let cls = "telemetry-entry";
        if (
          item.event.startsWith("auto_mesh") ||
          item.event === "peer_connected" ||
          item.event === "e2ee" ||
          item.event === "rejoin" ||
          item.event === "room" ||
          item.event.includes("voice")
        ) {
          cls += " event-auto";
        } else if (item.event.startsWith("sync") || item.event === "hello" || item.event === "keepalive") {
          cls += " event-sync";
        } else if (item.event === "error") {
          cls += " event-err";
        }
        return `<div class="${cls}">[${escapeHtml(item.ts)}] <strong>${escapeHtml(item.event)}</strong> ${escapeHtml(item.detail)}</div>`;
      })
      .join("");
  }

  renderTypeFilterOptions() {
    const select = this.el["log-type-filter"];
    const current = select.value;
    const typeSet = new Set(
      this.logMessages
        .filter((m) => this.rawJsonMode || !isHiddenChatMessage(m))
        .map((m) => m.type)
    );
    if (this.advancedMode && this.rawJsonMode && this.wasm) {
      try {
        const rawRes = this.wasm.call({ cmd: "get_raw_log", compactMedia: true });
        for (const rm of rawRes.rawLog || []) {
          if (rm && rm.type) typeSet.add(rm.type);
        }
      } catch {
        // ignore
      }
    }
    const types = Array.from(typeSet).sort();
    const opts = ['<option value="">All types</option>'];
    for (const t of types) {
      opts.push(`<option value="${escapeHtml(t)}">${escapeHtml(t)}</option>`);
    }
    select.innerHTML = opts.join("");
    if (types.includes(current)) {
      select.value = current;
    }
  }

  isPeerBot(peerId) {
    if (!peerId) return false;
    if (!this.knownBotPeerIds) {
      this.knownBotPeerIds = new Set();
    }
    const peers = this.status?.peers || [];
    for (const p of peers) {
      if (p.isBot) {
        this.knownBotPeerIds.add(p.peerId);
      }
    }
    return this.knownBotPeerIds.has(peerId);
  }

  startEditMessage(msgId) {
    if (!msgId) return;
    this.editingMessageId = msgId;
    this.renderLog();
    const input = this.el["log-feed"]?.querySelector(
      `.log-entry[data-msg-id="${CSS.escape(msgId)}"] .msg-edit-input`
    );
    if (input) {
      input.focus();
      try {
        if (typeof input.setSelectionRange === "function") {
          input.setSelectionRange(input.value.length, input.value.length);
        }
      } catch {
        // Number/select inputs do not support setSelectionRange.
      }
    }
  }

  cancelEditMessage() {
    if (!this.editingMessageId) return;
    this.editingMessageId = null;
    this.renderLog();
  }

  submitEditMessage(msgId, newPayload) {
    if (!msgId || !this.wasm) return;
    try {
      const res = this.wasm.call({
        cmd: "edit_message",
        targetId: msgId,
        payload: newPayload,
        ts: Date.now(),
        entropy: randomBase64Url(16),
      });
      this.editingMessageId = null;
      this.status = res.status;
      this.executeActions(res.actions);
      this.renderAll();
      this.showToast("Message edited for room");
    } catch (err) {
      this.addTelemetry("error", `Edit failed: ${err.message}`);
      this.showToast(`Could not edit message: ${err.message}`);
    }
  }

  toggleEditHistory(msgId) {
    if (!msgId) return;
    if (this.expandedEditHistory.has(msgId)) {
      this.expandedEditHistory.delete(msgId);
    } else {
      this.expandedEditHistory.add(msgId);
    }
    this.renderLog();
  }

  _formatPayloadPreview(msgType, payload) {
    if (!payload || typeof payload !== "object") {
      return String(payload ?? "");
    }
    if (msgType === "chat") {
      const text = typeof payload.text === "string" ? payload.text : "";
      const imgCount = Array.isArray(payload.images) ? payload.images.length : 0;
      const vidCount = Array.isArray(payload.videos) ? payload.videos.length : 0;
      if (text) return text;
      const parts = [];
      if (imgCount > 0) parts.push(`${imgCount} image${imgCount === 1 ? "" : "s"}`);
      if (vidCount > 0) parts.push(`${vidCount} video${vidCount === 1 ? "" : "s"}`);
      return parts.length > 0 ? `[${parts.join(", ")}]` : "(empty)";
    }
    return JSON.stringify(payload);
  }

  _buildEditStepDiffHtml(msgType, prevPayload, nextPayload) {
    if (msgType === "chat") {
      const oldText = this._formatPayloadPreview("chat", prevPayload);
      const newText = this._formatPayloadPreview("chat", nextPayload);
      return `
        <div class="edit-diff-old">− ${escapeHtml(oldText)}</div>
        <div class="edit-diff-new">+ ${escapeHtml(newText)}</div>
      `;
    }
    if (
      prevPayload &&
      nextPayload &&
      typeof prevPayload === "object" &&
      typeof nextPayload === "object" &&
      !Array.isArray(prevPayload) &&
      !Array.isArray(nextPayload)
    ) {
      const keys = Array.from(new Set([...Object.keys(prevPayload), ...Object.keys(nextPayload)]));
      const lines = [];
      for (const k of keys) {
        const a = JSON.stringify(prevPayload[k]);
        const b = JSON.stringify(nextPayload[k]);
        if (a !== b) {
          if (a !== undefined) {
            lines.push(`<div class="edit-diff-old">− ${escapeHtml(k)}: ${escapeHtml(a)}</div>`);
          }
          if (b !== undefined) {
            lines.push(`<div class="edit-diff-new">+ ${escapeHtml(k)}: ${escapeHtml(b)}</div>`);
          }
        }
      }
      if (lines.length > 0) {
        return lines.join("");
      }
    }
    return `
      <div class="edit-diff-old">− ${escapeHtml(this._formatPayloadPreview(msgType, prevPayload))}</div>
      <div class="edit-diff-new">+ ${escapeHtml(this._formatPayloadPreview(msgType, nextPayload))}</div>
    `;
  }

  _renderEditHistoryHtml(m) {
    const edits = Array.isArray(m.edits) ? m.edits : [];
    if (edits.length === 0) return "";
    const origPayload = m.originalPayload !== undefined ? m.originalPayload : m.payload;
    const origSpec = this.getPeerColorSpec(m.author);
    const origStyle = origSpec.styleAttr ? ` style="${origSpec.styleAttr}"` : "";
    const rows = [
      `
        <div class="edit-hist-row">
          <div class="edit-hist-meta">
            <span class="msg-editor-swatch ${origSpec.className}" data-peer-color-id="${escapeHtml(m.author)}"${origStyle} aria-hidden="true"></span>
            <span class="edit-hist-who">${escapeHtml(m.authorName)}</span>
            <span class="edit-hist-kind">Original</span>
            <span class="edit-hist-time">${escapeHtml(formatTime(m.ts))}</span>
          </div>
          <div class="edit-hist-diff">
            <div class="edit-diff-orig">${escapeHtml(this._formatPayloadPreview(m.type, origPayload))}</div>
          </div>
        </div>
      `,
    ];

    let prev = origPayload;
    for (let i = 0; i < edits.length; i++) {
      const ed = edits[i];
      const edSpec = this.getPeerColorSpec(ed.author);
      const edStyle = edSpec.styleAttr ? ` style="${edSpec.styleAttr}"` : "";
      rows.push(`
        <div class="edit-hist-row" data-edit-step="${i + 1}">
          <div class="edit-hist-meta">
            <span class="msg-editor-swatch ${edSpec.className}" data-peer-color-id="${escapeHtml(ed.author)}"${edStyle} aria-hidden="true"></span>
            <span class="edit-hist-who">${escapeHtml(ed.authorName)}</span>
            <span class="edit-hist-kind">Edit #${i + 1}</span>
            <span class="edit-hist-time">${escapeHtml(formatTime(ed.ts))}</span>
          </div>
          <div class="edit-hist-diff">
            ${this._buildEditStepDiffHtml(m.type, prev, ed.payload)}
          </div>
        </div>
      `);
      prev = ed.payload;
    }

    return `
      <div class="msg-edit-history" data-edit-history="${escapeHtml(m.id)}">
        <div class="msg-edit-history-title">Edit History (${edits.length} ${edits.length === 1 ? "edit" : "edits"})</div>
        ${rows.join("")}
      </div>
    `;
  }

  deleteLogMessage(msgId) {
    if (!msgId || !this.wasm) return;
    const existingWf = findPersistentWarframeMessage(this.logMessages);
    if (existingWf && existingWf.id === msgId) {
      this.warframeBot.dismissedInRoomTopic = this.activeRoom?.topic || "__local__";
    }
    const deletedMsg = this.logMessages.find((m) => m.id === msgId);
    if (deletedMsg?.payload?.builtinBot && deletedMsg.payload.persistent) {
      this.builtinBots.dismissedByRoom[deletedMsg.payload.builtinBot] =
        this.activeRoom?.topic || "__local__";
    }
    if (this.editingMessageId === msgId) {
      this.editingMessageId = null;
    }
    this.expandedEditHistory.delete(msgId);
    if (this.pinnedMessageIds && this.pinnedMessageIds.delete(msgId)) {
      this._saveSessionPinnedMessages();
      this._lastPinnedSig = "";
    }
    try {
      const res = this.wasm.call({
        cmd: "delete_message",
        targetId: msgId,
        ts: Date.now(),
        entropy: randomBase64Url(16),
      });
      this.status = res.status;
      this.executeActions(res.actions);
      this.renderAll();
      this.showToast("Message deleted for room");
    } catch (err) {
      this.addTelemetry("error", `Delete failed: ${err.message}`);
      this.showToast(`Could not delete message: ${err.message}`);
    }
  }

  applyInlineEditSpec(msg, editSpec) {
    if (!msg || !this.wasm || typeof editSpec !== "string" || !editSpec.trim()) return;
    const base = msg.payload && typeof msg.payload === "object" ? { ...msg.payload } : {};
    const params = new URLSearchParams(editSpec.trim());
    const allowedKeys = new Set(["title", "subtitle", "badge", "text", "footer", "color"]);
    let changed = false;
    for (const [k, v] of params.entries()) {
      if (allowedKeys.has(k)) {
        base[k] = v;
        changed = true;
      }
    }
    if (changed) {
      this.submitEditMessage(msg.id, base);
    }
  }

  handleBotButtonClick(msg, btnObj, btnEl) {
    if (!msg || !btnObj || btnObj.disabled || !this.wasm) return;

    if (typeof btnObj.url === "string" && SAFE_HTTP_URL_RE.test(btnObj.url.trim())) {
      window.open(btnObj.url.trim(), "_blank", "noopener,noreferrer");
      return;
    }

    // Declarative in-place edit buttons/tiles (`editPayload` or `editPatch`)
    if (btnObj.editPayload && typeof btnObj.editPayload === "object" && !Array.isArray(btnObj.editPayload)) {
      this.submitEditMessage(msg.id, btnObj.editPayload);
      return;
    }
    if (btnObj.editPatch && typeof btnObj.editPatch === "object" && !Array.isArray(btnObj.editPatch)) {
      const base = msg.payload && typeof msg.payload === "object" ? { ...msg.payload } : {};
      this.submitEditMessage(msg.id, { ...base, ...btnObj.editPatch });
      return;
    }

    const actionId = String(btnObj.id || btnObj.actionId || btnObj.label || "action");
    const label = String(btnObj.label || actionId);
    const value = btnObj.value !== undefined ? btnObj.value : null;
    const mode = btnObj.mode === "reply" ? "reply" : "action";

    if (mode === "reply") {
      const replyText =
        typeof btnObj.replyText === "string" && btnObj.replyText.trim()
          ? btnObj.replyText.trim()
          : label;
      try {
        const res = this.wasm.call({
          cmd: "publish",
          type: "chat",
          payload: {
            text: replyText,
            replyTo: {
              messageId: msg.id,
              botPeerId: msg.author,
              botName: msg.authorName,
              actionId,
              label,
              value,
            },
          },
          ts: Date.now(),
          entropy: randomBase64Url(16),
        });
        this.status = res.status;
        this.executeActions(res.actions);
        this.renderAll();
      } catch (err) {
        this.addTelemetry("error", `Bot reply error: ${err.message}`);
      }
      return;
    }

    const wfAction = isPersistentWarframeMessage(msg) ? parseWarframeAction(actionId) : null;
    if (wfAction && this.warframeBot.settings.enabled) {
      if (btnEl) {
        btnEl.classList.add("is-sent");
      }
      this.handleWarframeBotAction(msg.id, actionId, this.status?.authorName || "Peer");
      return;
    }

    const builtinParsed = this.parseAnyBuiltinBotAction(msg, actionId);
    if (
      builtinParsed &&
      (builtinParsed.offlineCapable || this.builtinBots.settings[builtinParsed.botId]?.enabled)
    ) {
      if (btnEl) {
        btnEl.classList.add("is-sent");
      }
      this.handleBuiltinBotAction(builtinParsed.botId, msg.id, actionId, {
        actorPeerId: this.status?.peerId || "self",
        actorName: this.status?.authorName || "Peer",
        value,
      });
      return;
    }

    // Discord-style silent E2EE interaction callback routed to the bot peer.
    // For built-in persistent dashboards, broadcast ("*") if the original poster is no longer connected
    // so any other peer with that built-in bot enabled can fulfill the update seamlessly.
    try {
      let targetBot = msg.author || "*";
      if (wfAction || builtinParsed) {
        const authorConnected =
          targetBot === this.status?.peerId ||
          Boolean(this.status?.peers?.some((p) => p.peerId === targetBot));
        if (!authorConnected) {
          targetBot = "*";
        }
      }
      const res = this.wasm.call({
        cmd: "send_bot_action",
        toPeerId: targetBot,
        messageId: msg.id,
        actionId,
        label,
        value,
        ts: Date.now(),
      });
      this.status = res.status;
      this.executeActions(res.actions);

      if (btnEl) {
        const origHtml = btnEl.innerHTML;
        btnEl.classList.add("is-sent");
        btnEl.textContent = `${label} ✓`;
        setTimeout(() => {
          if (btnEl.isConnected) {
            btnEl.classList.remove("is-sent");
            btnEl.innerHTML = origHtml;
          }
        }, 700);
      }
    } catch (err) {
      this.addTelemetry("error", `Bot action failed: ${err.message}`);
      this.showToast(`Bot action failed: ${err.message}`);
    }
  }

  _registerMessageMediaUrl(msgId, url) {
    if (!msgId || !url) return;
    let entry = this.mediaBlobRegistry.get(msgId);
    if (!entry) {
      entry = new Set();
      this.mediaBlobRegistry.set(msgId, entry);
    }
    entry.add(url);
  }

  _swapMessageMediaUrl(msgId, oldUrl, newUrl) {
    const entry = this.mediaBlobRegistry.get(msgId);
    if (entry && oldUrl) {
      entry.delete(oldUrl);
    }
    if (oldUrl && oldUrl.startsWith("blob:")) {
      try {
        URL.revokeObjectURL(oldUrl);
      } catch {
        // ignore
      }
    }
    this._registerMessageMediaUrl(msgId, newUrl);
  }

  _revokeMessageMediaUrls(msgId) {
    this._cleanupMediaBindingsForMsg(msgId);
    const entry = this.mediaBlobRegistry.get(msgId);
    if (!entry) return;
    for (const url of entry) {
      if (url && url.startsWith("blob:")) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
      }
    }
    this.mediaBlobRegistry.delete(msgId);
  }

  _revokeAllMediaUrls() {
    for (const msgId of Array.from(this.mediaBlobRegistry.keys())) {
      this._revokeMessageMediaUrls(msgId);
    }
  }

  renderChatPayload(payload, msgId = "") {
    const parts = [];
    const gifBindings = [];
    const videoBindings = [];
    if (payload.replyTo && typeof payload.replyTo === "object") {
      const r = payload.replyTo;
      if (r.toName || r.pipeline || payload.assistant) {
        const targetName = escapeHtml(
          normalizeAiLabelText(r.toName || r.botName || "Chat", "Chat")
        );
        const detail = normalizeAiLabelText(r.pipeline || r.label || "", "");
        const detailHtml = detail
          ? ` · <span class="chat-reply-pipeline">${escapeHtml(detail)}</span>`
          : "";
        const voiceBadgeHtml =
          r.spoken === true
            ? `<span class="chat-voice-badge">${renderIconSvg("volume", { size: 11, className: "metro-icon" })}<span>VOICE</span></span>`
            : "";
        const promptText = findPromptForAssistantReply(this.logMessages, msgId, r);
        const promptLabel = r.voiceInput === true ? "SAID" : "REQUEST";
        const promptLabelClass =
          r.voiceInput === true ? "chat-reply-prompt-label is-voice" : "chat-reply-prompt-label";
        const promptHtml = promptText
          ? `<div class="chat-reply-prompt"><span class="${promptLabelClass}">${promptLabel}</span><span class="chat-reply-prompt-text">${escapeHtml(promptText)}</span></div>`
          : "";
        parts.push(
          `<div class="chat-reply-banner is-assistant-meta${promptHtml ? " has-prompt" : ""}"><div class="chat-reply-meta-row"><span>↳ <strong>${targetName}</strong>${detailHtml}</span>${voiceBadgeHtml}</div>${promptHtml}</div>`
        );
      } else {
        const targetName = escapeHtml(r.botName || "Bot");
        const viaLabel = escapeHtml(r.label || r.actionId || "Button");
        parts.push(
          `<div class="chat-reply-banner"><span>↳ Answer to <strong>${targetName}</strong> · ${viaLabel}</span></div>`
        );
      }
    }

    const text = typeof payload.text === "string" ? payload.text : "";
    if (payload.thinking === true && payload.assistant) {
      parts.push(
        `<div class="log-text-body is-assistant-thinking"><span class="ai-thinking-dot" aria-hidden="true"></span><span>${escapeHtml(text || "Thinking…")}</span></div>`
      );
    } else if (text) {
      const cmdParsed = parseChatCommandPrefix(text);
      let bodyHtml = "";
      let links = [];
      if (cmdParsed) {
        const pillHtml = `<span class="chat-cmd-pill">${escapeHtml(cmdParsed.displayCmd)}</span>`;
        if (cmdParsed.rest) {
          const formatted = formatChatTextPayload(cmdParsed.rest);
          bodyHtml = `${pillHtml} ${formatted.html}`;
          links = formatted.links;
        } else {
          bodyHtml = pillHtml;
        }
      } else {
        const formatted = formatChatTextPayload(text);
        bodyHtml = formatted.html;
        links = formatted.links;
      }
      parts.push(`<div class="log-text-body">${bodyHtml}</div>`);
      if (links.length > 0) {
        const cards = links
          .map((lnk) => {
            const watch = parseWatchMediaUrl(lnk.href);
            if (watch) {
              const activeWatch = this.mediaSync.states.get("watch");
              const isNowPlaying = Boolean(
                activeWatch &&
                  activeWatch.active &&
                  (activeWatch.url === watch.url ||
                    (activeWatch.playlistId && watch.playlistId === activeWatch.playlistId) ||
                    (!activeWatch.playlistId &&
                      !watch.playlistId &&
                      activeWatch.mediaId &&
                      watch.mediaId === activeWatch.mediaId))
              );
              return `
                <div
                  class="chat-media-link-card provider-${escapeHtml(watch.provider)}${isNowPlaying ? " is-now-playing" : ""}"
                  data-watch-provider="${escapeHtml(watch.provider)}"
                  data-watch-url="${escapeHtml(watch.url)}"
                  data-watch-media-id="${escapeHtml(watch.mediaId || "")}"
                  data-watch-playlist-id="${escapeHtml(watch.playlistId || "")}"
                >
                  <div class="chat-media-link-info">
                    <div class="chat-media-link-top">
                      <span class="chat-media-provider-tag">${escapeHtml(watch.providerLabel)}</span>
                      <span class="chat-media-link-sub">${escapeHtml(watch.subtitle)}</span>
                      <span class="chat-media-live-pill${isNowPlaying ? "" : " hidden"}">● Playing</span>
                    </div>
                    <span class="chat-media-link-title" title="${escapeHtml(watch.url)}">${escapeHtml(watch.title)}</span>
                  </div>
                  <div class="chat-media-link-actions">
                    <button
                      type="button"
                      class="chat-watch-cta"
                      data-watch-play="${escapeHtml(watch.url)}"
                      title="Watch Together — synced for everyone in the room"
                    >▶ ${escapeHtml(watch.ctaLabel)}</button>
                    <button type="button" class="media-ctrl-btn" data-watch-queue="${escapeHtml(watch.url)}" title="Add to Watch Together queue">+ Queue</button>
                    <a class="chat-media-link-ext" href="${escapeHtml(watch.url)}" target="_blank" rel="noopener noreferrer" title="Open link in new tab">↗</a>
                  </div>
                </div>
              `;
            }
            return `
              <a class="chat-link-card" href="${escapeHtml(lnk.href)}" target="_blank" rel="noopener noreferrer">
                ${LINK_ARROW_SVG}
                <span class="chat-link-host">${escapeHtml(lnk.host)}</span>
                <span class="chat-link-path">${escapeHtml(lnk.path)}</span>
              </a>
            `;
          })
          .join("");
        parts.push(`<div class="chat-link-cards">${cards}</div>`);
      }
    }

    const mediaCards = [];

    if (Array.isArray(payload.images) && payload.images.length > 0) {
      const validImages = payload.images.filter(
        (img) => img && typeof img.dataUrl === "string" && isSafeImageDataUrl(img.dataUrl)
      );
      for (const img of validImages) {
        const alt = escapeHtml(img.name || "Shared image");
        const isAnimated = Boolean(img.animated || img.dataUrl.startsWith("data:image/gif;"));
        if (isAnimated) {
          const idx = gifBindings.length;
          const asyncDecode = img.dataUrl.length > 65536;
          const blob = asyncDecode ? null : dataUrlToBlob(img.dataUrl);
          const srcUrl = asyncDecode ? "" : blob ? URL.createObjectURL(blob) : img.dataUrl;
          if (blob && msgId) {
            this._registerMessageMediaUrl(msgId, srcUrl);
          }
          const dims = img.width && img.height ? `${img.width}×${img.height}` : "";
          const approxBytes = img.bytes || Math.round((img.dataUrl.length * 3) / 4);
          const metaParts = [dims, approxBytes ? formatByteSize(approxBytes) : ""].filter(Boolean);
          const metaLabel = metaParts.join(" · ");
          gifBindings.push({
            idx,
            blob,
            asyncDecode,
            dataUrl: img.dataUrl,
            currentUrl: srcUrl,
            alt: img.name || "Animated GIF",
            metaLabel,
          });
          const srcAttr = srcUrl ? ` src="${srcUrl}"` : "";
          mediaCards.push(`
            <div class="chat-media-card is-gif" data-gif-card="${idx}">
              <div class="chat-media-stage">
                <span class="chat-media-badge">GIF</span>
                <button type="button" class="chat-image-btn" data-gif-expand="${idx}" aria-label="View full size GIF">
                  <img class="chat-image-thumb" data-gif-img="${idx}"${srcAttr} alt="${alt}" loading="lazy" />
                </button>
                <canvas class="gif-sync-canvas hidden" data-gif-sync-canvas="${idx}" aria-hidden="true"></canvas>
                <canvas class="gif-freeze-canvas hidden" data-gif-canvas="${idx}" aria-hidden="true"></canvas>
              </div>
              <div class="chat-media-bar">
                <button type="button" class="media-ctrl-btn" data-gif-replay="${idx}" title="Replay GIF from frame 1 (synced)">↺ Replay</button>
                <button type="button" class="media-ctrl-btn" data-gif-pause="${idx}" title="Pause or resume GIF (synced)">Pause</button>
                <button type="button" class="media-ctrl-btn" data-gif-expand="${idx}" title="Open full size">⤢</button>
                <span class="chat-media-sync-pill" data-gif-sync-pill="${idx}" title="Frame-synchronized across all peers">Synced</span>
                <span class="chat-media-meta">${escapeHtml(metaLabel)}</span>
              </div>
            </div>
          `);
        } else {
          mediaCards.push(`
            <button type="button" class="chat-image-btn" data-lightbox-src="${img.dataUrl}" data-lightbox-alt="${alt}">
              <img class="chat-image-thumb" src="${img.dataUrl}" alt="${alt}" loading="lazy" />
            </button>
          `);
        }
      }
    }

    if (Array.isArray(payload.videos) && payload.videos.length > 0) {
      const validVideos = payload.videos.filter(
        (vid) => vid && typeof vid.dataUrl === "string" && isSafeVideoDataUrl(vid.dataUrl)
      );
      for (const vid of validVideos) {
        const idx = videoBindings.length;
        const asyncDecode = vid.dataUrl.length > 65536;
        const blob = asyncDecode ? null : dataUrlToBlob(vid.dataUrl);
        const srcUrl = asyncDecode ? "" : blob ? URL.createObjectURL(blob) : vid.dataUrl;
        if (blob && msgId) {
          this._registerMessageMediaUrl(msgId, srcUrl);
        }
        const durStr =
          typeof vid.duration === "number" && Number.isFinite(vid.duration) && vid.duration > 0
            ? formatMediaDuration(vid.duration)
            : "";
        const dims = vid.width && vid.height ? `${vid.width}×${vid.height}` : "";
        const approxBytes = vid.bytes || Math.round((vid.dataUrl.length * 3) / 4);
        const metaParts = [durStr, dims, approxBytes ? formatByteSize(approxBytes) : ""].filter(Boolean);
        const metaLabel = metaParts.join(" · ");
        videoBindings.push({
          idx,
          blob,
          asyncDecode,
          dataUrl: vid.dataUrl,
          srcUrl,
          alt: vid.name || "Shared video",
          metaLabel,
        });
        const vidSrcAttr = srcUrl ? ` src="${srcUrl}"` : "";
        mediaCards.push(`
          <div class="chat-media-card is-video" data-video-card="${idx}">
            <div class="chat-media-stage">
              <span class="chat-media-badge">VIDEO</span>
              <video
                class="chat-video-player"
                data-video-el="${idx}"${vidSrcAttr}
                controls
                playsinline
                preload="metadata"
              ></video>
              <button type="button" class="video-unmute-overlay hidden" data-video-unmute="${idx}">Muted by browser · Tap to unmute (local only)</button>
              <div class="video-ended-overlay hidden" data-video-ended="${idx}">
                <button type="button" class="video-replay-overlay-btn" data-video-replay="${idx}">↺ Replay Video</button>
              </div>
            </div>
            <div class="chat-media-bar">
              <button type="button" class="media-ctrl-btn" data-video-replay="${idx}" title="Replay video from 0:00 (synced)">↺ Replay</button>
              <button type="button" class="media-ctrl-btn" data-video-loop="${idx}" title="Toggle loop playback (synced)">Loop: Off</button>
              <button type="button" class="media-ctrl-btn" data-video-expand="${idx}" title="Open full size">⤢</button>
              <span class="chat-media-sync-pill" data-video-sync-pill="${idx}" title="Playback synced across peers (volume stays local)">Synced</span>
              <span class="chat-media-meta">${escapeHtml(metaLabel)}</span>
            </div>
          </div>
        `);
      }
    }

    if (mediaCards.length > 0) {
      parts.push(`<div class="chat-image-grid">${mediaCards.join("")}</div>`);
    }

    return {
      html: parts.join(""),
      gifBindings,
      videoBindings,
    };
  }

  normalizeBotButtonRows(rawButtons) {
    if (!Array.isArray(rawButtons) || rawButtons.length === 0) return [];
    const allowedKinds = new Set(["tabs", "grid", "footer"]);
    const isRowLike = (item) =>
      Array.isArray(item) || (item && typeof item === "object" && Array.isArray(item.buttons));
    const rows = isRowLike(rawButtons[0]) ? rawButtons : [rawButtons];
    const cleanRows = [];
    for (const row of rows) {
      const explicitKind =
        !Array.isArray(row) && row && allowedKinds.has(row.kind) ? row.kind : "auto";
      const list = Array.isArray(row) ? row : Array.isArray(row?.buttons) ? row.buttons : null;
      if (!list) continue;
      const cleanBtns = list.filter((b) => b && typeof b === "object" && (b.label || b.id));
      if (cleanBtns.length > 0) {
        cleanRows.push({ kind: explicitKind, buttons: cleanBtns });
      }
    }
    return cleanRows;
  }

  _classifyBotButtonRow(rowEntry, rowIdx, totalRows) {
    if (rowEntry.kind && rowEntry.kind !== "auto") return rowEntry.kind;
    const btns = rowEntry.buttons;
    const isLast = rowIdx === totalRows - 1;
    const hasDismiss = btns.some(
      (b) => b.style === "danger" || /:dismiss$/i.test(String(b.id || b.actionId || ""))
    );
    // Dedicated utility/footer row (e.g. Reset / Refresh / Open / Hide)
    if (isLast && hasDismiss && btns.length <= 5) {
      return "footer";
    }
    // Segmented tab / mode / city / filter bar
    if (btns.length >= 2 && btns.length <= 6) {
      const allSwitchers = btns.every((b) =>
        /:(tab|mode|city|fissures|bracket|metric):/i.test(String(b.id || b.actionId || ""))
      );
      if (allSwitchers) return "tabs";
    }
    return "grid";
  }

  _renderBotButtonRowsHtml(buttonRows, flatButtons) {
    if (!Array.isArray(buttonRows) || buttonRows.length === 0) return "";
    const allowedStyles = new Set(["primary", "success", "warning", "danger", "secondary"]);
    const totalRows = buttonRows.length;
    const rowsHtml = buttonRows
      .map((rowEntry, rowIdx) => {
        const btns = Array.isArray(rowEntry) ? rowEntry : rowEntry.buttons;
        const kind = this._classifyBotButtonRow(
          Array.isArray(rowEntry) ? { kind: "auto", buttons: rowEntry } : rowEntry,
          rowIdx,
          totalRows
        );
        const maxLabelLen = btns.reduce((m, b) => {
          const r = resolveIconAndText(b.label || b.id || "", b.icon);
          return Math.max(m, r.text.length);
        }, 0);
        const density = maxLabelLen <= 6 ? "compact" : "normal";
        const cols = Math.min(Math.max(1, btns.length), 6);

        const btnsHtml = btns
          .map((btn) => {
            const idx = flatButtons.length;
            flatButtons.push(btn);
            const style = allowedStyles.has(btn.style) ? btn.style : "secondary";
            const resolved = resolveIconAndText(btn.label || btn.id || "Action", btn.icon);
            const label = escapeHtml(resolved.text || btn.id || "Action");
            const sublabel =
              typeof btn.sublabel === "string" && stripBotEmojis(btn.sublabel)
                ? `<span class="bot-btn-sub">${escapeHtml(stripBotEmojis(btn.sublabel))}</span>`
                : "";
            const imgSrc =
              typeof btn.image === "string"
                ? btn.image
                : btn.image && typeof btn.image === "object"
                  ? btn.image.url || btn.image.dataUrl || ""
                  : "";
            const hasImg = isSafeImageSrc(imgSrc);
            const imgHtml = hasImg
              ? `<img class="bot-btn-img" src="${escapeHtml(imgSrc)}" alt="" loading="lazy" />`
              : resolved.icon
                ? renderIconSvg(resolved.icon, { size: kind === "footer" ? 12 : 13, className: "bot-btn-svg" })
                : "";
            const isLink = typeof btn.url === "string" && SAFE_HTTP_URL_RE.test(btn.url.trim());
            const suffix = isLink ? ` ${LINK_ARROW_SVG}` : "";
            const disabledAttr = btn.disabled ? " disabled" : "";
            const activeCls = btn.active ? " is-active" : "";
            const imgCls = hasImg ? " has-img" : "";
            const copyHtml = sublabel
              ? `<span class="bot-btn-copy"><span class="bot-btn-label">${label}${suffix}</span>${sublabel}</span>`
              : `<span class="bot-btn-label">${label}${suffix}</span>`;
            return `<button type="button" class="bot-btn bot-btn-${style}${activeCls}${imgCls}" data-bot-btn-idx="${idx}" data-bot-action-id="${escapeHtml(btn.id || btn.actionId || "")}"${disabledAttr}>${imgHtml}${copyHtml}</button>`;
          })
          .join("");

        const styleAttr =
          kind === "grid" || kind === "tabs" ? ` style="--btn-cols:${cols}"` : "";
        return `<div class="bot-btn-row is-${kind} cols-${cols}" data-btn-density="${density}"${styleAttr}>${btnsHtml}</div>`;
      })
      .join("");
    return `<div class="bot-card-actions">${rowsHtml}</div>`;
  }

  _renderBotBlocksHtml(blocks, flatButtons, inputBindings, selectBindings) {
    if (!Array.isArray(blocks) || blocks.length === 0) return "";
    const allowedColors = new Set(["cobalt", "mint", "ochre", "coral", "cyan", "ink"]);
    const allowedTones = new Set(["info", "success", "warning", "danger"]);
    const out = [];

    for (const blk of blocks.slice(0, 24)) {
      if (!blk || typeof blk !== "object") continue;
      const type = String(blk.type || "").toLowerCase();

      if (type === "heading") {
        const tag = blk.level === 2 ? "h3" : "h4";
        const resolved = resolveIconAndText(blk.text || "", blk.icon);
        const iconSvg = resolved.icon ? renderIconSvg(resolved.icon, { size: 14, className: "bot-blk-icon" }) : "";
        const badge = blk.badge
          ? `<span class="bot-blk-badge">${escapeHtml(stripBotEmojis(blk.badge))}</span>`
          : "";
        out.push(
          `<div class="bot-blk-heading"><${tag} class="bot-card-title-row">${iconSvg}<span>${escapeHtml(resolved.text)}</span></${tag}>${badge}</div>`
        );
      } else if (type === "text" && typeof blk.text === "string" && blk.text.trim()) {
        out.push(`<div class="bot-blk-text">${formatBotRichText(blk.text)}</div>`);
      } else if (type === "divider") {
        out.push(`<hr class="bot-blk-divider" />`);
      } else if (type === "progress") {
        const max = Math.max(1, Number(blk.max) || 100);
        const val = Math.max(0, Math.min(max, Number(blk.value) || 0));
        const pct = Math.round((val / max) * 100);
        const barColor = allowedColors.has(blk.color) ? blk.color : "cobalt";
        const disp = stripBotEmojis(blk.display !== undefined ? String(blk.display) : `${pct}%`);
        const resolved = resolveIconAndText(blk.label || "", blk.icon);
        const iconSvg = resolved.icon ? renderIconSvg(resolved.icon, { size: 13, className: "bot-blk-icon" }) : "";
        const actId = blk.actionId || blk.id || "";
        const isClickable = Boolean(
          actId || blk.editPatch || blk.editPayload || (typeof blk.url === "string" && blk.url.trim())
        );
        if (isClickable) {
          const idx = flatButtons.length;
          flatButtons.push({
            id: actId || `progress_${idx}`,
            label: resolved.text || actId || "Select",
            value: blk.value !== undefined ? blk.value : null,
            url: blk.url || null,
            editPatch: blk.editPatch || null,
            editPayload: blk.editPayload || null,
            disabled: Boolean(blk.disabled),
          });
          const actCls = blk.active ? " is-active" : "";
          const disabledAttr = blk.disabled ? " disabled" : "";
          out.push(`
            <button type="button" class="bot-blk-progress is-clickable is-${barColor}${actCls}" data-bot-btn-idx="${idx}" data-bot-action-id="${escapeHtml(actId)}"${disabledAttr}>
              <span class="bot-blk-progress-head">
                <span class="bot-blk-progress-label">${iconSvg}<span>${escapeHtml(resolved.text)}</span></span>
                <span class="bot-blk-progress-val">${escapeHtml(disp)}</span>
              </span>
              <span class="bot-blk-progress-track">
                <span class="bot-blk-progress-fill is-${barColor}" style="width:${pct}%"></span>
              </span>
            </button>
          `);
        } else {
          out.push(`
            <div class="bot-blk-progress">
              <div class="bot-blk-progress-head">
                <span class="bot-blk-progress-label">${iconSvg}<span>${formatBotRichText(resolved.text)}</span></span>
                <span class="bot-blk-progress-val">${escapeHtml(disp)}</span>
              </div>
              <div class="bot-blk-progress-track">
                <div class="bot-blk-progress-fill is-${barColor}" style="width:${pct}%"></div>
              </div>
            </div>
          `);
        }
      } else if (type === "timer") {
        const totalSec = Math.max(1, Number(blk.totalSec ?? blk.durationSec) || 60);
        const paused = Boolean(blk.paused);
        const nowMs = Date.now();
        const endsAtMs = Number(blk.endsAtMs) || (paused ? 0 : nowMs + (Number(blk.remainingSec ?? totalSec) || 0) * 1000);
        const remSec = paused
          ? Math.max(0, Number(blk.remainingSec ?? totalSec) || 0)
          : Math.max(0, (endsAtMs - nowMs) / 1000);
        const elapsed = Math.max(0, totalSec - remSec);
        const pct = Math.max(0, Math.min(100, Math.round((elapsed / totalSec) * 100)));
        const barColor = allowedColors.has(blk.color) ? blk.color : "cobalt";
        const doneLabel = stripBotEmojis(blk.doneLabel || "DONE") || "DONE";
        const pausedLabel = stripBotEmojis(blk.pausedLabel || "PAUSED") || "PAUSED";
        const running = !paused && remSec > 0;
        const disp = paused
          ? `${formatBotTimerClock(remSec)} · ${pausedLabel}`
          : remSec <= 0
            ? doneLabel
            : `${formatBotTimerClock(remSec)} · ${pct}%`;
        const resolved = resolveIconAndText(blk.label || "Timer", blk.icon || "timer");
        const iconSvg = resolved.icon ? renderIconSvg(resolved.icon, { size: 13, className: "bot-blk-icon" }) : "";
        const dataAttrs =
          `data-bot-timer-running="${running ? "1" : "0"}" ` +
          `data-bot-timer-ends-at="${Math.round(endsAtMs)}" ` +
          `data-bot-timer-total-sec="${Math.round(totalSec)}" ` +
          `data-bot-timer-done-label="${escapeHtml(doneLabel)}"`;
        const actId = blk.actionId || blk.id || "";
        const isClickable = Boolean(
          actId || blk.editPatch || blk.editPayload || (typeof blk.url === "string" && blk.url.trim())
        );
        const doneCls = remSec <= 0 ? " is-done" : "";
        if (isClickable) {
          const idx = flatButtons.length;
          flatButtons.push({
            id: actId || `timer_${idx}`,
            label: resolved.text || "Timer",
            value: blk.value !== undefined ? blk.value : null,
            url: blk.url || null,
            editPatch: blk.editPatch || null,
            editPayload: blk.editPayload || null,
            disabled: Boolean(blk.disabled),
          });
          const disabledAttr = blk.disabled ? " disabled" : "";
          out.push(`
            <button type="button" class="bot-blk-progress bot-blk-timer is-clickable is-${barColor}${doneCls}" ${dataAttrs} data-bot-btn-idx="${idx}" data-bot-action-id="${escapeHtml(actId)}"${disabledAttr}>
              <span class="bot-blk-progress-head">
                <span class="bot-blk-progress-label">${iconSvg}<span>${escapeHtml(resolved.text)}</span></span>
                <span class="bot-blk-progress-val">${escapeHtml(disp)}</span>
              </span>
              <span class="bot-blk-progress-track">
                <span class="bot-blk-progress-fill is-${barColor}" style="width:${pct}%"></span>
              </span>
            </button>
          `);
        } else {
          out.push(`
            <div class="bot-blk-progress bot-blk-timer${doneCls}" ${dataAttrs}>
              <div class="bot-blk-progress-head">
                <span class="bot-blk-progress-label">${iconSvg}<span>${formatBotRichText(resolved.text)}</span></span>
                <span class="bot-blk-progress-val">${escapeHtml(disp)}</span>
              </div>
              <div class="bot-blk-progress-track">
                <div class="bot-blk-progress-fill is-${barColor}" style="width:${pct}%"></div>
              </div>
            </div>
          `);
        }
      } else if (type === "stats" && Array.isArray(blk.items) && blk.items.length > 0) {
        const tiles = blk.items
          .slice(0, 8)
          .filter((it) => it && typeof it === "object")
          .map((it) => {
            const acc = allowedColors.has(it.accent) ? ` is-${it.accent}` : "";
            return `
              <div class="bot-blk-stat${acc}">
                <span class="bot-blk-stat-label">${escapeHtml(stripBotEmojis(it.label || ""))}</span>
                <span class="bot-blk-stat-val">${formatBotRichText(it.value ?? "")}</span>
              </div>
            `;
          })
          .join("");
        if (tiles) out.push(`<div class="bot-blk-stats">${tiles}</div>`);
      } else if (type === "callout") {
        const tone = allowedTones.has(blk.tone) ? blk.tone : "info";
        const exchange = parseLastExchangeBlock(blk);
        const resolved = resolveIconAndText(blk.title || "", exchange ? blk.icon || "ai" : blk.icon);
        const iconSvg = resolved.icon ? renderIconSvg(resolved.icon, { size: 13, className: "bot-blk-icon" }) : "";
        const titleHtml = resolved.text
          ? `<strong class="bot-blk-callout-title bot-card-title-row">${iconSvg}<span>${escapeHtml(resolved.text)}</span></strong>`
          : "";
        if (exchange) {
          const exRows = [];
          if (exchange.prompt) {
            exRows.push(
              `<div class="bot-exchange-row is-request">` +
                `<div class="bot-exchange-head"><span class="bot-exchange-badge is-request">REQUEST</span><span class="bot-exchange-speaker">${escapeHtml(exchange.speaker)}</span></div>` +
                `<div class="bot-exchange-text">${formatBotRichText(exchange.prompt)}</div>` +
              `</div>`
            );
          }
          if (exchange.response) {
            exRows.push(
              `<div class="bot-exchange-row is-response">` +
                `<div class="bot-exchange-head"><span class="bot-exchange-badge is-response">${escapeHtml(exchange.responder)}</span></div>` +
                `<div class="bot-exchange-text">${formatBotRichText(exchange.response)}</div>` +
              `</div>`
            );
          }
          out.push(
            `<div class="bot-blk-callout bot-blk-exchange is-${tone}">${titleHtml}<div class="bot-exchange">${exRows.join("")}</div></div>`
          );
        } else {
          const textHtml = blk.text
            ? `<div class="bot-blk-callout-body">${formatBotRichText(blk.text)}</div>`
            : "";
          out.push(`<div class="bot-blk-callout is-${tone}">${titleHtml}${textHtml}</div>`);
        }
      } else if (type === "table" && Array.isArray(blk.rows)) {
        const cols = Array.isArray(blk.columns) ? blk.columns.slice(0, 6) : [];
        const thead =
          cols.length > 0
            ? `<thead><tr>${cols.map((c) => `<th>${escapeHtml(stripBotEmojis(c))}</th>`).join("")}</tr></thead>`
            : "";
        const tbody = blk.rows
          .slice(0, 12)
          .filter((r) => Array.isArray(r))
          .map(
            (row) =>
              `<tr>${row
                .slice(0, 6)
                .map((cell) => `<td>${formatBotRichText(cell ?? "")}</td>`)
                .join("")}</tr>`
          )
          .join("");
        out.push(`<div class="bot-blk-table-wrap"><table class="bot-blk-table">${thead}<tbody>${tbody}</tbody></table></div>`);
      } else if (type === "gallery" && Array.isArray(blk.items) && blk.items.length > 0) {
        const cols = Math.max(2, Math.min(4, Number(blk.columns) || 3));
        const cards = blk.items
          .slice(0, 12)
          .filter((it) => it && typeof it === "object")
          .map((it) => {
            const idx = flatButtons.length;
            const cleanTitle = stripBotEmojis(it.title || it.label || "");
            const cleanSub = stripBotEmojis(it.subtitle || "");
            flatButtons.push({
              id: it.actionId || it.id || `gallery_${idx}`,
              label: cleanTitle || "Select",
              value: it.value !== undefined ? it.value : null,
              url: it.url || null,
              editPatch: it.editPatch || null,
              editPayload: it.editPayload || null,
              disabled: Boolean(it.disabled),
            });
            const imgSrc =
              typeof it.image === "string"
                ? it.image
                : it.image && typeof it.image === "object"
                  ? it.image.url || it.image.dataUrl || ""
                  : "";
            const imgHtml = isSafeImageSrc(imgSrc)
              ? `<img class="bot-gallery-img" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(cleanTitle)}" loading="lazy" />`
              : "";
            const subHtml = cleanSub
              ? `<span class="bot-gallery-sub">${escapeHtml(cleanSub)}</span>`
              : "";
            const actCls = it.active ? " is-active" : "";
            return `
              <button type="button" class="bot-gallery-tile${actCls}" data-bot-btn-idx="${idx}" data-bot-action-id="${escapeHtml(it.actionId || it.id || "")}">
                ${imgHtml}
                <span class="bot-gallery-copy">
                  <span class="bot-gallery-title">${escapeHtml(cleanTitle)}</span>
                  ${subHtml}
                </span>
              </button>
            `;
          })
          .join("");
        if (cards) {
          out.push(`<div class="bot-blk-gallery cols-${cols}">${cards}</div>`);
        }
      } else if (type === "input") {
        const idx = inputBindings.length;
        inputBindings.push(blk);
        const cleanLabel = stripBotEmojis(blk.label || "");
        const labelHtml = cleanLabel
          ? `<label class="bot-blk-input-label">${escapeHtml(cleanLabel)}</label>`
          : "";
        const submitLbl = escapeHtml(stripBotEmojis(blk.submitLabel || "Go") || "Go");
        out.push(`
          <div class="bot-blk-input-wrap" data-bot-input-idx="${idx}">
            ${labelHtml}
            <div class="bot-blk-input-row">
              <input
                type="text"
                class="bot-blk-input"
                data-bot-input-field="${idx}"
                placeholder="${escapeHtml(stripBotEmojis(blk.placeholder || "Type here…"))}"
                value="${escapeHtml(blk.value || "")}"
                autocomplete="off"
                aria-label="${escapeHtml(cleanLabel || stripBotEmojis(blk.placeholder || "Bot input"))}"
              />
              <button type="button" class="btn btn-sm btn-primary bot-blk-input-submit" data-bot-input-submit="${idx}">${submitLbl}</button>
            </div>
            <div class="bot-autocomplete-list hidden" data-bot-ac-list="${idx}" role="listbox"></div>
          </div>
        `);
      } else if (type === "select" && Array.isArray(blk.options) && blk.options.length > 0) {
        const idx = selectBindings.length;
        selectBindings.push(blk);
        const cleanLabel = stripBotEmojis(blk.label || "");
        const labelHtml = cleanLabel
          ? `<label class="bot-blk-input-label">${escapeHtml(cleanLabel)}</label>`
          : "";
        const optsHtml = blk.options
          .slice(0, 30)
          .map((opt) => {
            const val = typeof opt === "object" ? String(opt.value ?? opt.label ?? "") : String(opt);
            const lbl = stripBotEmojis(typeof opt === "object" ? String(opt.label ?? opt.value ?? "") : String(opt));
            const sel = val === String(blk.value ?? "") ? " selected" : "";
            return `<option value="${escapeHtml(val)}"${sel}>${escapeHtml(lbl)}</option>`;
          })
          .join("");
        out.push(`
          <div class="bot-blk-select-wrap">
            ${labelHtml}
            <select class="select-input bot-blk-select" data-bot-select-idx="${idx}">${optsHtml}</select>
          </div>
        `);
      } else if (type === "buttons") {
        const bRows = this.normalizeBotButtonRows(blk.rows || blk.buttons);
        if (bRows.length > 0) {
          out.push(this._renderBotButtonRowsHtml(bRows, flatButtons));
        }
      }
    }

    return out.length > 0 ? `<div class="bot-card-blocks">${out.join("")}</div>` : "";
  }

  renderBotCardPayload(payload) {
    const rawPayload = payload && typeof payload === "object" ? payload : {};
    const p = normalizeAssistantCardPayload(rawPayload);
    const allowedColors = new Set(["cobalt", "mint", "ochre", "coral", "cyan", "ink"]);
    const accent = allowedColors.has(p.color) ? p.color : "cobalt";
    const parts = [];
    const flatButtons = [];
    const inputBindings = [];
    const selectBindings = [];

    if (p.title || p.subtitle || p.badge) {
      const subClean = stripBotEmojis(p.subtitle || "");
      const subHtml = subClean
        ? `<span class="bot-card-subtitle">${escapeHtml(subClean)}</span>`
        : "";
      const titleResolved = resolveIconAndText(p.title || "", p.icon);
      const titleIcon = titleResolved.icon
        ? renderIconSvg(titleResolved.icon, { size: 15, className: "bot-blk-icon" })
        : "";
      const titleHtml = titleResolved.text
        ? `<h3 class="bot-card-title bot-card-title-row">${titleIcon}<span>${escapeHtml(titleResolved.text)}</span></h3>`
        : "";
      const badgeClean = stripBotEmojis(p.badge || "");
      const badgeHtml = badgeClean
        ? `<span class="bot-card-badge">${escapeHtml(badgeClean)}</span>`
        : "";
      parts.push(`
        <div class="bot-card-head">
          <div class="bot-card-titles">${subHtml}${titleHtml}</div>
          ${badgeHtml}
        </div>
      `);
    }

    if (typeof p.text === "string" && p.text.trim()) {
      parts.push(`<div class="bot-card-text">${formatBotRichText(p.text)}</div>`);
    }

    if (Array.isArray(p.blocks) && p.blocks.length > 0) {
      const blocksHtml = this._renderBotBlocksHtml(
        p.blocks,
        flatButtons,
        inputBindings,
        selectBindings
      );
      if (blocksHtml) parts.push(blocksHtml);
    }

    if (Array.isArray(p.fields) && p.fields.length > 0) {
      const fieldHtml = p.fields
        .filter((f) => f && typeof f === "object" && (f.label || f.value !== undefined))
        .map((f) => {
          const fullCls = f.inline === false ? " is-full" : "";
          return `
            <div class="bot-field${fullCls}">
              <span class="bot-field-label">${escapeHtml(stripBotEmojis(f.label || ""))}</span>
              <span class="bot-field-value">${formatBotRichText(f.value ?? "")}</span>
            </div>
          `;
        })
        .join("");
      if (fieldHtml) {
        parts.push(`<div class="bot-card-fields">${fieldHtml}</div>`);
      }
    }

    const imgSrc =
      typeof p.image === "string"
        ? p.image
        : p.image && typeof p.image === "object"
          ? p.image.dataUrl || p.image.url || ""
          : "";
    if (isSafeImageSrc(imgSrc)) {
      const alt = escapeHtml(stripBotEmojis((p.image && p.image.alt) || p.title || "Bot attachment"));
      parts.push(`
        <button type="button" class="bot-card-image-btn" data-lightbox-src="${escapeHtml(imgSrc)}" data-lightbox-alt="${alt}">
          <img src="${escapeHtml(imgSrc)}" alt="${alt}" loading="lazy" />
        </button>
      `);
    }

    const buttonRows = this.normalizeBotButtonRows(p.buttons);
    if (buttonRows.length > 0) {
      parts.push(this._renderBotButtonRowsHtml(buttonRows, flatButtons));
    }

    if (typeof p.footer === "string" && p.footer.trim()) {
      parts.push(`<div class="bot-card-footer">${escapeHtml(stripBotEmojis(p.footer))}</div>`);
    }

    return {
      html: `<div class="bot-card bot-accent-${accent}">${parts.join("")}</div>`,
      buttons: flatButtons,
      inputs: inputBindings,
      selects: selectBindings,
    };
  }

  async _fetchCardAutocompleteSuggestions(provider, query, staticSuggestions = null) {
    const q = String(query || "").trim();
    if (Array.isArray(staticSuggestions) && staticSuggestions.length > 0) {
      const low = q.toLowerCase();
      return staticSuggestions
        .filter((s) => {
          if (!s) return false;
          const lbl = typeof s === "object" ? String(s.label || s.value || "") : String(s);
          const sub = typeof s === "object" ? String(s.sublabel || "") : "";
          return !low || lbl.toLowerCase().includes(low) || sub.toLowerCase().includes(low);
        })
        .slice(0, 8)
        .map((s) =>
          typeof s === "object"
            ? {
                label: String(s.label || s.value || ""),
                sublabel: String(s.sublabel || ""),
                value: s.value !== undefined ? String(s.value) : String(s.label || ""),
                image: s.image || "",
                actionId: s.actionId || null,
              }
            : { label: String(s), sublabel: "", value: String(s), image: "", actionId: null }
        );
    }
    if (q.length < 2) return [];
    if (provider === "sts2") {
      try {
        return await searchSts2Suggestions(q);
      } catch {
        return [];
      }
    }
    if (provider === "wiki") {
      try {
        return await searchWikiSuggestions(q);
      } catch {
        return [];
      }
    }
    return [];
  }

  _bindBotCardInteractiveElements(article, msg, botButtons, botInputs, botSelects) {
    // 1. Standard / image / gallery buttons
    for (const btnEl of article.querySelectorAll("[data-bot-btn-idx]")) {
      const idx = Number(btnEl.dataset.botBtnIdx);
      const btnObj = botButtons[idx];
      if (btnObj) {
        btnEl.addEventListener("click", () => this.handleBotButtonClick(msg, btnObj, btnEl));
      }
    }

    // 2. Inline `[Label](action:actionId)` clickable links inside text, fields, tables, callouts
    for (const linkBtn of article.querySelectorAll("[data-bot-inline-action]")) {
      const actId = linkBtn.dataset.botInlineAction;
      if (actId) {
        linkBtn.addEventListener("click", () => {
          this.handleBotButtonClick(
            msg,
            { id: actId, label: linkBtn.textContent || actId },
            linkBtn
          );
        });
      }
    }

    // 3. Inline `[Label](edit:key=val)` clickable links that edit the message directly in place
    for (const editBtn of article.querySelectorAll("[data-bot-inline-edit]")) {
      const editSpec = editBtn.dataset.botInlineEdit;
      if (editSpec) {
        editBtn.addEventListener("click", () => this.applyInlineEditSpec(msg, editSpec));
      }
    }

    // 4. In-card select dropdowns
    for (const selEl of article.querySelectorAll("[data-bot-select-idx]")) {
      const idx = Number(selEl.dataset.botSelectIdx);
      const spec = botSelects[idx];
      if (!spec) continue;
      selEl.addEventListener("change", () => {
        this.handleBotButtonClick(
          msg,
          {
            id: spec.id || spec.actionId || `select_${idx}`,
            label: spec.label || selEl.value,
            value: selEl.value,
          },
          selEl
        );
      });
    }

    // 5. In-card text inputs with optional live or static autocomplete dropdown!
    for (const wrap of article.querySelectorAll("[data-bot-input-idx]")) {
      const idx = Number(wrap.dataset.botInputIdx);
      const spec = botInputs[idx];
      if (!spec) continue;
      const inputEl = wrap.querySelector(`[data-bot-input-field="${idx}"]`);
      const submitBtn = wrap.querySelector(`[data-bot-input-submit="${idx}"]`);
      const listEl = wrap.querySelector(`[data-bot-ac-list="${idx}"]`);
      if (!inputEl) continue;

      let acItems = [];
      let acActiveIdx = -1;
      let acTimer = null;
      let acReqGen = 0;

      const closeAc = () => {
        acItems = [];
        acActiveIdx = -1;
        if (listEl) {
          listEl.classList.add("hidden");
          listEl.innerHTML = "";
        }
      };

      const fireInputValue = (val, overrideActionId = null, label = null) => {
        const cleanVal = String(val ?? "").trim();
        if (!cleanVal) return;
        closeAc();
        inputEl.value = "";
        this.handleBotButtonClick(
          msg,
          {
            id: overrideActionId || spec.id || spec.actionId || `input_${idx}`,
            label: label || spec.submitLabel || cleanVal,
            value: cleanVal,
          },
          submitBtn
        );
      };

      const renderAc = () => {
        if (!listEl) return;
        if (acItems.length === 0) {
          listEl.classList.add("hidden");
          listEl.innerHTML = "";
          return;
        }
        listEl.innerHTML = "";
        acItems.forEach((item, i) => {
          const optBtn = document.createElement("button");
          optBtn.type = "button";
          optBtn.className = `bot-ac-item${i === acActiveIdx ? " is-active" : ""}`;
          optBtn.setAttribute("role", "option");
          optBtn.setAttribute("aria-selected", i === acActiveIdx ? "true" : "false");
          if (item.image && isSafeImageSrc(item.image)) {
            const img = document.createElement("img");
            img.className = "bot-ac-img";
            img.src = item.image;
            img.alt = "";
            optBtn.appendChild(img);
          }
          const copy = document.createElement("span");
          copy.className = "bot-ac-copy";
          const main = document.createElement("span");
          main.className = "bot-ac-label";
          main.textContent = item.label;
          copy.appendChild(main);
          if (item.sublabel) {
            const sub = document.createElement("span");
            sub.className = "bot-ac-sub";
            sub.textContent = item.sublabel;
            copy.appendChild(sub);
          }
          optBtn.appendChild(copy);
          // mousedown fires before input blur so selection never gets lost
          optBtn.addEventListener("mousedown", (ev) => {
            ev.preventDefault();
            fireInputValue(item.value, item.actionId || null, item.label);
          });
          listEl.appendChild(optBtn);
        });
        listEl.classList.remove("hidden");
      };

      const hasAc = Boolean(spec.autocomplete || (Array.isArray(spec.suggestions) && spec.suggestions.length > 0));
      if (hasAc) {
        const triggerAc = () => {
          const q = inputEl.value.trim();
          if (acTimer) clearTimeout(acTimer);
          if (!q && !Array.isArray(spec.suggestions)) {
            closeAc();
            return;
          }
          const delay = Array.isArray(spec.suggestions) ? 0 : 150;
          const myGen = ++acReqGen;
          acTimer = setTimeout(async () => {
            const results = await this._fetchCardAutocompleteSuggestions(
              spec.autocomplete || null,
              q,
              spec.suggestions || null
            );
            if (myGen !== acReqGen || !inputEl.isConnected) return;
            acItems = results;
            acActiveIdx = results.length > 0 ? 0 : -1;
            renderAc();
          }, delay);
        };

        inputEl.addEventListener("input", triggerAc);
        if (Array.isArray(spec.suggestions) && spec.suggestions.length > 0) {
          inputEl.addEventListener("focus", triggerAc);
        }
        inputEl.addEventListener("blur", () => {
          setTimeout(() => closeAc(), 120);
        });
      }

      inputEl.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowDown" && acItems.length > 0) {
          ev.preventDefault();
          acActiveIdx = (acActiveIdx + 1) % acItems.length;
          renderAc();
        } else if (ev.key === "ArrowUp" && acItems.length > 0) {
          ev.preventDefault();
          acActiveIdx = (acActiveIdx - 1 + acItems.length) % acItems.length;
          renderAc();
        } else if (ev.key === "Escape") {
          if (acItems.length > 0) {
            ev.preventDefault();
            closeAc();
          }
        } else if (ev.key === "Enter") {
          ev.preventDefault();
          if (acItems.length > 0 && acActiveIdx >= 0 && acItems[acActiveIdx]) {
            const chosen = acItems[acActiveIdx];
            fireInputValue(chosen.value, chosen.actionId || null, chosen.label);
          } else {
            fireInputValue(inputEl.value);
          }
        }
      });

      if (submitBtn) {
        submitBtn.addEventListener("click", () => {
          fireInputValue(inputEl.value);
        });
      }
    }
  }

  /**
   * Attaches a reusable Flat Metro chip-list editor with live comma auto-splitting
   * inside an inline bot edit form.
   */
  _attachInlineListEditor(containerEl, initialItems, { min = 1, max = 12, maxLen = 48, itemWord = "items", placeholder = "Add item…" } = {}) {
    let items = Array.isArray(initialItems) ? [...initialItems] : [];
    const chipsEl = containerEl.querySelector("[data-inline-chips]");
    const countEl = containerEl.querySelector("[data-inline-count]");
    const inputEl = containerEl.querySelector("[data-inline-list-input]");
    const addBtn = containerEl.querySelector("[data-inline-list-add]");

    const render = () => {
      const atMax = items.length >= max;
      const atMin = items.length <= min;
      if (countEl) {
        countEl.textContent = `${items.length} / ${max}`;
        countEl.classList.toggle("is-full", atMax);
      }
      if (inputEl) {
        inputEl.disabled = atMax;
        inputEl.placeholder = atMax ? `Max ${max} ${itemWord} reached` : placeholder;
      }
      if (addBtn) addBtn.disabled = atMax;
      if (!chipsEl) return;
      chipsEl.innerHTML = "";
      items.forEach((item, idx) => {
        const chip = document.createElement("span");
        chip.className = "settings-list-chip";
        const txt = document.createElement("span");
        txt.className = "settings-list-chip-text";
        txt.textContent = item;
        chip.appendChild(txt);
        const del = document.createElement("button");
        del.type = "button";
        del.className = "settings-list-chip-del";
        del.textContent = "×";
        del.disabled = atMin;
        del.setAttribute("aria-label", `Remove ${item}`);
        del.addEventListener("click", () => {
          const res = removeListEditorItem(items, idx, { min });
          if (res.removed) {
            items = res.items;
            render();
          }
        });
        chip.appendChild(del);
        chipsEl.appendChild(chip);
      });
    };

    const commitTokens = (tokens) => {
      const res = mergeListEditorItems(items, tokens, { max, maxLen, dedupe: true });
      items = res.items;
      render();
    };

    if (inputEl) {
      inputEl.addEventListener("input", (ev) => {
        const val = inputEl.value;
        if (!val) return;
        if (!/\S/.test(val)) {
          inputEl.value = "";
          return;
        }
        if (!/[,;\n]/.test(val)) return;
        if (ev.inputType === "insertFromPaste") {
          commitTokens(splitAllListTokens(val));
          inputEl.value = "";
          return;
        }
        const { ready, remainder } = extractLiveSplitTokens(val);
        if (ready.length > 0) {
          commitTokens(ready);
          inputEl.value = remainder;
        }
      });
      inputEl.addEventListener("paste", (ev) => {
        const text = ev.clipboardData?.getData("text") || "";
        if (!/[,;\n]/.test(text)) return;
        ev.preventDefault();
        commitTokens(splitAllListTokens(`${inputEl.value}${text}`));
        inputEl.value = "";
      });
      inputEl.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter") {
          ev.preventDefault();
          if (inputEl.value.trim()) {
            commitTokens(splitAllListTokens(inputEl.value));
            inputEl.value = "";
          }
        } else if (ev.key === "Escape") {
          ev.preventDefault();
          this.cancelEditMessage();
        }
      });
    }
    if (addBtn && inputEl) {
      addBtn.addEventListener("click", () => {
        if (inputEl.value.trim()) {
          commitTokens(splitAllListTokens(inputEl.value));
          inputEl.value = "";
          inputEl.focus();
        }
      });
    }

    render();
    return {
      getItems: () => {
        if (inputEl && inputEl.value.trim()) {
          commitTokens(splitAllListTokens(inputEl.value));
          inputEl.value = "";
        }
        return [...items];
      },
    };
  }

  _inlineListEditorSlotHtml(name, label, placeholder) {
    return `
      <div class="settings-field settings-list-editor" data-inline-list="${escapeHtml(name)}">
        <div class="settings-list-head">
          <span class="settings-label">${escapeHtml(label)}</span>
          <span class="settings-list-count" data-inline-count></span>
        </div>
        <div class="settings-list-chips" data-inline-chips></div>
        <div class="settings-list-add-row">
          <input type="text" class="text-input settings-list-input" data-inline-list-input placeholder="${escapeHtml(placeholder)}" autocomplete="off" />
          <button type="button" class="btn btn-sm btn-primary settings-list-add-btn" data-inline-list-add>+ Add</button>
        </div>
      </div>
    `;
  }

  _buildBotInlineEditFormHtml(m) {
    const p = m.payload && typeof m.payload === "object" ? m.payload : {};
    const botId = p.builtinBot || "";
    const st = p.botState && typeof p.botState === "object" ? p.botState : {};
    let fieldsHtml = "";

    if (botId === POLL_BOT_ID) {
      fieldsHtml = `
        <div class="settings-field">
          <label class="settings-label">Question</label>
          <input type="text" class="text-input msg-edit-input" data-bot-edit-field="question" maxlength="120" value="${escapeHtml(st.question || p.title || "")}" />
        </div>
        ${this._inlineListEditorSlotHtml("options", "Options (2–6)", "Add option…")}
      `;
    } else if (botId === CHECKLIST_BOT_ID) {
      fieldsHtml = `
        <div class="settings-field">
          <label class="settings-label">Title</label>
          <input type="text" class="text-input msg-edit-input" data-bot-edit-field="title" maxlength="80" value="${escapeHtml(st.title || p.title || "")}" />
        </div>
        ${this._inlineListEditorSlotHtml("items", "Items (1–12)", "Add item…")}
      `;
    } else if (botId === RANDOMIZER_BOT_ID) {
      fieldsHtml = this._inlineListEditorSlotHtml("options", "Options Pool (1–12)", "Add option…");
    } else if (botId === POMODORO_BOT_ID) {
      fieldsHtml = `
        <div class="bot-inline-edit-grid3">
          <div class="settings-field">
            <label class="settings-label">Focus (min)</label>
            <input type="number" class="text-input msg-edit-input" data-bot-edit-field="focusMin" min="1" max="120" value="${escapeHtml(st.focusMin ?? 25)}" />
          </div>
          <div class="settings-field">
            <label class="settings-label">Break (min)</label>
            <input type="number" class="text-input" data-bot-edit-field="breakMin" min="1" max="60" value="${escapeHtml(st.breakMin ?? 5)}" />
          </div>
          <div class="settings-field">
            <label class="settings-label">Long (min)</label>
            <input type="number" class="text-input" data-bot-edit-field="longBreakMin" min="1" max="90" value="${escapeHtml(st.longBreakMin ?? 15)}" />
          </div>
        </div>
      `;
    } else if (botId === SCOREBOARD_BOT_ID) {
      const mode = st.mode === "ratings" ? "ratings" : "scores";
      fieldsHtml = `
        <div class="bot-inline-edit-grid2">
          <div class="settings-field">
            <label class="settings-label">Mode</label>
            <select class="select-input" data-bot-edit-field="mode">
              <option value="scores"${mode === "scores" ? " selected" : ""}>Scoreboard (+1 / -1)</option>
              <option value="ratings"${mode === "ratings" ? " selected" : ""}>Ratings (1–5★)</option>
            </select>
          </div>
          <div class="settings-field">
            <label class="settings-label">Rating Title</label>
            <input type="text" class="text-input msg-edit-input" data-bot-edit-field="ratingTitle" maxlength="90" value="${escapeHtml(st.ratingTitle || "")}" />
          </div>
        </div>
        ${this._inlineListEditorSlotHtml("players", "Players (1–6)", "Add player…")}
      `;
    } else if (botId === WEATHER_BOT_ID) {
      const unit = p.wxUnit === "f" ? "f" : "c";
      fieldsHtml = `
        <div class="settings-field">
          <label class="settings-label">Unit</label>
          <select class="select-input" data-bot-edit-field="unit">
            <option value="c"${unit === "c" ? " selected" : ""}>Celsius (°C)</option>
            <option value="f"${unit === "f" ? " selected" : ""}>Fahrenheit (°F)</option>
          </select>
        </div>
        ${this._inlineListEditorSlotHtml("cities", "Cities (1–4)", "Add city…")}
      `;
    } else if (botId === GITHUB_BOT_ID) {
      const ghTab = p.ghTab || "overview";
      fieldsHtml = `
        <div class="bot-inline-edit-grid2">
          <div class="settings-field">
            <label class="settings-label">Repository</label>
            <input type="text" class="text-input msg-edit-input" data-bot-edit-field="repo" value="${escapeHtml(p.ghRepo || this.builtinBots.settings.github.repo)}" placeholder="owner/repo" />
          </div>
          <div class="settings-field">
            <label class="settings-label">Tab</label>
            <select class="select-input" data-bot-edit-field="tab">
              <option value="overview"${ghTab === "overview" ? " selected" : ""}>Overview &amp; Release</option>
              <option value="commits"${ghTab === "commits" ? " selected" : ""}>Commits</option>
              <option value="issues"${ghTab === "issues" ? " selected" : ""}>Issues &amp; PRs</option>
            </select>
          </div>
        </div>
      `;
    } else if (botId === WIKI_BOT_ID) {
      const wTab = p.wikiTab || "featured";
      fieldsHtml = `
        <div class="bot-inline-edit-grid2">
          <div class="settings-field">
            <label class="settings-label">Article Lookup</label>
            <input type="text" class="text-input msg-edit-input" data-bot-edit-field="query" value="${escapeHtml(p.wikiQuery || "")}" placeholder="Topic (leave blank for tab)" />
          </div>
          <div class="settings-field">
            <label class="settings-label">Tab</label>
            <select class="select-input" data-bot-edit-field="tab">
              <option value="featured"${wTab === "featured" ? " selected" : ""}>Featured</option>
              <option value="random"${wTab === "random" ? " selected" : ""}>Random</option>
              <option value="onthisday"${wTab === "onthisday" ? " selected" : ""}>On This Day</option>
            </select>
          </div>
        </div>
      `;
    } else if (botId === STS2_BOT_ID) {
      const sTab = p.sts2Tab || "meta";
      const sChar = p.sts2Char || "ironclad";
      const sBr = p.sts2Bracket || "all";
      fieldsHtml = `
        <div class="settings-field">
          <label class="settings-label">Card / Relic Lookup</label>
          <input type="text" class="text-input msg-edit-input" data-bot-edit-field="query" value="" placeholder="Card, relic, potion… (optional)" />
        </div>
        <div class="bot-inline-edit-grid3">
          <div class="settings-field">
            <label class="settings-label">Tab</label>
            <select class="select-input" data-bot-edit-field="tab">
              <option value="meta"${sTab === "meta" ? " selected" : ""}>Meta</option>
              <option value="encounters"${sTab === "encounters" ? " selected" : ""}>Fights</option>
              <option value="codex"${sTab === "codex" ? " selected" : ""}>Codex</option>
              <option value="news"${sTab === "news" ? " selected" : ""}>Patches</option>
              <option value="coop"${sTab === "coop" ? " selected" : ""}>Co-op</option>
            </select>
          </div>
          <div class="settings-field">
            <label class="settings-label">Character</label>
            <select class="select-input" data-bot-edit-field="character">
              <option value="ironclad"${sChar === "ironclad" ? " selected" : ""}>Ironclad</option>
              <option value="silent"${sChar === "silent" ? " selected" : ""}>Silent</option>
              <option value="defect"${sChar === "defect" ? " selected" : ""}>Defect</option>
              <option value="regent"${sChar === "regent" ? " selected" : ""}>Regent</option>
              <option value="necrobinder"${sChar === "necrobinder" ? " selected" : ""}>Necrobinder</option>
              <option value="fool"${sChar === "fool" ? " selected" : ""}>Fool</option>
            </select>
          </div>
          <div class="settings-field">
            <label class="settings-label">Bracket</label>
            <select class="select-input" data-bot-edit-field="bracket">
              <option value="all"${sBr === "all" ? " selected" : ""}>All</option>
              <option value="a10"${sBr === "a10" ? " selected" : ""}>A10</option>
              <option value="2p"${sBr === "2p" ? " selected" : ""}>2P</option>
              <option value="3p"${sBr === "3p" ? " selected" : ""}>3P</option>
              <option value="4p"${sBr === "4p" ? " selected" : ""}>4P</option>
            </select>
          </div>
        </div>
      `;
    } else if (botId === "warframe") {
      const wfPlat = p.wfPlatform || this.warframeBot.settings.platform || "pc";
      const wfView = p.wfView || "cycles";
      fieldsHtml = `
        <div class="bot-inline-edit-grid2">
          <div class="settings-field">
            <label class="settings-label">Platform</label>
            <select class="select-input" data-bot-edit-field="platform">
              <option value="pc"${wfPlat === "pc" ? " selected" : ""}>PC</option>
              <option value="ps4"${wfPlat === "ps4" ? " selected" : ""}>PlayStation</option>
              <option value="xb1"${wfPlat === "xb1" ? " selected" : ""}>Xbox</option>
              <option value="swi"${wfPlat === "swi" ? " selected" : ""}>Switch</option>
            </select>
          </div>
          <div class="settings-field">
            <label class="settings-label">Tab</label>
            <select class="select-input" data-bot-edit-field="view">
              <option value="cycles"${wfView === "cycles" ? " selected" : ""}>Open Worlds</option>
              <option value="fissures"${wfView === "fissures" ? " selected" : ""}>Fissures</option>
              <option value="sortie"${wfView === "sortie" ? " selected" : ""}>Sortie &amp; Archon</option>
              <option value="baro"${wfView === "baro" ? " selected" : ""}>Baro &amp; Steel</option>
              <option value="invasions"${wfView === "invasions" ? " selected" : ""}>Invasions</option>
            </select>
          </div>
        </div>
      `;
    } else {
      // Any custom/external bot card — friendly structured visual fields (zero raw JSON!)
      fieldsHtml = `
        <div class="bot-inline-edit-grid2">
          <div class="settings-field">
            <label class="settings-label">Title</label>
            <input type="text" class="text-input msg-edit-input" data-bot-edit-field="title" value="${escapeHtml(p.title || "")}" />
          </div>
          <div class="settings-field">
            <label class="settings-label">Badge</label>
            <input type="text" class="text-input" data-bot-edit-field="badge" value="${escapeHtml(p.badge || "")}" />
          </div>
        </div>
        <div class="settings-field">
          <label class="settings-label">Text</label>
          <textarea class="msg-edit-input bot-inline-edit-textarea" data-bot-edit-field="text">${escapeHtml(p.text || "")}</textarea>
        </div>
        <div class="bot-inline-edit-grid2">
          <div class="settings-field">
            <label class="settings-label">Subtitle</label>
            <input type="text" class="text-input" data-bot-edit-field="subtitle" value="${escapeHtml(p.subtitle || "")}" />
          </div>
          <div class="settings-field">
            <label class="settings-label">Footer</label>
            <input type="text" class="text-input" data-bot-edit-field="footer" value="${escapeHtml(p.footer || "")}" />
          </div>
        </div>
      `;
    }

    return `
      <form class="msg-edit-form bot-inline-edit-form" data-bot-edit-form="${escapeHtml(m.id)}">
        <div class="bot-inline-edit-fields">${fieldsHtml}</div>
        <div class="msg-edit-error hidden" data-edit-error></div>
        <div class="msg-edit-bar">
          <span class="msg-edit-hint">Esc to cancel</span>
          <div class="msg-edit-actions">
            <button type="button" class="btn btn-sm" data-edit-cancel>Cancel</button>
            <button type="submit" class="btn btn-sm btn-primary" data-edit-save>Save</button>
          </div>
        </div>
      </form>
    `;
  }

  _bindBotInlineEditForm(article, m) {
    const formEl = article.querySelector("[data-bot-edit-form]");
    if (!formEl) return;
    const p = m.payload && typeof m.payload === "object" ? m.payload : {};
    const botId = p.builtinBot || "";
    const st = p.botState && typeof p.botState === "object" ? p.botState : {};
    const errEl = formEl.querySelector("[data-edit-error]");
    const cancelBtn = formEl.querySelector("[data-edit-cancel]");
    const saveBtn = formEl.querySelector("[data-edit-save]");

    const listEditors = {};
    const mountList = (name, initial, opts) => {
      const slot = formEl.querySelector(`[data-inline-list="${name}"]`);
      if (slot) listEditors[name] = this._attachInlineListEditor(slot, initial, opts);
    };

    if (botId === POLL_BOT_ID) {
      mountList("options", Array.isArray(st.options) ? st.options : [], {
        min: 2,
        max: 6,
        maxLen: 44,
        itemWord: "options",
        placeholder: "Add option…",
      });
    } else if (botId === CHECKLIST_BOT_ID) {
      mountList("items", (Array.isArray(st.items) ? st.items : []).map((i) => i.text), {
        min: 1,
        max: 12,
        maxLen: 64,
        itemWord: "items",
        placeholder: "Add item…",
      });
    } else if (botId === RANDOMIZER_BOT_ID) {
      mountList("options", Array.isArray(st.options) ? st.options : [], {
        min: 1,
        max: 12,
        maxLen: 48,
        itemWord: "options",
        placeholder: "Add option…",
      });
    } else if (botId === SCOREBOARD_BOT_ID) {
      mountList("players", (Array.isArray(st.entries) ? st.entries : []).map((e) => e.name), {
        min: 1,
        max: 6,
        maxLen: 32,
        itemWord: "players",
        placeholder: "Add player…",
      });
    } else if (botId === WEATHER_BOT_ID) {
      const curCities = splitAllListTokens(this.builtinBots.settings.weather.cities || p.wxCity || "Berlin");
      mountList("cities", curCities, {
        min: 1,
        max: 4,
        maxLen: 48,
        itemWord: "cities",
        placeholder: "Add city…",
      });
    }

    const getField = (name) => formEl.querySelector(`[data-bot-edit-field="${name}"]`)?.value ?? "";
    const showErr = (txt) => {
      if (!errEl) return;
      errEl.textContent = txt;
      errEl.classList.remove("hidden");
    };

    if (cancelBtn) {
      cancelBtn.addEventListener("click", () => this.cancelEditMessage());
    }
    formEl.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        this.cancelEditMessage();
      }
    });

    formEl.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const nowMs = Date.now();
      if (saveBtn) saveBtn.disabled = true;

      try {
        if (botId === POLL_BOT_ID) {
          const opts = listEditors.options?.getItems() || [];
          if (opts.length < 2) {
            showErr("Add at least 2 options.");
            if (saveBtn) saveBtn.disabled = false;
            return;
          }
          const nextState = updatePollFromInlineEdit(st, { question: getField("question"), options: opts });
          this.submitEditMessage(m.id, buildPollCard(nextState, { nowMs }));
          return;
        }
        if (botId === CHECKLIST_BOT_ID) {
          const items = listEditors.items?.getItems() || [];
          const nextState = updateChecklistFromInlineEdit(st, { title: getField("title"), items });
          this.submitEditMessage(m.id, buildChecklistCard(nextState, { nowMs }));
          return;
        }
        if (botId === RANDOMIZER_BOT_ID) {
          const opts = listEditors.options?.getItems() || [];
          const nextState = updateRandomizerFromInlineEdit(st, { options: opts });
          this.submitEditMessage(m.id, buildRandomizerCard(nextState, { nowMs }));
          return;
        }
        if (botId === POMODORO_BOT_ID) {
          const nextState = updatePomodoroFromInlineEdit(st, {
            focusMin: Number(getField("focusMin")),
            breakMin: Number(getField("breakMin")),
            longBreakMin: Number(getField("longBreakMin")),
          });
          this.submitEditMessage(m.id, buildPomodoroCard(nextState, { nowMs }));
          return;
        }
        if (botId === SCOREBOARD_BOT_ID) {
          const players = listEditors.players?.getItems() || [];
          const nextState = updateScoreboardFromInlineEdit(st, {
            mode: getField("mode"),
            ratingTitle: getField("ratingTitle"),
            players,
          });
          this.submitEditMessage(m.id, buildScoreboardCard(nextState, { nowMs }));
          return;
        }
        if (botId === WEATHER_BOT_ID) {
          const cities = listEditors.cities?.getItems() || ["Berlin"];
          const unit = getField("unit") === "f" ? "f" : "c";
          const nextCfg = { ...this.builtinBots.settings.weather, cities: cities.join(", "), unit };
          if (this.builtinBots.settings.weather.enabled) {
            this.builtinBots.settings = saveBuiltinBotsSettings({
              ...this.builtinBots.settings,
              weather: nextCfg,
            });
            this.syncBuiltinBotsSettingsControls();
          }
          const card = await fetchWeatherCard(nextCfg, { cityIndex: 0, unitOverride: unit, nowMs });
          this.submitEditMessage(m.id, card);
          return;
        }
        if (botId === GITHUB_BOT_ID) {
          const repo = getField("repo").trim();
          const tab = getField("tab") || "overview";
          const nextCfg = { ...this.builtinBots.settings.github, repo, defaultTab: tab };
          if (this.builtinBots.settings.github.enabled) {
            this.builtinBots.settings = saveBuiltinBotsSettings({
              ...this.builtinBots.settings,
              github: nextCfg,
            });
            this.syncBuiltinBotsSettingsControls();
          }
          const card = await fetchGithubCard(nextCfg, { tab, nowMs });
          this.submitEditMessage(m.id, card);
          return;
        }
        if (botId === WIKI_BOT_ID) {
          const q = getField("query").trim();
          const tab = q ? "lookup" : getField("tab") || "featured";
          const card = await fetchWikiCard({ tab, query: q || null, nowMs });
          this.submitEditMessage(m.id, card);
          return;
        }
        if (botId === STS2_BOT_ID) {
          const q = getField("query").trim();
          const card = await fetchSts2Card({
            tab: q ? "codex" : getField("tab") || "meta",
            character: getField("character") || "ironclad",
            bracket: getField("bracket") || "all",
            metricKind: p.sts2MetricKind || "cards",
            entityPath: q ? null : p.sts2EntityPath || null,
            entityName: q ? null : p.sts2EntityName || null,
            upgraded: false,
            coopSeats: p.sts2CoopSeats || {},
            lookupQuery: q || null,
            nowMs,
          });
          this.submitEditMessage(m.id, card);
          return;
        }
        if (botId === "warframe") {
          const platform = getField("platform") || "pc";
          const view = getField("view") || "cycles";
          if (this.warframeBot.settings.enabled) {
            this.warframeBot.settings = saveWarframeBotSettings({
              ...this.warframeBot.settings,
              platform,
            });
            this.syncWarframeSettingsControls();
          }
          const card = await fetchWarframeWorldstateCard(view, {
            platform,
            fissureFilter: p.wfFilter || "normal",
            autoRefreshSec: this.warframeBot.settings.autoRefreshSec,
            nowMs,
          });
          this.submitEditMessage(m.id, card);
          return;
        }

        // Generic / custom external bot card: preserve blocks, buttons, fields, image, color, etc.
        const nextPayload = { ...p };
        nextPayload.title = getField("title").trim();
        nextPayload.badge = getField("badge").trim();
        nextPayload.text = getField("text").trim();
        nextPayload.subtitle = getField("subtitle").trim();
        nextPayload.footer = getField("footer").trim();
        this.submitEditMessage(m.id, nextPayload);
      } catch (err) {
        showErr(err?.message || "Could not save edit.");
        if (saveBtn) saveBtn.disabled = false;
      }
    });
  }

  buildLogEntryElement(m, isSelf, isNew) {
    const stripeColor = this.getPeerColorSpec(m.author);
    const stripeStyle = stripeColor.styleAttr ? ` style="${stripeColor.styleAttr}"` : "";
    const isBotMsg = m.type === "bot" && m.payload && typeof m.payload === "object";
    const isChat =
      m.type === "chat" &&
      m.payload &&
      (typeof m.payload.text === "string" ||
        Array.isArray(m.payload.images) ||
        Array.isArray(m.payload.videos));
    const isEditing = this.editingMessageId === m.id;
    const isHistOpen = Boolean(m.updatedLamport && this.expandedEditHistory.has(m.id));

    let bodyHtml;
    let botButtons = [];
    let botInputs = [];
    let botSelects = [];
    let gifBindings = [];
    let videoBindings = [];
    if (isBotMsg) {
      const rendered = this.renderBotCardPayload(m.payload);
      bodyHtml = rendered.html;
      botButtons = rendered.buttons;
      botInputs = rendered.inputs || [];
      botSelects = rendered.selects || [];
    } else if (isChat) {
      const rendered = this.renderChatPayload(m.payload, m.id);
      bodyHtml = rendered.html;
      gifBindings = rendered.gifBindings;
      videoBindings = rendered.videoBindings;
    } else {
      bodyHtml = `<pre class="log-json-pre">${escapeHtml(JSON.stringify(m.payload, null, 2))}</pre>`;
    }

    let editFormHtml = "";
    if (isEditing) {
      if (isBotMsg) {
        editFormHtml = this._buildBotInlineEditFormHtml(m);
      } else {
        const hasMedia =
          isChat &&
          m.payload &&
          ((Array.isArray(m.payload.images) && m.payload.images.length > 0) ||
            (Array.isArray(m.payload.videos) && m.payload.videos.length > 0));
        const initialValue = isChat
          ? String(m.payload?.text ?? "")
          : JSON.stringify(m.payload ?? {}, null, 2);
        const hintText = isChat
          ? hasMedia
            ? "Enter to save · Esc to cancel · Attached media is preserved"
            : "Enter to save · Shift+Enter for newline · Esc to cancel"
          : "Ctrl/Cmd+Enter to save JSON · Esc to cancel";
        editFormHtml = `
          <form class="msg-edit-form" data-edit-form="${escapeHtml(m.id)}">
            <textarea
              class="msg-edit-input${isChat ? "" : " is-json"}"
              aria-label="Edit message content"
            >${escapeHtml(initialValue)}</textarea>
            <div class="msg-edit-error hidden" data-edit-error></div>
            <div class="msg-edit-bar">
              <span class="msg-edit-hint">${escapeHtml(hintText)}</span>
              <div class="msg-edit-actions">
                <button type="button" class="btn btn-sm" data-edit-cancel>Cancel</button>
                <button type="submit" class="btn btn-sm btn-primary" data-edit-save>Save Edit</button>
              </div>
            </div>
          </form>
        `;
      }
    }

    const isPersistentWf = isPersistentWarframeMessage(m);
    const showBotTag = isBotMsg || this.isPeerBot(m.author);
    const botTagHtml = showBotTag
      ? `<span class="bot-tag">BOT</span>${isPersistentWf ? '<span class="bot-tag wf-persistent-tag">PERSISTENT</span>' : ""}`
      : "";
    const typeTag =
      isChat || isBotMsg ? "" : `<span class="log-type-tag">${escapeHtml(m.type)}</span>`;

    const isAssistantReply = Boolean(
      isChat && (m.payload?.assistant || (m.payload?.replyTo && m.payload.replyTo.pipeline))
    );

    let updatedTag = "";
    if (m.updatedLamport) {
      const editorId = m.editedBy || m.author;
      const suppressBotSelfEditTag = isAssistantReply && editorId === m.author;
      if (!suppressBotSelfEditTag) {
        const rawEditorName = m.editedByName || m.authorName || "Peer";
        const editorName =
          this.isPeerBot(editorId) || (editorId === m.author && showBotTag)
            ? normalizeAiLabelText(rawEditorName, "AI")
            : rawEditorName;
        const editorSpec = this.getPeerColorSpec(editorId);
        const editorStyle = editorSpec.styleAttr ? ` style="${editorSpec.styleAttr}"` : "";
        const editCount = Number(m.editCount) || (Array.isArray(m.edits) ? m.edits.length : 1);
        const countLabel = editCount > 1 ? ` · ${editCount} edits` : "";
        updatedTag = `
          <button
            type="button"
            class="bot-updated-tag msg-edited-pill${isHistOpen ? " is-open" : ""}"
            data-toggle-edit-history="${escapeHtml(m.id)}"
            aria-expanded="${isHistOpen ? "true" : "false"}"
            title="Edited by ${escapeHtml(editorName)} — click to view edit history"
          >
            <span class="msg-editor-swatch ${editorSpec.className}" data-peer-color-id="${escapeHtml(editorId)}"${editorStyle} aria-hidden="true"></span>
            <span>edited by ${escapeHtml(editorName)}${escapeHtml(countLabel)}</span>
            <span class="msg-edited-chevron" aria-hidden="true">${isHistOpen ? "▴" : "▾"}</span>
          </button>
        `;
      }
    }

    const historyHtml = isHistOpen ? this._renderEditHistoryHtml(m) : "";
    const isPinned = Boolean(this.pinnedMessageIds && this.pinnedMessageIds.has(m.id));
    const pinnedTagHtml = isPinned ? '<span class="msg-pinned-tag">PINNED</span>' : "";
    const effectiveRev = `${messageEditRev(m)}:${isEditing ? "edit" : "view"}:${isHistOpen ? "h1" : "h0"}:${isPinned ? "p1" : "p0"}`;

    const displayAuthorName =
      showBotTag || isAssistantReply
        ? normalizeAiLabelText(m.authorName, "AI")
        : m.authorName;
    const article = document.createElement("article");
    article.className = `log-entry${isSelf ? " is-self" : ""}${isBotMsg ? " is-bot-entry" : ""}${isAssistantReply ? " is-assistant-reply" : ""}${isPersistentWf ? " is-persistent-wf" : ""}${isPinned ? " is-pinned" : ""}${isEditing ? " is-editing" : ""}${isNew ? " is-new" : ""}`;
    article.dataset.msgId = m.id;
    article.dataset.rev = effectiveRev;
    article.innerHTML = `
      <div class="msg-stripe ${stripeColor.className}" data-msg-author="${escapeHtml(m.author)}"${stripeStyle} aria-hidden="true"></div>
      <div class="log-entry-main">
        <div class="log-entry-head">
          <div class="log-author-group">
            <span class="log-author">${escapeHtml(displayAuthorName)}</span>
            ${botTagHtml}
            ${typeTag}
            ${pinnedTagHtml}
            ${updatedTag}
          </div>
          <div class="log-head-right">
            <span class="log-order-tuple" title="Order (lamport ${m.lamport}) · ${escapeHtml(m.id)}">
              ${escapeHtml(formatTime(m.ts))}
            </span>
            <button
              type="button"
              class="msg-pin-btn${isPinned ? " is-pinned" : ""}"
              data-pin-msg="${escapeHtml(m.id)}"
              aria-pressed="${isPinned ? "true" : "false"}"
              title="${isPinned ? "Unpin message" : "Pin message to keep it visible at top of chat"}"
              aria-label="${isPinned ? "Unpin message" : "Pin message"}"
            >${PIN_SVG}</button>
            <button
              type="button"
              class="msg-edit-btn"
              data-edit-msg="${escapeHtml(m.id)}"
              title="Edit message (appends a new edit event visible in raw log)"
              aria-label="Edit message"
            >${PENCIL_SVG}</button>
            <button
              type="button"
              class="msg-delete-btn"
              data-delete-msg="${escapeHtml(m.id)}"
              title="Delete message for everyone in room"
              aria-label="Delete message"
            >${TRASH_SVG}</button>
          </div>
        </div>
        ${isEditing ? editFormHtml : bodyHtml}
        ${historyHtml}
      </div>
    `;

    const pinBtn = article.querySelector("[data-pin-msg]");
    if (pinBtn) {
      pinBtn.addEventListener("click", () => this.togglePinMessage(m.id));
    }

    const histBtn = article.querySelector("[data-toggle-edit-history]");
    if (histBtn) {
      histBtn.addEventListener("click", () => this.toggleEditHistory(m.id));
    }

    const editBtn = article.querySelector("[data-edit-msg]");
    if (editBtn) {
      editBtn.addEventListener("click", () => {
        if (this.editingMessageId === m.id) {
          this.cancelEditMessage();
        } else {
          this.startEditMessage(m.id);
        }
      });
    }

    if (isEditing && isBotMsg) {
      this._bindBotInlineEditForm(article, m);
    } else if (isEditing) {
      const formEl = article.querySelector("[data-edit-form]");
      const inputEl = formEl?.querySelector(".msg-edit-input");
      const errEl = formEl?.querySelector("[data-edit-error]");
      const cancelBtn = formEl?.querySelector("[data-edit-cancel]");
      const showEditError = (msgText) => {
        if (!errEl) return;
        errEl.textContent = msgText;
        errEl.classList.remove("hidden");
      };
      const commitInlineEdit = () => {
        if (!inputEl) return;
        const rawVal = inputEl.value;
        if (isChat) {
          const trimmed = rawVal.trim();
          const hasMedia =
            m.payload &&
            ((Array.isArray(m.payload.images) && m.payload.images.length > 0) ||
              (Array.isArray(m.payload.videos) && m.payload.videos.length > 0));
          if (!trimmed && !hasMedia) {
            showEditError("Message text cannot be empty (use delete instead).");
            return;
          }
          if (trimmed === String(m.payload?.text ?? "").trim()) {
            this.cancelEditMessage();
            return;
          }
          this.submitEditMessage(m.id, { text: trimmed });
        } else {
          let parsed;
          try {
            parsed = JSON.parse(rawVal);
          } catch (err) {
            showEditError(`Invalid JSON: ${err.message}`);
            return;
          }
          if (parsed === null || typeof parsed !== "object") {
            showEditError("Edited payload must be a valid JSON object or array.");
            return;
          }
          this.submitEditMessage(m.id, parsed);
        }
      };

      if (cancelBtn) {
        cancelBtn.addEventListener("click", () => this.cancelEditMessage());
      }
      if (inputEl) {
        inputEl.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape") {
            ev.preventDefault();
            this.cancelEditMessage();
          } else if (ev.key === "Enter" && ((isChat && !ev.shiftKey) || (!isChat && (ev.ctrlKey || ev.metaKey)))) {
            ev.preventDefault();
            commitInlineEdit();
          }
        });
      }
      if (formEl) {
        formEl.addEventListener("submit", (ev) => {
          ev.preventDefault();
          commitInlineEdit();
        });
      }
    }

    const delBtn = article.querySelector("[data-delete-msg]");
    if (delBtn) {
      delBtn.addEventListener("click", () => this.deleteLogMessage(m.id));
    }

    for (const btn of article.querySelectorAll("[data-lightbox-src]")) {
      btn.addEventListener("click", () =>
        this.openLightbox(btn.dataset.lightboxSrc, btn.dataset.lightboxAlt)
      );
    }

    for (const btn of article.querySelectorAll("[data-watch-play]")) {
      btn.addEventListener("click", () => {
        if (btn.dataset.watchPlay) {
          this.startWatchTogetherFromUrl(btn.dataset.watchPlay, m.id);
        }
      });
    }

    for (const btn of article.querySelectorAll("[data-watch-queue]")) {
      btn.addEventListener("click", () => {
        if (btn.dataset.watchQueue) {
          this.enqueueWatchUrl(btn.dataset.watchQueue);
        }
      });
    }

    // Interactive animated GIF controls (Frame-accurate E2EE sync, 1-click Replay, Pause/Play, Lightbox)
    for (const g of gifBindings) {
      const syncTargetId = m.id ? `gif:${m.id}:${g.idx}` : "";
      const imgEl = article.querySelector(`[data-gif-img="${g.idx}"]`);
      const syncCanvasEl = article.querySelector(`[data-gif-sync-canvas="${g.idx}"]`);
      const canvasEl = article.querySelector(`[data-gif-canvas="${g.idx}"]`);
      const replayBtn = article.querySelector(`[data-gif-replay="${g.idx}"]`);
      const pauseBtn = article.querySelector(`[data-gif-pause="${g.idx}"]`);
      const syncPillEl = article.querySelector(`[data-gif-sync-pill="${g.idx}"]`);

      const bind = {
        syncTargetId,
        msgId: m.id,
        g,
        imgEl,
        syncCanvasEl,
        canvasEl,
        replayBtn,
        pauseBtn,
        syncPillEl,
        timings: null,
        decoder: null,
        decoding: false,
        pendingRender: null,
        lastRenderedFrame: -1,
        lastAppliedEpoch: 0,
        isPaused: false,
      };

      if (syncTargetId) {
        const existingBind = this.mediaSync.gifBindings.get(syncTargetId);
        if (existingBind) {
          this._disposeGifBinding(existingBind);
        }
        this.mediaSync.gifBindings.set(syncTargetId, bind);
      }

      if (g.asyncDecode && !g.blob && imgEl) {
        dataUrlToBlobAsync(g.dataUrl).then((blob) => {
          if (!this.logMessages.some((item) => item.id === m.id)) return;
          if (blob) {
            const url = URL.createObjectURL(blob);
            g.blob = blob;
            g.currentUrl = url;
            this._registerMessageMediaUrl(m.id, url);
            imgEl.src = url;
            if (syncTargetId) {
              this._initGifSyncEngine(bind, blob);
            }
          } else {
            g.currentUrl = g.dataUrl;
            imgEl.src = g.dataUrl;
          }
        });
      } else if (g.blob && syncTargetId) {
        this._initGifSyncEngine(bind, g.blob);
      }

      if (syncTargetId && this.mediaSync.states.has(syncTargetId)) {
        this._applyGifSyncState(bind, this.mediaSync.states.get(syncTargetId), null);
      }

      const replayGif = () => {
        if (!imgEl) return;
        if (syncTargetId && this.wasm) {
          const prev = this.mediaSync.states.get(syncTargetId);
          this.publishMediaSync({
            targetId: syncTargetId,
            kind: "gif",
            active: true,
            playing: true,
            positionMs: 0,
            rateMilli: 1000,
            loop: true,
            epoch: (prev?.epoch || 0) + 1,
            sourceMsgId: m.id,
          });
          return;
        }
        bind.isPaused = false;
        if (canvasEl) canvasEl.classList.add("hidden");
        if (pauseBtn) {
          pauseBtn.textContent = "Pause";
          pauseBtn.classList.remove("is-active");
        }
        if (g.blob) {
          const prevUrl = g.currentUrl;
          const nextUrl = URL.createObjectURL(g.blob);
          g.currentUrl = nextUrl;
          this._swapMessageMediaUrl(m.id, prevUrl, nextUrl);
          imgEl.src = nextUrl;
        } else {
          imgEl.src = "";
          requestAnimationFrame(() => {
            imgEl.src = g.dataUrl;
          });
        }
        imgEl.dataset.replayCount = String((Number(imgEl.dataset.replayCount) || 0) + 1);
        if (replayBtn) {
          replayBtn.classList.add("is-replayed");
          setTimeout(() => replayBtn.classList.remove("is-replayed"), 320);
        }
      };

      if (replayBtn) {
        replayBtn.addEventListener("click", replayGif);
      }

      if (pauseBtn && imgEl && canvasEl) {
        pauseBtn.addEventListener("click", () => {
          if (!bind.isPaused) {
            if (syncTargetId && this.wasm) {
              const cur = this.mediaSync.states.get(syncTargetId);
              let posMs = cur ? projectMediaPositionMs(cur, Date.now()) : 0;
              if (bind.timings && bind.timings.totalDurationMs > 0) {
                posMs = posMs % bind.timings.totalDurationMs;
              }
              this.publishMediaSync({
                targetId: syncTargetId,
                kind: "gif",
                active: true,
                playing: false,
                positionMs: posMs,
                rateMilli: 1000,
                loop: true,
                epoch: cur?.epoch || 0,
                sourceMsgId: m.id,
              });
              return;
            }
            const w = imgEl.naturalWidth || imgEl.width || 0;
            const h = imgEl.naturalHeight || imgEl.height || 0;
            if (w > 0 && h > 0) {
              canvasEl.width = w;
              canvasEl.height = h;
              const ctx2d = canvasEl.getContext("2d");
              if (ctx2d) {
                ctx2d.clearRect(0, 0, w, h);
                ctx2d.drawImage(imgEl, 0, 0, w, h);
                canvasEl.classList.remove("hidden");
              }
            }
            bind.isPaused = true;
            pauseBtn.textContent = "Play";
            pauseBtn.classList.add("is-active");
          } else {
            if (syncTargetId && this.wasm) {
              const cur = this.mediaSync.states.get(syncTargetId);
              this.publishMediaSync({
                targetId: syncTargetId,
                kind: "gif",
                active: true,
                playing: true,
                positionMs: cur?.positionMs || 0,
                rateMilli: 1000,
                loop: true,
                epoch: cur?.epoch || 0,
                sourceMsgId: m.id,
              });
              return;
            }
            replayGif();
          }
        });
      }

      for (const expBtn of article.querySelectorAll(`[data-gif-expand="${g.idx}"]`)) {
        expBtn.addEventListener("click", () => {
          this.openLightbox({
            kind: "gif",
            src: g.currentUrl || g.dataUrl,
            blob: g.blob,
            dataUrl: g.dataUrl,
            alt: g.alt,
            meta: g.metaLabel ? `${g.alt} · ${g.metaLabel}` : g.alt,
            syncTargetId,
          });
        });
      }
    }

    // Interactive Video controls (Bidirectional E2EE sync excluding volume/mute, Replay, Loop, Lightbox)
    for (const v of videoBindings) {
      const syncTargetId = m.id ? `vid:${m.id}:${v.idx}` : "";
      const videoEl = article.querySelector(`[data-video-el="${v.idx}"]`);
      const endedOverlay = article.querySelector(`[data-video-ended="${v.idx}"]`);
      const unmuteOverlay = article.querySelector(`[data-video-unmute="${v.idx}"]`);
      const loopBtn = article.querySelector(`[data-video-loop="${v.idx}"]`);
      const replayBtns = article.querySelectorAll(`[data-video-replay="${v.idx}"]`);
      const expandBtn = article.querySelector(`[data-video-expand="${v.idx}"]`);
      const syncPillEl = article.querySelector(`[data-video-sync-pill="${v.idx}"]`);

      const bind = {
        syncTargetId,
        msgId: m.id,
        videoEl,
        endedOverlay,
        unmuteOverlay,
        loopBtn,
        replayBtns: Array.from(replayBtns),
        syncPillEl,
        applyingRemote: false,
        suppressUntil: 0,
        lastAppliedEpoch: 0,
      };

      if (syncTargetId) {
        this.mediaSync.videoBindings.set(syncTargetId, bind);
      }

      const publishLocalVideoState = (overrides = {}) => {
        if (!syncTargetId || !this.wasm || !videoEl) return;
        const prev = this.mediaSync.states.get(syncTargetId);
        this.publishMediaSync({
          targetId: syncTargetId,
          kind: "video",
          active: true,
          playing: !videoEl.paused && !videoEl.ended,
          positionMs: Math.max(0, Math.round((videoEl.currentTime || 0) * 1000)),
          rateMilli: Math.round((videoEl.playbackRate || 1) * 1000),
          loop: Boolean(videoEl.loop),
          epoch: prev?.epoch || 0,
          sourceMsgId: m.id,
          ...overrides,
        });
      };

      if (v.asyncDecode && !v.blob && videoEl) {
        dataUrlToBlobAsync(v.dataUrl).then((blob) => {
          if (!this.logMessages.some((item) => item.id === m.id)) return;
          if (blob) {
            const url = URL.createObjectURL(blob);
            v.blob = blob;
            v.srcUrl = url;
            this._registerMessageMediaUrl(m.id, url);
            videoEl.src = url;
          } else {
            v.srcUrl = v.dataUrl;
            videoEl.src = v.dataUrl;
          }
          if (syncTargetId && this.mediaSync.states.has(syncTargetId)) {
            this._applyVideoSyncState(bind, this.mediaSync.states.get(syncTargetId), null);
          }
        });
      } else if (syncTargetId && this.mediaSync.states.has(syncTargetId)) {
        this._applyVideoSyncState(bind, this.mediaSync.states.get(syncTargetId), null);
      }

      const replayVideo = () => {
        if (!videoEl) return;
        if (syncTargetId && this.wasm) {
          const prev = this.mediaSync.states.get(syncTargetId);
          publishLocalVideoState({
            playing: true,
            positionMs: 0,
            epoch: (prev?.epoch || 0) + 1,
          });
          return;
        }
        if (endedOverlay) endedOverlay.classList.add("hidden");
        try {
          videoEl.currentTime = 0;
        } catch {
          // ignore if metadata not yet loaded
        }
        const playPromise = videoEl.play();
        if (playPromise && typeof playPromise.catch === "function") {
          playPromise.catch(() => {});
        }
        videoEl.dataset.replayCount = String((Number(videoEl.dataset.replayCount) || 0) + 1);
        for (const rb of replayBtns) {
          if (rb.classList.contains("media-ctrl-btn")) {
            rb.classList.add("is-replayed");
            setTimeout(() => rb.classList.remove("is-replayed"), 320);
          }
        }
      };

      if (videoEl) {
        videoEl.addEventListener("ended", () => {
          if (!videoEl.loop && endedOverlay) {
            endedOverlay.classList.remove("hidden");
          }
        });
        videoEl.addEventListener("play", () => {
          if (endedOverlay) endedOverlay.classList.add("hidden");
          if (bind.applyingRemote || performance.now() < bind.suppressUntil) return;
          publishLocalVideoState({ playing: true });
        });
        videoEl.addEventListener("pause", () => {
          if (bind.applyingRemote || performance.now() < bind.suppressUntil) return;
          if (videoEl.ended) return;
          publishLocalVideoState({ playing: false });
        });
        videoEl.addEventListener("seeking", () => {
          if (endedOverlay) endedOverlay.classList.add("hidden");
        });
        videoEl.addEventListener("seeked", () => {
          if (bind.applyingRemote || performance.now() < bind.suppressUntil) return;
          const st = this.mediaSync.states.get(syncTargetId);
          const expectedSec = st ? projectMediaPositionMs(st, Date.now()) / 1000 : -1;
          if (!st || Math.abs((videoEl.currentTime || 0) - expectedSec) > 0.3) {
            publishLocalVideoState();
          }
        });
        videoEl.addEventListener("ratechange", () => {
          if (bind.applyingRemote || performance.now() < bind.suppressUntil) return;
          const st = this.mediaSync.states.get(syncTargetId);
          const expectedRate = st ? (st.rateMilli || 1000) / 1000 : 1;
          if (Math.abs((videoEl.playbackRate || 1) - expectedRate) > 0.08) {
            publishLocalVideoState();
          }
        });
      }

      if (unmuteOverlay && videoEl) {
        unmuteOverlay.addEventListener("click", () => {
          // Local-only unmute — never broadcast volume or mute state
          videoEl.muted = false;
          unmuteOverlay.classList.add("hidden");
        });
      }

      for (const rb of replayBtns) {
        rb.addEventListener("click", replayVideo);
      }

      if (loopBtn && videoEl) {
        loopBtn.addEventListener("click", () => {
          const nextLoop = !videoEl.loop;
          if (syncTargetId && this.wasm) {
            publishLocalVideoState({ loop: nextLoop });
            return;
          }
          videoEl.loop = nextLoop;
          loopBtn.textContent = videoEl.loop ? "Loop: On" : "Loop: Off";
          loopBtn.classList.toggle("is-active", videoEl.loop);
          if (videoEl.loop && endedOverlay) {
            endedOverlay.classList.add("hidden");
          }
        });
      }

      if (expandBtn && videoEl) {
        expandBtn.addEventListener("click", () => {
          bind.applyingRemote = true;
          bind.suppressUntil = performance.now() + 450;
          try {
            videoEl.pause();
          } catch {
            // ignore
          }
          bind.applyingRemote = false;
          this.openLightbox({
            kind: "video",
            src: v.srcUrl || v.dataUrl,
            blob: v.blob,
            dataUrl: v.dataUrl,
            alt: v.alt,
            meta: v.metaLabel ? `${v.alt} · ${v.metaLabel}` : v.alt,
            loop: Boolean(videoEl.loop),
            syncTargetId,
          });
        });
      }
    }

    if (isBotMsg && !isEditing) {
      this._bindBotCardInteractiveElements(article, m, botButtons, botInputs, botSelects);
    }

    return article;
  }

  renderLog() {
    this.syncWarframeUiStatus();
    this.syncBuiltinBotsUiStatus();
    this.renderChatFilterPills();
    this.renderPinnedMessagesBar();
    const feed = this.el["log-feed"];
    const query = this.advancedMode ? this.el["log-search-input"].value.trim().toLowerCase() : "";
    const typeFilter = this.advancedMode ? this.el["log-type-filter"].value : "";
    const chatFilter = this.chatFilter || "all";
    const assistantPeerId = this._detectedAssistant?.peerId || "";

    // Raw JSON mode renders the COMPLETE immutable append-only event log (originals + msg-edit + msg-delete)
    if (this.advancedMode && this.rawJsonMode) {
      let rawEvents = [];
      if (this.wasm) {
        try {
          const rawRes = this.wasm.call({ cmd: "get_raw_log", compactMedia: true });
          rawEvents = Array.isArray(rawRes.rawLog) ? rawRes.rawLog : [];
        } catch {
          rawEvents = this.logMessages;
        }
      }
      const rawKey = `raw:${this.status?.rawLogCount || rawEvents.length}:${this.status?.lamport || 0}:${typeFilter}:${query}:${rawEvents.map((m) => m.id).join(",")}`;
      if (this.logRenderState.mode === "raw" && this.logRenderState.key === rawKey) {
        return;
      }
      this._revokeAllMediaUrls();

      const deletedTargets = new Set();
      let editEventsCount = 0;
      let deleteEventsCount = 0;
      let rootEventsCount = 0;
      for (const ev of rawEvents) {
        if (ev.type === "msg-delete") {
          deleteEventsCount++;
          if (ev.payload && typeof ev.payload.targetId === "string") {
            deletedTargets.add(ev.payload.targetId);
          }
        } else if (ev.type === "msg-edit" || ev.type === "bot-update") {
          editEventsCount++;
        } else {
          rootEventsCount++;
        }
      }

      const rawFiltered = rawEvents.filter((m) => {
        if (typeFilter && m.type !== typeFilter) return false;
        if (!query) return true;
        return JSON.stringify(m).toLowerCase().includes(query);
      });

      if (rawFiltered.length === 0) {
        const emptyText =
          rawEvents.length === 0
            ? "No raw events recorded yet."
            : "No raw events match your current filter.";
        feed.innerHTML = `<div class="empty-state">${emptyText}</div>`;
        this.logRenderState = { mode: "raw", key: rawKey };
        return;
      }

      const linesHtml = rawFiltered
        .map((m) => {
          let cls = "raw-event-line";
          if (m.type === "msg-edit" || m.type === "bot-update") {
            cls += " is-edit";
          } else if (m.type === "msg-delete") {
            cls += " is-delete";
          } else if (deletedTargets.has(m.id)) {
            cls += " is-deleted-target";
          }
          return `<span class="${cls}" data-raw-type="${escapeHtml(m.type)}" data-raw-id="${escapeHtml(m.id)}">${escapeHtml(JSON.stringify(m))}</span>`;
        })
        .join("\n");

      feed.innerHTML = `
        <div class="raw-jsonl-shell">
          <div class="raw-jsonl-banner">
            <span>Raw Append-Only Event Log · ${rawEvents.length} ${rawEvents.length === 1 ? "event" : "events"}</span>
            <span class="raw-jsonl-counts">
              <span class="raw-pill">${rootEventsCount} orig</span>
              <span class="raw-pill is-edit">${editEventsCount} ${editEventsCount === 1 ? "edit" : "edits"}</span>
              <span class="raw-pill is-delete">${deleteEventsCount} ${deleteEventsCount === 1 ? "delete" : "deletes"}</span>
            </span>
          </div>
          <pre class="raw-jsonl-view">${linesHtml}</pre>
        </div>
      `;
      this.logRenderState = { mode: "raw", key: rawKey };
      return;
    }

    const visibleMessages = this.logMessages.filter((m) => !isHiddenChatMessage(m));
    const filtered = visibleMessages.filter((m) => {
      if (chatFilter === "ai" && !isAiRelatedMessage(m, assistantPeerId)) return false;
      if (chatFilter === "pinned" && !this.pinnedMessageIds.has(m.id)) return false;
      if (typeFilter && m.type !== typeFilter) return false;
      if (!query) return true;
      // Avoid scanning huge base64 image/GIF/video strings when searching text
      const hasMedia =
        m.type === "chat" &&
        m.payload &&
        (Array.isArray(m.payload.images) || Array.isArray(m.payload.videos));
      const searchable = {
        id: m.id,
        type: m.type,
        author: m.author,
        authorName: m.authorName,
        editedBy: m.editedBy || "",
        editedByName: m.editedByName || "",
        payload: hasMedia
          ? {
              text: m.payload.text || "",
              imageNames: Array.isArray(m.payload.images)
                ? m.payload.images.map((i) => i?.name || "image")
                : [],
              videoNames: Array.isArray(m.payload.videos)
                ? m.payload.videos.map((v) => v?.name || "video")
                : [],
            }
          : m.payload,
      };
      return JSON.stringify(searchable).toLowerCase().includes(query);
    });

    if (filtered.length === 0) {
      const noActiveFilters = chatFilter === "all" && !typeFilter && !query;
      if (visibleMessages.length === 0 && noActiveFilters) {
        this._revokeAllMediaUrls();
        if (this.logRenderState.mode === "empty" && this.logRenderState.key === "empty:none") {
          return;
        }
        feed.innerHTML = "";
        this.logRenderState = { mode: "empty", key: "empty:none" };
        return;
      }
      const emptyText =
        chatFilter === "ai"
          ? "No AI messages yet. Type /ai to ask."
          : chatFilter === "pinned"
            ? "No pinned messages."
            : "No messages match your current filter.";
      const emptyKey = `empty:${emptyText}`;
      if (this.logRenderState.mode === "empty" && this.logRenderState.key === emptyKey) {
        return;
      }
      this._revokeAllMediaUrls();
      feed.innerHTML = `<div class="empty-state">${emptyText}</div>`;
      this.logRenderState = { mode: "empty", key: emptyKey };
      return;
    }

    const myId = this.status?.peerId || "";
    const msgDomRev = (m) => {
      const isEditing = this.editingMessageId === m.id;
      const isHistOpen = Boolean(m.updatedLamport && this.expandedEditHistory.has(m.id));
      const isPinned = Boolean(this.pinnedMessageIds && this.pinnedMessageIds.has(m.id));
      return `${messageEditRev(m)}:${isEditing ? "edit" : "view"}:${isHistOpen ? "h1" : "h0"}:${isPinned ? "p1" : "p0"}`;
    };
    const chatKey = `chat:${myId}:${chatFilter}:${filtered.map((m) => `${m.id}|${msgDomRev(m)}`).join(",")}`;
    if (this.logRenderState.mode === "chat" && this.logRenderState.key === chatKey) {
      return;
    }

    const prevMode = this.logRenderState.mode;
    const wasNearBottom = feed.scrollHeight - feed.scrollTop - feed.clientHeight < 64;

    if (prevMode !== "chat") {
      this._revokeAllMediaUrls();
      feed.innerHTML = "";
    }

    const existingNodes = new Map();
    for (const child of Array.from(feed.children)) {
      const msgId = child.dataset?.msgId;
      if (msgId) {
        existingNodes.set(msgId, child);
      } else {
        child.remove();
      }
    }

    const wantedIds = new Set(filtered.map((m) => m.id));
    for (const [id, node] of existingNodes.entries()) {
      if (!wantedIds.has(id)) {
        node.remove();
        existingNodes.delete(id);
        this._revokeMessageMediaUrls(id);
      }
    }

    let addedSelfMessage = false;
    const animateNew = prevMode === "chat" || prevMode === "empty";
    for (let i = 0; i < filtered.length; i++) {
      const m = filtered[i];
      const isSelf = m.author === myId;
      const rev = msgDomRev(m);
      let node = existingNodes.get(m.id);
      if (!node) {
        node = this.buildLogEntryElement(m, isSelf, animateNew);
        if (isSelf) addedSelfMessage = true;
      } else if (node.dataset.rev !== rev) {
        // Live edit, history toggle, or bot card update: replace ONLY this message node in place
        this._revokeMessageMediaUrls(m.id);
        const updatedNode = this.buildLogEntryElement(m, isSelf, false);
        feed.replaceChild(updatedNode, node);
        node = updatedNode;
      }
      const refNode = feed.children[i] || null;
      if (refNode !== node) {
        feed.insertBefore(node, refNode);
      }
    }

    this.logRenderState = { mode: "chat", key: chatKey };
    this._syncBotBlockTimersTicker();

    if (prevMode !== "chat" || wasNearBottom || addedSelfMessage) {
      feed.scrollTop = feed.scrollHeight;
    }
  }
}

if (typeof document !== "undefined" && !globalThis.__P2P_NO_AUTO_BOOT__) {
  const app = new P2PDirectApp();
  app.init().catch((err) => {
    const box = document.getElementById("telemetry-log");
    if (box) {
      box.innerHTML = `<div class="telemetry-entry event-err">Initialization error: ${escapeHtml(err.message)}</div>`;
    }
    console.error(err);
  });
}
