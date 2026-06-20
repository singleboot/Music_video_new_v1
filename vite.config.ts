import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { execSync, exec } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';

/**
 * Extract song title and artist from a yt-dlp metadata dump.
 * Returns { title, artist } or null values if unavailable.
 */
function parseYtMetadata(url: string): { title: string | null; artist: string | null } {
  try {
    const metaStr = execSync(
      `yt-dlp --print "%(title)s" --print "%(uploader)s" --print "%(channel)s" --skip-download "${url}"`,
      { timeout: 30_000, stdio: 'pipe' },
    ).toString('utf-8').trim().split('\n');
    return {
      title: metaStr[0] || null,
      artist: metaStr[2] || metaStr[1] || null, // prefer channel over uploader
    };
  } catch {
    return { title: null, artist: null };
  }
}

/**
 * Fetch lyrics via multiple strategies:
 * 1. yt-dlp subtitle extraction (auto-generated captions)
 * 2. lyrics.ovh API (using title/artist)
 * 3. Extract from video description
 */
function fetchLyrics(url: string): string {
  const { title, artist } = parseYtMetadata(url);

  // Strategy 1: Try yt-dlp subtitle extraction
  try {
    const subDir = path.resolve(process.cwd(), 'temp_ytdl_subs');
    if (!fs.existsSync(subDir)) fs.mkdirSync(subDir, { recursive: true });
    const subTmpl = path.join(subDir, '%(id)s');
    execSync(
      `yt-dlp --write-auto-subs --sub-lang en --sub-format vtt --skip-download -o "${subTmpl}" "${url}"`,
      { timeout: 30_000, stdio: 'pipe' },
    );
    const subFiles = fs.readdirSync(subDir).filter(f => f.endsWith('.en.vtt') || f.endsWith('.vtt'));
    if (subFiles.length > 0) {
      // Sort by newest and read the first subtitle file
      subFiles.sort((a, b) => fs.statSync(path.join(subDir, b)).mtimeMs - fs.statSync(path.join(subDir, a)).mtimeMs);
      const subContent = fs.readFileSync(path.join(subDir, subFiles[0]), 'utf-8');
      // Cleanup subtitle files
      for (const f of subFiles) {
        try { fs.unlinkSync(path.join(subDir, f)); } catch { /* best-effort */ }
      }
      try { fs.rmdirSync(subDir); } catch { /* best-effort */ }

      // Parse VTT: extract text lines (remove timestamps, WEBVTT header, etc.)
      const lines = subContent
        .split('\n')
        .filter(l => l.trim() && !l.startsWith('WEBVTT') && !l.startsWith('Kind:') && !l.startsWith('Language:') && !l.includes('-->') && !l.match(/^\d+$/) && !l.startsWith('NOTE'))
        .map(l => l.replace(/<[^>]+>/g, '').trim())
        .filter(Boolean);
      if (lines.length > 5) {
        return lines.join('\n');
      }
    }
  } catch { /* subtitle extraction failed, fall through */ }

  // Strategy 2: Try lyrics.ovh API
  if (title && artist) {
    try {
      const searchTitle = encodeURIComponent(title.replace(/\(.*?\)/g, '').replace(/\[.*?\]/g, '').trim());
      const searchArtist = encodeURIComponent(artist.replace(/ - Topic$/, '').trim());
      const lyrRes = execSync(
        `curl -s --max-time 10 "https://api.lyrics.ovh/v1/${searchArtist}/${searchTitle}"`,
        { timeout: 15_000, stdio: 'pipe' },
      ).toString('utf-8');
      const lyrJson = JSON.parse(lyrRes);
      if (lyrJson.lyrics) {
        return lyrJson.lyrics.trim();
      }
    } catch { /* lyrics.ovh failed, fall through */ }
  }

  // Strategy 3: Extract from video description
  try {
    const desc = execSync(
      `yt-dlp --print "%(description)s" --skip-download "${url}"`,
      { timeout: 15_000, stdio: 'pipe' },
    ).toString('utf-8').trim();
    // Often the description contains lyrics after the song info
    if (desc.length > 200) {
      return desc;
    }
  } catch { /* description extraction failed */ }

  return '';
}

/**
 * Trim audio using FFmpeg and re-upload to ComfyUI.
 */
