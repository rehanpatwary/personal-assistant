'use client';

import { useEffect, useRef } from 'react';
import type { VoiceConnectionState } from '@/hooks/use-jarvis-voice';

interface VoiceAcousticRingProps {
  state: VoiceConnectionState;
  getAudioLevel: () => number;
  runningTaskCount: number;
}

export function VoiceAcousticRing({
  state,
  getAudioLevel,
  runningTaskCount,
}: VoiceAcousticRingProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const levelFnRef = useRef(getAudioLevel);
  const runningRef = useRef(runningTaskCount);

  useEffect(() => {
    stateRef.current = state;
    levelFnRef.current = getAudioLevel;
    runningRef.current = runningTaskCount;
  }, [state, getAudioLevel, runningTaskCount]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let phase = 0;
    let smoothedLevel = 0;

    const draw = () => {
      const size = 168;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== size * dpr || canvas.height !== size * dpr) {
        canvas.width = size * dpr;
        canvas.height = size * dpr;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, size, size);

      const cx = size / 2;
      const cy = size / 2;
      const curState = stateRef.current;
      const rawLevel = levelFnRef.current();
      smoothedLevel = smoothedLevel * 0.78 + rawLevel * 0.22;

      const isActive =
        curState === 'listening' ||
        curState === 'speaking' ||
        curState === 'thinking' ||
        curState === 'connecting';

      const primaryColor =
        curState === 'error'
          ? '239, 68, 68'
          : isActive
            ? '245, 158, 11'
            : runningRef.current > 0
              ? '16, 185, 129'
              : '148, 163, 184';

      // Precision outer calibration ticks
      const tickCount = 48;
      const outerR = 74;
      for (let i = 0; i < tickCount; i++) {
        const angle = (i / tickCount) * Math.PI * 2 - Math.PI / 2;
        const isMajor = i % 6 === 0;
        const len = isMajor ? 6 : 3;
        const x1 = cx + Math.cos(angle) * (outerR - len);
        const y1 = cy + Math.sin(angle) * (outerR - len);
        const x2 = cx + Math.cos(angle) * outerR;
        const y2 = cy + Math.sin(angle) * outerR;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.strokeStyle = isMajor
          ? `rgba(${primaryColor}, ${isActive ? 0.5 : 0.22})`
          : `rgba(255, 255, 255, 0.08)`;
        ctx.lineWidth = isMajor ? 1.25 : 1;
        ctx.stroke();
      }

      // Inner harmonic acoustic wave ring
      const baseRadius = 46;
      const points = 96;
      const amp =
        curState === 'speaking'
          ? 8 + smoothedLevel * 18
          : curState === 'listening'
            ? 2.5 + smoothedLevel * 16
            : curState === 'thinking' || curState === 'connecting'
              ? 4.5
              : 1.2;

      ctx.beginPath();
      for (let i = 0; i <= points; i++) {
        const t = (i / points) * Math.PI * 2;
        const wave =
          Math.sin(t * 3 + phase * 1.8) * (amp * 0.55) +
          Math.cos(t * 5 - phase * 1.1) * (amp * 0.35);
        const r = baseRadius + wave;
        const x = cx + Math.cos(t) * r;
        const y = cy + Math.sin(t) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(${primaryColor}, ${isActive ? 0.92 : 0.35})`;
      ctx.lineWidth = isActive ? 2 : 1.25;
      ctx.stroke();

      // Secondary ghost harmonic ring
      ctx.beginPath();
      for (let i = 0; i <= points; i++) {
        const t = (i / points) * Math.PI * 2;
        const wave = Math.sin(t * 2 - phase * 1.3) * (amp * 0.45);
        const r = baseRadius - 8 + wave;
        const x = cx + Math.cos(t) * r;
        const y = cy + Math.sin(t) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.strokeStyle = `rgba(${primaryColor}, ${isActive ? 0.35 : 0.14})`;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Core disc
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, 32);
      grad.addColorStop(0, `rgba(${primaryColor}, ${isActive ? 0.28 : 0.08})`);
      grad.addColorStop(1, `rgba(${primaryColor}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, cy, 32, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();

      if (!prefersReducedMotion) {
        phase += isActive ? 0.045 : 0.012;
        rafId = window.requestAnimationFrame(draw);
      }
    };

    draw();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div
      className="relative flex items-center justify-center w-[168px] h-[168px] shrink-0"
      data-testid="voice-acoustic-ring"
      data-voice-state={state}
    >
      <canvas
        ref={canvasRef}
        className="w-[168px] h-[168px]"
        aria-hidden="true"
      />
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none select-none">
        <span className="font-mono text-[11px] tracking-wider uppercase text-zinc-400">
          {state === 'listening'
            ? 'Live Mic'
            : state === 'speaking'
              ? 'Speaking'
              : state === 'thinking'
                ? 'Routing'
                : state === 'connecting'
                  ? 'Linking'
                  : state === 'error'
                    ? 'Mic Error'
                    : 'Standby'}
        </span>
      </div>
    </div>
  );
}
