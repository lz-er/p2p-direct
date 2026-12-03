#!/usr/bin/env node
/**
 * Home Assistant Voice Assistant Bot for p2p-direct (`voice.dequ.org`).
 *
 * Bridges any end-to-end encrypted p2p-direct voice room to Home Assistant:
 *   - Wyoming Voice Satellite server (port 10700): native wake-word detection, button-triggered
 *     STT listening, LLM / Assist Q&A, smart-home entity control, TTS playback, announcements,
 *     and first-class Home Assistant voice timers.
 *   - Home Assistant Helper Watcher: paste any `voice.dequ.org/#room=...` link into an HA
 *     `input_text` helper (default `input_text.p2p_voice_room_link`) and the bot joins
 *     automatically; clear it to disconnect.
 *   - Tiny Flat Metro Control Panel Web UI (port 8787, Ingress-compatible): paste room links,
 *     trigger Listen Now, toggle Wake Word / Mute, view live timers & transcripts.
 *
 * Works both standalone (Proxmox / Docker / Node 22+) and inside a Home Assistant App (Add-on)
 * using `SUPERVISOR_TOKEN` automatically.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { EventEmitter } from "node:events";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";
import { P2PBot, VOICE_SAMPLE_RATE } from "./sdk.mjs";
import { WyomingSatelliteServer } from "./wyoming.mjs";

const NO_CONTROL_PIPELINE_RE = /no[\s_-]*control|chat[\s_-]*only|read[\s_-]*only/i;
const WEB_SEARCH_AGENT_RE = /p2p[\s_-]*web[\s_-]*search/i;

function resolveDefaultStateFile() {
  try {
    fs.accessSync("/data", fs.constants.W_OK);
    return "/data/p2p-voice-state.json";
  } catch {
    return "";
  }
}

export const TIMER_LIST_FEATURES = Object.freeze({
  CREATE_TIMER: 1,
  PAUSE_TIMER: 2,
  CANCEL_TIMER: 4,
  ADD_TIME: 8,
  REMOVE_TIMER: 16,
  FINISH_TIMER: 32,
});

export function formatTimerListSourceLabel(entityId, friendlyName = "") {
  const base = String(friendlyName || "").trim() || String(entityId || "").replace(/^timer_list\./i, "");
  const stripped = base
    .replace(/(?:[\s_-]+)timers?$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!stripped) return "";
  return stripped
    .split(" ")
    .map((word) => {
      if (!word) return "";
      return word.toLowerCase() === word ? word[0].toUpperCase() + word.slice(1) : word;
    })
    .join(" ");
}

export function formatTimerDurationLabel(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  if (total <= 0) return "Timer";
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 && h === 0) parts.push(`${s}s`);
  return parts.length > 0 ? `${parts.join(" ")} Timer` : "Timer";
}

function normalizeServiceDuration(duration) {
  if (typeof duration === "number") {
    const secs = Math.round(duration);
    if (!Number.isFinite(secs) || secs <= 0) throw new Error("Duration must be a positive number of seconds");
    return secs;
  }
  const raw = String(duration ?? "").trim();
  if (!raw) throw new Error("Duration is required");
  if (/^\d+(?:\.\d+)?$/.test(raw)) {
    const secs = Math.round(Number(raw));
    if (secs <= 0) throw new Error("Duration must be greater than 0");
    return secs;
  }
  if (/^\d{1,2}:\d{2}(?::\d{2})?$/.test(raw)) {
    return raw.split(":").length === 2 ? `00:${raw}` : raw;
  }
  const unitMatches = Array.from(raw.matchAll(/(\d+)\s*([hms])/gi));
  if (unitMatches.length > 0 && raw.replace(/(\d+)\s*[hms]\s*/gi, "").trim() === "") {
    let total = 0;
    for (const [, numStr, unit] of unitMatches) {
      const n = Number(numStr);
      const u = unit.toLowerCase();
      if (u === "h") total += n * 3600;
      else if (u === "m") total += n * 60;
      else total += n;
    }
    if (total > 0) return total;
  }
  throw new Error(`Invalid timer duration "${raw}"`);
}

function normalizeTimerListItem(rawTimer, meta = {}, nowMs = Date.now()) {
  if (!rawTimer || typeof rawTimer !== "object") return null;
  const id = String(rawTimer.timer_id || rawTimer.id || "").trim();
  if (!id) return null;
  const status = String(rawTimer.status || "").trim().toLowerCase();
  const paused = status === "paused";
  const totalSeconds = Math.max(
    1,
    Math.round(
      Number(rawTimer.total_duration) ||
        Number(rawTimer.created_duration) ||
        Number(rawTimer.remaining) ||
        1
    )
  );

  let endsAtMs = 0;
  let remainingSec = 0;
  if (paused) {
    endsAtMs = 0;
    remainingSec = Math.max(0, Math.round(Number(rawTimer.paused_remaining ?? rawTimer.remaining) || 0));
  } else {
    const parsedFinishes = rawTimer.finishes_at ? Date.parse(rawTimer.finishes_at) : NaN;
    if (Number.isFinite(parsedFinishes) && parsedFinishes > 0) {
      endsAtMs = parsedFinishes;
    } else {
      const rem = Math.max(0, Number(rawTimer.remaining) || 0);
      endsAtMs = nowMs + rem * 1000;
    }
    remainingSec = Math.max(0, Math.ceil((endsAtMs - nowMs) / 1000));
  }

  const name =
    String(rawTimer.name || "").trim() ||
    formatTimerDurationLabel(rawTimer.created_duration ?? rawTimer.total_duration ?? remainingSec);

  return {
    id,
    name,
    status: status || (paused ? "paused" : "active"),
    paused,
    totalSeconds,
    endsAtMs,
    remainingSec,
    source: "timer_list",
    entityId: meta.entityId || "",
    sourceLabel: meta.sourceLabel || "",
    supportedFeatures: Number(meta.supportedFeatures) || 0,
  };
}

function splitChatChunks(text, maxLen = 12000) {
  if (text.length <= maxLen) return [text];
  const chunks = [];
  let remaining = text;
  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let splitAt = slice.lastIndexOf("\n");
    if (splitAt < Math.floor(maxLen * 0.5)) {
      splitAt = maxLen;
    }
    const part = remaining.slice(0, splitAt).trimEnd();
    if (part) chunks.push(part);
    remaining = remaining.slice(splitAt).replace(/^\n+/, "");
  }
  if (remaining.length > 0) {
    chunks.push(remaining);
  }
  return chunks;
}

export function formatWakeWordLabel(wakeWordId) {
  const raw = String(wakeWordId || "").trim();
  if (!raw) return "";
  const cleaned = raw
    .replace(/\.(tflite|onnx|json)$/i, "")
    .replace(/[_-]?v\d+(?:\.\d+)*$/i, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return "";
  return cleaned
    .split(" ")
    .map((word) => (word ? word[0].toUpperCase() + word.slice(1).toLowerCase() : ""))
    .join(" ");
}

export function parseWavPcm16(buffer) {
  if (!buffer) return null;
  const buf = Buffer.isBuffer(buffer)
    ? buffer
    : buffer instanceof Uint8Array
      ? Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength)
      : buffer instanceof ArrayBuffer
        ? Buffer.from(buffer)
        : null;
  if (!buf || buf.length < 12) return null;
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    return null;
  }

  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let pcm = null;

  let offset = 12;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString("ascii", offset, offset + 4);
    const chunkSize = buf.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const isUnknownLen = chunkSize === 0xffffffff;
    const dataEnd = isUnknownLen ? buf.length : Math.min(buf.length, dataStart + chunkSize);

    if (chunkId === "fmt " && dataEnd - dataStart >= 16) {
      audioFormat = buf.readUInt16LE(dataStart);
      channels = buf.readUInt16LE(dataStart + 2);
      sampleRate = buf.readUInt32LE(dataStart + 4);
      bitsPerSample = buf.readUInt16LE(dataStart + 14);
    } else if (chunkId === "data") {
      pcm = buf.subarray(dataStart, dataEnd);
    }

    if (isUnknownLen) break;
    const nextOffset = dataStart + chunkSize + (chunkSize & 1);
    if (nextOffset <= offset) break;
    offset = nextOffset;
  }

  if (audioFormat !== 1 || bitsPerSample !== 16 || channels < 1 || sampleRate < 4000 || !pcm || pcm.length === 0) {
    return null;
  }
  return {
    sampleRate,
    channels,
    pcm: Buffer.from(pcm),
  };
}

