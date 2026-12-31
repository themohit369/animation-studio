import React, { useEffect, useState } from 'react';
import { CheckCircle2, X, AlertTriangle } from 'lucide-react';

interface DiagnosticsModalProps {
  open: boolean;
  onClose: () => void;
}

interface DiagCheck {
  label: string;
  value: string;
  ok: boolean;
}

export const DiagnosticsModal: React.FC<DiagnosticsModalProps> = ({ open, onClose }) => {
  const [checks, setChecks] = useState<DiagCheck[]>([]);

  useEffect(() => {
    if (!open) return;

    const results: DiagCheck[] = [];

    // WebGL2 & GPU Renderer probe
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const gpu = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'WebGL2 Standard Renderer';
        gl.getExtension('WEBGL_lose_context')?.loseContext();
        const isSw = /SwiftShader|llvmpipe|softpipe|Software/i.test(gpu);
        results.push({
          label: 'WebGL2 / 3D Engine',
          value: isSw ? `Software mode (${gpu.slice(0, 42)})` : gpu.slice(0, 52),
          ok: true,
        });
      } else {
        results.push({ label: 'WebGL2 / 3D Engine', value: 'Not available — 2D/Rig modes active', ok: false });
      }
    } catch {
      results.push({ label: 'WebGL2 / 3D Engine', value: 'Probe failed', ok: false });
    }

    // Canvas 2D
    results.push({
      label: 'Canvas 2D Compositor',
      value: !!document.createElement('canvas').getContext('2d') ? 'Supported' : 'Unavailable',
      ok: !!document.createElement('canvas').getContext('2d'),
    });

    // Web Audio API
    const hasAudio = !!(window.AudioContext || (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext);
    results.push({
      label: 'Web Audio API & Waveforms',
      value: hasAudio ? 'Supported' : 'Unavailable',
      ok: hasAudio,
    });

    // MediaRecorder codecs
    const hasRec = typeof MediaRecorder !== 'undefined';
    const webmOk = hasRec && MediaRecorder.isTypeSupported('video/webm');
    const mp4Ok = hasRec && MediaRecorder.isTypeSupported('video/mp4');
    results.push({
      label: 'Video Render Codecs',
      value: hasRec ? `WebM: ${webmOk ? 'Yes' : 'No'} · MP4: ${mp4Ok ? 'Yes' : 'No'}` : 'PNG Sequence only',
      ok: webmOk || mp4Ok,
    });

    // Hardware concurrency & DPR
    results.push({
      label: 'CPU Logical Cores',
      value: `${navigator.hardwareConcurrency || 'Unknown'} threads`,
      ok: true,
    });
    results.push({
      label: 'Display Scale Factor',
      value: `${window.devicePixelRatio || 1}× DPR · ${window.innerWidth}×${window.innerHeight}`,
      ok: true,
    });

    // Local Storage / Quota estimate
    if (navigator.storage?.estimate) {
      navigator.storage.estimate().then((est) => {
        const usedMb = ((est.usage || 0) / (1024 * 1024)).toFixed(2);
        const quotaMb = ((est.quota || 0) / (1024 * 1024)).toFixed(0);
        setChecks([
          ...results,
          { label: 'Local Storage Quota', value: `${usedMb} MB used of ${quotaMb} MB`, ok: true },
        ]);
      }).catch(() => setChecks(results));
    } else {
      setChecks(results);
    }
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-xl cs-panel border cs-border overflow-hidden cs-shadow-modal">
        <div className="h-12 px-5 border-b cs-border flex items-center justify-between">
          <h2 className="font-display text-sm font-semibold">System Requirements & Diagnostics</h2>
          <button
            onClick={onClose}
            aria-label="Close Diagnostics"
            className="cs-control h-8 w-8 rounded-md flex items-center justify-center cs-text-muted cs-hover hover:text-[var(--cs-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5 space-y-2.5">
          <p className="text-xs cs-text-muted mb-3">
            Live capability check queried directly from your current runtime environment. No fabricated telemetry.
          </p>
          {checks.map((c) => (
            <div key={c.label} className="p-3 rounded-lg cs-surface border cs-border flex items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-2 font-medium shrink-0">
                {c.ok ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                )}
                <span>{c.label}</span>
              </div>
              <span className="font-mono text-[11px] cs-text-muted truncate text-right tabular-nums">{c.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