async function trimAudio(
  localPath: string,
  originalFileName: string,
  startTime: number,
  endTime: number,
  tempDir: string,
): Promise<{ filePath: string; fileName: string } | null> {
  const parsed = path.parse(originalFileName);
  const trimmedName = `${parsed.name}_trimmed${parsed.ext}`;
  const trimmedPath = path.join(tempDir, trimmedName);

  try {
    execSync(
      `ffmpeg -y -i "${localPath}" -ss ${startTime} -to ${endTime} -c copy "${trimmedPath}"`,
      { timeout: 120_000, stdio: 'pipe' },
    );

    // Verify the trimmed file exists
    if (!fs.existsSync(trimmedPath)) {
      console.warn('[ytdl] Trimmed file not found, trying re-encode');
      execSync(
        `ffmpeg -y -i "${localPath}" -ss ${startTime} -to ${endTime} -c:a libmp3lame -q:a 2 "${trimmedPath}"`,
        { timeout: 120_000, stdio: 'pipe' },
      );
      if (!fs.existsSync(trimmedPath)) return null;
    }

    // Upload to ComfyUI
    return await uploadToComfyui(trimmedPath, trimmedName);
  } catch (err: any) {
    console.error('[ytdl] Trim error:', err.message);
    return null;
  }
}

/**
 * Sanitize a filename for Windows/macOS/Linux compatibility.
 * Replaces problematic Unicode characters with safe ASCII alternatives.
 * Keeps only alphanumeric, space, hyphen, underscore, dot, and parenthesis.
 */
