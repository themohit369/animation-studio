import React, { useState } from 'react';
import { X } from 'lucide-react';
import { FORMAT_COMPATIBILITY_MATRIX } from '../../data/presets';

interface HelpModalProps {
  open: boolean;
  onClose: () => void;
}

export const HelpModal: React.FC<HelpModalProps> = ({ open, onClose }) => {
  const [tab, setTab] = useState<'formats' | 'shortcuts' | 'about'>('formats');
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[82vh] rounded-xl cs-panel border cs-border flex flex-col overflow-hidden cs-shadow-modal">
        <div className="h-12 px-5 border-b cs-border flex items-center justify-between shrink-0">
          <h2 className="font-display text-sm font-semibold">Help, Compatibility & About</h2>
          <button
            onClick={onClose}
            aria-label="Close Help"
            className="cs-control h-8 w-8 rounded-md flex items-center justify-center cs-text-muted cs-hover hover:text-[var(--cs-text)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 pt-3 border-b cs-border-subtle flex gap-4 text-xs shrink-0">
          {[
            { id: 'formats' as const, label: 'Format Compatibility' },
            { id: 'shortcuts' as const, label: 'Keyboard Shortcuts' },
            { id: 'about' as const, label: 'About Animation Studio' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`cs-control pb-2.5 border-b-2 font-medium cursor-pointer whitespace-nowrap ${
                tab === t.id ? 'border-[var(--cs-accent)] cs-text' : 'border-transparent cs-text-muted hover:text-[var(--cs-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="p-5 overflow-y-auto text-xs">
          {tab === 'formats' && (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b cs-border cs-text-muted">
                    <th className="py-2 pr-3 font-medium">Format</th>
                    <th className="py-2 pr-3 font-medium">Workflow Support</th>
                    <th className="py-2 font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--cs-border-subtle)]">
                  {FORMAT_COMPATIBILITY_MATRIX.map((row) => (
                    <tr key={row.format}>
                      <td className="py-2.5 pr-3 font-mono font-medium whitespace-nowrap">{row.format}</td>
                      <td className="py-2.5 pr-3 whitespace-nowrap">{row.animation}</td>
                      <td className="py-2.5 cs-text-muted">{row.notes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'shortcuts' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div>
                <h4 className="font-semibold mb-2">Timeline & Playback</h4>
                <div className="space-y-2 cs-text-muted">
                  {[
                    ['Space', 'Play / Pause timeline'],
                    ['← / → Arrows', 'Step previous / next frame'],
                    ['Click Ruler', 'Scrub playhead to frame'],
                    ['Ctrl + S', 'Save project locally'],
                  ].map(([k, desc]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[11px] cs-text">{k}</span>
                      <span className="text-right">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h4 className="font-semibold mb-2">Rigging, 2D & 3D Stage</h4>
                <div className="space-y-2 cs-text-muted">
                  {[
                    ['Drag Hand / Foot', '2-Bone IK bend in Rig Mode'],
                    ['Orbit / Scroll', 'Navigate 3D Stage camera'],
                    ['Click 3D Mesh', 'Attach Transform Gizmo'],
                    ['Light / Dark Toggle', 'Switch studio surface theme'],
                  ].map(([k, desc]) => (
                    <div key={k} className="flex items-center justify-between gap-3">
                      <span className="font-mono text-[11px] cs-text">{k}</span>
                      <span className="text-right">{desc}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'about' && (
            <div className="space-y-3 max-w-xl leading-relaxed cs-text-muted">
              <p className="cs-text text-sm font-display font-semibold">Animation Studio — Local-First Production Workstation</p>
              <p>
                Built as a focused desktop-grade animation environment combining 2D character rigging, frame-by-frame drawing, a real-time 3D & hybrid viewport, storyboarding, and a Character Consistency System — backed by a global Shared Asset Library.
              </p>
              <p>
                All projects save locally in your browser storage and export losslessly as portable <span className="font-mono cs-text">.csproject.json</span> files. Audio tracks decode locally with live waveform peaks, and animations render cleanly from an offscreen compositor.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
