import { v4 as uuidv4 } from 'uuid';
import type { ComfyUIPromptResponse } from '../types';
import { fetchWithTimeout } from '../utils/fetchWithTimeout';

// ─── Constants ──────────────────────────────────────────────────────────────

const COMFYUI_BASE = window.location.origin + '/comfy-api';
const COMFYUI_WS = (window.location.protocol === 'https:' ? 'wss://' : 'ws://') + window.location.host + '/comfy-api/ws';

const MAX_RECONNECT_DELAY_MS = 30_000;
const INITIAL_RECONNECT_DELAY_MS = 1_000;

/** Default timeout for ComfyUI REST calls (30 seconds). */
const DEFAULT_TIMEOUT_MS = 30_000;

/** Longer timeout for calls that may involve generation (5 minutes). */
const LONG_TIMEOUT_MS = 300_000;

// ─── Listener callback type ─────────────────────────────────────────────────

type EventCallback = (data: any) => void;

// ─── ComfyUI API Service ────────────────────────────────────────────────────

class ComfyUIApi {
  readonly clientId: string;
  private ws: WebSocket | null = null;
  private listeners: Map<string, Set<EventCallback>> = new Map();
  private reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
  private shouldReconnect = true;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    this.clientId = uuidv4();
  }

  // ── WebSocket ───────────────────────────────────────────────────────────

  connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.shouldReconnect = true;

    try {
      this.ws = new WebSocket(`${COMFYUI_WS}?clientId=${this.clientId}`);

      this.ws.onopen = () => {
        console.log('[ComfyUI] WebSocket connected');
        this.reconnectDelay = INITIAL_RECONNECT_DELAY_MS;
        this._emit('connection', { connected: true });
      };

      this.ws.onmessage = (event: MessageEvent) => {
        try {
          const parsed = JSON.parse(event.data as string);
          this._handleMessage(parsed);
        } catch {
          // Binary data (e.g. preview images) — emit as raw
          this._emit('binary', event.data);
        }
      };

      this.ws.onerror = (err) => {
        console.error('[ComfyUI] WebSocket error', err);
        this._emit('error', { error: 'WebSocket error' });
      };

      this.ws.onclose = () => {
        console.log('[ComfyUI] WebSocket closed');
        this._emit('connection', { connected: false });
        this.ws = null;

        if (this.shouldReconnect) {
          this._scheduleReconnect();
        }
      };
    } catch (err) {
      console.error('[ComfyUI] Failed to create WebSocket', err);
      this._scheduleReconnect();
    }
  }

  disconnect(): void {
    this.shouldReconnect = false;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  isConnected(): boolean {
    return this.ws !== null && this.ws.readyState === WebSocket.OPEN;
  }

  // ── REST endpoints ──────────────────────────────────────────────────────

  async checkHealth(): Promise<boolean> {
    try {
      const res = await fetchWithTimeout(`${COMFYUI_BASE}/system_stats`, { timeoutMs: 5_000 });
      return res.ok;
    } catch {
      return false;
    }
  }

  async queuePrompt(prompt: Record<string, any>): Promise<ComfyUIPromptResponse> {
    const res = await fetchWithTimeout(`${COMFYUI_BASE}/prompt`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, client_id: this.clientId }),
      timeoutMs: LONG_TIMEOUT_MS,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => 'Unknown error');
      throw new Error(`[ComfyUI] queuePrompt failed (${res.status}): ${text}`);
    }

    return res.json() as Promise<ComfyUIPromptResponse>;
  }

  async getHistory(promptId: string): Promise<any> {
    try {
      const res = await fetchWithTimeout(
        `${COMFYUI_BASE}/history/${encodeURIComponent(promptId)}`,
        { timeoutMs: LONG_TIMEOUT_MS },
      );
      if (!res.ok) {
        throw new Error(`[ComfyUI] getHistory failed (${res.status})`);
      }
      return res.json();
    } catch (err) {
      console.error('[ComfyUI] getHistory error', err);
      throw err;
    }
  }

  async getImage(filename: string, subfolder: string, type: string): Promise<Blob> {
    const params = new URLSearchParams({ filename, subfolder, type });
    const res = await fetchWithTimeout(`${COMFYUI_BASE}/view?${params.toString()}`, {
      timeoutMs: DEFAULT_TIMEOUT_MS,
    });

    if (!res.ok) {
      throw new Error(`[ComfyUI] getImage failed (${res.status})`);
    }

    return res.blob();
  }

  async uploadFile(file: File): Promise<{ name: string; subfolder: string }> {
    const formData = new FormData();
    // ComfyUI's upload endpoint uses field name 'image' regardless of file type
    formData.append('image', file, file.name);

    // ComfyUI only has a single /upload/image endpoint — no separate /upload/audio
    const res = await fetchWithTimeout(`${COMFYUI_BASE}/upload/image`, {
      method: 'POST',
      body: formData,
      timeoutMs: LONG_TIMEOUT_MS,
    });

    if (!res.ok) {
      const text = await res.text().catch(() => 'Unknown error');
      throw new Error(`[ComfyUI] uploadFile failed (${res.status}): ${text}`);
    }

    return res.json() as Promise<{ name: string; subfolder: string }>;
  }

  async getObjectInfo(): Promise<Record<string, any>> {
    try {
      const res = await fetchWithTimeout(`${COMFYUI_BASE}/object_info`, {
        timeoutMs: DEFAULT_TIMEOUT_MS,
      });
      if (!res.ok) {
        throw new Error(`[ComfyUI] getObjectInfo failed (${res.status})`);
      }
      return res.json();
    } catch (err) {
      console.error('[ComfyUI] getObjectInfo error', err);
      throw err;
    }
  }

  async interrupt(): Promise<void> {
    try {
      await fetchWithTimeout(`${COMFYUI_BASE}/interrupt`, {
        method: 'POST',
        timeoutMs: DEFAULT_TIMEOUT_MS,
      });
    } catch (err) {
      console.error('[ComfyUI] interrupt error', err);
    }
  }

  // ── Event pub/sub ───────────────────────────────────────────────────────

  on(event: string, callback: EventCallback): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback);
  }

  off(event: string, callback: EventCallback): void {
    const set = this.listeners.get(event);
    if (set) {
      set.delete(callback);
      if (set.size === 0) {
        this.listeners.delete(event);
      }
    }
  }

  // ── Private helpers ─────────────────────────────────────────────────────

  private _emit(event: string, data: any): void {
    const set = this.listeners.get(event);
    if (set) {
      for (const cb of set) {
        try {
          cb(data);
        } catch (err) {
          console.error(`[ComfyUI] Listener error on "${event}"`, err);
        }
      }
    }
  }

  private _handleMessage(parsed: any): void {
    const type: string | undefined = parsed.type;
    if (!type) return;

    // Dispatch the raw message to type-specific listeners
    this._emit(type, parsed.data);

    // Also dispatch a catch-all
    this._emit('message', parsed);
  }

  private _scheduleReconnect(): void {
    if (this.reconnectTimer) return;

    console.log(`[ComfyUI] Reconnecting in ${this.reconnectDelay}ms …`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.reconnectDelay = Math.min(this.reconnectDelay * 2, MAX_RECONNECT_DELAY_MS);
      this.connect();
    }, this.reconnectDelay);
  }
}

// ─── Singleton export ───────────────────────────────────────────────────────

export const comfyui = new ComfyUIApi();
