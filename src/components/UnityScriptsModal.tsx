import React, { useState } from 'react';
import { Check, Copy, X } from 'lucide-react';
import { UNITY_CSHARP_SCRIPTS } from '../data/unityScripts';

interface UnityScriptsModalProps {
  onClose: () => void;
}

export const UnityScriptsModal: React.FC<UnityScriptsModalProps> = ({ onClose }) => {
  const [selectedId, setSelectedId] = useState(UNITY_CSHARP_SCRIPTS[0].id);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeScript =
    UNITY_CSHARP_SCRIPTS.find((s) => s.id === selectedId) ?? UNITY_CSHARP_SCRIPTS[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeScript.code);
      setCopiedId(activeScript.id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard API fallback ignored if restricted by iframe permissions
    }
  };

  return (
    <div className="fixed inset-0 z-40 bg-[#0d0b09]/82 flex items-center justify-center p-4">
      <div className="w-full max-w-[920px] max-h-[86vh] bg-[#161310] border border-[#d4af37]/30 rounded-xl shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-xl font-bold text-[#f5efe6]">
              Unity C# Modular Architecture
            </h2>
            <p className="text-xs text-[#a89b89] mt-0.5">
              Drop-in C# scripts mirroring the live 3D game&apos;s turn manager, Rigidbody dice, pawn splines, camera rig, and Input System.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Unity C# scripts"
            className="p-2 rounded-lg text-[#b8ab99] hover:text-[#f5efe6] hover:bg-white/5 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Script Selector Tabs */}
        <div className="flex items-center justify-between gap-3 px-5 py-2.5 bg-[#120f0c] border-b border-white/10 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {UNITY_CSHARP_SCRIPTS.map((script) => {
              const active = script.id === activeScript.id;
              return (
                <button
                  key={script.id}
                  type="button"
                  onClick={() => setSelectedId(script.id)}
                  className={`px-3 py-1.5 rounded-md font-mono text-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#2c241b] text-[#f3d47a]'
                      : 'text-[#a89b89] hover:text-[#f5efe6]'
                  }`}
                >
                  {script.filename}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#241e18] hover:bg-[#312820] border border-white/10 text-xs font-medium text-[#f5efe6] whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedId === activeScript.id ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#72e0a8]" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy C#</span>
              </>
            )}
          </button>
        </div>

        {/* Summary & Code Body */}
        <div className="px-5 py-2.5 text-xs text-[#b8ab99] bg-[#14110e] border-b border-white/6">
          {activeScript.summary}
        </div>
        <pre className="flex-1 overflow-auto code-scroll p-5 bg-[#0f0d0b] text-xs leading-relaxed font-mono text-[#e8dfd1]">
          <code>{activeScript.code}</code>
        </pre>
      </div>
    </div>
  );
};
