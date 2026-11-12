/**
 * AbleMini Pi Audio OS - Audio WAV Exporter & Renderer
 */

import React, { useState } from 'react';
import { X, Download, Disc, CheckCircle2, Loader2 } from 'lucide-react';
import { ProjectState } from '../types/daw';
import { AudioEngine } from '../audio/AudioEngine';

interface AudioExporterProps {
  isOpen: boolean;
  onClose: () => void;
  project: ProjectState;
}

export const AudioExporter: React.FC<AudioExporterProps> = ({ isOpen, onClose, project }) => {
  const [bars, setBars] = useState<number>(8);
  const [fileName, setFileName] = useState<string>(
    `${project.name.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}_master`
  );
  const [isRendering, setIsRendering] = useState<boolean>(false);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleRender = async () => {
    setIsRendering(true);
    setDownloadUrl(null);
    try {
      const audioEngine = AudioEngine.getInstance();
      const wavBlob = await audioEngine.renderProjectToWav(project, bars);
      const url = URL.createObjectURL(wavBlob);
      setDownloadUrl(url);
    } catch (err) {
      console.error('Render error:', err);
      alert('Failed to render audio.');
    } finally {
      setIsRendering(false);
    }
  };

  const finalSaveName = `${fileName.trim().replace(/[^a-zA-Z0-9_-]/g, '_') || 'AbleMini_Master'}.wav`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
      <div className="w-full max-w-md bg-[#191d1b] border border-[#2e3732] rounded-lg shadow-2xl overflow-hidden select-none text-xs text-[#d6ded9]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-[#151716] border-b border-[#252c28]">
          <div className="flex items-center gap-2">
            <Disc className="w-4 h-4 text-[#57d99f]" />
            <h3 className="font-bold text-sm tracking-tight text-[#e6ece9]">
              Render / Export Audio (WAV)
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded text-[#7e8f86] hover:text-white hover:bg-[#202623]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Content */}
        <div className="p-4 space-y-4">
          <p className="text-[#8e9e95] leading-relaxed">
            Renders your multitrack arrangement (MIDI synthesizers, drum tracks, audio samples, and insert effects) offline to a studio-grade 16-bit 44.1kHz PCM Stereo WAV file.
          </p>

          {/* Custom File Name Input */}
          <div className="p-3 bg-[#131514] border border-[#252c28] rounded space-y-1.5">
            <label className="font-semibold text-[#a5b5ad] block text-[11px]">
              Custom Export File Name
            </label>
            <div className="flex items-center bg-[#1a1e1c] border border-[#2e3831] rounded px-2.5 py-1.5 focus-within:border-[#57d99f]">
              <input
                type="text"
                value={fileName}
                onChange={(e) => setFileName(e.target.value)}
                placeholder="My_Song_Master"
                className="bg-transparent text-white font-mono text-xs w-full focus:outline-none"
              />
              <span className="text-[#6c7d74] font-mono text-[11px] ml-1">.wav</span>
            </div>
          </div>

          <div className="p-3 bg-[#131514] border border-[#252c28] rounded space-y-2">
            <div className="flex justify-between items-center">
              <span className="font-semibold text-[#a5b5ad]">Render Length</span>
              <span className="font-mono text-[#57d99f] font-bold">{bars} Bars</span>
            </div>
            <input
              type="range"
              min="4"
              max="32"
              step="4"
              value={bars}
              onChange={(e) => setBars(Number(e.target.value))}
              className="w-full accent-[#57d99f] h-1.5 bg-[#252c28] rounded cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-[#6c7d74] font-mono">
              <span>4 Bars (~7.5s)</span>
              <span>16 Bars (~30s)</span>
              <span>32 Bars (~60s)</span>
            </div>
          </div>

          {downloadUrl ? (
            <div className="p-3 bg-[#1c2922] border border-[#2f4237] rounded flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#57d99f]">
                <CheckCircle2 className="w-4 h-4" />
                <div>
                  <span className="font-bold block">Rendering Complete!</span>
                  <span className="text-[10px] text-[#8e9e95] font-mono">{finalSaveName}</span>
                </div>
              </div>
              <a
                href={downloadUrl}
                download={finalSaveName}
                className="flex items-center gap-1 px-3 py-1.5 rounded bg-[#57d99f] hover:bg-[#4cd595] text-stone-950 font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save WAV</span>
              </a>
            </div>
          ) : (
            <button
              onClick={handleRender}
              disabled={isRendering}
              className="w-full py-2.5 rounded bg-[#57d99f] hover:bg-[#4cd595] text-stone-950 font-bold text-xs flex items-center justify-center gap-2 transition-all disabled:opacity-50"
            >
              {isRendering ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Rendering Multitrack Audio...</span>
                </>
              ) : (
                <>
                  <Disc className="w-4 h-4" />
                  <span>Start Render</span>
                </>
              )}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
