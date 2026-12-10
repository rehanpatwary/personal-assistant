'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  downsampleBuffer,
  float32ToBase64Pcm16,
  PcmAudioPlayer,
} from '@/lib/audio-utils';
import type { AgentBackendId, BackgroundTask } from '@/lib/types';

export type VoiceConnectionState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'thinking'
  | 'speaking'
  | 'error';

interface UseJarvisVoiceOptions {
  activeHostId: string;
  activeAgentId: AgentBackendId;
  voiceName: string;
  onUserTranscript: (text: string) => void;
  onAssistantTranscript: (text: string) => void;
  onTaskDispatched?: (task: BackgroundTask) => void;
}

export function useJarvisVoice(options: UseJarvisVoiceOptions) {
  const [state, setState] = useState<VoiceConnectionState>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const inputCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const playerRef = useRef<PcmAudioPlayer | null>(null);
  const micLevelRef = useRef<number>(0);
  const mutedRef = useRef<boolean>(false);

  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  }, [options]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  const inputTranscriptBufRef = useRef<string>('');
  const outputTranscriptBufRef = useRef<string>('');
  const inputFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const outputFlushTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const flushTranscripts = useCallback(() => {
    if (inputTranscriptBufRef.current.trim()) {
      optionsRef.current.onUserTranscript(inputTranscriptBufRef.current.trim());
      inputTranscriptBufRef.current = '';
    }
    if (outputTranscriptBufRef.current.trim()) {
      optionsRef.current.onAssistantTranscript(
        outputTranscriptBufRef.current.trim()
      );
      outputTranscriptBufRef.current = '';
    }
  }, []);

  const stopSession = useCallback(() => {
    if (inputFlushTimerRef.current) clearTimeout(inputFlushTimerRef.current);
    if (outputFlushTimerRef.current) clearTimeout(outputFlushTimerRef.current);
    flushTranscripts();

    if (processorRef.current) {
      processorRef.current.disconnect();
      processorRef.current.onaudioprocess = null;
      processorRef.current = null;
    }
    if (inputCtxRef.current) {
      void inputCtxRef.current.close();
      inputCtxRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    if (wsRef.current) {
      try {
        if (wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(JSON.stringify({ type: 'stop' }));
        }
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    if (playerRef.current) {
      playerRef.current.interrupt();
    }
    micLevelRef.current = 0;
    setState('idle');
  }, [flushTranscripts]);

  const startSession = useCallback(async () => {
    setErrorMessage(null);
    setState('connecting');

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      setState('error');
      setErrorMessage(
        'Microphone capture is unavailable in this browser context. You can still type instructions below.'
      );
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          channelCount: 1,
        },
      });
      mediaStreamRef.current = stream;
    } catch {
      setState('error');
      setErrorMessage(
        'Microphone access was denied or no audio input device was found. Grant mic permissions or type commands below.'
      );
      return;
    }

    if (!playerRef.current) {
      playerRef.current = new PcmAudioPlayer();
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/api/live-ws`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      ws.send(
        JSON.stringify({
          type: 'start',
          voiceName: optionsRef.current.voiceName,
          hostId: optionsRef.current.activeHostId,
          agentId: optionsRef.current.activeAgentId,
        })
      );
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data as string) as {
          type: string;
          data?: string;
          text?: string;
          message?: string;
          status?: string;
          task?: BackgroundTask;
        };

        if (msg.type === 'ready') {
          setState('listening');
          // Attach 16kHz PCM mic capture stream once Gemini Live session is ready
          const inputCtx = new AudioContext();
          inputCtxRef.current = inputCtx;
          const source = inputCtx.createMediaStreamSource(stream);
          const processor = inputCtx.createScriptProcessor(4096, 1, 1);
          processorRef.current = processor;

          processor.onaudioprocess = (audioEvent) => {
            const channel = audioEvent.inputBuffer.getChannelData(0);
            let sum = 0;
            for (let i = 0; i < channel.length; i++) {
              sum += channel[i] * channel[i];
            }
            const rms = Math.sqrt(sum / channel.length);
            micLevelRef.current = mutedRef.current
              ? 0
              : Math.min(1, rms * 5.5);

            if (mutedRef.current || ws.readyState !== WebSocket.OPEN) return;

            const pcm16k = downsampleBuffer(channel, inputCtx.sampleRate, 16000);
            const b64 = float32ToBase64Pcm16(pcm16k);
            ws.send(JSON.stringify({ type: 'audio', audio: b64 }));
          };

          source.connect(processor);
          // Connect through silent gain to prevent local mic feedback loop
          const silentGain = inputCtx.createGain();
          silentGain.gain.value = 0;
          processor.connect(silentGain);
          silentGain.connect(inputCtx.destination);
        } else if (msg.type === 'audio' && msg.data) {
          setState('speaking');
          playerRef.current?.enqueuePcmBase64(msg.data);
        } else if (msg.type === 'interrupted') {
          playerRef.current?.interrupt();
          setState('listening');
        } else if (msg.type === 'status') {
          if (msg.status === 'in_progress') {
            setState((prev) => (prev === 'speaking' ? 'speaking' : 'thinking'));
          } else if (msg.status === 'idle') {
            setState('listening');
          }
        } else if (msg.type === 'input_transcript' && msg.text) {
          inputTranscriptBufRef.current += msg.text;
          if (inputFlushTimerRef.current)
            clearTimeout(inputFlushTimerRef.current);
          inputFlushTimerRef.current = setTimeout(() => {
            const text = inputTranscriptBufRef.current.trim();
            if (text) {
              inputTranscriptBufRef.current = '';
              optionsRef.current.onUserTranscript(text);
            }
          }, 900);
        } else if (msg.type === 'output_transcript' && msg.text) {
          outputTranscriptBufRef.current += msg.text;
          if (outputFlushTimerRef.current)
            clearTimeout(outputFlushTimerRef.current);
          outputFlushTimerRef.current = setTimeout(() => {
            const text = outputTranscriptBufRef.current.trim();
            if (text) {
              outputTranscriptBufRef.current = '';
              optionsRef.current.onAssistantTranscript(text);
            }
          }, 1000);
        } else if (msg.type === 'task_dispatched' && msg.task) {
          optionsRef.current.onTaskDispatched?.(msg.task);
        } else if (msg.type === 'error') {
          setErrorMessage(
            msg.message || 'Voice session encountered an error.'
          );
          setState('error');
        } else if (msg.type === 'closed') {
          setState('idle');
        }
      } catch {
        // ignore malformed frame
      }
    };

    ws.onerror = () => {
      setErrorMessage(
        'Could not connect to the live voice channel. Text commands and background agents remain fully active.'
      );
      setState('error');
    };

    ws.onclose = () => {
      wsRef.current = null;
      setState((prev) => (prev === 'error' ? 'error' : 'idle'));
    };
  }, []);

  // Push host / agent context updates mid-session without dropping mic
  useEffect(() => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(
        JSON.stringify({
          type: 'context',
          hostId: options.activeHostId,
          agentId: options.activeAgentId,
        })
      );
    }
  }, [options.activeHostId, options.activeAgentId]);

  const sendLiveText = useCallback((text: string): boolean => {
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'text', text }));
      return true;
    }
    return false;
  }, []);

  const getAudioLevel = useCallback(() => {
    const outLevel = playerRef.current?.getOutputLevel() || 0;
    return Math.max(micLevelRef.current, outLevel);
  }, []);

  useEffect(() => {
    return () => {
      stopSession();
      playerRef.current?.dispose();
    };
  }, [stopSession]);

  return {
    state,
    errorMessage,
    muted,
    setMuted,
    startSession,
    stopSession,
    sendLiveText,
    getAudioLevel,
    clearError: () => setErrorMessage(null),
  };
}
