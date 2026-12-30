import http from 'node:http';
import { parse } from 'node:url';
import next from 'next';
import { WebSocketServer, type WebSocket } from 'ws';
import { Modality, type LiveServerMessage } from '@google/genai';
import { liveAi } from './lib/live-client.ts';

const ALLOWED_TARGET_LANGUAGES = new Set([
  'bn',
  'en',
  'hi',
  'ur',
  'ar',
  'es',
  'fr',
  'de',
  'pt',
  'ms',
  'id',
  'th',
  'zh',
  'ja',
  'ko',
]);

const ALLOWED_PRESET_VOICES = new Set([
  'Kore',
  'Zephyr',
  'Puck',
  'Charon',
  'Fenrir',
]);

const WS_PATH = '/ws/live-translate';
const MAX_AUDIO_FRAME_CHARS = 250_000;

interface ClientStartMessage {
  type: 'start';
  targetLanguageCode?: string;
  echoTargetLanguage?: boolean;
  voiceName?: string;
}

interface ClientAudioMessage {
  type: 'audio';
  audio?: string;
}

interface ClientStopMessage {
  type: 'stop';
}

type ClientControlMessage = ClientStartMessage | ClientAudioMessage | ClientStopMessage;

function sendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getAllowedOrigin(): string | null {
  const raw = process.env['APP_URL'];
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return null;
  }
}

function isAllowedWsOrigin(originHeader: string | undefined, hostHeader: string | undefined): boolean {
  if (!originHeader) return true;
  const appOrigin = getAllowedOrigin();
  if (appOrigin && originHeader === appOrigin) return true;
  if (hostHeader) {
    try {
      const parsed = new URL(originHeader);
      if (parsed.host === hostHeader) return true;
    } catch {
      return false;
    }
  }
  return false;
}

const dev = process.env['NODE_ENV'] !== 'production';
const port = Number(process.env['PORT'] || 3000);
const hostname = '0.0.0.0';

const app = next({ dev, dir: process.cwd(), hostname, port });
const handle = app.getRequestHandler();

function safeParseUrl(rawUrl: string | undefined) {
  try {
    return parse(rawUrl || '/', true);
  } catch {
    return parse('/', true);
  }
}