function buildAssistantSelectPattern(wyomingName) {
  const slug = String(wyomingName || "p2p-direct-voice")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const escaped = (slug || "p2p_direct_voice").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^select\\..*${escaped}_assistant$`, "i");
}

function buildSatelliteEntityPattern(wyomingName) {
  const slug = String(wyomingName || "p2p-direct-voice")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const escaped = (slug || "p2p_direct_voice").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`^assist_satellite\\..*${escaped}$`, "i");
}

export function parseHaCliArgs(argv) {
  const env = process.env;
  const isSupervisor = Boolean(env.SUPERVISOR_TOKEN && !env.HA_URL);
  const args = {
    room: env.P2P_ROOM || "",
    passphrase: env.P2P_PASSPHRASE || "",
    name: env.P2P_BOT_NAME || "AI",
    relay: env.P2P_RELAY || "",
    wyomingHost: env.WYOMING_HOST || "0.0.0.0",
    wyomingPort: Number(env.WYOMING_PORT || 10700),
    wyomingName: env.WYOMING_NAME || "p2p-direct-voice",
    wyomingArea: env.WYOMING_AREA || "Voice Room",
    uiHost: env.UI_HOST || "0.0.0.0",
    uiPort: Number(env.UI_PORT || 8787),
    haUrl: env.HA_URL || (isSupervisor ? "http://supervisor/core" : ""),
    haToken: env.HA_TOKEN || env.SUPERVISOR_TOKEN || "",
    roomHelper: env.HA_ROOM_HELPER || "input_text.p2p_voice_room_link",
    passphraseHelper: env.HA_PASSPHRASE_HELPER || "input_text.p2p_voice_room_passphrase",
    wakeWordEnabled: env.WAKE_WORD_ENABLED !== "0",
    wakeWordLabel: env.WAKE_WORD_LABEL || "",
    noControlPipeline: env.HA_NO_CONTROL_PIPELINE || "",
    webSearchAgent: env.HA_WEB_SEARCH_AGENT || "",
    stateFile: env.P2P_STATE_FILE !== undefined ? env.P2P_STATE_FILE : resolveDefaultStateFile(),
    timerListEntities: env.HA_TIMER_LIST_ENTITIES
      ? env.HA_TIMER_LIST_ENTITIES.split(",").map((s) => s.trim()).filter(Boolean)
      : [],
    allowedSpeakers: env.ALLOWED_SPEAKERS
      ? env.ALLOWED_SPEAKERS.split(",").map((s) => s.trim()).filter(Boolean)
      : [],
    help: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const f = argv[i];
    const next = argv[i + 1];
    if ((f === "--room" || f === "-r") && next) { args.room = next; i++; }
    else if ((f === "--passphrase" || f === "-p") && next) { args.passphrase = next; i++; }
    else if ((f === "--name" || f === "-n") && next) { args.name = next; i++; }
    else if (f === "--relay" && next) { args.relay = next; i++; }
    else if (f === "--wyoming-host" && next) { args.wyomingHost = next; i++; }
    else if (f === "--wyoming-port" && next) { args.wyomingPort = Number(next); i++; }
    else if (f === "--wyoming-name" && next) { args.wyomingName = next; i++; }
    else if (f === "--area" && next) { args.wyomingArea = next; i++; }
    else if (f === "--ui-host" && next) { args.uiHost = next; i++; }
    else if (f === "--ui-port" && next) { args.uiPort = Number(next); i++; }
    else if (f === "--ha-url" && next) { args.haUrl = next; i++; }
    else if (f === "--ha-token" && next) { args.haToken = next; i++; }
    else if (f === "--room-helper" && next) { args.roomHelper = next; i++; }
    else if (f === "--passphrase-helper" && next) { args.passphraseHelper = next; i++; }
    else if (f === "--no-wake-word") { args.wakeWordEnabled = false; }
    else if (f === "--wake-word-label" && next) { args.wakeWordLabel = next; i++; }
    else if (f === "--no-control-pipeline" && next) { args.noControlPipeline = next; i++; }
    else if (f === "--web-search-agent" && next) { args.webSearchAgent = next; i++; }
    else if (f === "--state-file" && next) { args.stateFile = next; i++; }
    else if (f === "--timer-list-entities" && next) {
      args.timerListEntities = next.split(",").map((s) => s.trim()).filter(Boolean);
      i++;
    } else if (f === "--allowed-speakers" && next) {
      args.allowedSpeakers = next.split(",").map((s) => s.trim()).filter(Boolean);
      i++;
    } else if (f === "--help" || f === "-h") {
      args.help = true;
    }
  }
  return args;
}

/**
 * Lightweight Home Assistant WebSocket API client for watching room-link helpers,
 * subscribing to `timer_list.*` entities, and running text conversation queries (`conversation/process`).
 */
export class HomeAssistantWsClient extends EventEmitter {
  constructor({
    haUrl = "",
    haToken = "",
    roomHelper = "",
    passphraseHelper = "",
    wyomingName = "p2p-direct-voice",
    timerListEntities = [],
    noControlPipeline = "",
    webSearchAgent = "",
  } = {}) {
    super();
    this.haUrl = String(haUrl || "").replace(/\/+$/, "");
    this.haToken = String(haToken || "").trim();
    this.roomHelper = String(roomHelper || "").trim();
    this.passphraseHelper = String(passphraseHelper || "").trim();
    this.wyomingName = String(wyomingName || "p2p-direct-voice").trim() || "p2p-direct-voice";
    this.configuredNoControlPipeline = String(noControlPipeline || "").trim();
    this.configuredWebSearchAgent = String(webSearchAgent || "").trim();
    this._assistantSelectPattern = buildAssistantSelectPattern(this.wyomingName);
    this._satelliteEntityPattern = buildSatelliteEntityPattern(this.wyomingName);
    const cleanedTimerEntities = Array.isArray(timerListEntities)
      ? timerListEntities.map((s) => String(s || "").trim().toLowerCase()).filter(Boolean)
      : [];
    this.timerListAllowlist = cleanedTimerEntities.length > 0 ? new Set(cleanedTimerEntities) : null;

    this.ws = null;
    this.connected = false;
    this.authenticated = false;
    this.nextId = 1;
    this.pending = new Map();
    this._pipelineRuns = new Map(); // id -> { resolve, reject, timer, result }
    this.reconnectTimer = null;
    this.stopped = false;
    this.helperRoomLink = "";
    this.helperPassphrase = "";
    this.assistantSelectEntity = "";
    this.assistantSelectState = "";
    this.assistantSelectOptions = [];
    this.pipelines = [];
    this.noControlPipeline = null; // { id, name, ttsEngine } | null
    this.pipelineId = "";
    this.pipelineName = "";
    this.pipelineTtsEngine = "";
    this.satelliteEntityId = "";
    this.satelliteDeviceId = "";
    this.webSearchAgentId = "";
    this.wakeWordId = "";
    this.wakeWordLabel = "";
    this.wakeWordEntity = "";
    this.timerLists = new Map(); // entityId -> { entityId, friendlyName, sourceLabel, available, supportedFeatures, state }
    this.timerListItems = new Map(); // entityId -> Map<timerId, normalizedTimer>
    this._timerListSubToEntity = new Map(); // subId -> entityId
    this._timerListEntityToSub = new Map(); // entityId -> subId
    this._timerListSubscribing = new Set();
    this.lastError = "";
  }

  isConfigured() {
    return Boolean(this.haUrl && this.haToken);
  }

  _buildWsUrl() {
    if (/^wss?:\/\//i.test(this.haUrl)) {
      return this.haUrl.endsWith("/api/websocket") || this.haUrl.endsWith("/websocket")
        ? this.haUrl
        : `${this.haUrl}/api/websocket`;
    }
    const base = this.haUrl.replace(/^http/i, "ws");
    if (base.endsWith("/core")) {
      // HA Supervisor internal core proxy uses ws://supervisor/core/websocket
      return `${base}/websocket`;
    }
    return `${base}/api/websocket`;
  }

  start() {
    if (!this.isConfigured()) return false;
    this.stopped = false;
    this._connect();
    return true;
  }

  stop() {
    this.stopped = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connected = false;
    this.authenticated = false;
    this._clearTimerListState(false);
    this._abortPipelineRuns("Home Assistant client stopped");
    for (const { reject, timer } of this.pending.values()) {
      if (timer) clearTimeout(timer);
      reject(new Error("Home Assistant client stopped"));
    }
    this.pending.clear();
  }

  _abortPipelineRuns(reason) {
    for (const run of this._pipelineRuns.values()) {
      if (run.timer) clearTimeout(run.timer);
      run.reject(new Error(reason));
    }
    this._pipelineRuns.clear();
  }

  _clearTimerListState(emitUpdate = false) {
    let hadTimers = false;
    if (emitUpdate) {
      for (const map of this.timerListItems.values()) {
        if (map.size > 0) {
          hadTimers = true;
          break;
        }
      }
    }
    this._timerListSubToEntity.clear();
    this._timerListEntityToSub.clear();
    this._timerListSubscribing.clear();
    this.timerListItems.clear();
    this.timerLists.clear();
    if (emitUpdate && hadTimers) {
      this.emit("timerListUpdated", { entityId: "", type: "reset", timers: [] });
    }
  }

  _connect() {
    if (this.stopped || !this.isConfigured()) return;
    const wsUrl = this._buildWsUrl();
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.on("open", () => {
      this.connected = true;
      this.lastError = "";
    });

    ws.on("message", (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString("utf8"));
      } catch {
        return;
      }
      this._handleMessage(msg);
    });

    ws.on("error", (err) => {
      this.lastError = err?.message || String(err);
      this.emit("status", this.getStatus());
    });

    ws.on("close", () => {
      this.connected = false;
      this.authenticated = false;
      this.ws = null;
      this._clearTimerListState(!this.stopped);
      this._abortPipelineRuns("Home Assistant WebSocket disconnected");
      this.emit("status", this.getStatus());
      if (!this.stopped) {
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this._connect();
        }, 5000);
      }
    });
  }

  _handleMessage(msg) {
    if (msg.type === "auth_required") {
      this.ws?.send(JSON.stringify({ type: "auth", access_token: this.haToken }));
      return;
    }
    if (msg.type === "auth_invalid") {
      this.lastError = msg.message || "Home Assistant auth_invalid";
      this.authenticated = false;
      this.emit("status", this.getStatus());
      return;
    }
    if (msg.type === "auth_ok") {
      this.authenticated = true;
      this.lastError = "";
      this.emit("status", this.getStatus());
      this._bootstrapHelpers().catch((err) => {
        this.lastError = err?.message || String(err);
        this.emit("status", this.getStatus());
      });
      return;
    }
    if (msg.type === "result" && msg.id != null) {
      const waiter = this.pending.get(msg.id);
      if (waiter) {
        this.pending.delete(msg.id);
        if (waiter.timer) clearTimeout(waiter.timer);
        if (msg.success) waiter.resolve(msg.result);
        else {
          const err = new Error(msg.error?.message || "HA WS call failed");
          if (msg.error?.code) err.code = String(msg.error.code);
          waiter.reject(err);
        }
      }
      return;
    }
    if (msg.type === "event" && msg.id != null && this._pipelineRuns.has(msg.id)) {
      this._handlePipelineRunEvent(msg.id, msg.event);
      return;
    }
    if (msg.type === "event" && msg.id != null && this._timerListSubToEntity.has(msg.id)) {
      const entityId = this._timerListSubToEntity.get(msg.id);
      this._handleTimerListEvent(entityId, msg.event);
      return;
    }
    if (msg.type === "event" && msg.event?.event_type === "p2p_voice_send_chat") {
      const d = msg.event.data || {};
      const message = String(d.message ?? d.text ?? "").trim();
      const title = String(d.title ?? "").trim();
      if (message) {
        this.emit("chatMessageRequested", { message, title });
      }
      return;
    }
    if (msg.type === "event" && msg.event?.event_type === "state_changed") {
      const d = msg.event.data || {};
      const entityId = d.entity_id;
      const newVal = String(d.new_state?.state ?? "").trim();
      const cleaned = /^(unknown|unavailable|none|off)$/i.test(newVal) ? "" : newVal;
      if (entityId === this.roomHelper) {
        if (cleaned !== this.helperRoomLink) {
          this.helperRoomLink = cleaned;
          this.emit("roomHelperChanged", {
            roomLink: this.helperRoomLink,
            passphrase: this.helperPassphrase,
          });
        }
      } else if (this.passphraseHelper && entityId === this.passphraseHelper) {
        if (cleaned !== this.helperPassphrase) {
          this.helperPassphrase = cleaned;
          if (this.helperRoomLink) {
            this.emit("roomHelperChanged", {
              roomLink: this.helperRoomLink,
              passphrase: this.helperPassphrase,
            });
          }
        }
      } else if (
        (this.assistantSelectEntity && entityId === this.assistantSelectEntity) ||
        this._assistantSelectPattern.test(String(entityId || ""))
      ) {
        this.assistantSelectEntity = entityId;
        this.assistantSelectState = cleaned;
        if (Array.isArray(d.new_state?.attributes?.options)) {
          this.assistantSelectOptions = d.new_state.attributes.options
            .map((o) => String(o ?? "").trim())
            .filter(Boolean);
        }
        this.refreshWakeWordInfo({ skipGetStates: true }).catch(() => {});
      } else if (this._satelliteEntityPattern.test(String(entityId || ""))) {
        if (entityId !== this.satelliteEntityId) {
          this.satelliteEntityId = entityId;
          this.satelliteDeviceId = "";
          this._resolveSatelliteDeviceId().catch(() => {});
        }
      } else if (this._matchesWebSearchAgent(entityId, d.new_state)) {
        if (!d.new_state) {
          if (this.webSearchAgentId === entityId) this.webSearchAgentId = "";
        } else {
          this.webSearchAgentId = entityId;
        }
      } else if (this._isTimerListAllowed(entityId)) {
        const oldRaw = String(d.old_state?.state ?? "").trim();
        const wasAvailable = Boolean(d.old_state) && !/^(unavailable|unknown)$/i.test(oldRaw);
        if (!d.new_state) {
          this._unsubscribeTimerList(entityId, { clearItems: true });
          this.timerLists.delete(entityId);
        } else {
          const meta = this._upsertTimerListMeta(entityId, d.new_state);
          if (!meta.available) {
            this._unsubscribeTimerList(entityId, { clearItems: true });
          } else if (!wasAvailable || !this._timerListEntityToSub.has(entityId)) {
            this._unsubscribeTimerList(entityId, { clearItems: false });
            this._subscribeTimerList(entityId).catch(() => {});
          } else {
            this.emit("timerListUpdated", { entityId, type: "meta", timers: this.getTimerListTimers() });
          }
        }
      }
    }
  }

  call(type, extra = {}, { timeoutMs = 0, onId = null } = {}) {
    return new Promise((resolve, reject) => {
      if (!this.ws || !this.authenticated || this.ws.readyState !== 1) {
        reject(new Error("Home Assistant WebSocket not connected"));
        return;
      }
      const id = this.nextId++;
      if (typeof onId === "function") {
        onId(id);
      }
      let timer = null;
      if (timeoutMs > 0) {
        timer = setTimeout(() => {
          if (this.pending.delete(id)) {
            reject(new Error(`HA WS call "${type}" timed out`));
          }
        }, timeoutMs);
        timer.unref?.();
      }
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, type, ...extra }));
    });
  }

  _matchesWebSearchAgent(entityId, stateObj) {
    const eid = String(entityId || "").trim();
    if (!eid.startsWith("conversation.")) return false;
    const friendlyName = String(stateObj?.attributes?.friendly_name || "").trim();
    if (this.configuredWebSearchAgent) {
      const cfg = this.configuredWebSearchAgent.toLowerCase();
      return eid.toLowerCase() === cfg || friendlyName.toLowerCase() === cfg;
    }
    return WEB_SEARCH_AGENT_RE.test(eid) || WEB_SEARCH_AGENT_RE.test(friendlyName);
  }

  async refreshWebSearchAgent() {
    if (!this.authenticated) return this.webSearchAgentId;
    try {
      const states = await this.call("get_states", {}, { timeoutMs: 4000 });
      if (Array.isArray(states)) {
        let found = "";
        for (const st of states) {
          if (this._matchesWebSearchAgent(st?.entity_id, st)) {
            found = st.entity_id;
            break;
          }
        }
        this.webSearchAgentId = found;
      }
    } catch {
      // Best-effort lookup
    }
    return this.webSearchAgentId;
  }

  _isTimerListAllowed(entityId) {
    const eid = String(entityId || "").trim();
    if (!eid.startsWith("timer_list.")) return false;
    if (!this.timerListAllowlist) return true;
    return this.timerListAllowlist.has(eid.toLowerCase());
  }

  _upsertTimerListMeta(entityId, stateObj) {
    const rawState = String(stateObj?.state ?? "").trim();
    const available = Boolean(stateObj) && !/^(unavailable|unknown)$/i.test(rawState);
    const attrs = stateObj?.attributes || {};
    const friendlyName = String(attrs.friendly_name || "").trim();
    const sourceLabel = formatTimerListSourceLabel(entityId, friendlyName);
    const supportedFeatures = Number(attrs.supported_features) || 0;
    const meta = {
      entityId,
      friendlyName,
      sourceLabel,
      available,
      supportedFeatures,
      state: rawState,
    };
    this.timerLists.set(entityId, meta);
    const existing = this.timerListItems.get(entityId);
    if (existing) {
      for (const item of existing.values()) {
        item.sourceLabel = sourceLabel;
        item.supportedFeatures = supportedFeatures;
      }
    }
    return meta;
  }

  async _subscribeTimerList(entityId) {
    if (!this.authenticated || !this._isTimerListAllowed(entityId)) return false;
    if (this._timerListEntityToSub.has(entityId) || this._timerListSubscribing.has(entityId)) {
      return true;
    }
    this._timerListSubscribing.add(entityId);
    let subId = null;
    try {
      await this.call(
        "timer_list/item/subscribe",
        { entity_id: entityId },
        {
          timeoutMs: 4000,
          onId: (id) => {
            subId = id;
            this._timerListSubToEntity.set(id, entityId);
            this._timerListEntityToSub.set(entityId, id);
          },
        }
      );
      return true;
    } catch {
      if (subId != null) {
        this._timerListSubToEntity.delete(subId);
        if (this._timerListEntityToSub.get(entityId) === subId) {
          this._timerListEntityToSub.delete(entityId);
        }
      }
      return false;
    } finally {
      this._timerListSubscribing.delete(entityId);
    }
  }

  _unsubscribeTimerList(entityId, { clearItems = true } = {}) {
    const subId = this._timerListEntityToSub.get(entityId);
    if (subId != null) {
      this._timerListEntityToSub.delete(entityId);
      this._timerListSubToEntity.delete(subId);
      if (this.authenticated && this.ws && this.ws.readyState === 1) {
        this.call("unsubscribe_events", { subscription: subId }, { timeoutMs: 2000 }).catch(() => {});
      }
    }
    if (clearItems) {
      const hadItems = (this.timerListItems.get(entityId)?.size || 0) > 0;
      this.timerListItems.delete(entityId);
      if (hadItems) {
        this.emit("timerListUpdated", { entityId, type: "cleared", timers: this.getTimerListTimers() });
      }
    }
  }

  _handleTimerListEvent(entityId, ev) {
    if (!ev || typeof ev !== "object") return;
    const meta = this.timerLists.get(entityId) || {
      entityId,
      friendlyName: "",
      sourceLabel: formatTimerListSourceLabel(entityId),
      available: true,
      supportedFeatures: 0,
    };

    if (ev.type === "timers" && Array.isArray(ev.timers)) {
      const map = new Map();
      for (const raw of ev.timers) {
        const status = String(raw?.status || "").trim().toLowerCase();
        if (status !== "active" && status !== "paused") continue;
        const norm = normalizeTimerListItem(raw, meta);
        if (norm) map.set(norm.id, norm);
      }
      this.timerListItems.set(entityId, map);
      this.emit("timerListUpdated", { entityId, type: "timers", timers: this.getTimerListTimers() });
      return;
    }

    if (ev.type === "change" && ev.timer) {
      let map = this.timerListItems.get(entityId);
      if (!map) {
        map = new Map();
        this.timerListItems.set(entityId, map);
      }
      const eventType = String(ev.event_type || "").trim().toLowerCase();
      const raw = ev.timer;
      const tid = String(raw?.timer_id || raw?.id || "").trim();
      const status = String(raw?.status || "").trim().toLowerCase();
      const isInactive =
        eventType === "finished" ||
        eventType === "cancelled" ||
        eventType === "removed" ||
        (Boolean(status) && status !== "active" && status !== "paused");

      if (isInactive) {
        const prev = tid ? map.get(tid) : null;
        if (tid) map.delete(tid);
        const item = prev ||
          normalizeTimerListItem({ ...raw, status: "active" }, meta) || {
            id: tid,
            name: String(raw?.name || "").trim() || formatTimerDurationLabel(raw?.created_duration),
            source: "timer_list",
            entityId,
            sourceLabel: meta.sourceLabel,
            supportedFeatures: meta.supportedFeatures,
          };
        this.emit("timerListUpdated", {
          entityId,
          type: "change",
          eventType,
          timer: item,
          timers: this.getTimerListTimers(),
        });
        if (eventType === "finished") {
          this.emit("timerListFinished", { entityId, timer: item });
        }
        return;
      }

      const norm = normalizeTimerListItem(raw, meta);
      if (norm) {
        map.set(norm.id, norm);
      }
      this.emit("timerListUpdated", {
        entityId,
        type: "change",
        eventType,
        timer: norm,
        delta: ev.delta,
        timers: this.getTimerListTimers(),
      });
    }
  }

  async _bootstrapHelpers() {
    await this.call("subscribe_events", { event_type: "state_changed" });
    await this.call("subscribe_events", { event_type: "p2p_voice_send_chat" }, { timeoutMs: 4000 }).catch(() => {});
    const states = await this.call("get_states");
    const availableTimerLists = [];
    if (Array.isArray(states)) {
      for (const st of states) {
        const val = String(st.state ?? "").trim();
        const cleaned = /^(unknown|unavailable|none|off)$/i.test(val) ? "" : val;
        if (this.roomHelper && st.entity_id === this.roomHelper) {
          this.helperRoomLink = cleaned;
        } else if (this.passphraseHelper && st.entity_id === this.passphraseHelper) {
          this.helperPassphrase = cleaned;
        } else if (this._assistantSelectPattern.test(String(st.entity_id || ""))) {
          this.assistantSelectEntity = st.entity_id;
          this.assistantSelectState = cleaned;
          if (Array.isArray(st?.attributes?.options)) {
            this.assistantSelectOptions = st.attributes.options
              .map((o) => String(o ?? "").trim())
              .filter(Boolean);
          }
        } else if (this._satelliteEntityPattern.test(String(st.entity_id || ""))) {
          this.satelliteEntityId = st.entity_id;
        } else if (this._matchesWebSearchAgent(st.entity_id, st)) {
          this.webSearchAgentId = st.entity_id;
        } else if (this._isTimerListAllowed(st.entity_id)) {
          const meta = this._upsertTimerListMeta(st.entity_id, st);
          if (meta.available) {
            availableTimerLists.push(st.entity_id);
          }
        }
      }
      if (this.helperRoomLink) {
        this.emit("roomHelperChanged", {
          roomLink: this.helperRoomLink,
          passphrase: this.helperPassphrase,
        });
      }
    }
    await this.refreshWakeWordInfo({ skipGetStates: true });
    if (availableTimerLists.length > 0) {
      await Promise.allSettled(availableTimerLists.map((eid) => this._subscribeTimerList(eid)));
    }
    this.emit("bootstrapped");
  }

  async refreshWakeWordInfo({ skipGetStates = false } = {}) {
    if (!this.authenticated) return null;
    try {
      if (!skipGetStates) {
        const states = await this.call("get_states", {}, { timeoutMs: 4000 });
        if (Array.isArray(states)) {
          for (const st of states) {
            const eid = String(st?.entity_id || "");
            if (this._assistantSelectPattern.test(eid)) {
              const val = String(st.state ?? "").trim();
              this.assistantSelectEntity = st.entity_id;
              this.assistantSelectState = /^(unknown|unavailable|none|off)$/i.test(val) ? "" : val;
              if (Array.isArray(st?.attributes?.options)) {
                this.assistantSelectOptions = st.attributes.options
                  .map((o) => String(o ?? "").trim())
                  .filter(Boolean);
              }
            } else if (this._satelliteEntityPattern.test(eid)) {
              if (this.satelliteEntityId !== st.entity_id) {
                this.satelliteEntityId = st.entity_id;
                this.satelliteDeviceId = "";
              }
            }
          }
        }
      }

      if (this.satelliteEntityId && !this.satelliteDeviceId) {
        await this._resolveSatelliteDeviceId();
      }

      const res = await this.call("assist_pipeline/pipeline/list", {}, { timeoutMs: 4000 });
      const pipelines = Array.isArray(res?.pipelines) ? res.pipelines : [];
      const preferredId = String(res?.preferred_pipeline || "").trim();
      this.pipelines = pipelines.map((p) => ({
        id: String(p?.id || "").trim(),
        name: String(p?.name || "").trim(),
        ttsEngine: String(p?.tts_engine || "").trim(),
        wakeWordId: String(p?.wake_word_id || "").trim(),
        wakeWordEntity: String(p?.wake_word_entity || "").trim(),
      }));

      let resolvedNoControl = null;
      if (this.configuredNoControlPipeline) {
        const target = this.configuredNoControlPipeline.toLowerCase();
        resolvedNoControl =
          this.pipelines.find((p) => p.name.toLowerCase() === target) ||
          this.pipelines.find((p) => p.id.toLowerCase() === target) ||
          null;
      } else {
        resolvedNoControl = this.pipelines.find((p) => NO_CONTROL_PIPELINE_RE.test(p.name)) || null;
      }
      this.noControlPipeline = resolvedNoControl
        ? { id: resolvedNoControl.id, name: resolvedNoControl.name, ttsEngine: resolvedNoControl.ttsEngine }
        : null;

      if (pipelines.length === 0) return null;

      const selector = String(this.assistantSelectState || "").trim();
      let active = null;
      if (selector && selector.toLowerCase() !== "preferred") {
        const lowerSel = selector.toLowerCase();
        active =
          pipelines.find((p) => String(p?.name || "").trim().toLowerCase() === lowerSel) ||
          pipelines.find((p) => String(p?.id || "").trim().toLowerCase() === lowerSel) ||
          null;
      }
      if (!active && preferredId) {
        active = pipelines.find((p) => p?.id === preferredId) || null;
      }
      if (!active) {
        active = pipelines[0] || null;
      }
      if (!active) return null;

      const pipelineId = String(active.id || "").trim();
      const pipelineName = String(active.name || "").trim();
      const pipelineTtsEngine = String(active.tts_engine || "").trim();
      const wakeWordId = String(active.wake_word_id || "").trim();
      const wakeWordEntity = String(active.wake_word_entity || "").trim();
      const wakeWordLabel = formatWakeWordLabel(wakeWordId);

      const changed =
        pipelineId !== this.pipelineId ||
        pipelineName !== this.pipelineName ||
        pipelineTtsEngine !== this.pipelineTtsEngine ||
        wakeWordId !== this.wakeWordId ||
        wakeWordLabel !== this.wakeWordLabel ||
        wakeWordEntity !== this.wakeWordEntity;

      this.pipelineId = pipelineId;
      this.pipelineName = pipelineName;
      this.pipelineTtsEngine = pipelineTtsEngine;
      this.wakeWordId = wakeWordId;
      this.wakeWordEntity = wakeWordEntity;
      this.wakeWordLabel = wakeWordLabel;

      const info = {
        pipelineId: this.pipelineId,
        pipelineName: this.pipelineName,
        pipelineTtsEngine: this.pipelineTtsEngine,
        wakeWordId: this.wakeWordId,
        wakeWordLabel: this.wakeWordLabel,
        wakeWordEntity: this.wakeWordEntity,
        assistantSelectEntity: this.assistantSelectEntity,
        satelliteEntityId: this.satelliteEntityId,
        satelliteDeviceId: this.satelliteDeviceId,
        noControlPipeline: this.noControlPipeline,
      };
      if (changed) {
        this.emit("wakeWordInfoChanged", info);
      }
      return info;
    } catch {
      // Best-effort: older/mock HA instances without assist_pipeline/pipeline/list stay unaffected
      return null;
    }
  }

  async setAssistantPipeline(optionName) {
    const opt = String(optionName || "").trim();
    if (!opt) throw new Error("Pipeline option name is required");
    if (!this.assistantSelectEntity) throw new Error("Assistant select entity not discovered");
    await this.call("call_service", {
      domain: "select",
      service: "select_option",
      target: { entity_id: this.assistantSelectEntity },
      service_data: { option: opt },
    });
    this.assistantSelectState = opt;
    return true;
  }

  async _resolveSatelliteDeviceId() {
    if (!this.authenticated || !this.satelliteEntityId) return "";
    try {
      const reg = await this.call(
        "config/entity_registry/get",
        { entity_id: this.satelliteEntityId },
        { timeoutMs: 3000 }
      );
      if (reg && typeof reg.device_id === "string" && reg.device_id.trim()) {
        this.satelliteDeviceId = reg.device_id.trim();
      }
      return this.satelliteDeviceId;
    } catch {
      return this.satelliteDeviceId;
    }
  }

  _handlePipelineRunEvent(id, ev) {
    const run = this._pipelineRuns.get(id);
    if (!run || !ev || typeof ev !== "object") return;
    const type = String(ev.type || "").trim();
    const data = ev.data || {};
    if (type === "intent-end") {
      const out = data.intent_output || {};
      const speech =
        out?.response?.speech?.plain?.speech ||
        out?.response?.speech?.ssml?.speech ||
        "";
      run.result.text = String(speech || "").trim();
      run.result.conversationId = out?.conversation_id || run.result.conversationId || null;
      run.result.responseType = String(out?.response?.response_type || "");
    } else if (type === "tts-end") {
      const ttsOut = data.tts_output || {};
      run.result.ttsUrl = String(ttsOut.url || "").trim();
      run.result.ttsMediaId = String(ttsOut.media_id || "").trim();
      run.result.ttsMimeType = String(ttsOut.mime_type || "").trim();
      run.result.ttsToken = String(ttsOut.token || "").trim();
    } else if (type === "error") {
      const code = String(data.code || "pipeline_error");
      const message = String(data.message || code);
      const err = new Error(message);
      err.code = code;
      if (run.timer) clearTimeout(run.timer);
      this._pipelineRuns.delete(id);
      run.reject(err);
    } else if (type === "run-end") {
      if (run.timer) clearTimeout(run.timer);
      this._pipelineRuns.delete(id);
      run.resolve(run.result);
    }
  }

  async _executePipelineOnce(cleanText, { endStage, conversationId, timeoutMs, pipelineId = "" }) {
    const payload = {
      start_stage: "intent",
      end_stage: endStage,
      input: { text: cleanText },
    };
    const effectivePipelineId = String(pipelineId || this.pipelineId || "").trim();
    if (effectivePipelineId) payload.pipeline = effectivePipelineId;
    if (conversationId) payload.conversation_id = conversationId;
    if (this.satelliteDeviceId) payload.device_id = this.satelliteDeviceId;

    let runId = null;
    let streamResolve;
    let streamReject;
    const streamPromise = new Promise((resolve, reject) => {
      streamResolve = resolve;
      streamReject = reject;
    });

    try {
      await this.call("assist_pipeline/run", payload, {
        timeoutMs: Math.min(timeoutMs || 45000, 2500),
        onId: (id) => {
          runId = id;
          this._pipelineRuns.set(id, {
            resolve: streamResolve,
            reject: streamReject,
            timer: null,
            result: {
              text: "",
              conversationId: conversationId || null,
              responseType: "",
              ttsUrl: "",
              ttsMediaId: "",
              ttsMimeType: "",
              ttsToken: "",
            },
          });
        },
      });
    } catch (err) {
      if (runId != null) {
        const run = this._pipelineRuns.get(runId);
        if (run?.timer) clearTimeout(run.timer);
        this._pipelineRuns.delete(runId);
      }
      err._pipelineAckFailed = true;
      throw err;
    }

    if (runId != null && this._pipelineRuns.has(runId) && timeoutMs > 0) {
      const run = this._pipelineRuns.get(runId);
      run.timer = setTimeout(() => {
        if (this._pipelineRuns.delete(runId)) {
          streamReject(new Error("HA assist_pipeline/run timed out"));
        }
      }, timeoutMs);
      run.timer.unref?.();
    }
    return streamPromise;
  }

  async runTextPipeline(
    text,
    {
      conversationId = null,
      speak = true,
      timeoutMs = 45000,
      pipelineIdOverride = "",
      ttsEngineOverride = undefined,
    } = {}
  ) {
    const clean = String(text || "").trim();
    if (!clean) throw new Error("Question is empty");
    const forcedPipelineId = String(pipelineIdOverride || "").trim();
    const effectiveTtsEngine =
      ttsEngineOverride !== undefined ? String(ttsEngineOverride || "").trim() : this.pipelineTtsEngine;
    let endStage = Boolean(speak && effectiveTtsEngine) ? "tts" : "intent";
    let activeConvId = conversationId || null;

    const isUnknownCmd = (err) =>
      err?.code === "unknown_command" ||
      (err?._pipelineAckFailed && /unknown command|timed out/i.test(String(err?.message || "")));
    const isTtsError = (err) => {
      const code = String(err?.code || "").toLowerCase();
      const msg = String(err?.message || "").toLowerCase();
      return (
        code === "tts-not-configured" ||
        code === "tts-failed" ||
        code.startsWith("tts-") ||
        /tts[-_\s]*(not[-_\s]*configured|failed)/i.test(msg)
      );
    };
    const isThinkingSessionError = (err) =>
      /thinking|signature|block_binding/i.test(`${err?.code || ""} ${err?.message || ""}`);

    let retriedWithoutTts = false;
    let retriedFreshConv = false;

    while (true) {
      try {
        return await this._executePipelineOnce(clean, {
          endStage,
          conversationId: activeConvId,
          timeoutMs,
          pipelineId: forcedPipelineId,
        });
      } catch (err) {
        if (!forcedPipelineId && isUnknownCmd(err)) {
          return this.askConversation(clean, { conversationId: activeConvId });
        }
        if (endStage === "tts" && !retriedWithoutTts && isTtsError(err)) {
          retriedWithoutTts = true;
          endStage = "intent";
          continue;
        }
        if (activeConvId && !retriedFreshConv && isThinkingSessionError(err)) {
          retriedFreshConv = true;
          activeConvId = null;
          continue;
        }
        throw err;
      }
    }
  }

  _buildHttpBaseUrl() {
    if (!this.haUrl) return "";
    return this.haUrl
      .replace(/^wss:\/\//i, "https://")
      .replace(/^ws:\/\//i, "http://")
      .replace(/\/api\/websocket$/i, "")
      .replace(/\/websocket$/i, "")
      .replace(/\/+$/, "");
  }

  async fetchHttpBytes(relativeOrFullUrl, { timeoutMs = 15000 } = {}) {
    const raw = String(relativeOrFullUrl || "").trim();
    if (!raw) throw new Error("URL is required");
    let targetUrl = raw;
    if (!/^https?:\/\//i.test(raw)) {
      const base = this._buildHttpBaseUrl();
      if (!base) throw new Error("Home Assistant HTTP base URL is not configured");
      targetUrl = raw.startsWith("/") ? `${base}${raw}` : `${base}/${raw}`;
    }
    const res = await fetch(targetUrl, {
      method: "GET",
      headers: this.haToken ? { Authorization: `Bearer ${this.haToken}` } : {},
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`HA HTTP GET failed (HTTP ${res.status})`);
    }
    const arr = await res.arrayBuffer();
    return Buffer.from(arr);
  }

  async announceSatelliteMedia(mediaId, { preannounce = false } = {}) {
    const mid = String(mediaId || "").trim();
    if (!mid) throw new Error("mediaId is required");
    if (!this.satelliteEntityId) throw new Error("Satellite entity ID not discovered");
    await this.call("call_service", {
      domain: "assist_satellite",
      service: "announce",
      target: { entity_id: this.satelliteEntityId },
      service_data: {
        media_id: mid,
        preannounce: Boolean(preannounce),
      },
    });
    return true;
  }

  async askConversation(text, { conversationId = null, agentId = "", timeoutMs = 45000 } = {}) {
    const payload = { text: String(text || "").trim() };
    if (conversationId) payload.conversation_id = conversationId;
    const cleanAgentId = String(agentId || "").trim();
    if (cleanAgentId) payload.agent_id = cleanAgentId;
    const res = await this.call("conversation/process", payload, { timeoutMs });
    const speech =
      res?.response?.speech?.plain?.speech ||
      res?.response?.speech?.ssml?.speech ||
      "";
    return {
      text: String(speech || "").trim(),
      conversationId: res?.conversation_id || conversationId || null,
      responseType: res?.response?.response_type || "",
    };
  }

  async setRoomHelperValue(roomLink) {
    if (!this.authenticated || !this.roomHelper) return false;
    await this.call("call_service", {
      domain: "input_text",
      service: "set_value",
      service_data: {
        entity_id: this.roomHelper,
        value: String(roomLink || "").slice(0, 255),
      },
    });
    return true;
  }

  async _callTimerListService(service, entityId, serviceData = {}) {
    const eid = String(entityId || "").trim();
    if (!eid) throw new Error("timer_list entityId is required");
    await this.call("call_service", {
      domain: "timer_list",
      service,
      target: { entity_id: eid },
      service_data: serviceData,
    });
    return true;
  }

  async createTimerListTimer(entityId, { name = "", duration } = {}) {
    const normalizedDuration = normalizeServiceDuration(duration);
    const serviceData = { duration: normalizedDuration };
    const cleanName = String(name || "").trim();
    if (cleanName) serviceData.name = cleanName;
    return this._callTimerListService("create_timer", entityId, serviceData);
  }

  async pauseTimerListTimer(entityId, timerId) {
    const tid = String(timerId || "").trim();
    if (!tid) throw new Error("timerId is required");
    return this._callTimerListService("pause_timer", entityId, { timer_id: tid });
  }

  async unpauseTimerListTimer(entityId, timerId) {
    const tid = String(timerId || "").trim();
    if (!tid) throw new Error("timerId is required");
    return this._callTimerListService("unpause_timer", entityId, { timer_id: tid });
  }

  async addTimerListTime(entityId, timerId, duration = 60) {
    const tid = String(timerId || "").trim();
    if (!tid) throw new Error("timerId is required");
    const normalizedDuration = normalizeServiceDuration(duration);
    return this._callTimerListService("add_time", entityId, {
      timer_id: tid,
      duration: normalizedDuration,
    });
  }

  async subtractTimerListTime(entityId, timerId, duration = 60) {
    const tid = String(timerId || "").trim();
    if (!tid) throw new Error("timerId is required");
    const normalizedDuration = normalizeServiceDuration(duration);
    return this._callTimerListService("subtract_time", entityId, {
      timer_id: tid,
      duration: normalizedDuration,
    });
  }

  async cancelTimerListTimer(entityId, timerId) {
    const tid = String(timerId || "").trim();
    if (!tid) throw new Error("timerId is required");
    return this._callTimerListService("cancel_timer", entityId, { timer_id: tid });
  }

  getTimerLists() {
    return Array.from(this.timerLists.values())
      .map((m) => ({
        entityId: m.entityId,
        friendlyName: m.friendlyName,
        sourceLabel: m.sourceLabel,
        available: m.available,
        supportedFeatures: m.supportedFeatures,
      }))
      .sort((a, b) => (a.sourceLabel || a.entityId).localeCompare(b.sourceLabel || b.entityId));
  }

  getTimerListTimers(nowMs = Date.now()) {
    const out = [];
    for (const map of this.timerListItems.values()) {
      for (const t of map.values()) {
        out.push({
          ...t,
          remainingSec: t.paused
            ? t.remainingSec
            : Math.max(0, Math.ceil((t.endsAtMs - nowMs) / 1000)),
        });
      }
    }
    return out;
  }

  getStatus() {
    return {
      configured: this.isConfigured(),
      connected: this.connected,
      authenticated: this.authenticated,
      roomHelper: this.roomHelper,
      passphraseHelper: this.passphraseHelper,
      helperRoomLink: this.helperRoomLink,
      error: this.lastError,
    };
  }
}

/**
 * Orchestrates P2PBot + VoiceRoomMixer + WyomingSatelliteServer + HomeAssistantWsClient
 * + Tiny Flat Metro Control Panel UI.
 */
export class HomeAssistantVoiceAssistant extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = {
      name: options.name || "Home Assistant",
      relay: options.relay || "",
      wyomingHost: options.wyomingHost || "0.0.0.0",
      wyomingPort: Number(options.wyomingPort ?? 10700),
      wyomingName: options.wyomingName || "p2p-direct-voice",
      wyomingArea: options.wyomingArea || "Voice Room",
      uiHost: options.uiHost || "0.0.0.0",
      uiPort: Number(options.uiPort ?? 8787),
      haUrl: options.haUrl || "",
      haToken: options.haToken || "",
      roomHelper: options.roomHelper || "input_text.p2p_voice_room_link",
      passphraseHelper: options.passphraseHelper || "input_text.p2p_voice_room_passphrase",
      wakeWordEnabled: options.wakeWordEnabled !== false,
      wakeWordLabel: options.wakeWordLabel || "",
      noControlPipeline: options.noControlPipeline || "",
      webSearchAgent: options.webSearchAgent || "",
      stateFile: options.stateFile !== undefined ? String(options.stateFile || "") : "",
      timerListEntities: Array.isArray(options.timerListEntities) ? options.timerListEntities : [],
      allowedSpeakers: Array.isArray(options.allowedSpeakers) ? options.allowedSpeakers : [],
      wasmPath: options.wasmPath,
    };

    this.bot = null;
    this.mixer = null;
    this.currentRoomLink = "";
    this.currentPassphrase = "";
    this.roomState = "disconnected"; // disconnected | connecting | connected | error
    this.roomError = "";
    this.controlMsgId = null;
    this._roomConnectedAtMs = 0;

    this.wakeWordEnabled = this.options.wakeWordEnabled;
    this.pipelineName = "";
    this.wakeWordId = "";
    this.wakeWordLabel = String(this.options.wakeWordLabel || "").trim();
    this.entityControlsDisabled = false;
    this.previousPipelineName = "";
    this._wakeEnabledBeforeLock = null;
    this._enforcingLock = false;
    this._loadPersistedState();
    if (this.entityControlsDisabled) {
      this._wakeEnabledBeforeLock = this.wakeWordEnabled;
    }
    this.muted = false;
    this.activeTimers = new Map(); // id -> { id, name, totalSeconds, endsAtMs, paused, remainingSec, commandText }
    this.recentLog = []; // [{ ts, kind, speaker, text }]
    this.lastTranscript = "";
    this.lastReply = "";
    this.lastSpeaker = "";
    this._currentVoiceTranscript = "";
    this._pendingVoiceMsgId = null;
    this._voiceTurnReplyPosted = false;
    this.conversationId = null;
    this._awaitingAudioDoneForWyoming = false;
    this._textThinkingCount = 0;
    this.audioStats = {
      lastRms: 0,
      peakRms: 0,
      activeFrames: 0,
      silenceFrames: 0,
      underrunCount: 0,
      bufferedFrames: 0,
    };

    this.wyoming = new WyomingSatelliteServer({
      host: this.options.wyomingHost,
      port: this.options.wyomingPort,
      name: this.options.wyomingName,
      area: this.options.wyomingArea,
      wakeWordEnabled: this.entityControlsDisabled ? false : this.wakeWordEnabled,
    });
    this._wireWyomingEvents();

    this.haClient = new HomeAssistantWsClient({
      haUrl: this.options.haUrl,
      haToken: this.options.haToken,
      roomHelper: this.options.roomHelper,
      passphraseHelper: this.options.passphraseHelper,
      wyomingName: this.options.wyomingName,
      timerListEntities: this.options.timerListEntities,
      noControlPipeline: this.options.noControlPipeline,
      webSearchAgent: this.options.webSearchAgent,
    });
    this.haClient.on("roomHelperChanged", ({ roomLink, passphrase }) => {
      if (roomLink) {
        if (roomLink !== this.currentRoomLink || passphrase !== this.currentPassphrase) {
          this.connectRoom(roomLink, passphrase).catch((err) => {
            this._pushLog("error", "HA Helper", err.message);
          });
        }
      } else if (this.currentRoomLink) {
        this.disconnectRoom().catch(() => {});
      }
    });
    this.haClient.on("wakeWordInfoChanged", ({ pipelineName, wakeWordId, wakeWordLabel }) => {
      const prevWakeWordId = this.wakeWordId;
      this.pipelineName = pipelineName || "";
      this.wakeWordId = wakeWordId || "";
      this.wakeWordLabel = wakeWordLabel || String(this.options.wakeWordLabel || "").trim();
      if (this.entityControlsDisabled) {
        this._enforceEntityControlsLock({ actor: "Startup" }).catch(() => {});
      }
      this.syncChatCard(false);
      if (
        this.wakeWordEnabled &&
        (!this.entityControlsDisabled || this.haClient.noControlPipeline) &&
        this.wyoming.isReady() &&
        this.wyoming.pipelineMode === "wake" &&
        prevWakeWordId &&
        this.wakeWordId !== prevWakeWordId
      ) {
        this.wyoming.startWakeListening();
      }
    });
    this.haClient.on("bootstrapped", () => {
      if (this.entityControlsDisabled) {
        this._enforceEntityControlsLock({ actor: "Startup" }).catch(() => {});
      }
    });
    this.haClient.on("timerListUpdated", () => {
      const hasActiveTimers = this.getAllActiveTimers().length > 0;
      this.syncChatCard(hasActiveTimers);
    });
    this.haClient.on("timerListFinished", ({ timer }) => {
      const label = timer?.name || "Timer";
      const src = timer?.sourceLabel ? ` (${timer.sourceLabel})` : "";
      this._pushLog("timer", "Timer", `Finished "${label}"${src}`);
      if (this.bot && this.bot.inVoice && !this.muted) {
        this.bot.playChime("timer", { amplitude: 0.3 });
      }
      this.lastReply = `Timer finished: ${label}${src}`;
      this.syncChatCard(true);
    });
    this.haClient.on("chatMessageRequested", ({ message, title }) => {
      this.sendRoomChat(message, { title, speaker: "Assist" });
    });

    this.uiServer = null;
  }

  async start({ initialRoom = "", initialPassphrase = "" } = {}) {
    const wyInfo = await this.wyoming.start();
    const uiInfo = await this._startUiServer();
    if (this.haClient.isConfigured()) {
      this.haClient.start();
    }
    if (initialRoom) {
      await this.connectRoom(initialRoom, initialPassphrase);
    }
    return { wyoming: wyInfo, ui: uiInfo };
  }

  async stop() {
    this.haClient.stop();
    await this.disconnectRoom();
    await this.wyoming.stop();
    if (this.uiServer) {
      const srv = this.uiServer;
      this.uiServer = null;
      await new Promise((resolve) => srv.close(() => resolve()));
    }
  }

  async connectRoom(roomLink, passphrase = "") {
    const cleanLink = String(roomLink || "").trim();
    if (!cleanLink) throw new Error("Room link is required");
    await this.disconnectRoom();

    this.roomState = "connecting";
    this.roomError = "";
    this.currentRoomLink = cleanLink;
    this.currentPassphrase = String(passphrase || "");

    const bot = new P2PBot({
      roomLink: cleanLink,
      passphrase: this.currentPassphrase,
      name: this.options.name,
      relay: this.options.relay || undefined,
      wasmPath: this.options.wasmPath,
    });
    this.bot = bot;

    bot.on("error", (err) => {
      const msg = err?.message || String(err);
      this._pushLog("error", "Bot", msg);
    });
    bot.on("message", (msg) => this._onRoomMessage(msg));
    bot.on("interaction", (ev) => this._onRoomInteraction(ev));
    bot.on("peerJoin", () => this.syncChatCard(false));
    bot.on("peerLeave", () => this.syncChatCard(false));
    bot.on("voiceState", () => this.syncChatCard(false));
    bot.on("audioEnd", () => {
      if (this._awaitingAudioDoneForWyoming) {
        this._awaitingAudioDoneForWyoming = false;
        this.wyoming.notifyAudioPlayed();
      }
      this.syncChatCard(false);
    });

    try {
      const ready = await bot.connect();
      this._roomConnectedAtMs = Date.now();
      this.roomState = "connected";
      bot.joinVoice({ muted: this.muted });

      this._resetAudioStats();
      this.mixer = bot.createVoiceMixer({
        echoSuppression: true,
        echoTailMs: 350,
        jitterBufferFrames: 3,
        maxBufferedFramesPerPeer: 16,
        allowedSpeakers: this.options.allowedSpeakers,
      });
      this.mixer.on("frame", (frame) => {
        this._recordAudioFrame(frame);
        if (!this.muted && this.wyoming.streamingToHa) {
          this.wyoming.sendAudioChunk(frame.buffer);
        }
      });
      this.mixer.start();

      this._pushLog("system", "Room", `Connected to "${ready.room}"`);
      this.syncChatCard(true);
      return ready;
    } catch (err) {
      this.roomState = "error";
      this.roomError = err?.message || String(err);
      try {
        await bot.disconnect();
      } catch {
        // ignore
      }
      if (this.bot === bot) this.bot = null;
      this._pushLog("error", "Room", this.roomError);
      throw err;
    }
  }

  async disconnectRoom() {
    this._awaitingAudioDoneForWyoming = false;
    this._currentVoiceTranscript = "";
    this._pendingVoiceMsgId = null;
    this._voiceTurnReplyPosted = false;
    this._roomConnectedAtMs = 0;
    this.controlMsgId = null;
    if (this.mixer) {
      this.mixer.destroy();
      this.mixer = null;
    }
    if (this.bot) {
      const prev = this.bot;
      this.bot = null;
      try {
        await prev.disconnect();
      } catch {
        // ignore
      }
    }
    this.currentRoomLink = "";
    this.currentPassphrase = "";
    this.roomState = "disconnected";
    this.roomError = "";
    this._resetAudioStats();
  }

  _resetAudioStats() {
    this.audioStats = {
      lastRms: 0,
      peakRms: 0,
      activeFrames: 0,
      silenceFrames: 0,
      underrunCount: 0,
      bufferedFrames: 0,
    };
  }

  _recordAudioFrame(frame) {
    const rms = Number(frame?.rms) || 0;
    this.audioStats.lastRms = rms;
    if (rms > this.audioStats.peakRms) {
      this.audioStats.peakRms = rms;
    }
    if (frame?.isSilence) {
      this.audioStats.silenceFrames += 1;
    } else {
      this.audioStats.activeFrames += 1;
    }
    if (typeof frame?.underrunCount === "number") {
      this.audioStats.underrunCount = frame.underrunCount;
    } else if (this.mixer) {
      this.audioStats.underrunCount = this.mixer.underrunCount || 0;
    }
    if (typeof frame?.bufferedFrames === "number") {
      this.audioStats.bufferedFrames = frame.bufferedFrames;
    } else if (this.mixer) {
      this.audioStats.bufferedFrames = this.mixer.getBufferedFrames();
    }
  }

  _loadPersistedState() {
    const filePath = this.options.stateFile;
    if (!filePath) return;
    try {
      if (!fs.existsSync(filePath)) return;
      const raw = fs.readFileSync(filePath, "utf8").trim();
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        if (typeof parsed.entityControlsDisabled === "boolean") {
          this.entityControlsDisabled = parsed.entityControlsDisabled;
        }
        if (typeof parsed.previousPipelineName === "string") {
          this.previousPipelineName = parsed.previousPipelineName.trim();
        }
      }
    } catch {
      // Ignore unreadable/corrupt state file
    }
  }

  _savePersistedState() {
    const filePath = this.options.stateFile;
    if (!filePath) return;
    const content = `${JSON.stringify(
      {
        entityControlsDisabled: Boolean(this.entityControlsDisabled),
        previousPipelineName: String(this.previousPipelineName || ""),
      },
      null,
      2
    )}\n`;
    try {
      const dir = path.dirname(filePath);
      if (dir) fs.mkdirSync(dir, { recursive: true });
      const tmpPath = `${filePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmpPath, content, "utf8");
      fs.renameSync(tmpPath, filePath);
    } catch {
      try {
        fs.writeFileSync(filePath, content, "utf8");
      } catch {
        // Ignore persistence errors
      }
    }
  }

  _isNoControlPipelineName(nameOrId, noControl = this.haClient.noControlPipeline) {
    const raw = String(nameOrId || "").trim();
    if (!raw) return false;
    if (noControl) {
      const lower = raw.toLowerCase();
      if (lower === noControl.name.toLowerCase() || lower === noControl.id.toLowerCase()) {
        return true;
      }
    }
    return NO_CONTROL_PIPELINE_RE.test(raw);
  }

  getEntityControlsState() {
    const noControl = this.haClient.noControlPipeline;
    return {
      disabled: Boolean(this.entityControlsDisabled),
      mode: !this.entityControlsDisabled
        ? "enabled"
        : noControl
          ? "chat_only_pipeline"
          : "strict_lock",
      noControlPipelineName: noControl?.name || "",
      previousPipelineName: this.previousPipelineName || "",
    };
  }

  async _enforceEntityControlsLock({ actor = "Startup" } = {}) {
    if (!this.entityControlsDisabled || this._enforcingLock) return;
    this._enforcingLock = true;
    try {
      const noControl = this.haClient.noControlPipeline;
      if (noControl) {
        if (!this.previousPipelineName) {
          const currentOpt = String(this.haClient.assistantSelectState || this.pipelineName || "").trim();
          if (currentOpt && !this._isNoControlPipelineName(currentOpt, noControl)) {
            this.previousPipelineName = currentOpt;
            this._savePersistedState();
          }
        }
        if (this.haClient.assistantSelectEntity) {
          const curSel = String(this.haClient.assistantSelectState || "").trim().toLowerCase();
          if (curSel !== noControl.name.toLowerCase()) {
            try {
              await this.haClient.setAssistantPipeline(noControl.name);
            } catch (err) {
              this._pushLog("error", actor, err?.message || String(err));
            }
          }
        }
        this.pipelineName = noControl.name;
        this.haClient.pipelineId = noControl.id;
        this.haClient.pipelineTtsEngine = noControl.ttsEngine || "";
        if (this.wakeWordEnabled) {
          this.wyoming.setWakeWordEnabled(true);
        }
      } else {
        if (this._wakeEnabledBeforeLock === null) {
          this._wakeEnabledBeforeLock = this.wakeWordEnabled;
        }
        this.wyoming.setWakeWordEnabled(false);
      }
      this.syncChatCard(false);
    } finally {
      this._enforcingLock = false;
    }
  }

  async setEntityControlsDisabled(disabled, { actor = "Control Panel" } = {}) {
    const next = Boolean(disabled);
    if (next) {
      if (this.haClient.authenticated && this.haClient.pipelines.length === 0) {
        await this.haClient.refreshWakeWordInfo().catch(() => {});
      }
      const noControl = this.haClient.noControlPipeline;
      if (!this.entityControlsDisabled) {
        const current = String(this.haClient.assistantSelectState || this.pipelineName || "").trim();
        if (current && !this._isNoControlPipelineName(current, noControl)) {
          this.previousPipelineName = current;
        }
        this._wakeEnabledBeforeLock = this.wakeWordEnabled;
      }
      this.entityControlsDisabled = true;
      this.conversationId = null;
      this._savePersistedState();

      if (noControl) {
        if (this.haClient.assistantSelectEntity) {
          try {
            await this.haClient.setAssistantPipeline(noControl.name);
          } catch (err) {
            this._pushLog("error", actor, err?.message || String(err));
          }
        }
        this.pipelineName = noControl.name;
        this.haClient.pipelineId = noControl.id;
        this.haClient.pipelineTtsEngine = noControl.ttsEngine || "";
        if (this.wakeWordEnabled) {
          this.wyoming.setWakeWordEnabled(true);
        }
        this._pushLog("system", actor, `Entity controls DISABLED — switched to "${noControl.name}"`);
      } else {
        this.wyoming.setWakeWordEnabled(false);
        this._pushLog("system", actor, "Entity controls DISABLED (strict lock — no chat-only pipeline configured)");
      }
      this.syncChatCard(false);
      return this.getEntityControlsState();
    }

    const toRestore = String(this.previousPipelineName || "").trim();
    this.entityControlsDisabled = false;
    this.conversationId = null;
    this._savePersistedState();

    let restored = "";
    if (toRestore && this.haClient.assistantSelectEntity) {
      const opts = this.haClient.assistantSelectOptions;
      const matchedOpt =
        opts.length > 0
          ? opts.find((o) => o.toLowerCase() === toRestore.toLowerCase()) || ""
          : toRestore;
      if (matchedOpt) {
        try {
          await this.haClient.setAssistantPipeline(matchedOpt);
          restored = matchedOpt;
          await this.haClient.refreshWakeWordInfo({ skipGetStates: true }).catch(() => {});
        } catch (err) {
          this._pushLog("error", actor, err?.message || String(err));
        }
      }
    }
    this.previousPipelineName = "";
    this._savePersistedState();

    if (this._wakeEnabledBeforeLock !== null) {
      if (this.wakeWordEnabled) {
        this.wyoming.setWakeWordEnabled(true);
      }
      this._wakeEnabledBeforeLock = null;
    }
    this._pushLog(
      "system",
      actor,
      restored ? `Entity controls ENABLED — restored "${restored}"` : "Entity controls ENABLED"
    );
    this.syncChatCard(false);
    return this.getEntityControlsState();
  }

  triggerListenNow({ speakerPeerId = null, speakerName = "" } = {}) {
    if (this.entityControlsDisabled && !this.haClient.noControlPipeline) {
      const errMsg = "Entity controls are disabled by the Home Assistant admin.";
      this._pushLog("system", "Controls", errMsg);
      return { ok: false, error: errMsg };
    }
    if (!this.wyoming.isReady()) {
      return { ok: false, error: "Home Assistant Wyoming Satellite is not connected yet" };
    }
    if (this.muted) {
      this.setMuted(false);
    }
    if (this.mixer) {
      if (speakerPeerId) this.mixer.lockSpeaker(speakerPeerId);
      else this.mixer.unlockSpeaker();
    }
    if (speakerName) this.lastSpeaker = speakerName;
    if (this._pendingVoiceMsgId) {
      this._finalizePendingVoiceMsg("Interrupted.");
    }
    this._currentVoiceTranscript = "";
    this._pendingVoiceMsgId = null;
    this._voiceTurnReplyPosted = false;
    if (this.mixer) {
      this.mixer.botSpokeUntilMs = 0;
    }
    if (this.bot) {
      this.bot.playChime("awake", { suppressEcho: false });
    }
    const started = this.wyoming.triggerListenNow({ wakeWordName: "button" });
    this._pushLog("action", speakerName || "Button", "Listening now...");
    this.syncChatCard(true);
    return { ok: started };
  }

  setWakeWordEnabled(enabled) {
    this.wakeWordEnabled = Boolean(enabled);
    if (this.entityControlsDisabled && !this.haClient.noControlPipeline) {
      this.wyoming.setWakeWordEnabled(false);
    } else {
      this.wyoming.setWakeWordEnabled(this.wakeWordEnabled);
    }
    this.syncChatCard(false);
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
    if (this.bot && this.bot.inVoice) {
      this.bot.setVoiceMuted(this.muted);
    }
    this.syncChatCard(false);
  }

  stopAudio() {
    if (this.bot) {
      this.bot.stopAudio();
    }
    if (this._awaitingAudioDoneForWyoming) {
      this._awaitingAudioDoneForWyoming = false;
      this.wyoming.notifyAudioPlayed();
    }
    this.syncChatCard(false);
  }

  sendRoomChat(text, { title = "", speaker = "AI" } = {}) {
    const body = String(text ?? "").trim();
    if (!body) {
      return { ok: false, error: "Message is empty" };
    }
    if (!this.bot || this.roomState !== "connected") {
      this._pushLog("error", speaker, "Cannot post chat message — not connected to a room");
      return { ok: false, error: "Not connected to a room" };
    }
    const heading = String(title || "").trim();
    const fullText = heading ? `${heading}\n${body}` : body;
    const chunks = splitChatChunks(fullText, 12000);
    const ids = [];
    for (const chunk of chunks) {
      const sent = this.bot.sendText(chunk);
      if (sent?.id) ids.push(sent.id);
    }
    const summary = heading || body.split("\n")[0].slice(0, 90);
    this._pushLog("chat", speaker, summary);
    return { ok: true, chunks: ids.length, ids };
  }

  get textThinking() {
    return this._textThinkingCount > 0;
  }

  async askText(question, { speakerName = "User", replyInChat = true, speak = true } = {}) {
    const clean = String(question || "").trim();
    if (!clean) throw new Error("Question is empty");
    this.lastSpeaker = speakerName;
    this.lastTranscript = clean;
    this._pushLog("user", speakerName, clean);

    if (this.entityControlsDisabled && !this.haClient.noControlPipeline) {
      const refused = "Entity controls are currently disabled by the admin.";
      this.lastReply = refused;
      this._pushLog("system", "Controls", refused);
      let postedToChat = false;
      if (replyInChat && this.bot && this.roomState === "connected") {
        this.bot.sendRaw("chat", {
          text: refused,
          replyTo: {
            toName: speakerName,
            botName: this.options.name,
            label: "Controls Locked",
            pipeline: "",
            spoken: false,
            prompt: clean,
          },
          assistant: true,
        });
        postedToChat = true;
      }
      this.syncChatCard(false);
      return { text: refused, spoken: false, postedToChat, blocked: true };
    }

    if (!this.haClient.authenticated) {
      this.lastReply = "AI text API is not configured — use voice or configure the API connection.";
      this.syncChatCard(false);
      return { text: this.lastReply, spoken: false, postedToChat: false };
    }

    const forcedNoControl = this.entityControlsDisabled ? this.haClient.noControlPipeline : null;
    const canSpeak = Boolean(speak && this.bot && this.bot.inVoice && !this.muted);
    this._textThinkingCount += 1;
    this.syncChatCard(false);
    let res;
    try {
      res = await this.haClient.runTextPipeline(clean, {
        conversationId: this.conversationId,
        speak: canSpeak,
        pipelineIdOverride: forcedNoControl ? forcedNoControl.id : "",
        ttsEngineOverride: forcedNoControl ? forcedNoControl.ttsEngine : undefined,
      });
    } finally {
      this._textThinkingCount = Math.max(0, this._textThinkingCount - 1);
      this.syncChatCard(false);
    }
    this.conversationId = res.conversationId || this.conversationId;
    const replyText = String(res.text || "").trim();
    this.lastReply = replyText || "Done.";
    this._pushLog("assistant", this.options.name || "AI", this.lastReply);

    let spoken = false;
    if (canSpeak) {
      if (res.ttsUrl) {
        try {
          const audioBuf = await this.haClient.fetchHttpBytes(res.ttsUrl);
          const wav = parseWavPcm16(audioBuf);
          if (wav && wav.pcm.length > 0) {
            this.bot.stopAudio();
            this.bot.pushPcmBytes(wav.pcm, {
              sampleRate: wav.sampleRate,
              channels: wav.channels,
            });
            this.bot.markAudioStreamEnd();
            spoken = true;
          }
        } catch (err) {
          this._pushLog("error", "TTS", err?.message || String(err));
        }
      }
      if (!spoken && res.ttsMediaId && this.haClient.satelliteEntityId) {
        try {
          await this.haClient.announceSatelliteMedia(res.ttsMediaId, { preannounce: false });
          spoken = true;
        } catch (err) {
          this._pushLog("error", "TTS", err?.message || String(err));
        }
      }
    }

    let postedToChat = false;
    if (replyInChat && this.bot && this.roomState === "connected" && replyText) {
      const chunks = splitChatChunks(replyText, 12000);
      const effectivePipelineName = forcedNoControl ? forcedNoControl.name : this.pipelineName;
      const cleanLabel =
        effectivePipelineName && !/^(home assistant|assist)$/i.test(effectivePipelineName.trim())
          ? effectivePipelineName
          : "AI";
      const replyMeta = {
        toName: speakerName,
        botName: this.options.name,
        label: cleanLabel,
        pipeline: effectivePipelineName || "",
        spoken,
        prompt: clean,
      };
      for (let i = 0; i < chunks.length; i++) {
        const payload =
          i === 0
            ? { text: chunks[i], replyTo: replyMeta, assistant: true }
            : { text: chunks[i], assistant: true };
        this.bot.sendRaw("chat", payload);
      }
      postedToChat = true;
    }

    this.syncChatCard(false);
    return { ...res, spoken, postedToChat };
  }

  _buildVoiceReplyMeta({ speaker = "", prompt = "", spoken = !this.muted, voiceInput = false } = {}) {
    const cleanLabel =
      this.pipelineName && !/^(home assistant|assist)$/i.test(this.pipelineName.trim())
        ? this.pipelineName
        : "AI";
    const meta = {
      toName: speaker || this.lastSpeaker || "Voice",
      botName: this.options.name,
      label: cleanLabel,
      pipeline: this.pipelineName || "",
      spoken: Boolean(spoken),
      prompt: String(prompt || "").trim(),
    };
    if (voiceInput) {
      meta.voiceInput = true;
    }
    return meta;
  }

  _finalizePendingVoiceMsg(fallbackText = "", { spoken = false } = {}) {
    const pendingId = this._pendingVoiceMsgId;
    const turnPrompt = this._currentVoiceTranscript || "";
    this._pendingVoiceMsgId = null;
    this._currentVoiceTranscript = "";
    if (!pendingId || !this.bot || this.roomState !== "connected") return false;
    if (typeof this.bot.editMessage !== "function") return false;
    const replyMeta = this._buildVoiceReplyMeta({
      speaker: this.lastSpeaker || "Voice",
      prompt: turnPrompt,
      spoken,
      voiceInput: Boolean(turnPrompt),
    });
    try {
      this.bot.editMessage(pendingId, {
        text: String(fallbackText || "").trim() || "Done.",
        replyTo: replyMeta,
        assistant: true,
      });
      return true;
    } catch {
      return false;
    }
  }

  _postVoiceReply(rawText, { spoken = !this.muted } = {}) {
    const cleanText = String(rawText || "").trim();
    if (!cleanText) return false;
    if (this._voiceTurnReplyPosted) return false;
    this._voiceTurnReplyPosted = true;

    const turnPrompt = this._currentVoiceTranscript || "";
    const pendingId = this._pendingVoiceMsgId;
    this._currentVoiceTranscript = "";
    this._pendingVoiceMsgId = null;

    this.lastReply = cleanText;
    this._pushLog("assistant", this.options.name || "AI", cleanText);

    if (this.bot && this.roomState === "connected") {
      const replyMeta = this._buildVoiceReplyMeta({
        speaker: this.lastSpeaker || "Voice",
        prompt: turnPrompt,
        spoken,
        voiceInput: Boolean(turnPrompt),
      });
      const chunks = splitChatChunks(cleanText, 12000);
      for (let i = 0; i < chunks.length; i++) {
        if (i === 0 && pendingId && typeof this.bot.editMessage === "function") {
          try {
            this.bot.editMessage(pendingId, {
              text: chunks[0],
              replyTo: replyMeta,
              assistant: true,
            });
            continue;
          } catch {
            // Fall through to posting a fresh chat message if editMessage fails
          }
        }
        const payload =
          i === 0
            ? { text: chunks[i], replyTo: replyMeta, assistant: true }
            : { text: chunks[i], assistant: true };
        this.bot.sendRaw("chat", payload);
      }
    }
    this.syncChatCard(true);
    return true;
  }

  _wireWyomingEvents() {
    this.wyoming.on("error", (err) => {
      const code = err?.code || "";
      if (code === "ECONNRESET" || code === "EPIPE" || code === "ECONNABORTED") {
        this._pushLog("system", "Wyoming", `Connection reset (${code})`);
        return;
      }
      this._pushLog("error", "Wyoming", err?.message || String(err));
    });
    this.wyoming.on("haConnected", () => {
      this._pushLog("system", "Wyoming", "Home Assistant connected");
      if (this.haClient.authenticated) {
        this.haClient.refreshWakeWordInfo().catch(() => {});
      }
      this.syncChatCard(false);
    });
    this.wyoming.on("haDisconnected", () => {
      this._pushLog("system", "Wyoming", "Home Assistant disconnected");
      this.syncChatCard(false);
    });
    this.wyoming.on("stateChange", ({ mode } = {}) => {
      if (mode === "idle" && this._pendingVoiceMsgId) {
        this._finalizePendingVoiceMsg("Done.");
        this._voiceTurnReplyPosted = false;
      }
      this.syncChatCard(false);
    });
    this.wyoming.on("wakeDetected", ({ name }) => {
      if (this._pendingVoiceMsgId) {
        this._finalizePendingVoiceMsg("Interrupted.");
      }
      this._currentVoiceTranscript = "";
      this._pendingVoiceMsgId = null;
      this._voiceTurnReplyPosted = false;
      if (this.mixer) {
        this.mixer.botSpokeUntilMs = 0;
        this.mixer.lockToLastActiveSpeaker(2500);
        this.lastSpeaker = this.mixer.lastActivePeerName || this.lastSpeaker;
      }
      if (this.bot && !this.muted) {
        this.bot.playChime("awake", { suppressEcho: false });
      }
      this._pushLog("wake", this.lastSpeaker || "Voice", `Wake word detected (${name})`);
      this.syncChatCard(true);
    });
    this.wyoming.on("continueConversation", () => {
      if (this._pendingVoiceMsgId) {
        this._finalizePendingVoiceMsg("Done.");
      }
      this._currentVoiceTranscript = "";
      this._pendingVoiceMsgId = null;
      this._voiceTurnReplyPosted = false;
      if (this.mixer) {
        this.mixer.botSpokeUntilMs = 0;
      }
      if (this.bot && !this.muted) {
        this.bot.playChime("awake", { suppressEcho: false });
      }
      this.syncChatCard(false);
    });
    this.wyoming.on("transcript", ({ text }) => {
      if (this.mixer) {
        if (this.mixer.lastActivePeerName) {
          this.lastSpeaker = this.mixer.lastActivePeerName;
        }
        this.mixer.unlockSpeaker();
      }
      const cleanTranscript = String(text || "").trim();
      this.lastTranscript = cleanTranscript;
      this._currentVoiceTranscript = cleanTranscript;
      this._voiceTurnReplyPosted = false;
      this._pendingVoiceMsgId = null;
      if (cleanTranscript) {
        this._pushLog("user", this.lastSpeaker || "Voice", cleanTranscript);
        if (this.bot && this.roomState === "connected" && typeof this.bot.editMessage === "function") {
          const replyMeta = this._buildVoiceReplyMeta({
            speaker: this.lastSpeaker || "Voice",
            prompt: cleanTranscript,
            spoken: !this.muted,
            voiceInput: true,
          });
          const sent = this.bot.sendRaw("chat", {
            text: "Thinking…",
            replyTo: replyMeta,
            assistant: true,
            thinking: true,
          });
          this._pendingVoiceMsgId = sent?.id || null;
        }
      }
      this.syncChatCard(true);
    });
    this.wyoming.on("handled", ({ text }) => {
      if (!this._postVoiceReply(text)) {
        this.syncChatCard(true);
      }
    });
    this.wyoming.on("synthesize", (data) => {
      this._postVoiceReply(data?.text);
    });
    this.wyoming.on("notHandled", ({ text } = {}) => {
      if (this._pendingVoiceMsgId) {
        this._finalizePendingVoiceMsg(String(text || "").trim() || "Could not handle that request.");
      }
      this._voiceTurnReplyPosted = false;
      this.syncChatCard(false);
    });
    this.wyoming.on("ttsStart", () => {
      if (this.mixer) this.mixer.unlockSpeaker();
      if (this.bot) {
        this.bot.stopAudio();
      }
      this._awaitingAudioDoneForWyoming = true;
    });
    this.wyoming.on("ttsAudio", ({ buffer, rate, channels }) => {
      if (this.bot && !this.muted && buffer && buffer.length > 0) {
        this.bot.pushPcmBytes(buffer, { sampleRate: rate || VOICE_SAMPLE_RATE, channels: channels || 1 });
      }
    });
    this.wyoming.on("ttsStop", () => {
      if (this._pendingVoiceMsgId) {
        this._finalizePendingVoiceMsg("Spoken response.", { spoken: !this.muted });
      }
      this._voiceTurnReplyPosted = false;
      this._currentVoiceTranscript = "";
      if (this.bot && this.bot.isPlayingAudio()) {
        this.bot.markAudioStreamEnd();
      } else if (this._awaitingAudioDoneForWyoming) {
        this._awaitingAudioDoneForWyoming = false;
        this.wyoming.notifyAudioPlayed();
      }
    });
    this.wyoming.on("timerStarted", (t) => {
      const endsAtMs = Date.now() + t.totalSeconds * 1000;
      this.activeTimers.set(t.id, {
        id: t.id,
        name: t.name || t.commandText || "Timer",
        totalSeconds: t.totalSeconds,
        endsAtMs,
        paused: false,
        remainingSec: t.totalSeconds,
        commandText: t.commandText || "",
      });
      this._pushLog("timer", "Timer", `Started "${t.name || "Timer"}" (${t.totalSeconds}s)`);
      this.syncChatCard(true);
    });
    this.wyoming.on("timerUpdated", (t) => {
      const prev = this.activeTimers.get(t.id);
      if (!prev) return;
      prev.paused = !t.isActive;
      prev.remainingSec = t.totalSeconds;
      if (t.isActive) {
        prev.endsAtMs = Date.now() + t.totalSeconds * 1000;
      }
      this.syncChatCard(true);
    });
    this.wyoming.on("timerCancelled", ({ id }) => {
      const prev = this.activeTimers.get(id);
      this.activeTimers.delete(id);
      if (prev) {
        this._pushLog("timer", "Timer", `Cancelled "${prev.name}"`);
      }
      this.syncChatCard(false);
    });
    this.wyoming.on("timerFinished", ({ id }) => {
      const prev = this.activeTimers.get(id);
      this.activeTimers.delete(id);
      const label = prev?.name || "Timer";
      this._pushLog("timer", "Timer", `Finished "${label}"`);
      if (this.bot && !this.muted) {
        this.bot.playChime("timer", { amplitude: 0.3 });
      }
      this.lastReply = `Timer finished: ${label}`;
      this.syncChatCard(true);
    });
    this.wyoming.on("pipelineError", ({ code, text }) => {
      if (this.mixer) this.mixer.unlockSpeaker();
      if (this._pendingVoiceMsgId) {
        this._finalizePendingVoiceMsg(
          text ? `Error: ${text}` : `Error (${code || "pipeline_error"})`
        );
      }
      this._voiceTurnReplyPosted = false;
      this._currentVoiceTranscript = "";
      if (code !== "stt-no-text-recognized") {
        this._pushLog("error", "Assist", `${code}: ${text || "Pipeline error"}`);
        if (this.bot && !this.muted) {
          this.bot.playChime("error");
        }
      }
      this.syncChatCard(false);
    });
  }

  _onRoomMessage(msg) {
    if (msg.type !== "chat" || typeof msg.payload?.text !== "string") return;
    if (msg.author && this.bot && msg.author === this.bot.peerId) return;
    if (
      typeof msg.ts === "number" &&
      msg.ts > 0 &&
      this._roomConnectedAtMs > 0 &&
      msg.ts < this._roomConnectedAtMs - 15000
    ) {
      return;
    }
    const raw = msg.payload.text.trim();
    const lower = raw.toLowerCase();
    if (
      lower === "/ai" ||
      lower === "!ai" ||
      lower === "/assist" ||
      lower === "!assist" ||
      lower === "/ha" ||
      lower === "!ha"
    ) {
      this.syncChatCard(true);
    } else if (lower === "/listen" || lower === "!listen" || lower === "/ask" || lower === "!ask") {
      this.triggerListenNow({ speakerPeerId: msg.author, speakerName: msg.authorName });
    } else if (/^[/!](ai|assist|ha)\s+/i.test(raw)) {
      const q = raw.replace(/^[/!](ai|assist|ha)\s+/i, "").trim();
      if (q) {
        this.askText(q, { speakerName: msg.authorName, replyInChat: true, speak: true }).catch((err) => {
          this._pushLog("error", "Assist", err.message);
        });
      }
    }
  }

  _onRoomInteraction(ev) {
    if (ev.mode !== "action") return;
    const id = String(ev.actionId || "");
    if (id === "ha:listen") {
      this.triggerListenNow({ speakerPeerId: ev.from, speakerName: ev.fromName });
    } else if (id === "ha:toggle_wake") {
      this.setWakeWordEnabled(!this.wakeWordEnabled);
    } else if (id === "ha:toggle_mute") {
      this.setMuted(!this.muted);
    } else if (id === "ha:stop_audio") {
      this.stopAudio();
    } else if (id === "ha:ask_input") {
      const q = String(ev.value || "").trim();
      if (q) {
        this.askText(q, { speakerName: ev.fromName, replyInChat: true, speak: true }).catch((err) => {
          this._pushLog("error", "Assist", err.message);
        });
      }
    } else if (id.startsWith("ha:tl:")) {
      if (this.entityControlsDisabled) {
        this._pushLog("system", "Controls", "Blocked room timer action (entity controls disabled)");
        this.syncChatCard(false);
        return;
      }
      const rest = id.slice("ha:tl:".length);
      const firstColon = rest.indexOf(":");
      if (firstColon > 0) {
        const action = rest.slice(0, firstColon);
        const afterAction = rest.slice(firstColon + 1);
        const secondColon = afterAction.indexOf(":");
        if (secondColon > 0) {
          const entityId = afterAction.slice(0, secondColon);
          const timerId = afterAction.slice(secondColon + 1);
          if (entityId && timerId) {
            let op = null;
            if (action === "pause") op = this.haClient.pauseTimerListTimer(entityId, timerId);
            else if (action === "unpause") op = this.haClient.unpauseTimerListTimer(entityId, timerId);
            else if (action === "add60") op = this.haClient.addTimerListTime(entityId, timerId, 60);
            else if (action === "cancel") op = this.haClient.cancelTimerListTimer(entityId, timerId);
            if (op) {
              op.catch((err) => {
                this._pushLog("error", "Timer", err?.message || String(err));
                this.syncChatCard(false);
              });
            }
          }
        }
      }
    } else if (id.startsWith("ha:timer:dismiss:")) {
      const tid = id.slice("ha:timer:dismiss:".length);
      this.activeTimers.delete(tid);
      this.syncChatCard(false);
    } else if (id === "ha:refresh") {
      this.syncChatCard(true);
    } else if (id === "ha:disconnect") {
      this.disconnectRoom().catch(() => {});
    }
  }

  getAllActiveTimers(nowMs = Date.now()) {
    const tlTimers = this.haClient.getTimerListTimers(nowMs);
    const seenIds = new Set(tlTimers.map((t) => t.id));
    const merged = tlTimers.slice();
    for (const t of this.activeTimers.values()) {
      if (seenIds.has(t.id)) continue;
      merged.push({
        id: t.id,
        name: t.name,
        totalSeconds: t.totalSeconds,
        endsAtMs: t.paused ? 0 : t.endsAtMs,
        paused: Boolean(t.paused),
        remainingSec: t.paused ? t.remainingSec : Math.max(0, Math.ceil((t.endsAtMs - nowMs) / 1000)),
        commandText: t.commandText || "",
        source: "wyoming",
        entityId: "",
        sourceLabel: "",
        supportedFeatures: 0,
      });
    }
    merged.sort((a, b) => {
      if (a.paused !== b.paused) return a.paused ? 1 : -1;
      if (!a.paused) {
        const endDiff = (a.endsAtMs || 0) - (b.endsAtMs || 0);
        if (endDiff !== 0) return endDiff;
      }
      const remDiff = (a.remainingSec || 0) - (b.remainingSec || 0);
      if (remDiff !== 0) return remDiff;
      return String(a.id).localeCompare(String(b.id));
    });
    return merged;
  }

  buildChatCard() {
    const wyConnected = this.wyoming.isReady();
    const mode = this.wyoming.pipelineMode;
    const textThinking = this._textThinkingCount > 0;
    const isThinking = mode === "processing" || textThinking;
    const voiceActivity = isThinking
      ? "thinking"
      : mode === "asr"
        ? "listening"
        : mode === "speaking"
          ? "speaking"
          : "idle";
    let badge = "OFFLINE";
    let color = "ochre";
    if (textThinking) {
      badge = "THINKING";
      color = "cyan";
    } else if (!wyConnected) {
      badge = "OFFLINE";
      color = "ochre";
    } else if (this.muted) {
      badge = "MUTED";
      color = "coral";
    } else if (mode === "asr") {
      badge = "LISTENING";
      color = "mint";
    } else if (isThinking) {
      badge = "THINKING";
      color = "cyan";
    } else if (mode === "speaking") {
      badge = "SPEAKING";
      color = "cobalt";
    } else if (mode === "wake") {
      badge = "WAKE READY";
      color = "cobalt";
    } else {
      badge = "BUTTON READY";
      color = "ink";
    }

    const voicePeers = this.bot
      ? this.bot.getPeers().filter((p) => p.inVoice).length
      : 0;

    const allTimers = this.getAllActiveTimers();
    const controlsLocked = Boolean(this.entityControlsDisabled);
    const strictLocked = controlsLocked && !this.haClient.noControlPipeline;

    const statItems = [
      { label: "Status", value: wyConnected ? "Online" : "Offline", accent: wyConnected ? "mint" : "coral" },
      {
        label: "Wake Word",
        value: this.wakeWordEnabled && !strictLocked ? (this.wakeWordLabel || "Active") : "Off",
        accent: this.wakeWordEnabled && !strictLocked ? "cobalt" : "ink",
      },
      { label: "Timers", value: String(allTimers.length), accent: allTimers.length > 0 ? "ochre" : "ink" },
      { label: "In Voice", value: String(voicePeers), accent: "cyan" },
    ];
    if (controlsLocked) {
      statItems.push({ label: "Controls", value: "Locked", accent: "coral" });
    }

    const blocks = [
      {
        type: "stats",
        items: statItems,
      },
    ];

    const cardTimers = [];
    for (const timer of allTimers) {
      const actions = [];
      let blockActionId = "";
      if (timer.source === "timer_list") {
        if (!controlsLocked) {
          const feats = Number(timer.supportedFeatures) || 0;
          if (feats & TIMER_LIST_FEATURES.PAUSE_TIMER) {
            actions.push({
              id: `ha:tl:${timer.paused ? "unpause" : "pause"}:${timer.entityId}:${timer.id}`,
              label: timer.paused ? "Resume" : "Pause",
              icon: timer.paused ? "play" : "pause",
              style: timer.paused ? "success" : "secondary",
            });
          }
          if (feats & TIMER_LIST_FEATURES.ADD_TIME) {
            actions.push({
              id: `ha:tl:add60:${timer.entityId}:${timer.id}`,
              label: "+1m",
              icon: "plus",
              style: "secondary",
            });
          }
          if (feats & TIMER_LIST_FEATURES.CANCEL_TIMER) {
            blockActionId = `ha:tl:cancel:${timer.entityId}:${timer.id}`;
            actions.push({
              id: blockActionId,
              label: "Cancel",
              icon: "close",
              style: "danger",
            });
          }
        }
      } else {
        blockActionId = `ha:timer:dismiss:${timer.id}`;
        actions.push({
          id: blockActionId,
          label: "Dismiss",
          icon: "close",
          style: "secondary",
        });
      }

      blocks.push({
        type: "timer",
        label: timer.sourceLabel ? `${timer.name} · ${timer.sourceLabel}` : timer.name,
        icon: "timer",
        totalSec: timer.totalSeconds,
        endsAtMs: timer.paused ? 0 : timer.endsAtMs,
        paused: Boolean(timer.paused),
        remainingSec: timer.remainingSec,
        color: timer.paused ? "ochre" : "cobalt",
        actionId: blockActionId || undefined,
      });

      cardTimers.push({
        id: timer.source === "timer_list" ? `${timer.entityId}:${timer.id}` : timer.id,
        label: timer.name,
        source: timer.sourceLabel || "",
        icon: "timer",
        totalSec: timer.totalSeconds,
        remainingSec: timer.remainingSec,
        endsAtMs: timer.paused ? 0 : timer.endsAtMs,
        paused: Boolean(timer.paused),
        color: timer.paused ? "ochre" : "cobalt",
        actions: actions.slice(0, 3),
      });
    }

    if (this.lastTranscript || this.lastReply) {
      const speakerLabel = this.lastSpeaker || "User";
      const lines = [];
      if (this.lastTranscript) {
        lines.push(`**${speakerLabel}:** ${this.lastTranscript}`);
      }
      if (this.lastReply) {
        lines.push(`**AI:** ${this.lastReply}`);
      }
      blocks.push({
        type: "callout",
        tone: "info",
        icon: "ai",
        title: "Last Exchange",
        text: lines.join("\n"),
        exchange: {
          speaker: speakerLabel,
          prompt: this.lastTranscript || "",
          responder: "AI",
          response: this.lastReply || "",
        },
      });
    }

    let voiceStatus = "Button Only";
    let voiceStatusIcon = "mic";
    if (textThinking) {
      voiceStatus = "Thinking...";
      voiceStatusIcon = "mic";
    } else if (!wyConnected) {
      voiceStatus = "Offline";
      voiceStatusIcon = this.muted ? "mic-off" : "mic";
    } else if (this.muted) {
      voiceStatus = "Muted";
      voiceStatusIcon = "mic-off";
    } else if (mode === "asr") {
      voiceStatus = "Listening...";
      voiceStatusIcon = "mic";
    } else if (isThinking) {
      voiceStatus = "Thinking...";
      voiceStatusIcon = "mic";
    } else if (mode === "speaking") {
      voiceStatus = "Speaking";
      voiceStatusIcon = "volume";
    } else if (this.wakeWordEnabled && this.wakeWordLabel) {
      voiceStatus = this.wakeWordLabel;
      voiceStatusIcon = "bolt";
    } else if (this.wakeWordEnabled) {
      voiceStatus = "Wake Ready";
      voiceStatusIcon = "mic";
    } else {
      voiceStatus = "Button Only";
      voiceStatusIcon = "mic";
    }

    const footerHint = controlsLocked
      ? strictLocked
        ? "Entity controls disabled · Chat only (locked)"
        : "Entity controls disabled · Chat only"
      : this.wakeWordEnabled && this.wakeWordLabel
        ? `Say "${this.wakeWordLabel}", click Listen Now, or type /ai <msg>`
        : "Say wake word, click Listen Now, or type /ai <msg>";

    return {
      chatHidden: true,
      subtitle: "AI VOICE",
      title: this.options.name,
      icon: "ai",
      badge,
      color,
      blocks,
      timers: cardTimers,
      assistantMeta: {
        pipelineName: this.pipelineName || "",
        wakeWordLabel: this.wakeWordLabel || "",
        commands: ["/ai", "/listen"],
      },
      voiceControls: {
        status: voiceStatus,
        statusIcon: voiceStatusIcon,
        statusTone: color,
        activity: voiceActivity,
        buttons: [
          { id: "ha:listen", label: "Listen Now", icon: "mic", style: "primary", disabled: !wyConnected || strictLocked },
          {
            id: "ha:toggle_wake",
            label: this.wakeWordEnabled ? "Wake: On" : "Wake: Off",
            icon: "bolt",
            style: this.wakeWordEnabled ? "success" : "secondary",
          },
          { id: "ha:stop_audio", label: "Stop", icon: "close", style: "secondary" },
        ],
      },
      buttons: [
        {
          kind: "grid",
          buttons: [
            { id: "ha:listen", label: "Listen Now", icon: "mic", style: "primary", disabled: !wyConnected || strictLocked },
            {
              id: "ha:toggle_wake",
              label: this.wakeWordEnabled ? "Wake: On" : "Wake: Off",
              icon: "bolt",
              style: this.wakeWordEnabled ? "success" : "secondary",
            },
            {
              id: "ha:toggle_mute",
              label: this.muted ? "Unmute" : "Mute",
              icon: this.muted ? "mic-off" : "volume",
              style: this.muted ? "warning" : "secondary",
            },
            { id: "ha:stop_audio", label: "Stop Audio", icon: "close", style: "secondary" },
          ],
        },
        {
          kind: "footer",
          buttons: [
            { id: "ha:refresh", label: "Refresh", icon: "refresh", style: "secondary" },
            { id: "ha:disconnect", label: "Disconnect", icon: "trash", style: "danger" },
          ],
        },
      ],
      footer: footerHint,
    };
  }

  syncChatCard(createIfMissing = false) {
    if (!this.bot || this.roomState !== "connected") return;
    const card = this.buildChatCard();
    try {
      if (this.controlMsgId) {
        this.bot.updateBotMessage(this.controlMsgId, card);
      } else if (createIfMissing) {
        const sent = this.bot.sendBotMessage(card);
        this.controlMsgId = sent.id;
      }
    } catch {
      // ignore transient edit errors during disconnect
    }
  }

  getApiState() {
    const timers = this.getAllActiveTimers();
    const isThinking = this.wyoming.pipelineMode === "processing" || this._textThinkingCount > 0;
    return {
      roomState: this.roomState,
      roomError: this.roomError,
      roomName: this.bot?.activeRoom?.name || "",
      inVoice: Boolean(this.bot?.inVoice),
      muted: this.muted,
      thinking: isThinking,
      wakeWordEnabled: this.wakeWordEnabled,
      wakeWord: {
        id: this.wakeWordId,
        label: this.wakeWordLabel,
        pipelineName: this.pipelineName,
      },
      pipeline: {
        id: this.haClient.pipelineId || "",
        name: this.pipelineName || "",
        ttsEngine: this.haClient.pipelineTtsEngine || "",
      },
      entityControls: this.getEntityControlsState(),
      peers: this.bot ? this.bot.getPeers() : [],
      wyoming: {
        host: this.wyoming.host,
        port: this.wyoming.port,
        name: this.wyoming.name,
        area: this.wyoming.area,
        connected: this.wyoming.isConnected(),
        ready: this.wyoming.isReady(),
        mode: this.wyoming.pipelineMode,
      },
      homeAssistant: this.haClient.getStatus(),
      mcp: {
        endpoint: "/mcp",
        tools: this._getMcpTools().map((t) => t.name),
        webSearchAgentId: this.haClient.webSearchAgentId || "",
      },
      timerLists: this.haClient.getTimerLists(),
      audio: {
        lastRms: this.audioStats.lastRms,
        peakRms: this.audioStats.peakRms,
        activeFrames: this.audioStats.activeFrames,
        silenceFrames: this.audioStats.silenceFrames,
        underrunCount: this.mixer ? this.mixer.underrunCount : this.audioStats.underrunCount,
        bufferedFrames: this.mixer ? this.mixer.getBufferedFrames() : this.audioStats.bufferedFrames,
      },
      timers,
      lastTranscript: this.lastTranscript,
      lastReply: this.lastReply,
      recentLog: this.recentLog.slice(-16),
    };
  }

  _pushLog(kind, speaker, text) {
    this.recentLog.push({
      ts: new Date().toISOString(),
      kind,
      speaker,
      text: String(text || ""),
    });
    if (this.recentLog.length > 40) {
      this.recentLog.shift();
    }
  }

  _startUiServer() {
    return new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        this._handleHttpRequest(req, res).catch((err) => {
          res.writeHead(500, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
        });
      });
      this.uiServer = server;
      server.once("error", reject);
      server.listen(this.options.uiPort, this.options.uiHost, () => {
        const addr = server.address();
        const port = addr && typeof addr === "object" ? addr.port : this.options.uiPort;
        resolve({ host: this.options.uiHost, port });
      });
    });
  }

  async _readJsonBody(req) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8").trim();
    return raw ? JSON.parse(raw) : {};
  }

  _getMcpTools() {
    const tools = [
      {
        name: "send_chat_message",
        description:
          "Send a text message, clickable link (such as a YouTube music video), code block, command, recipe, table, or detailed answer directly into the active P2P voice room text chat. Supports full Markdown. Call this tool whenever the user asks to send, write, or post something in the chat, or when sharing URLs, code, or long text that is better read than spoken aloud. After calling this tool, reply verbally with only a brief spoken confirmation like 'I dropped it in the chat!' instead of reading URLs or code aloud.",
        inputSchema: {
          type: "object",
          properties: {
            message: {
              type: "string",
              description: "Full Markdown text, link, or fenced code block to post into the P2P room chat.",
            },
            title: {
              type: "string",
              description: "Optional short heading or filename shown above the message.",
            },
          },
          required: ["message"],
        },
      },
    ];
    if (this.haClient.webSearchAgentId) {
      tools.push({
        name: "web_search",
        description:
          "Search the live web with Google Search for up-to-date facts, news, documentation, or real clickable URLs (like YouTube music videos). Call this whenever you need current information or a verified link.",
        inputSchema: {
          type: "object",
          properties: {
            query: {
              type: "string",
              description: "The search query or question to look up on Google Search.",
            },
          },
          required: ["query"],
        },
      });
    }
    return tools;
  }

  async _handleMcpRpcMessage(msg) {
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) {
      return {
        jsonrpc: "2.0",
        id: null,
        error: { code: -32600, message: "Invalid Request" },
      };
    }
    const hasId = Object.prototype.hasOwnProperty.call(msg, "id") && msg.id !== undefined;
    const method = String(msg.method || "").trim();
    const params = msg.params && typeof msg.params === "object" ? msg.params : {};

    // Notifications (no id) require no JSON-RPC response payload
    if (!hasId) {
      return null;
    }

    if (method === "initialize") {
      const clientVer =
        typeof params.protocolVersion === "string" && params.protocolVersion.trim()
          ? params.protocolVersion.trim()
          : "2025-03-26";
      return {
        jsonrpc: "2.0",
        id: msg.id,
        result: {
          protocolVersion: clientVer,
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: "p2p-direct-voice-chat",
            version: "1.0.0",
          },
        },
      };
    }

    if (method === "ping") {
      return { jsonrpc: "2.0", id: msg.id, result: {} };
    }

    if (method === "tools/list") {
      if (!this.haClient.webSearchAgentId && this.haClient.authenticated) {
        await this.haClient.refreshWebSearchAgent().catch(() => {});
      }
      return {
        jsonrpc: "2.0",
        id: msg.id,
        result: { tools: this._getMcpTools() },
      };
    }

    if (method === "tools/call") {
      const toolName = String(params.name || "").trim();
      const args = params.arguments && typeof params.arguments === "object" ? params.arguments : {};

      if (toolName === "send_chat_message") {
        const message = String(args.message ?? args.text ?? "").trim();
        const title = String(args.title ?? "").trim();
        const out = this.sendRoomChat(message, {
          title,
          speaker: this.options.name || "AI",
        });
        if (!out.ok) {
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              content: [{ type: "text", text: out.error || "Could not send chat message." }],
              isError: true,
            },
          };
        }
        return {
          jsonrpc: "2.0",
          id: msg.id,
          result: {
            content: [
              {
                type: "text",
                text: `Posted message to the P2P room chat (${out.chunks} chunk${out.chunks === 1 ? "" : "s"}).`,
              },
            ],
            isError: false,
          },
        };
      }

      if (toolName === "web_search") {
        const query = String(args.query ?? args.q ?? "").trim();
        if (!query) {
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              content: [{ type: "text", text: "Search query is empty." }],
              isError: true,
            },
          };
        }
        if (!this.haClient.authenticated) {
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              content: [{ type: "text", text: "Home Assistant search bridge is not connected." }],
              isError: true,
            },
          };
        }
        const agentId =
          this.haClient.webSearchAgentId || (await this.haClient.refreshWebSearchAgent().catch(() => ""));
        if (!agentId) {
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              content: [{ type: "text", text: "Web search agent is not configured in Home Assistant." }],
              isError: true,
            },
          };
        }
        try {
          const searchRes = await this.haClient.askConversation(query, {
            agentId,
            timeoutMs: 30000,
          });
          this._pushLog("action", "Web Search", query.slice(0, 90));
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              content: [{ type: "text", text: searchRes.text || "No search results found." }],
              isError: false,
            },
          };
        } catch (err) {
          return {
            jsonrpc: "2.0",
            id: msg.id,
            result: {
              content: [{ type: "text", text: `Web search failed: ${err?.message || String(err)}` }],
              isError: true,
            },
          };
        }
      }

      return {
        jsonrpc: "2.0",
        id: msg.id,
        error: { code: -32602, message: `Unknown tool: ${toolName}` },
      };
    }

    return {
      jsonrpc: "2.0",
      id: msg.id,
      error: { code: -32601, message: `Method not found: ${method}` },
    };
  }

  async _handleMcpHttpRequest(req, res) {
    if (req.method === "GET") {
      res.writeHead(405, {
        Allow: "POST, DELETE",
        "Content-Type": "application/json; charset=utf-8",
      });
      res.end(JSON.stringify({ error: "Method Not Allowed: use POST for Streamable HTTP MCP" }));
      return;
    }
    if (req.method === "DELETE") {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method !== "POST") {
      res.writeHead(405, { Allow: "POST, DELETE" });
      res.end();
      return;
    }

    let body;
    try {
      body = await this._readJsonBody(req);
    } catch {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(
        JSON.stringify({
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error" },
        })
      );
      return;
    }

    const incomingSessionId = String(req.headers["mcp-session-id"] || "").trim();
    const isBatch = Array.isArray(body);
    const items = isBatch ? body : [body];
    const hasInitialize = items.some((m) => m && typeof m === "object" && m.method === "initialize");
    const sessionId = incomingSessionId || (hasInitialize ? crypto.randomUUID() : "");
    const headers = {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
    };
    if (sessionId) {
      headers["Mcp-Session-Id"] = sessionId;
    }

    const responses = [];
    for (const item of items) {
      const reply = await this._handleMcpRpcMessage(item);
      if (reply !== null) {
        responses.push(reply);
      }
    }

    if (responses.length === 0) {
      const ackHeaders = { "Cache-Control": "no-store" };
      if (sessionId) ackHeaders["Mcp-Session-Id"] = sessionId;
      res.writeHead(202, ackHeaders);
      res.end();
      return;
    }

    res.writeHead(200, headers);
    res.end(JSON.stringify(isBatch ? responses : responses[0]));
  }

  async _handleHttpRequest(req, res) {
    const urlPath = (req.url || "/").split("?")[0];
    const sendJson = (code, obj) => {
      res.writeHead(code, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
      res.end(JSON.stringify(obj));
    };

    if (urlPath === "/mcp" || urlPath.endsWith("/mcp")) {
      await this._handleMcpHttpRequest(req, res);
      return;
    }

    if (req.method === "GET" && (urlPath === "/" || urlPath === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      res.end(renderControlPanelHtml());
      return;
    }
    if (req.method === "GET" && urlPath.endsWith("/api/status")) {
      sendJson(200, { ok: true, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/connect")) {
      const body = await this._readJsonBody(req);
      const ready = await this.connectRoom(body.roomLink, body.passphrase || "");
      if (body.syncHelper && this.haClient.authenticated) {
        await this.haClient.setRoomHelperValue(body.roomLink).catch(() => {});
      }
      sendJson(200, { ok: true, ready, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/disconnect")) {
      await this.disconnectRoom();
      sendJson(200, { ok: true, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/listen")) {
      const out = this.triggerListenNow({ speakerName: "Control Panel" });
      sendJson(out.ok ? 200 : 409, { ...out, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/wake")) {
      const body = await this._readJsonBody(req);
      this.setWakeWordEnabled(Boolean(body.enabled));
      sendJson(200, { ok: true, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/mute")) {
      const body = await this._readJsonBody(req);
      this.setMuted(Boolean(body.muted));
      sendJson(200, { ok: true, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/stop-audio")) {
      this.stopAudio();
      sendJson(200, { ok: true, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/entity-controls")) {
      const body = await this._readJsonBody(req);
      const nextDisabled =
        body.disabled !== undefined
          ? Boolean(body.disabled)
          : body.enabled !== undefined
            ? !Boolean(body.enabled)
            : !this.entityControlsDisabled;
      await this.setEntityControlsDisabled(nextDisabled, { actor: "Control Panel" });
      sendJson(200, { ok: true, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/ask")) {
      const body = await this._readJsonBody(req);
      const reply = await this.askText(body.text, { speakerName: "Control Panel" });
      sendJson(200, { ok: true, reply, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/chat")) {
      const body = await this._readJsonBody(req);
      const out = this.sendRoomChat(body.message ?? body.text, {
        title: body.title || "",
        speaker: "Control Panel",
      });
      const statusCode = out.ok ? 200 : out.error === "Message is empty" ? 400 : 409;
      sendJson(statusCode, { ...out, state: this.getApiState() });
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/timer/create")) {
      const body = await this._readJsonBody(req);
      let entityId = String(body.entityId || "").trim();
      if (!entityId) {
        const creatable = this.haClient
          .getTimerLists()
          .find((tl) => tl.available && (tl.supportedFeatures & TIMER_LIST_FEATURES.CREATE_TIMER));
        entityId = creatable?.entityId || "";
      }
      if (!entityId) {
        sendJson(400, { ok: false, error: "No available timer_list entity supports create_timer" });
        return;
      }
      try {
        await this.haClient.createTimerListTimer(entityId, {
          name: body.name || "",
          duration: body.duration,
        });
        sendJson(200, { ok: true, state: this.getApiState() });
      } catch (err) {
        sendJson(400, { ok: false, error: err?.message || String(err) });
      }
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/timer/pause")) {
      const body = await this._readJsonBody(req);
      try {
        await this.haClient.pauseTimerListTimer(body.entityId, body.timerId);
        sendJson(200, { ok: true, state: this.getApiState() });
      } catch (err) {
        sendJson(400, { ok: false, error: err?.message || String(err) });
      }
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/timer/unpause")) {
      const body = await this._readJsonBody(req);
      try {
        await this.haClient.unpauseTimerListTimer(body.entityId, body.timerId);
        sendJson(200, { ok: true, state: this.getApiState() });
      } catch (err) {
        sendJson(400, { ok: false, error: err?.message || String(err) });
      }
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/timer/add-time")) {
      const body = await this._readJsonBody(req);
      try {
        await this.haClient.addTimerListTime(body.entityId, body.timerId, body.duration ?? 60);
        sendJson(200, { ok: true, state: this.getApiState() });
      } catch (err) {
        sendJson(400, { ok: false, error: err?.message || String(err) });
      }
      return;
    }
    if (req.method === "POST" && urlPath.endsWith("/api/timer/cancel")) {
      const body = await this._readJsonBody(req);
      try {
        const entityId = String(body.entityId || "").trim();
        const timerId = String(body.timerId || "").trim();
        if (entityId) {
          await this.haClient.cancelTimerListTimer(entityId, timerId);
        } else if (timerId && this.activeTimers.has(timerId)) {
          this.activeTimers.delete(timerId);
          this.syncChatCard(false);
        } else {
          throw new Error("entityId and timerId are required");
        }
        sendJson(200, { ok: true, state: this.getApiState() });
      } catch (err) {
        sendJson(400, { ok: false, error: err?.message || String(err) });
      }
      return;
    }

    sendJson(404, { ok: false, error: "Not found" });
  }
}

function renderControlPanelHtml() {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>p2p-direct · Home Assistant Voice Control Panel</title>
<style>
  :root {
    --bg: #f6f5f0; --panel: #ffffff; --ink: #111111; --muted: #575757;
    --rule: #111111; --cobalt: #0057ff; --mint: #00a86b; --ochre: #e5a100; --coral: #e53935;
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --bg: #111214; --panel: #191b1f; --ink: #f4f4f0; --muted: #a0a4ad; --rule: #f4f4f0;
    }
  }
  * { box-sizing: border-box; border-radius: 0 !important; box-shadow: none !important; }
  body { margin: 0; padding: 18px; background: var(--bg); color: var(--ink); font: 14px/1.45 system-ui, -apple-system, sans-serif; }
  .wrap { max-width: 720px; margin: 0 auto; display: grid; gap: 14px; }
  .card { background: var(--panel); border: 2px solid var(--rule); border-left: 6px solid var(--cobalt); padding: 14px; display: grid; gap: 12px; }
  .head { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
  h1 { margin: 0; font-size: 17px; letter-spacing: 0.04em; text-transform: uppercase; }
  .sub { font: 700 11px/1 monospace; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .badge { font: 700 11px/1 monospace; padding: 5px 8px; border: 2px solid var(--rule); text-transform: uppercase; }
  .badge.ok { background: var(--mint); color: #fff; }
  .badge.warn { background: var(--ochre); color: #111; }
  .badge.err { background: var(--coral); color: #fff; }
  .grid4 { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  .stat { border: 1.5px solid var(--rule); padding: 8px; }
  .stat b { display: block; font: 700 10px/1 monospace; color: var(--muted); text-transform: uppercase; margin-bottom: 4px; }
  .stat span { font: 700 13px/1.2 monospace; }
  .row { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
  .btns { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
  input, select { width: 100%; padding: 9px 10px; border: 2px solid var(--rule); background: var(--bg); color: var(--ink); font: 13px monospace; }
  button { padding: 9px 12px; border: 2px solid var(--rule); background: var(--panel); color: var(--ink); font: 700 12px/1 monospace; text-transform: uppercase; cursor: pointer; }
  button.primary { background: var(--cobalt); color: #fff; }
  button.success { background: var(--mint); color: #fff; }
  button.danger { background: var(--coral); color: #fff; }
  button.sm { padding: 5px 8px; font-size: 11px; }
  button:disabled { opacity: 0.45; cursor: not-allowed; }
  .log { border: 1.5px solid var(--rule); padding: 8px; max-height: 200px; overflow: auto; font: 12px/1.5 monospace; background: var(--bg); }
  .timers-wrap { display: grid; gap: 8px; }
  .timer { border: 1.5px solid var(--rule); border-left: 5px solid var(--cobalt); padding: 8px 10px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; font: 700 12px monospace; }
  .timer.paused { border-left-color: var(--ochre); }
  .timer-meta { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .timer-src { font: 700 10px/1 monospace; padding: 3px 6px; border: 1px solid var(--rule); color: var(--muted); text-transform: uppercase; }
  .timer-right { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
  .timer-clock { font: 700 14px/1 monospace; font-variant-numeric: tabular-nums; margin-right: 4px; }
  .timer-create { display: grid; grid-template-columns: 1fr 110px auto; gap: 8px; }
  .timer-create.has-select { grid-template-columns: minmax(120px, 160px) 1fr 100px auto; }
  .controls-bar { border: 2px solid var(--rule); border-left: 6px solid var(--mint); padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; background: var(--bg); }
  .controls-bar.locked { border-color: var(--coral); border-left-width: 6px; background: rgba(229, 57, 53, 0.12); }
  .controls-title { font: 700 12px/1.2 monospace; text-transform: uppercase; letter-spacing: 0.04em; }
  .controls-bar.locked .controls-title { color: var(--coral); }
  .controls-desc { font: 12px/1.35 monospace; color: var(--muted); margin-top: 3px; }
  .hidden { display: none !important; }
  @media (max-width: 600px) { .grid4, .btns { grid-template-columns: repeat(2, minmax(0, 1fr)); } .timer-create, .timer-create.has-select { grid-template-columns: 1fr 1fr; } }
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div class="head">
      <div>
        <div class="sub">p2p-direct · Home Assistant Voice Satellite</div>
        <h1>Room Voice Bridge</h1>
      </div>
      <div id="status-badge" class="badge warn">STANDBY</div>
    </div>
    <div class="grid4">
      <div class="stat"><b>Room</b><span id="st-room">—</span></div>
      <div class="stat"><b>Wyoming</b><span id="st-wy">—</span></div>
      <div class="stat"><b>Pipeline</b><span id="st-mode">idle</span></div>
      <div class="stat"><b>HA Helper</b><span id="st-ha">—</span></div>
    </div>
    <input id="room-link" placeholder="Paste https://voice.dequ.org/#room=P2P1:... link" />
    <div class="row">
      <input id="room-pass" type="password" placeholder="Optional room passphrase" />
      <div style="display:flex;gap:8px;">
        <button id="btn-connect" class="primary">Connect</button>
        <button id="btn-disconnect" class="danger">Leave</button>
      </div>
    </div>
    <div class="btns">
      <button id="btn-listen" class="success">Listen Now</button>
      <button id="btn-wake">Wake: On</button>
      <button id="btn-mute">Mute</button>
      <button id="btn-stop">Stop Audio</button>
    </div>
    <div id="controls-banner" class="controls-bar">
      <div>
        <div id="controls-title" class="controls-title">Entity Controls: ENABLED</div>
        <div id="controls-desc" class="controls-desc">Smart-home actions active</div>
      </div>
      <button id="btn-entity-controls" class="danger">Disable Entity Controls</button>
    </div>
    <div class="row">
      <input id="ask-input" placeholder="Ask Home Assistant (text fallback)..." />
      <button id="btn-ask" class="primary">Ask</button>
    </div>
    <div id="timer-create-bar" class="timer-create hidden">
      <select id="timer-entity" class="hidden" aria-label="Timer list"></select>
      <input id="timer-name" placeholder="Timer label (optional)..." />
      <input id="timer-duration" value="5m" placeholder="5m / 90s" />
      <button id="btn-timer-create" class="primary">Start Timer</button>
    </div>
    <div id="timers" class="timers-wrap"></div>
    <div id="log" class="log">Waiting for status...</div>
  </div>
</div>
<script>
const $ = (id) => document.getElementById(id);
let curState = null;
let lastTimersSig = "";

function esc(v) {
  return String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function fmtClock(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(r).padStart(2, "0");
  return h > 0 ? h + ":" + mm + ":" + ss : mm + ":" + ss;
}

async function api(path, body) {
  const res = await fetch("./api/" + path, body !== undefined
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
    : { method: "GET" });
  return res.json();
}

function renderTimers(s) {
  const lists = (s.timerLists || []).filter((tl) => tl.available && (tl.supportedFeatures & 1));
  const bar = $("timer-create-bar");
  const sel = $("timer-entity");
  if (lists.length > 0) {
    bar.classList.remove("hidden");
    const prevSel = sel.value;
    const optsHtml = lists.map((tl) => '<option value="' + esc(tl.entityId) + '">' + esc(tl.sourceLabel || tl.friendlyName || tl.entityId) + '</option>').join("");
    if (sel.innerHTML !== optsHtml) sel.innerHTML = optsHtml;
    if (prevSel && lists.some((tl) => tl.entityId === prevSel)) sel.value = prevSel;
    if (lists.length > 1) {
      sel.classList.remove("hidden");
      bar.classList.add("has-select");
    } else {
      sel.classList.add("hidden");
      bar.classList.remove("has-select");
    }
  } else {
    bar.classList.add("hidden");
  }

  const timers = s.timers || [];
  const sig = JSON.stringify(timers.map((t) => [t.entityId, t.id, t.name, t.sourceLabel, t.paused, t.endsAtMs, t.paused ? t.remainingSec : 0, t.supportedFeatures]));
  if (sig === lastTimersSig) {
    tickTimerClocks();
    return;
  }
  lastTimersSig = sig;
  const now = Date.now();
  $("timers").innerHTML = timers.map((t) => {
    const rem = t.paused ? t.remainingSec : Math.max(0, Math.ceil(((t.endsAtMs || 0) - now) / 1000));
    const f = Number(t.supportedFeatures) || 0;
    const isTl = t.source === "timer_list" && t.entityId;
    const btns = [];
    if (isTl && (f & 2)) {
      btns.push('<button type="button" class="sm ' + (t.paused ? 'success' : '') + '" data-t-act="' + (t.paused ? 'unpause' : 'pause') + '" data-t-ent="' + esc(t.entityId) + '" data-t-id="' + esc(t.id) + '">' + (t.paused ? 'Resume' : 'Pause') + '</button>');
    }
    if (isTl && (f & 8)) {
      btns.push('<button type="button" class="sm" data-t-act="add-time" data-t-ent="' + esc(t.entityId) + '" data-t-id="' + esc(t.id) + '">+1m</button>');
    }
    if ((isTl && (f & 4)) || !isTl) {
      btns.push('<button type="button" class="sm danger" data-t-act="cancel" data-t-ent="' + esc(t.entityId || '') + '" data-t-id="' + esc(t.id) + '">' + (isTl ? 'Cancel' : 'Dismiss') + '</button>');
    }
    return '<div class="timer' + (t.paused ? ' paused' : '') + '">' +
      '<div class="timer-meta"><span>' + esc(t.name) + '</span>' +
      (t.sourceLabel ? '<span class="timer-src">' + esc(t.sourceLabel) + '</span>' : '') +
      (t.paused ? '<span class="timer-src">PAUSED</span>' : '') +
      '</div><div class="timer-right"><span class="timer-clock" data-ends-at="' + (t.paused ? 0 : (t.endsAtMs || 0)) + '">' + fmtClock(rem) + '</span>' + btns.join('') + '</div></div>';
  }).join("");
}

function tickTimerClocks() {
  const now = Date.now();
  for (const el of $("timers").querySelectorAll(".timer-clock[data-ends-at]")) {
    const endsAt = Number(el.getAttribute("data-ends-at") || 0);
    if (endsAt > 0) {
      el.textContent = fmtClock(Math.max(0, Math.ceil((endsAt - now) / 1000)));
    }
  }
}

function render(s) {
  curState = s;
  const badge = $("status-badge");
  badge.textContent = (s.roomState || "standby").toUpperCase();
  badge.className = "badge " + (s.roomState === "connected" ? "ok" : s.roomState === "error" ? "err" : "warn");
  $("st-room").textContent = s.roomName || "Standby";
  $("st-wy").textContent = s.wyoming.ready ? "Online :" + s.wyoming.port : "Waiting :" + s.wyoming.port;
  $("st-mode").textContent = (s.thinking ? "thinking" : (s.wyoming.mode || "idle")) + (s.wakeWord && s.wakeWord.label ? " · " + s.wakeWord.label : "");
  $("st-ha").textContent = s.homeAssistant.authenticated ? "Synced" : s.homeAssistant.configured ? "Connecting" : "Manual";
  const ec = s.entityControls || { disabled: false, mode: "enabled", noControlPipelineName: "" };
  const strictLock = Boolean(ec.disabled && ec.mode === "strict_lock");
  $("btn-listen").disabled = !s.wyoming.ready || strictLock;
  $("btn-wake").textContent = s.wakeWordEnabled ? (s.wakeWord && s.wakeWord.label ? "Wake: " + s.wakeWord.label : "Wake: On") : "Wake: Off";
  $("btn-mute").textContent = s.muted ? "Unmute" : "Mute";
  const cBanner = $("controls-banner");
  const cTitle = $("controls-title");
  const cDesc = $("controls-desc");
  const cBtn = $("btn-entity-controls");
  if (ec.disabled) {
    cBanner.className = "controls-bar locked";
    cTitle.textContent = "ENTITY CONTROLS DISABLED";
    cDesc.textContent = ec.mode === "chat_only_pipeline"
      ? 'Locked to "' + ec.noControlPipelineName + '" (chat only) · Room timer controls blocked'
      : "Strict lock (no chat-only pipeline) · Voice & /ai blocked";
    cBtn.textContent = "Re-enable Entity Controls";
    cBtn.className = "success";
  } else {
    cBanner.className = "controls-bar";
    cTitle.textContent = "Entity Controls: ENABLED";
    const pName = (s.pipeline && s.pipeline.name) || (s.wakeWord && s.wakeWord.pipelineName) || "Default pipeline";
    cDesc.textContent = "Pipeline: " + pName + (ec.noControlPipelineName ? ' · Chat-only pipeline: "' + ec.noControlPipelineName + '"' : "");
    cBtn.textContent = "Disable Entity Controls";
    cBtn.className = "danger";
  }
  renderTimers(s);
  $("log").innerHTML = (s.recentLog || []).slice().reverse().map((e) =>
    '<div>[' + esc(e.ts.slice(11, 19)) + '] <b>' + esc(e.speaker) + '</b>: ' + esc(e.text) + '</div>'
  ).join("") || "No events yet.";
}

async function poll() {
  try {
    const out = await api("status");
    if (out.ok) render(out.state);
  } catch {}
}

$("timers").onclick = async (ev) => {
  const btn = ev.target && ev.target.closest ? ev.target.closest("button[data-t-act]") : null;
  if (!btn) return;
  const act = btn.getAttribute("data-t-act");
  const entityId = btn.getAttribute("data-t-ent") || "";
  const timerId = btn.getAttribute("data-t-id") || "";
  const payload = { entityId, timerId };
  if (act === "add-time") payload.duration = 60;
  const out = await api("timer/" + act, payload);
  if (out.state) render(out.state);
};

$("btn-timer-create").onclick = async () => {
  const duration = $("timer-duration").value.trim();
  if (!duration) return;
  const name = $("timer-name").value.trim();
  const entityId = $("timer-entity").value || "";
  const out = await api("timer/create", { entityId, name, duration });
  if (out.ok) $("timer-name").value = "";
  if (out.state) render(out.state);
};

$("btn-connect").onclick = async () => {
  const roomLink = $("room-link").value.trim();
  if (!roomLink) return;
  const out = await api("connect", { roomLink, passphrase: $("room-pass").value, syncHelper: true });
  if (out.state) render(out.state);
};
$("btn-disconnect").onclick = async () => {
  const out = await api("disconnect", {});
  if (out.state) render(out.state);
};
$("btn-listen").onclick = async () => {
  const out = await api("listen", {});
  if (out.state) render(out.state);
};
$("btn-wake").onclick = async () => {
  const out = await api("wake", { enabled: !(curState && curState.wakeWordEnabled) });
  if (out.state) render(out.state);
};
$("btn-mute").onclick = async () => {
  const out = await api("mute", { muted: !(curState && curState.muted) });
  if (out.state) render(out.state);
};
$("btn-stop").onclick = async () => {
  const out = await api("stop-audio", {});
  if (out.state) render(out.state);
};
$("btn-entity-controls").onclick = async () => {
  const currentlyDisabled = Boolean(curState && curState.entityControls && curState.entityControls.disabled);
  const out = await api("entity-controls", { disabled: !currentlyDisabled });
  if (out.state) render(out.state);
};
$("btn-ask").onclick = async () => {
  const text = $("ask-input").value.trim();
  if (!text) return;
  $("ask-input").value = "";
  const out = await api("ask", { text });
  if (out.state) render(out.state);
};
poll();
setInterval(poll, 1500);
setInterval(tickTimerClocks, 1000);
</script>
</body>
</html>`;
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const args = parseHaCliArgs(process.argv.slice(2));
  if (args.help) {
    console.log(
      [
        "p2p-direct Home Assistant Voice Assistant Bot (Wyoming Satellite + Helper Watcher + Control Panel)",
        "",
        "Usage:",
        '  node bot/ha-assistant.mjs [--room "<room-url>"] [--ha-url "http://homeassistant.local:8123"] [--ha-token "..."]',
        "",
        "Options / Env:",
        "  --room, -r           Optional initial room link (P2P_ROOM); omit to control via HA helper or Control Panel",
        "  --passphrase, -p     Optional room passphrase (P2P_PASSPHRASE)",
        "  --name, -n           Display name in room (P2P_BOT_NAME, default: AI)",
        "  --wyoming-port       Wyoming Satellite TCP port (WYOMING_PORT, default: 10700)",
        "  --area               HA Area name reported by satellite (WYOMING_AREA, default: Voice Room)",
        "  --ui-port            Tiny Control Panel HTTP port (UI_PORT, default: 8787)",
        "  --ha-url             Home Assistant base URL (HA_URL, auto-detected inside HA Apps)",
        "  --ha-token           Long-Lived Access Token (HA_TOKEN or auto SUPERVISOR_TOKEN)",
        "  --room-helper        HA input_text entity to watch (HA_ROOM_HELPER, default: input_text.p2p_voice_room_link)",
        "  --passphrase-helper  Optional HA input_text for room passphrase (HA_PASSPHRASE_HELPER)",
        "  --no-wake-word          Disable always-on wake-word streaming (button activation only)",
        "  --no-control-pipeline   HA pipeline name/ID used when entity controls are disabled (HA_NO_CONTROL_PIPELINE)",
        "  --state-file            JSON file persisting admin lock state (P2P_STATE_FILE)",
        "  --timer-list-entities   Comma-separated allowlist of HA timer_list.* entities (HA_TIMER_LIST_ENTITIES)",
        "  --allowed-speakers      Comma-separated allowlist of speaker names/peerIds (ALLOWED_SPEAKERS)",
      ].join("\n")
    );
    process.exit(0);
  }

  const assistant = new HomeAssistantVoiceAssistant(args);
  assistant
    .start({ initialRoom: args.room, initialPassphrase: args.passphrase })
    .then(({ wyoming, ui }) => {
      console.log(`[ha-assistant] Wyoming Satellite listening on ${wyoming.host}:${wyoming.port}`);
      console.log(`[ha-assistant] Tiny Control Panel UI at http://${ui.host}:${ui.port}/`);
      if (args.haUrl) {
        console.log(`[ha-assistant] Watching HA helper "${args.roomHelper}" on ${args.haUrl}`);
      }
      if (args.room) {
        console.log(`[ha-assistant] Joined initial room`);
      } else {
        console.log(`[ha-assistant] Standby — paste a room link in the HA helper or Control Panel to connect`);
      }
    })
    .catch((err) => {
      console.error("[ha-assistant] Startup failed:", err.message);
      process.exit(1);
    });

  const shutdown = async () => {
    console.log("\n[ha-assistant] Shutting down...");
    await assistant.stop();
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
