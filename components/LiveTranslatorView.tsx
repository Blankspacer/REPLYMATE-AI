'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  Copy,
  Languages,
  Mic,
  MicOff,
  RotateCcw,
} from 'lucide-react';

interface LiveTranslatorViewProps {
  onSendToComposer: (text: string) => void;
  onNotify: (message: string, tone?: 'success' | 'error') => void;
}

const TARGET_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'bn', label: 'Bangla (বাংলা)' },
  { code: 'hi', label: 'Hindi' },
  { code: 'ur', label: 'Urdu' },
  { code: 'ar', label: 'Arabic' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ms', label: 'Malay' },
  { code: 'id', label: 'Indonesian' },
  { code: 'th', label: 'Thai' },
  { code: 'zh', label: 'Chinese' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
] as const;

const VOICE_OPTIONS = [
  { value: '', label: 'Mirror speaker voice' },
  { value: 'Kore', label: 'Kore (Balanced)' },
  { value: 'Zephyr', label: 'Zephyr (Warm)' },
  { value: 'Puck', label: 'Puck (Bright)' },
  { value: 'Charon', label: 'Charon (Calm)' },
  { value: 'Fenrir', label: 'Fenrir (Deep)' },
] as const;

function float32ToInt16Base64(float32: Float32Array): string {
  const buffer = new ArrayBuffer(float32.length * 2);
  const view = new DataView(buffer);
  for (let i = 0; i < float32.length; i++) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64PcmToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const view = new DataView(bytes.buffer);
  const sampleCount = Math.floor(bytes.byteLength / 2);
  const out = new Float32Array(new ArrayBuffer(sampleCount * 4));
  for (let i = 0; i < sampleCount; i++) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}

export function LiveTranslatorView({
  onSendToComposer,
  onNotify,
}: LiveTranslatorViewProps) {
  const [targetLanguageCode, setTargetLanguageCode] = useState<string>('en');
  const [voiceName, setVoiceName] = useState<string>('');
  const [echoTargetLanguage, setEchoTargetLanguage] = useState(false);

  const [status, setStatus] = useState<'idle' | 'connecting' | 'live'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [inputTranscript, setInputTranscript] = useState('');
  const [outputTranscript, setOutputTranscript] = useState('');
  const [micLevel, setMicLevel] = useState(0);
  const [copiedTarget, setCopiedTarget] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const outputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const isStreamingRef = useRef<boolean>(false);

  const stopScheduledAudio = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current.clear();
    if (outputCtxRef.current) {
      nextStartTimeRef.current = outputCtxRef.current.currentTime;
    } else {
      nextStartTimeRef.current = 0;
    }
  }, []);

  const teardownSession = useCallback(
    (sendStop = true) => {
      isStreamingRef.current = false;
      setMicLevel(0);

      if (processorRef.current) {
        processorRef.current.onaudioprocess = null;
        try {
          processorRef.current.disconnect();
        } catch {
          // ignore
        }
        processorRef.current = null;
      }

      if (sourceRef.current) {
        try {
          sourceRef.current.disconnect();
        } catch {
          // ignore
        }
        sourceRef.current = null;
      }

      if (mediaStreamRef.current) {
        for (const track of mediaStreamRef.current.getTracks()) {
          track.stop();
        }
        mediaStreamRef.current = null;
      }

      stopScheduledAudio();

      if (inputCtxRef.current) {
        inputCtxRef.current.close().catch(() => undefined);
        inputCtxRef.current = null;
      }

      if (outputCtxRef.current) {
        outputCtxRef.current.close().catch(() => undefined);
        outputCtxRef.current = null;
      }

      if (wsRef.current) {
        const ws = wsRef.current;
        wsRef.current = null;
        try {
          if (sendStop && ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'stop' }));
          }
          ws.close();
        } catch {
          // ignore
        }
      }

      setStatus('idle');
    },
    [stopScheduledAudio],
  );

  useEffect(() => {
    return () => {
      teardownSession(false);
    };
  }, [teardownSession]);

  const playPcm24Chunk = useCallback((base64Audio: string) => {
    const ctx = outputCtxRef.current;
    if (!ctx) return;

    const samples = base64PcmToFloat32(base64Audio);
    if (samples.length === 0) return;

    const audioBuffer = ctx.createBuffer(1, samples.length, 24000);
    audioBuffer.copyToChannel(samples, 0);

    const source = ctx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(ctx.destination);

    const startAt = Math.max(nextStartTimeRef.current, ctx.currentTime);
    source.start(startAt);
    nextStartTimeRef.current = startAt + audioBuffer.duration;

    activeSourcesRef.current.add(source);
    source.onended = () => {
      activeSourcesRef.current.delete(source);
    };
  }, []);

  const startSession = async (overrideLang?: string) => {
    const lang = overrideLang ?? targetLanguageCode;
    if (overrideLang) setTargetLanguageCode(overrideLang);

    setError(null);
    setStatus('connecting');

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      mediaStreamRef.current = stream;

      const inputCtx = new AudioContext({ sampleRate: 16000 });
      const outputCtx = new AudioContext({ sampleRate: 24000 });
      await inputCtx.resume();
      await outputCtx.resume();
      inputCtxRef.current = inputCtx;
      outputCtxRef.current = outputCtx;
      nextStartTimeRef.current = outputCtx.currentTime;

      const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${wsProtocol}//${window.location.host}/ws/live-translate`);
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'start',
            targetLanguageCode: lang,
            echoTargetLanguage,
            voiceName: voiceName || undefined,
          }),
        );

        const source = inputCtx.createMediaStreamSource(stream);
        const processor = inputCtx.createScriptProcessor(4096, 1, 1);
        source.connect(processor);
        processor.connect(inputCtx.destination);
        sourceRef.current = source;
        processorRef.current = processor;

        processor.onaudioprocess = (event) => {
          if (!isStreamingRef.current || ws.readyState !== WebSocket.OPEN) return;
          const samples = event.inputBuffer.getChannelData(0);

          let sumSq = 0;
          for (let i = 0; i < samples.length; i++) {
            sumSq += samples[i] * samples[i];
          }
          const rms = Math.sqrt(sumSq / samples.length);
          setMicLevel(Math.min(1, rms * 5));

          const b64 = float32ToInt16Base64(samples);
          ws.send(JSON.stringify({ type: 'audio', audio: b64 }));
        };
      };

      ws.onmessage = (event) => {
        let msg: {
          type?: string;
          status?: 'idle' | 'connecting' | 'live';
          text?: string;
          audio?: string;
          error?: string;
        };
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        if (msg.type === 'status') {
          if (msg.status === 'live') {
            isStreamingRef.current = true;
            setStatus('live');
          } else if (msg.status === 'connecting') {
            setStatus('connecting');
          } else {
            isStreamingRef.current = false;
            setStatus('idle');
          }
        } else if (msg.type === 'inputTranscript' && msg.text) {
          setInputTranscript((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${msg.text}`);
        } else if (msg.type === 'outputTranscript' && msg.text) {
          setOutputTranscript((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}${msg.text}`);
        } else if (msg.type === 'audio' && msg.audio) {
          playPcm24Chunk(msg.audio);
        } else if (msg.type === 'interrupted') {
          stopScheduledAudio();
        } else if (msg.type === 'error') {
          setError(msg.error || 'Live translation encountered an issue.');
          teardownSession(false);
        }
      };

      ws.onerror = () => {
        setError(
          'Could not connect to the live translation bridge. Please try again.',
        );
        teardownSession(false);
      };

      ws.onclose = () => {
        if (isStreamingRef.current) {
          teardownSession(false);
        } else {
          setStatus('idle');
        }
      };
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone access was denied. Please allow microphone permissions to use live voice translation.'
          : err instanceof Error
            ? err.message
            : 'Could not start microphone capture.';
      setError(msg);
      teardownSession(false);
    }
  };

  const handleCopyTranslation = async () => {
    if (!outputTranscript.trim()) return;
    try {
      await navigator.clipboard.writeText(outputTranscript.trim());
      setCopiedTarget(true);
      onNotify('Translated text copied.');
      setTimeout(() => setCopiedTarget(false), 1800);
    } catch {
      onNotify('Could not copy automatically.', 'error');
    }
  };

  const isBanglaTarget = targetLanguageCode === 'bn';
  const activeLangLabel =
    TARGET_LANGUAGES.find((l) => l.code === targetLanguageCode)?.label ?? 'English';

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-slate-900">
            Live Voice Translator
          </h2>
          <p className="text-sm text-slate-600 mt-0.5 max-w-2xl">
            Speak naturally in Bangla, English, or 70+ languages and hear real-time translated
            speech while reading live transcripts. Ideal for buyer calls and voice messages.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={status !== 'idle'}
            onClick={() => setTargetLanguageCode('en')}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              targetLanguageCode === 'en'
                ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Translate to English
          </button>
          <button
            type="button"
            disabled={status !== 'idle'}
            onClick={() => setTargetLanguageCode('bn')}
            className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 ${
              targetLanguageCode === 'bn'
                ? 'border-emerald-700 bg-emerald-50 text-emerald-900'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            Translate to Bangla
          </button>
        </div>
      </div>

      {/* Controls Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="targetLangSelect"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Translate spoken audio into
            </label>
            <select
              id="targetLangSelect"
              value={targetLanguageCode}
              disabled={status !== 'idle'}
              onChange={(e) => setTargetLanguageCode(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 disabled:bg-slate-50 disabled:text-slate-500"
            >
              {TARGET_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label
              htmlFor="voicePresetSelect"
              className="block text-xs font-medium text-slate-700 mb-1.5"
            >
              Output voice
            </label>
            <select
              id="voicePresetSelect"
              value={voiceName}
              disabled={status !== 'idle'}
              onChange={(e) => setVoiceName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-700/20 focus:border-emerald-700 disabled:bg-slate-50 disabled:text-slate-500"
            >
              {VOICE_OPTIONS.map((v) => (
                <option key={v.label} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col justify-end">
            <label className="flex items-center gap-2.5 text-xs text-slate-700 h-[42px] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={echoTargetLanguage}
                disabled={status !== 'idle'}
                onChange={(e) => setEchoTargetLanguage(e.target.checked)}
                className="w-4 h-4 rounded border-slate-300 text-emerald-800 focus:ring-emerald-700"
              />
              <span>Echo speech already in {activeLangLabel}</span>
            </label>
          </div>
        </div>

        <div className="pt-2 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            {status === 'idle' ? (
              <button
                type="button"
                onClick={() => startSession()}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 transition-colors whitespace-nowrap shrink-0"
              >
                <Mic className="w-4 h-4" />
                Start Live Translation
              </button>
            ) : (
              <button
                type="button"
                onClick={() => teardownSession(true)}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-red-700 text-white text-sm font-semibold hover:bg-red-800 transition-colors whitespace-nowrap shrink-0"
              >
                <MicOff className="w-4 h-4" />
                Stop Translation
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setInputTranscript('');
                setOutputTranscript('');
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              Clear transcripts
            </button>
          </div>

          <div className="flex items-center gap-3 min-w-[180px]">
            <span className="text-xs font-medium text-slate-600 whitespace-nowrap shrink-0">
              {status === 'live'
                ? 'Listening live'
                : status === 'connecting'
                  ? 'Connecting...'
                  : 'Ready'}
            </span>
            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-700 origin-left transition-transform duration-75"
                style={{ transform: `scaleX(${status === 'live' ? Math.max(0.04, micLevel) : 0})` }}
              />
            </div>
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Live Transcripts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col min-h-[260px]">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Original spoken input
            </h3>
            <span className="text-xs text-slate-500">Auto-detected · 16 kHz mic</span>
          </div>
          <div className="flex-1 pt-4">
            {inputTranscript ? (
              <p className="bangla-text text-[15px] text-slate-800 leading-relaxed whitespace-pre-wrap">
                {inputTranscript}
              </p>
            ) : (
              <p className="text-sm text-slate-400">
                Click Start Live Translation and begin speaking. Your detected words appear here.
              </p>
            )}
          </div>
        </section>

        <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col min-h-[260px]">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Languages className="w-4 h-4 text-emerald-800" />
              <h3 className="font-display text-sm font-semibold text-slate-900">
                Translated speech &amp; text ({activeLangLabel})
              </h3>
            </div>
            <span className="text-xs text-slate-500">24 kHz voice output</span>
          </div>

          <div className="flex-1 pt-4">
            {outputTranscript ? (
              <p
                className={`text-slate-900 leading-relaxed whitespace-pre-wrap ${
                  isBanglaTarget ? 'bangla-text text-[16px] leading-7' : 'text-[15px]'
                }`}
              >
                {outputTranscript}
              </p>
            ) : (
              <p className="text-sm text-slate-400">
                Translated audio plays automatically as you speak, with the written transcript
                appearing here.
              </p>
            )}
          </div>

          {outputTranscript && (
            <div className="pt-4 mt-4 border-t border-slate-100 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleCopyTranslation}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 transition-colors"
              >
                {copiedTarget ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    Copy
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={() => onSendToComposer(outputTranscript.trim())}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-emerald-800 hover:bg-emerald-50 transition-colors"
              >
                Send to Reply Composer
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