async function bootstrap() {
  await app.prepare();
  const upgradeHandler = app.getUpgradeHandler();

  const server = http.createServer((req, res) => {
    const parsedUrl = safeParseUrl(req.url);
    Promise.resolve()
      .then(() => handle(req, res, parsedUrl))
      .catch((err) => {
        console.error('Request handler error:', err);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.end('Internal Server Error');
        } else if (!res.writableEnded) {
          res.end();
        }
      });
  });

  server.on('clientError', (_err, socket) => {
    if (!socket.destroyed) {
      socket.destroy();
    }
  });

  server.on('error', (err) => {
    console.error('HTTP server error:', err);
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 512 * 1024 });

  wss.on('error', (err) => {
    console.error('WebSocket server error:', err);
  });

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {
      // Prevent unhandled socket errors from crashing the process on abrupt disconnects
    });

    const parsedUrl = safeParseUrl(req.url);
    if (parsedUrl.pathname !== WS_PATH) {
      Promise.resolve()
        .then(() => upgradeHandler(req, socket, head))
        .catch((err) => {
          console.error('Next.js upgrade handler error:', err);
          if (!socket.destroyed) socket.destroy();
        });
      return;
    }

    if (!isAllowedWsOrigin(req.headers.origin, req.headers.host)) {
      if (!socket.destroyed) {
        socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
        socket.destroy();
      }
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    let sessionPromise: Promise<Awaited<ReturnType<typeof liveAi.live.connect>>> | null = null;
    let active = true;

    const closeSession = async () => {
      if (!sessionPromise) return;
      const current = sessionPromise;
      sessionPromise = null;
      try {
        const session = await current;
        session.close();
      } catch {
        // Ignore teardown errors
      }
    };

    clientWs.on('error', (err) => {
      console.error('Live Translate WebSocket client error:', err);
      active = false;
      void closeSession();
    });

    clientWs.on('message', async (raw) => {
      let msg: ClientControlMessage;
      try {
        msg = JSON.parse(raw.toString()) as ClientControlMessage;
      } catch {
        sendJson(clientWs, { type: 'error', error: 'Invalid message format.' });
        return;
      }

      if (msg.type === 'start') {
        if (!process.env['GEMINI_API_KEY']) {
          sendJson(clientWs, {
            type: 'error',
            error: 'GEMINI_API_KEY is not configured in Settings > Secrets.',
          });
          return;
        }

        await closeSession();

        const targetLanguageCode =
          msg.targetLanguageCode && ALLOWED_TARGET_LANGUAGES.has(msg.targetLanguageCode)
            ? msg.targetLanguageCode
            : 'en';
        const echoTargetLanguage = Boolean(msg.echoTargetLanguage);
        const voiceName =
          msg.voiceName && ALLOWED_PRESET_VOICES.has(msg.voiceName) ? msg.voiceName : undefined;

        sendJson(clientWs, { type: 'status', status: 'connecting' });

        try {
          const config: Parameters<typeof liveAi.live.connect>[0]['config'] = {
            responseModalities: [Modality.AUDIO],
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            translationConfig: {
              targetLanguageCode,
              echoTargetLanguage,
            },
          };

          if (voiceName) {
            config.speechConfig = {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName },
              },
            };
          }

          sessionPromise = liveAi.live.connect({
            model: 'gemini-4-live-translate',
            config,
            callbacks: {
              onopen: () => {
                if (active) {
                  sendJson(clientWs, { type: 'status', status: 'live', targetLanguageCode });
                }
              },
              onmessage: (message: LiveServerMessage) => {
                if (!active) return;
                const content = message.serverContent;
                if (content?.inputTranscription?.text) {
                  sendJson(clientWs, {
                    type: 'inputTranscript',
                    text: content.inputTranscription.text,
                  });
                }
                if (content?.outputTranscription?.text) {
                  sendJson(clientWs, {
                    type: 'outputTranscript',
                    text: content.outputTranscription.text,
                  });
                }
                for (const part of content?.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    sendJson(clientWs, { type: 'audio', audio: part.inlineData.data });
                  }
                }
                if (content?.interrupted) {
                  sendJson(clientWs, { type: 'interrupted' });
                }
                if (content?.turnComplete) {
                  sendJson(clientWs, { type: 'turnComplete' });
                }
              },
              onerror: (err) => {
                console.error('Gemini Live Translate error:', err);
                if (active) {
                  sendJson(clientWs, {
                    type: 'error',
                    error: 'Live translation stream encountered an error. Please restart the session.',
                  });
                }
              },
              onclose: () => {
                if (active) {
                  sendJson(clientWs, { type: 'status', status: 'idle' });
                }
              },
            },
          });

          await sessionPromise;
        } catch (err) {
          console.error('Failed to connect Gemini Live Translate:', err);
          sessionPromise = null;
          sendJson(clientWs, {
            type: 'error',
            error:
              err instanceof Error
                ? err.message
                : 'Could not start live translation right now.',
          });
        }
        return;
      }

      if (msg.type === 'audio' && typeof msg.audio === 'string') {
        if (!sessionPromise || msg.audio.length === 0 || msg.audio.length > MAX_AUDIO_FRAME_CHARS) {
          return;
        }
        const pending = sessionPromise;
        pending
          .then((session) => {
            if (!active || sessionPromise !== pending) return;
            session.sendRealtimeInput({
              audio: { data: msg.audio as string, mimeType: 'audio/pcm;rate=16000' },
            });
          })
          .catch(() => {
            // Session already closed
          });
        return;
      }

      if (msg.type === 'stop') {
        await closeSession();
        sendJson(clientWs, { type: 'status', status: 'idle' });
      }
    });

    clientWs.on('close', () => {
      active = false;
      void closeSession();
    });
  });

  const shutdown = (signal: string) => {
    console.log(`Received ${signal}, shutting down ReplyMate AI server...`);
    wss.close();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.listen(port, hostname, () => {
    console.log(`ReplyMate AI ready on http://${hostname}:${port}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

bootstrap().catch((err) => {
  console.error('Failed to start ReplyMate AI server:', err);
  process.exit(1);
});