function sanitizeFilename(name: string): string {
  return name
    .replace(/[\u0000-\u001f]/g, '')           // strip control chars
    .replace(/[<>:"\\/|?*]/g, '-')             // replace Windows-forbidden ASCII chars
    .replace(/[⧸⁄∕⧹⧵⧶⧷⧴⧴]/g, '-')            // replace solidus/division-like Unicode chars
    .replace(/\s+/g, ' ')                         // collapse whitespace
    .replace(/[\x00-\x1f]/g, '')                // strip remaining control chars
    .replace(/[\u0300-\u036f]/g, '')            // strip combining diacritical marks
    .replace(/["]/g, "'")                       // smart quotes → regular
    .replace(/[\u2013\u2014]/g, '-')              // en-dash/em-dash → hyphen
    .replace(/[\u2018\u2019]/g, "'")            // curly single quotes → apostrophe
    .replace(/[\u201c\u201d]/g, '"')            // curly double quotes → straight
    .replace(/[\u2026]/g, '...')                 // ellipsis → three dots
    .replace(/[^\w\s\.\(\)\-\']/g, '_')     // strip anything else that's not word/space/dot/paren/hyphen/apostrophe
    .replace(/\.{2,}/g, '.')                      // collapse multiple dots
    .replace(/_+/g, '_')                           // collapse multiple underscores
    .replace(/^-|-$/g, '')                         // strip leading/trailing hyphens
    .replace(/^\.|\.$/g, '')                     // strip leading/trailing dots
    .trim()
    || 'downloaded_audio';                         // never return empty
}

/**
 * Upload a file to ComfyUI input directory via /upload/image using fetch.
 * Returns the filename as seen by ComfyUI.
 */
async function uploadToComfyui(localPath: string, fileName: string): Promise<{ filePath: string; fileName: string } | null> {
  try {
    const FormData = (await import('form-data')).default;
    const form = new FormData();
    form.append('image', fs.createReadStream(localPath), fileName);

    const uploadRes = await fetch('http://127.0.0.1:8188/upload/image', {
      method: 'POST',
      body: form,
      headers: form.getHeaders(),
    });

    if (!uploadRes.ok) {
      console.warn(`[ytdl] ComfyUI upload warning: ${uploadRes.status} — serving locally instead`);
      return null;
    }

    const uploadJson = await uploadRes.json();
    return {
      filePath: uploadJson.name || fileName,
      fileName,
    };
  } catch (err: any) {
    console.error('[ytdl] ComfyUI upload failed:', err.message);
    return null;
  }
}

export default defineConfig({
  plugins: [
    react(),
    // ── YouTube Downloader API Plugin ────────────────────────────────
    {
      name: 'ytdl-server',
      configureServer(server) {
        // Ensure a downloads temp directory exists
        const tempDir = path.resolve(process.cwd(), 'temp_ytdl');
        if (!fs.existsSync(tempDir)) {
          fs.mkdirSync(tempDir, { recursive: true });
        }

        // ── Backend Console Log Store ────────────────────────────────
        type LogLevel = 'info' | 'warn' | 'error' | 'success' | 'debug';
        interface LogEntry {
          id: number;
          timestamp: string;
          level: LogLevel;
          route: string;
          message: string;
          stage?: string;
        }
        const logStore: LogEntry[] = [];
        let logId = 0;

        function addLog(level: LogLevel, route: string, message: string, stage?: string) {
          const entry: LogEntry = {
            id: logId++,
            timestamp: new Date().toISOString(),
            level,
            route,
            message,
            stage,
          };
          logStore.push(entry);
          // Keep last 1000 entries
          if (logStore.length > 1000) logStore.shift();
          // Also print to server console
          const prefix = `[${level.toUpperCase()}]`;
          const routeTag = route ? `<${route}>` : '';
          const stageTag = stage ? `[${stage}]` : '';
          console.log(`${prefix} ${routeTag} ${stageTag} ${message}`);
        }

        // ── GET /api/logs — Stream backend logs (SSE) ────────────────
        server.middlewares.use('/api/logs', async (req, res, next) => {
          if (req.method === 'GET' && req.headers.accept === 'text/event-stream') {
            // SSE mode: stream logs in real-time
            res.writeHead(200, {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              'Connection': 'keep-alive',
              'Access-Control-Allow-Origin': '*',
            });

            // Send all existing logs
            for (const entry of logStore) {
              res.write(`data: ${JSON.stringify(entry)}\n\n`);
            }

            // Listen for new logs via a push callback
            const pushInterval = setInterval(() => {
              // SSE keep-alive
              res.write(': keepalive\n\n');
            }, 15000);

            const origPush = (logStore as any).__push;
            const pushHandler = (entry: LogEntry) => {
              res.write(`data: ${JSON.stringify(entry)}\n\n`);
            };
            (logStore as any).__onLog = pushHandler;

            req.on('close', () => {
              clearInterval(pushInterval);
              delete (logStore as any).__onLog;
            });
          } else if (req.method === 'GET' || req.method === 'HEAD') {
            // Polling mode: return logs since a given ID
            const url = new URL(req.url || '', 'http://localhost');
            const since = parseInt(url.searchParams.get('since') || '0', 10);
            const newLogs = logStore.filter(l => l.id > since);
            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Access-Control-Allow-Origin', '*');
            res.end(JSON.stringify({ logs: newLogs, latestId: logId - 1 }));
          } else if (req.method === 'DELETE') {
            // Clear logs
            logStore.length = 0;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } else {
            next();
          }
        });

        // Override array push to intercept new entries for SSE subscribers
        const origPush2 = logStore.push.bind(logStore);
        logStore.push = (...items: LogEntry[]) => {
          const result = origPush2(...items);
          for (const item of items) {
            const handler = (logStore as any).__onLog;
            if (handler) handler(item);
          }
          return result;
        };

        // ── Serve downloaded audio for playback — must be BEFORE /api/ytdl
        //    to catch /api/ytdl/audio/:filename before the general download handler
        server.middlewares.use('/api/ytdl/audio/', async (req, res, next) => {
          if (req.method !== 'GET') {
            next();
            return;
          }
          const pathParts = (req.url || '').split('/').filter(Boolean);
          const filename = decodeURIComponent(pathParts[pathParts.length - 1] || '');
          if (!filename) {
            res.statusCode = 404;
            res.end('Not found');
            return;
          }
          const filePath = path.join(tempDir, filename);
          if (!filePath.startsWith(tempDir)) {
            res.statusCode = 403;
            res.end('Forbidden');
            return;
          }
          try {
            if (!fs.existsSync(filePath)) {
              res.statusCode = 404;
              res.end('File not found');
              return;
            }
            const stat = fs.statSync(filePath);
            const ext = path.extname(filename).toLowerCase();
            const mimeTypes: Record<string, string> = {
              '.mp3': 'audio/mpeg',
              '.wav': 'audio/wav',
              '.ogg': 'audio/ogg',
              '.flac': 'audio/flac',
              '.m4a': 'audio/mp4',
              '.aac': 'audio/aac',
            };
            res.setHeader('Content-Type', mimeTypes[ext] || 'application/octet-stream');
            res.setHeader('Content-Length', stat.size);
            res.setHeader('Accept-Ranges', 'bytes');
            const stream = fs.createReadStream(filePath);
            stream.pipe(res);
            stream.on('error', () => {
              res.statusCode = 500;
              res.end('Error streaming file');
            });
          } catch (err) {
            res.statusCode = 500;
            res.end('Server error');
          }
        });

        // ── Trim audio — must be BEFORE /api/ytdl to catch POST /api/ytdl/trim
        server.middlewares.use('/api/ytdl/trim', async (req, res, next) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end(JSON.stringify({ error: 'POST required' }));
            return;
          }
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { url, filePath, startTime, endTime } = JSON.parse(body);
              if (!filePath || typeof startTime !== 'number' || typeof endTime !== 'number') {
                addLog('error', '/api/ytdl/trim', 'Missing required fields', 'validate');
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing required fields: filePath, startTime, endTime' }));
                return;
              }
              addLog('info', '/api/ytdl/trim', `Trimming: ${startTime}s \u2192 ${endTime}s`, 'trim');
              const pathParts = (filePath || '').split('/').filter(Boolean);
              const bareFileName = decodeURIComponent(pathParts[pathParts.length - 1] || '');
              addLog('info', '/api/ytdl/trim', `Looking for file: ${bareFileName}`, 'trim');
              const existingTemp = bareFileName ? fs.readdirSync(tempDir).find(f => f === bareFileName) : undefined;
              if (existingTemp) {
                const localPath = path.join(tempDir, existingTemp);
                // Sanitize the trimmed filename
                const safeTrimName = sanitizeFilename(existingTemp);
                if (safeTrimName !== existingTemp) {
                  const safePath = path.join(tempDir, safeTrimName);
                  try {
                    fs.renameSync(localPath, safePath);
                    addLog('info', '/api/ytdl/trim', `Sanitized: "${existingTemp}" → "${safeTrimName}"`, 'trim');
                  } catch {}
                  const result = await trimAudio(safePath, safeTrimName, startTime, endTime, tempDir);
                  if (result) {
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify(result));
                    return;
                  }
                } else {
                  const result = await trimAudio(localPath, existingTemp, startTime, endTime, tempDir);
                  if (result) {
                    res.setHeader('Content-Type', 'application/json');
                    res.end(JSON.stringify(result));
                    return;
                  }
                }
              }
              const dlTimestamp = Date.now();
              const prefix = `yt_${dlTimestamp}_`;
              const outTmpl = path.join(tempDir, `${prefix}%(title)s_trimmed.%(ext)s`);
              execSync(
                `yt-dlp -x --audio-format mp3 --audio-quality 0 --download-sections "*${startTime}-${endTime}" -o "${outTmpl}" "${url}"`,
                { timeout: 300_000, stdio: 'pipe' },
              );
              const files = fs.readdirSync(tempDir);
              const trimmedFile = files.find(f => f.startsWith(prefix) && f.endsWith('.mp3'));
              if (!trimmedFile) throw new Error('Trim download completed but no MP3 file was found');
              const localPath = path.join(tempDir, trimmedFile);
              const fileStats = fs.statSync(localPath);
              addLog('success', '/api/ytdl/trim', `Trimmed: ${trimmedFile} (${(fileStats.size / 1024 / 1024).toFixed(1)} MB)`, 'trim');
              const comfyResult = await uploadToComfyui(localPath, trimmedFile);
              if (comfyResult) {
                addLog('success', '/api/ytdl/trim', 'Uploaded trimmed file to ComfyUI', 'upload');
              } else {
                addLog('warn', '/api/ytdl/trim', 'ComfyUI offline \u2014 serving trimmed locally', 'upload');
              }
              let playbackUrl: string;
              if (comfyResult) {
                playbackUrl = `/comfy-api/view?filename=${encodeURIComponent(comfyResult.filePath)}&type=input`;
                try { fs.unlinkSync(localPath); } catch {}
              } else {
                playbackUrl = `/api/ytdl/audio/${encodeURIComponent(trimmedFile)}`;
              }
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ filePath: playbackUrl, fileName: trimmedFile }));
            } catch (err: any) {
              addLog('error', '/api/ytdl/trim', `Failed: ${err.message}`, 'error');
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message || 'Trim failed' }));
            }
          });
        });

        // ── POST /api/ytdl \u2014 Download audio (general handler, sub-paths handled above) \u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014\u2014
        server.middlewares.use('/api/ytdl', async (req, res, next) => {
          // Pass through non-POST requests
          if (req.method !== 'POST') {
            next();
            return;
          }

          // Collect request body
          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { url } = JSON.parse(body);
              if (!url || typeof url !== 'string') {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing or invalid "url" field' }));
                return;
              }

              addLog('info', '/api/ytdl', `Starting download: ${url}`, 'download');

              // Store the timestamp before download to avoid race condition
              const dlTimestamp = Date.now();
              const prefix = `yt_${dlTimestamp}_`;
              const outTmpl = path.join(tempDir, `${prefix}%(title)s.%(ext)s`);

              // Run yt-dlp to download audio only
              addLog('info', '/api/ytdl', 'Running yt-dlp...', 'download');
              const ytOut = execSync(
                `yt-dlp -x --audio-format mp3 --audio-quality 0 -o "${outTmpl}" "${url}"`,
                { timeout: 300_000, stdio: 'pipe' },
              );

              // Find the downloaded file by prefix (same timestamp as template)
              const files = fs.readdirSync(tempDir);
              let mp3File: string | undefined = files.find(f => f.startsWith(prefix) && f.endsWith('.mp3'));
              if (!mp3File) {
                // Fallback: parse yt-dlp output for the destination filename
                const outStr = ytOut.toString('utf-8');
                const destMatch = outStr.match(/Destination:\s+(.+\.[a-z0-9]+)/i);
                if (destMatch) {
                  const destPath = destMatch[1].trim();
                  const destName = path.basename(destPath);
                  // Check if the file exists
                  const existing = files.find(f => f === destName || f.endsWith('.mp3'));
                  if (existing) mp3File = existing;
                }
              }
              if (!mp3File) {
                // Last resort: grab any mp3
                const allMp3 = files.filter(f => f.endsWith('.mp3'));
                if (allMp3.length === 0) {
                  throw new Error('Download completed but no MP3 file was found');
                }
              }

              // Get the actual downloaded file
              const latestMp3 = (mp3File as string) || files.filter(f => f.endsWith('.mp3'))[0];
              const localPath = path.join(tempDir, latestMp3);
              const fileSize = fs.statSync(localPath).size;

              addLog('success', '/api/ytdl', `Downloaded: ${latestMp3} (${(fileSize / 1024 / 1024).toFixed(1)} MB)`, 'download');

              // Sanitize the filename to avoid filesystem issues with special Unicode chars (e.g. ⧸)
              const safeName = sanitizeFilename(latestMp3);
              if (safeName !== latestMp3) {
                // Rename the local file to the sanitized version
                const safePath = path.join(tempDir, safeName);
                try {
                  fs.renameSync(localPath, safePath);
                  addLog('info', '/api/ytdl', `Sanitized filename: "${latestMp3}" → "${safeName}"`, 'upload');
                } catch (renameErr) {
                  // If rename fails (e.g. permissions), use the original
                  addLog('warn', '/api/ytdl', `Could not rename file, using original: ${renameErr}`, 'upload');
                }
              }
              const finalLocalPath = safeName !== latestMp3 ? path.join(tempDir, safeName) : localPath;
              const finalName = safeName !== latestMp3 ? safeName : latestMp3;

              // Upload to ComfyUI server
              addLog('info', '/api/ytdl', 'Uploading to ComfyUI...', 'upload');
              const comfyResult = await uploadToComfyui(finalLocalPath, finalName);
              if (comfyResult) {
                addLog('success', '/api/ytdl', 'Uploaded to ComfyUI', 'upload');
              } else {
                addLog('warn', '/api/ytdl', 'ComfyUI offline — serving locally', 'upload');
              }

              // Also fetch lyrics
              addLog('info', '/api/ytdl', 'Fetching lyrics...', 'lyrics');
              const lyrics = fetchLyrics(url);
              if (lyrics) {
                addLog('success', '/api/ytdl', `Lyrics fetched (${lyrics.split('\n').length} lines)`, 'lyrics');
              } else {
                addLog('warn', '/api/ytdl', 'No lyrics found', 'lyrics');
              }

              // Build a proper playback URL for the browser
              let playbackUrl: string;
              if (comfyResult) {
                // File is on ComfyUI — serve via the comfy-api proxy
                playbackUrl = `/comfy-api/view?filename=${encodeURIComponent(comfyResult.filePath)}&type=input`;
                // Cleanup: remove the temp file since it's now on ComfyUI
                try { fs.unlinkSync(localPath); } catch { /* best-effort */ }
              } else {
                // ComfyUI is offline — keep the temp file and serve it locally
                playbackUrl = `/api/ytdl/audio/${encodeURIComponent(latestMp3)}`;
                // File stays in tempDir for serving
              }

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                filePath: playbackUrl,
                fileName: latestMp3,
                fileSize,
                lyrics,
                downloadDir: tempDir,
              }));

            } catch (err: any) {
              addLog('error', '/api/ytdl', `Failed: ${err.message}`, 'error');
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message || 'Download failed' }));
            }
          });
        });          // ── POST /api/lyrics-proxy — Proxy to lyrics.ovh (CORS bypass) ─
        server.middlewares.use('/api/lyrics-proxy', async (req, res, next) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end(JSON.stringify({ error: 'POST required' }));
            return;
          }

          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { artist, song } = JSON.parse(body);
              if (!song) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing song title', lyrics: '' }));
                return;
              }
              addLog('info', '/api/lyrics-proxy', `Fetching lyrics: ${artist ? artist + ' - ' : ''}${song}`, 'proxy');
              const encodedArtist = encodeURIComponent((artist || '').trim());
              const encodedSong = encodeURIComponent(song.trim());
              // Build URL: if artist is empty, use just the song name (some endpoints accept this)
              const apiUrl = encodedArtist
                ? `https://api.lyrics.ovh/v1/${encodedArtist}/${encodedSong}`
                : `https://api.lyrics.ovh/v1/${encodedSong}`;
              addLog('info', '/api/lyrics-proxy', `Requesting: ${apiUrl.slice(0, 80)}...`, 'proxy');
              const lyrRes = await fetch(apiUrl, {
                signal: AbortSignal.timeout(20_000),
              });
              if (lyrRes.ok) {
                const json = await lyrRes.json();
                addLog('success', '/api/lyrics-proxy', `Got lyrics (${(json.lyrics || '').length} chars)`, 'proxy');
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ lyrics: json.lyrics || '' }));
              } else {
                addLog('warn', '/api/lyrics-proxy', `lyrics.ovh returned ${lyrRes.status}`, 'proxy');
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ lyrics: '', error: `lyrics.ovh returned ${lyrRes.status}` }));
              }
            } catch (err: any) {
              addLog('error', '/api/lyrics-proxy', `Failed: ${err.message}`, 'error');
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ lyrics: '', error: err.message || 'Lyrics proxy failed' }));
            }
          });
        });

        // ── POST /api/llm-generate — Proxy to local Ollama (with model fallback) ─
        server.middlewares.use('/api/llm-generate', async (req, res, next) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end(JSON.stringify({ error: 'POST required' }));
            return;
          }

          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const params = JSON.parse(body);
              const requestedModel = params.model || 'llama3.2';
              addLog('info', '/api/llm-generate', `Request to model: ${requestedModel}`, 'llm');

              // Try the requested model, then fall back to available models
              const fallbackModels = [
                requestedModel,
                'gemma4:12b',
                'gemma4',
                'gemma4:e4b',
                'qwen3.5:27b',
                'llama3',
                'llama3.1',
                'llama3.2',
                'mistral',
                'gemma2',
              ];
              // Deduplicate while preserving order
              const uniqueModels = [...new Set(fallbackModels)];

              let ollamaJson: any = null;
              let usedModel = '';

              for (const model of uniqueModels) {
                try {
                  const ollamaRes = await fetch('http://127.0.0.1:11434/api/generate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      model,
                      prompt: params.prompt || '',
                      system: params.system || '',
                      stream: false,
                      options: { temperature: params.temperature ?? 0.3, ...(params.options || {}) },
                    }),
                    signal: AbortSignal.timeout(300_000), // 5 min for model load
                  });
                  if (ollamaRes.ok) {
                    ollamaJson = await ollamaRes.json();
                    usedModel = model;
                    addLog('success', '/api/llm-generate', `Using model: ${model}`, 'llm');
                    break;
                  }
                  // If 404, the model doesn't exist — try next
                  if (ollamaRes.status === 404) {
                    addLog('warn', '/api/llm-generate', `Model "${model}" not found, trying next...`, 'llm');
                    continue;
                  }
                  // Other errors (e.g., 500) — fail immediately
                  throw new Error(`Ollama returned ${ollamaRes.status} for model "${model}"`);
                } catch (err: any) {
                  if (err.name === 'AbortError') {
                    addLog('warn', '/api/llm-generate', `Model "${model}" timed out, trying next...`, 'llm');
                    continue;
                  }
                  // Re-throw non-404, non-timeout errors
                  if (!err.message?.includes('not found') && !err.message?.includes('404')) {
                    throw err;
                  }
                }
              }

              if (ollamaJson) {
                const respLen = (ollamaJson.response || '').length;
                addLog('success', '/api/llm-generate', `Response (${respLen} chars) from ${usedModel}`, 'llm');
                res.setHeader('Content-Type', 'application/json');
                res.end(JSON.stringify({ response: ollamaJson.response || '', model: usedModel }));
              } else {
                addLog('error', '/api/llm-generate', 'No available Ollama model found', 'llm');
                throw new Error('No available Ollama model found. Please install a model (e.g., `ollama pull llama3`)');
              }

            } catch (err: any) {
              addLog('error', '/api/llm-generate', `Failed: ${err.message}`, 'error');
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message || 'Ollama request failed', response: '' }));
            }
          });
        });

        // ── POST /api/fetch-recipe — Fetch a recipe from a URL via Ollama ─
        server.middlewares.use('/api/fetch-recipe', async (req, res, next) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end(JSON.stringify({ error: 'POST required' }));
            return;
          }

          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { url } = JSON.parse(body);
              if (!url) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing URL' }));
                return;
              }

              addLog('info', '/api/fetch-recipe', `Fetching recipe from: ${url}`, 'fetch-recipe');

              // Fetch the webpage
              const pageRes = await fetch(url, {
                signal: AbortSignal.timeout(15_000),
                headers: {
                  'User-Agent': 'Mozilla/5.0 (compatible; RecipeParser/1.0)',
                  'Accept': 'text/html,application/xhtml+xml',
                },
              });

              if (!pageRes.ok) {
                throw new Error(`Failed to fetch URL: ${pageRes.status}`);
              }

              const html = await pageRes.text();
              addLog('info', '/api/fetch-recipe', `Fetched ${(html.length / 1024).toFixed(0)}KB of HTML`, 'fetch-recipe');

              // Extract useful text content (strip scripts, styles, nav)
              const textContent = html
                .replace(/<script[\s\S]*?<\/script>/gi, '')
                .replace(/<style[\s\S]*?<\/style>/gi, '')
                .replace(/<nav[\s\S]*?<\/nav>/gi, '')
                .replace(/<header[\s\S]*?<\/header>/gi, '')
                .replace(/<footer[\s\S]*?<\/footer>/gi, '')
                .replace(/<[^>]+>/g, '\n')
                .replace(/\s+/g, ' ')
                .replace(/&amp;/g, '&')
                .replace(/&lt;/g, '<')
                .replace(/&gt;/g, '>')
                .replace(/&quot;/g, '"')
                .replace(/&#39;/g, "'")
                .replace(/\n\s*\n/g, '\n\n')
                .trim();

              // Truncate to first 8000 chars (enough for recipe extraction)
              const truncated = textContent.slice(0, 8000);

              addLog('info', '/api/fetch-recipe', `Extracted ${truncated.length} chars of text, sending to Ollama`, 'fetch-recipe');

              // Use Ollama to extract structured recipe data (with model fallback)
              const recipeModels = [...new Set(['gemma4', 'gemma4:12b', 'gemma4:e4b', 'qwen3.5:27b', 'llama3.2', 'llama3', 'llama3.1', 'mistral', 'gemma2'])];
              let ollamaJson: any = null;

              for (const model of recipeModels) {
                try {
                  const res = await fetch('http://127.0.0.1:11434/api/generate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      model,
                      system: 'You are a recipe parser. Extract recipe information from the webpage text and return ONLY valid JSON without markdown or extra text.',
                      prompt: `Extract the recipe from the following webpage text. Return ONLY this JSON format (no markdown, no explanation):
{
  "recipeName": "the recipe/dish name",
  "ingredients": "list of ingredients, one per line",
  "instructions": "step-by-step cooking instructions, one step per line"
}

If you cannot find a recipe, return the JSON with empty strings.

Webpage text:
${truncated}`,
                      stream: false,
                      options: { temperature: 0.1, num_predict: 2048 },
                    }),
                    signal: AbortSignal.timeout(120_000),
                  });

                  if (res.ok) {
                    ollamaJson = await res.json();
                    addLog('success', '/api/fetch-recipe', `Recipe extraction via ${model}`, 'fetch-recipe');
                    break;
                  }

                  if (res.status === 404) {
                    addLog('warn', '/api/fetch-recipe', `Model "${model}" not found, trying next...`, 'fetch-recipe');
                    continue;
                  }
                  throw new Error(`Ollama returned ${res.status} for model "${model}"`);
                } catch (err: any) {
                  if (err.name === 'AbortError') {
                    addLog('warn', '/api/fetch-recipe', `Model "${model}" timed out, trying next...`, 'fetch-recipe');
                    continue;
                  }
                  if (!err.message?.includes('not found') && !err.message?.includes('404')) {
                    throw err;
                  }
                }
              }

              if (!ollamaJson) {
                throw new Error('No available Ollama model found for recipe extraction. Please install a model (e.g., `ollama pull gemma4`)');
              }
              const responseText = ollamaJson.response || '';

              // Try to extract JSON from the response
              let recipeData = { recipeName: '', ingredients: '', instructions: '' };
              try {
                const jsonMatch = responseText.match(/\{[\s\S]*\}/);
                if (jsonMatch) {
                  const parsed = JSON.parse(jsonMatch[0]);
                  recipeData = {
                    recipeName: parsed.recipeName || parsed.name || parsed.title || '',
                    ingredients: parsed.ingredients || '',
                    instructions: parsed.instructions || parsed.directions || parsed.steps || '',
                  };
                }
              } catch (e) {
                addLog('warn', '/api/fetch-recipe', 'Could not parse JSON from Ollama response, using raw text', 'fetch-recipe');
                recipeData = {
                  recipeName: url.split('/').pop()?.replace(/-/g, ' ') || 'Unknown Recipe',
                  ingredients: '',
                  instructions: responseText.slice(0, 2000),
                };
              }

              addLog('success', '/api/fetch-recipe', `Extracted recipe: "${recipeData.recipeName || 'Unknown'}"`, 'fetch-recipe');

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify(recipeData));

            } catch (err: any) {
              addLog('error', '/api/fetch-recipe', `Failed: ${err.message}`, 'error');
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ error: err.message || 'Recipe fetch failed', recipeName: '', ingredients: '', instructions: '' }));
            }
          });
        });

        // ── POST /api/translate — Translate lyrics via Ollama ──────
        server.middlewares.use('/api/translate', async (req, res, next) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end(JSON.stringify({ error: 'POST required' }));
            return;
          }

          let body = '';
          req.on('data', (chunk) => { body += chunk; });
          req.on('end', async () => {
            try {
              const { text, sourceLang, targetLang, romanize } = JSON.parse(body);
              if (!text || !targetLang) {
                addLog('error', '/api/translate', 'Missing required fields: text, targetLang', 'validate');
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing required fields: text, targetLang' }));
                return;
              }
              addLog('info', '/api/translate', `Translating ${(text || '').length} chars: ${sourceLang || 'auto'} → ${targetLang}${romanize ? ' (with romanization)' : ''}`, 'translate');

              // Build the prompt for Ollama
              const src = sourceLang && sourceLang !== 'auto' ? sourceLang : 'the detected language';
              const shouldRomanize = romanize === true;

              const systemPrompt = shouldRomanize
                ? `You are a professional lyrics translator. Translate the following song lyrics from ${src} to ${targetLang}.\nPreserve line breaks, stanza structure, and song formatting.\n\nIMPORTANT: You MUST return TWO things:\n1. "translation": the full lyrics translated into ${targetLang} (in its native script)\n2. "romanization": the SAME translated lyrics written in English/Latin phonetic spelling so an English speaker can pronounce them\n\nReturn in this EXACT JSON format without markdown, no extra text:\n{"translation": "<translated lyrics in native script>", "romanization": "<translated lyrics in Latin phonetic spelling>"}`
                : `You are a professional lyrics translator. Translate the following song lyrics from ${src} to ${targetLang}.\nPreserve line breaks, stanza structure, and song formatting.\n\nReturn ONLY the translated text in JSON format without markdown:\n{"translation": "<translated lyrics>"}`;

              // Also increase num_predict for romanization (needs more tokens)
              const numPredict = shouldRomanize ? 8192 : 4096;

              // Try requested model with fallback (same pattern as /api/llm-generate)
              const fallbackModels = [...new Set([
                'gemma4:12b',
                'gemma4',
                'gemma4:e4b',
                'qwen3.5:27b',
                'llama3.2',
                'llama3',
                'llama3.1',
                'mistral',
                'gemma2',
              ])];

              let ollamaJson: any = null;
              let usedModel = '';

              for (const model of fallbackModels) {
                try {
                  const ollamaRes = await fetch('http://127.0.0.1:11434/api/generate', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      model,
                      system: systemPrompt,
                      prompt: text,
                      stream: false,
                      options: { temperature: 0.3, num_predict: numPredict },
                    }),
                    signal: AbortSignal.timeout(600_000), // 10 min for model load + full translation
                  });

                  if (ollamaRes.ok) {
                    ollamaJson = await ollamaRes.json();
                    usedModel = model;
                    addLog('success', '/api/translate', `Using model: ${model}`, 'translate');
                    break;
                  }

                  if (ollamaRes.status === 404) {
                    addLog('warn', '/api/translate', `Model "${model}" not found, trying next...`, 'translate');
                    continue;
                  }
                  throw new Error(`Ollama returned ${ollamaRes.status} for model "${model}"`);
                } catch (err: any) {
                  if (err.name === 'AbortError') {
                    addLog('warn', '/api/translate', `Model "${model}" timed out, trying next...`, 'translate');
                    continue;
                  }
                  if (!err.message?.includes('not found') && !err.message?.includes('404')) {
                    throw err;
                  }
                }
              }

              if (!ollamaJson) {
                throw new Error('No available Ollama model found for translation. Please install a model (e.g., `ollama pull gemma4`)');
              }

              const responseText = ollamaJson.response || '';

              // Parse the JSON from Ollama's response
              let translation = text; // fallback: original text
              let romanization = '';

              try {
                // Try to extract JSON from response (handle potential markdown wrapping)
                const jsonMatch = responseText.match(/\{[\s\S]*\}/);
                if (jsonMatch) {
                  const parsed = JSON.parse(jsonMatch[0]);
                  translation = parsed.translation || parsed.text || parsed.lyrics || text;
                  romanization = parsed.romanization || '';
                } else {
                  translation = responseText.trim();
                }
              } catch {
                // If JSON parsing fails, use the raw response
                translation = responseText.trim() || text;
              }

              addLog('success', '/api/translate', `Response from ${usedModel}: translation=${(translation || '').length} chars${romanization ? `, romanization=${(romanization || '').length} chars` : ''}`, 'translate');

              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ translation, romanization }));

            } catch (err: any) {
              addLog('error', '/api/translate', `Failed: ${err.message}`, 'error');
              res.statusCode = 500;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({
                error: err.message || 'Translation failed',
                translation: body ? JSON.parse(body).text || '' : '',
                romanization: '',
              }));
            }
          });
        });


      },
    },
  ],
  server: {
    port: 3000,
    strictPort: false,
    proxy: {
      '/comfy-api': {
        target: 'http://127.0.0.1:8188',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/comfy-api/, ''),
        ws: true,
        headers: {
          Origin: 'http://127.0.0.1:8188'
        }
      }
    }
  }
})
