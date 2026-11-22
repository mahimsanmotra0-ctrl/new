import React from 'react';
import { TutorialCalloutArrow, TutorialVisualKind } from '../data/dawTutorialSlides';

interface DawTutorialVisualsProps {
  visualKind: TutorialVisualKind;
  callouts: TutorialCalloutArrow[];
}

function renderCurvedArrowPath(c: TutorialCalloutArrow): { d: string; boxX: number; boxY: number; boxW: number } {
  const dx = c.targetX - c.labelX;
  const dy = c.targetY - c.labelY;
  const ctrlX = c.labelX + dx * 0.45;
  const ctrlY = c.labelY + dy * 0.1;
  const d = `M ${c.labelX} ${c.labelY} Q ${ctrlX} ${ctrlY} ${c.targetX} ${c.targetY}`;
  const estWidth = Math.max(88, Math.min(205, c.label.length * 6.3 + 22));
  const boxX =
    c.align === 'end'
      ? Math.max(8, c.labelX - estWidth)
      : c.align === 'middle'
      ? Math.max(8, Math.min(552 - estWidth, c.labelX - estWidth / 2))
      : Math.min(552 - estWidth, c.labelX);
  const boxY = Math.max(8, Math.min(268, c.labelY - 12));
  return { d, boxX, boxY, boxW: estWidth };
}

function renderBaseDawFrame(title: string) {
  return (
    <g>
      <rect x="8" y="8" width="544" height="284" rx="10" fill="#121715" stroke="#293530" strokeWidth="1.2" />
      <rect x="8" y="8" width="544" height="24" rx="10" fill="#181f1c" />
      <rect x="8" y="22" width="544" height="10" fill="#181f1c" />
      <line x1="8" y1="32" x2="552" y2="32" stroke="#27322d" strokeWidth="1" />
      <text x="20" y="24" fill="#57d99f" fontSize="10" fontWeight="700" fontFamily="monospace">
        /// AbleMini
      </text>
      <text x="95" y="24" fill="#8ea197" fontSize="9.5" fontFamily="sans-serif">
        {title}
      </text>
    </g>
  );
}

function renderScene(kind: TutorialVisualKind): React.ReactNode {
  switch (kind) {
    case 'workspace-overview':
      return (
        <g>
          {renderBaseDawFrame('Studio Workspace')}
          {/* Top transport strip */}
          <rect x="14" y="36" width="532" height="22" rx="4" fill="#1b2320" stroke="#2d3b34" />
          <rect x="235" y="40" width="90" height="14" rx="3" fill="#23332c" stroke="#57d99f" strokeOpacity="0.45" />
          {/* Left sidebar */}
          <rect x="14" y="64" width="112" height="132" rx="5" fill="#171e1b" stroke="#29352f" />
          <rect x="22" y="72" width="96" height="14" rx="3" fill="#57d99f" fillOpacity="0.18" />
          <rect x="22" y="92" width="96" height="18" rx="3" fill="#212b27" />
          <rect x="22" y="116" width="96" height="18" rx="3" fill="#212b27" />
          <circle cx="46" cy="164" r="13" fill="#1d2622" stroke="#57d99f" strokeWidth="1.5" />
          <circle cx="88" cy="164" r="13" fill="#1d2622" stroke="#9be28f" strokeWidth="1.5" />
          {/* Center timeline */}
          <rect x="132" y="64" width="414" height="132" rx="5" fill="#131917" stroke="#29352f" />
          {[180, 240, 300, 360, 420].map((x) => (
            <line key={x} x1={x} y1="64" x2={x} y2="196" stroke="#24302a" strokeWidth="1" />
          ))}
          <rect x="148" y="84" width="136" height="32" rx="4" fill="#244738" stroke="#57d99f" />
          <rect x="228" y="124" width="160" height="32" rx="4" fill="#322c42" stroke="#c0a9cc" />
          {/* Right Track Controls */}
          <rect x="444" y="64" width="102" height="132" rx="4" fill="#1d2623" fillOpacity="0.88" stroke="#31413a" />
          {/* Bottom Dock */}
          <rect x="14" y="202" width="532" height="82" rx="6" fill="#19211e" stroke="#35463e" />
          <rect x="22" y="212" width="38" height="62" rx="2" fill="#222c28" />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x={72 + i * 74} y={222 + (i % 2) * 18} width="54" height="10" rx="2" fill="#57d99f" />
          ))}
        </g>
      );

    case 'create-tracks':
      return (
        <g>
          {renderBaseDawFrame('Blank Canvas Boot')}
          <rect x="14" y="38" width="124" height="244" rx="6" fill="#171e1b" stroke="#293630" />
          <rect x="22" y="50" width="108" height="24" rx="5" fill="#57d99f" />
          <text x="76" y="66" textAnchor="middle" fill="#0d1512" fontSize="9.5" fontWeight="700">+ Blank MIDI</text>
          <rect x="22" y="80" width="108" height="24" rx="5" fill="#24302b" stroke="#394c44" />
          <text x="76" y="96" textAnchor="middle" fill="#dce7e1" fontSize="9.5" fontWeight="600">+ Load Audio</text>
          <rect x="22" y="114" width="108" height="22" rx="4" fill="#1f2824" />
          <rect x="22" y="142" width="108" height="22" rx="4" fill="#1f2824" />
          {/* Empty timeline drop zone */}
          <rect x="146" y="38" width="398" height="244" rx="6" fill="#121715" stroke="#2c3a33" strokeDasharray="5 4" />
          <circle cx="345" cy="136" r="22" fill="#1b2621" stroke="#57d99f" strokeOpacity="0.6" />
          <path d="M 345 124 L 345 148 M 333 136 L 357 136" stroke="#57d99f" strokeWidth="2.2" strokeLinecap="round" />
          <text x="345" y="180" textAnchor="middle" fill="#d9e5df" fontSize="11" fontWeight="700">
            Clean Blank Project Canvas
          </text>
          <text x="345" y="198" textAnchor="middle" fill="#7d9187" fontSize="9.5">
            Drop audio files, loops, or instruments anywhere
          </text>
        </g>
      );

    case 'transport-bar':
    case 'undo-autosave':
    case 'theme-glass':
    case 'midi-hardware':
    case 'audio-settings':
    case 'wav-export':
      return (
        <g>
          {renderBaseDawFrame(
            kind === 'transport-bar'
              ? 'Top Transport Controls'
              : kind === 'undo-autosave'
              ? 'Undo History & Auto-Save'
              : kind === 'theme-glass'
              ? 'Studio Theme & Liquid Glass'
              : kind === 'midi-hardware'
              ? 'Hardware MIDI & Learn'
              : kind === 'audio-settings'
              ? 'Audio Driver & Latency'
              : 'Render Studio WAV'
          )}
          {/* Top Bar Row 1 */}
          <rect x="16" y="36" width="528" height="26" rx="4" fill="#1a221f" stroke="#2c3933" />
          <text x="26" y="53" fill="#9eb0a7" fontSize="9">File · Edit · Create</text>
          {/* Undo/Redo */}
          <rect x="144" y="41" width="18" height="16" rx="3" fill="#27322d" />
          <rect x="166" y="41" width="18" height="16" rx="3" fill="#27322d" />
          {/* Auto-Save pill button */}
          <rect x="336" y="41" width="98" height="16" rx="3" fill="#1f2c26" stroke="#344a3f" />
          <text x="385" y="52" textAnchor="middle" fill="#57d99f" fontSize="8.5" fontFamily="monospace">Auto-Save: 30s</text>
          {/* Export WAV button */}
          <rect x="440" y="41" width="96" height="16" rx="3" fill="#23322b" stroke="#57d99f" strokeOpacity="0.55" />
          <text x="488" y="52" textAnchor="middle" fill="#57d99f" fontSize="8.5" fontWeight="700">Render WAV</text>

          {/* Row 2 Transport */}
          <rect x="16" y="68" width="528" height="36" rx="5" fill="#18201d" stroke="#2c3933" />
          <rect x="26" y="76" width="32" height="20" rx="4" fill="#26312c" />
          <text x="42" y="89" textAnchor="middle" fill="#b7c6be" fontSize="8.5">Tap</text>
          <rect x="64" y="76" width="66" height="20" rx="4" fill="#101513" stroke="#314139" />
          <text x="97" y="90" textAnchor="middle" fill="#edf4f0" fontSize="10.5" fontWeight="700" fontFamily="monospace">128.00</text>
          <rect x="136" y="76" width="38" height="20" rx="4" fill="#232d29" />
          <text x="155" y="90" textAnchor="middle" fill="#b7c6be" fontSize="9.5" fontFamily="monospace">4/4</text>

          {/* Play / Pause (||) / Stop / Rec */}
          <rect x="220" y="75" width="28" height="22" rx="4" fill="#57d99f" />
          <polygon points="231,80 231,92 241,86" fill="#0d1512" />
          <rect x="252" y="75" width="26" height="22" rx="4" fill="#2a352f" stroke="#f59e0b" strokeOpacity="0.6" />
          <rect x="261" y="81" width="3" height="10" fill="#fbbf24" />
          <rect x="267" y="81" width="3" height="10" fill="#fbbf24" />
          <rect x="282" y="75" width="26" height="22" rx="4" fill="#252f2b" stroke="#394941" />
          <rect x="291" y="82" width="8" height="8" fill="#cbd8d1" />
          <rect x="312" y="75" width="24" height="22" rx="4" fill="#2a2224" stroke="#ef4444" strokeOpacity="0.5" />
          <circle cx="324" cy="86" r="4.5" fill="#ef4444" />

          {/* Right controls: SPAN, Theme, MIDI, Settings */}
          <rect x="364" y="76" width="44" height="20" rx="4" fill="#203029" stroke="#57d99f" strokeOpacity="0.5" />
          <text x="386" y="89" textAnchor="middle" fill="#57d99f" fontSize="8.5" fontWeight="700">SPAN</text>
          <rect x="414" y="76" width="24" height="20" rx="4" fill="#242e2a" stroke="#57d99f" strokeOpacity="0.5" />
          <circle cx="426" cy="86" r="5" fill="#57d99f" />
          <rect x="444" y="76" width="54" height="20" rx="4" fill="#282238" stroke="#a855f7" strokeOpacity="0.6" />
          <text x="471" y="89" textAnchor="middle" fill="#d8b4fe" fontSize="8.5" fontWeight="700">MIDI</text>
          <rect x="504" y="76" width="28" height="20" rx="4" fill="#242f2a" stroke="#36463e" />
          <circle cx="518" cy="86" r="4" stroke="#9ab0a5" strokeWidth="1.5" fill="none" />

          {/* Sub-panel context preview */}
          {kind === 'theme-glass' ? (
            <g>
              <rect x="260" y="114" width="264" height="162" rx="8" fill="#1b2320" stroke="#42584d" />
              <text x="276" y="135" fill="#e6efea" fontSize="10" fontWeight="700">Studio Theme & Frost Controls</text>
              {[0, 1, 2, 3, 4].map((i) => (
                <circle key={i} cx={286 + i * 30} cy={156} r="9" fill={['#57d99f', '#60a5fa', '#f59e0b', '#c084fc', '#e2e8f0'][i]} stroke="#fff" strokeWidth={i === 0 ? 1.5 : 0} />
              ))}
              <text x="276" y="186" fill="#9fb2a8" fontSize="8.5">Liquid Glass Frost Blur</text>
              <rect x="276" y="192" width="224" height="6" rx="3" fill="#2a3630" />
              <rect x="276" y="192" width="142" height="6" rx="3" fill="#57d99f" />
              <text x="276" y="218" fill="#9fb2a8" fontSize="8.5">Grid Intensity (Default 90%)</text>
              <rect x="276" y="224" width="224" height="6" rx="3" fill="#2a3630" />
              <rect x="276" y="224" width="180" height="6" rx="3" fill="#9be28f" />
            </g>
          ) : kind === 'audio-settings' ? (
            <g>
              <rect x="136" y="122" width="290" height="148" rx="8" fill="#1a221f" stroke="#3e5147" />
              <text x="154" y="144" fill="#eef4f1" fontSize="10.5" fontWeight="700">Audio Driver & Sample Engine</text>
              <rect x="154" y="158" width="118" height="24" rx="4" fill="#24332c" stroke="#57d99f" />
              <text x="213" y="174" textAnchor="middle" fill="#57d99f" fontSize="9.5" fontFamily="monospace">48,000 Hz</text>
              <rect x="284" y="158" width="124" height="24" rx="4" fill="#202a26" stroke="#36463e" />
              <text x="346" y="174" textAnchor="middle" fill="#d3dfd9" fontSize="9.5" fontFamily="monospace">128 Samples (~2.7ms)</text>
              <rect x="154" y="194" width="254" height="24" rx="4" fill="#141b18" stroke="#2c3932" />
              <text x="166" y="210" fill="#9bb0a5" fontSize="9">Driver: Low-Latency Studio Audio</text>
              <rect x="312" y="232" width="96" height="24" rx="4" fill="#57d99f" />
              <text x="360" y="248" textAnchor="middle" fill="#0d1512" fontSize="9.5" fontWeight="700">Apply Config</text>
            </g>
          ) : kind === 'wav-export' ? (
            <g>
              <rect x="140" y="122" width="280" height="148" rx="8" fill="#1a221f" stroke="#3e5147" />
              <text x="158" y="146" fill="#eef4f1" fontSize="10.5" fontWeight="700">Render Stereo WAV Mixdown</text>
              <rect x="158" y="160" width="244" height="26" rx="4" fill="#131917" stroke="#2f3e36" />
              <path d="M 168 173 Q 190 162 212 173 T 256 173 T 300 173 T 344 173 T 392 173" stroke="#57d99f" fill="none" strokeWidth="1.5" />
              <text x="158" y="206" fill="#9ab0a5" fontSize="9">Format: 24-bit PCM Stereo · Normalized Output</text>
              <rect x="210" y="224" width="140" height="28" rx="5" fill="#57d99f" />
              <text x="280" y="242" textAnchor="middle" fill="#0c1512" fontSize="10" fontWeight="700">Export Studio WAV</text>
            </g>
          ) : (
            <g>
              <rect x="24" y="116" width="512" height="158" rx="6" fill="#141a17" stroke="#26332d" />
              <rect x="38" y="132" width="220" height="36" rx="4" fill="#234134" stroke="#57d99f" />
              <rect x="120" y="180" width="240" height="36" rx="4" fill="#2e283c" stroke="#c0a9cc" />
              <line x1="264" y1="116" x2="264" y2="274" stroke="#f59e0b" strokeWidth="1.5" />
            </g>
          )}
        </g>
      );

    case 'instrument-library':
    case 'sample-browser':
    case 'my-library':
    case 'fx-catalog':
    case 'quick-knobs':
      return (
        <g>
          {renderBaseDawFrame('Left Studio Browser & Track Inspector')}
          <rect x="16" y="38" width="212" height="244" rx="6" fill="#171f1c" stroke="#2b3831" />
          {/* Tabs */}
          {['Inst', 'Loops', 'FX', 'Mine'].map((tab, i) => {
            const active =
              (kind === 'instrument-library' && i === 0) ||
              (kind === 'sample-browser' && i === 1) ||
              (kind === 'fx-catalog' && i === 2) ||
              (kind === 'my-library' && i === 3);
            return (
              <g key={tab}>
                <rect x={24 + i * 49} y="46" width="45" height="20" rx="4" fill={active ? '#57d99f' : '#222c27'} />
                <text x={46 + i * 49} y="59" textAnchor="middle" fill={active ? '#0d1512' : '#9fb3a9'} fontSize="8.5" fontWeight="700">
                  {tab}
                </text>
              </g>
            );
          })}
          {kind === 'quick-knobs' ? (
            <g>
              <rect x="24" y="76" width="196" height="32" rx="4" fill="#1e2924" stroke="#33453c" />
              <text x="34" y="96" fill="#e6f0eb" fontSize="10" fontWeight="700">Warm Poly Synth</text>
              {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                const col = i % 4;
                const row = Math.floor(i / 4);
                const cx = 48 + col * 48;
                const cy = 142 + row * 54;
                return (
                  <g key={i}>
                    <circle cx={cx} cy={cy} r="14" fill="#1f2a25" stroke="#57d99f" strokeWidth="1.5" />
                    <line x1={cx} y1={cy} x2={cx + 7} y2={cy - 8} stroke="#57d99f" strokeWidth="1.8" strokeLinecap="round" />
                    <text x={cx} y={cy + 24} textAnchor="middle" fill="#8ea197" fontSize="7.5">
                      {['Cutoff', 'Res', 'Drive', 'Attack', 'Rel', 'Pitch', 'Verb', 'Delay'][i]}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : (
            <g>
              {[0, 1, 2, 3, 4].map((i) => (
                <g key={i}>
                  <rect x="24" y={78 + i * 36} width="196" height="28" rx="4" fill={i === 1 ? '#23362e' : '#1d2622'} stroke={i === 1 ? '#57d99f' : '#29352f'} />
                  <text x="34" y={96 + i * 36} fill="#e0ece6" fontSize="9.5">
                    {kind === 'sample-browser'
                      ? ['Punchy 128 Loop', 'Deep Sub Bass Hit', 'Crisp Rim Groove', 'Tape Snare 04', 'Shimmer Pad'][i]
                      : kind === 'fx-catalog'
                      ? ['Parametric EQ 8', 'Bus Compressor', 'Sidechain Duck', 'Plate Reverb', 'Analog Saturator'][i]
                      : kind === 'my-library'
                      ? ['Upload Custom Audio', 'My Vocal Chop.wav', 'Home Kick 02.mp3', 'Guitar Riff.wav', 'Foley Texture.ogg'][i]
                      : ['Grand Piano', 'AetherWave Synth', 'Rhodes Warm', 'Orchestra Strings', '808 Drum Kit'][i]}
                  </text>
                  {kind === 'sample-browser' && <polygon points={`184,${87 + i * 36} 184,${97 + i * 36} 193,${92 + i * 36}`} fill="#57d99f" />}
                </g>
              ))}
            </g>
          )}
          {/* Timeline preview on right */}
          <rect x="236" y="38" width="308" height="244" rx="6" fill="#131917" stroke="#28352e" />
          <rect x="256" y="88" width="160" height="36" rx="4" fill="#224536" stroke="#57d99f" />
          <rect x="296" y="144" width="180" height="36" rx="4" fill="#2e293d" stroke="#c0a9cc" />
        </g>
      );

    case 'overview-scrubber':
    case 'ruler-zoom':
    case 'loop-brace':
    case 'grid-magnet':
      return (
        <g>
          {renderBaseDawFrame('Timeline Navigation, Ruler & Magnet Grid')}
          {/* Overview bar */}
          <rect x="16" y="38" width="440" height="44" rx="4" fill="#151c19" stroke="#2c3832" />
          <rect x="46" y="46" width="110" height="8" rx="2" fill="#57d99f" fillOpacity="0.6" />
          <rect x="172" y="58" width="140" height="8" rx="2" fill="#c0a9cc" fillOpacity="0.6" />
          <rect x="145" y="40" width="150" height="40" rx="3" fill="#57d99f" fillOpacity="0.09" stroke="#57d99f" strokeWidth="1.5" />
          <rect x="462" y="44" width="76" height="30" rx="4" fill="#21312a" stroke="#57d99f" strokeOpacity="0.55" />
          <text x="500" y="63" textAnchor="middle" fill="#57d99f" fontSize="9.5" fontWeight="700">+32 Bars</text>

          {/* Ruler + Grid */}
          <rect x="16" y="88" width="522" height="24" rx="3" fill="#1a221f" stroke="#2b3831" />
          {[1, 2, 3, 4, 5, 6, 7].map((bar) => (
            <text key={bar} x={24 + (bar - 1) * 72} y="103" fill="#8ea197" fontSize="9" fontFamily="monospace">
              {bar}
            </text>
          ))}
          {/* Loop brace */}
          <rect x="168" y="89" width="176" height="7" rx="2" fill="#57d99f" fillOpacity="0.7" />
          {/* Grid controls */}
          <rect x="24" y="60" width="98" height="22" rx="4" fill="#1f2a25" stroke="#57d99f" strokeOpacity="0.6" />
          <text x="73" y="75" textAnchor="middle" fill="#57d99f" fontSize="8.5" fontWeight="700">Auto · Magnet ON</text>

          {/* Grid canvas */}
          <rect x="16" y="114" width="522" height="168" rx="4" fill="#121715" stroke="#26332c" />
          {[96, 168, 240, 312, 384, 456].map((x) => (
            <line key={x} x1={x} y1="114" x2={x} y2="282" stroke="#2c3b34" strokeWidth="1" />
          ))}
          {kind === 'loop-brace' && (
            <rect x="168" y="114" width="176" height="168" fill="#57d99f" fillOpacity="0.06" stroke="#57d99f" strokeOpacity="0.35" />
          )}
          <line x1="300" y1="114" x2="300" y2="282" stroke="#57d99f" strokeWidth="1.5" strokeDasharray="3 3" />
          <rect x="168" y="142" width="144" height="44" rx="4" fill="#234537" stroke="#57d99f" />
          <path d="M 176 164 L 188 152 L 200 175 L 212 150 L 224 176 L 236 154 L 248 172 L 260 156 L 272 170 L 298 164" stroke="#8ff0c2" fill="none" strokeWidth="1.5" />
        </g>
      );

    case 'track-controls-mix':
    case 'track-reorder-delete':
    case 'master-row':
      return (
        <g>
          {renderBaseDawFrame('Track Controls, Ordering & Master Bus')}
          {/* Timeline side */}
          <rect x="16" y="42" width="246" height="236" rx="5" fill="#131917" stroke="#26332d" />
          <rect x="30" y="62" width="168" height="58" rx="4" fill="#224536" stroke="#57d99f" />
          <rect x="64" y="132" width="152" height="58" rx="4" fill="#2e283c" stroke="#c0a9cc" />

          {/* Frosted Track Controls Cards */}
          {[0, 1].map((row) => {
            const y = 54 + row * 72;
            return (
              <g key={row}>
                <rect x="272" y={y} width="264" height="64" rx="6" fill="#24312c" fillOpacity="0.9" stroke={row === 0 ? '#57d99f' : '#3a4b43'} />
                <rect x="282" y={y + 8} width="16" height="16" rx="3" fill={row === 0 ? '#57d99f' : '#c0a9cc'} fillOpacity="0.25" stroke={row === 0 ? '#57d99f' : '#c0a9cc'} />
                <text x="306" y={y + 20} fill="#ecf4f0" fontSize="10" fontWeight="700">{row === 0 ? '1 Warm Lead' : '2 Sub Bass'}</text>
                {/* Up / Down / Dup / Del buttons */}
                <rect x="394" y={y + 8} width="18" height="16" rx="3" fill="#1a2420" stroke="#394c43" />
                <text x="403" y={y + 19} textAnchor="middle" fill="#b7cac0" fontSize="9">▲</text>
                <rect x="415" y={y + 8} width="18" height="16" rx="3" fill="#1a2420" stroke="#394c43" />
                <text x="424" y={y + 19} textAnchor="middle" fill="#b7cac0" fontSize="9">▼</text>
                <rect x="442" y={y + 8} width="20" height="16" rx="3" fill="#1a2420" stroke="#394c43" />
                <text x="452" y={y + 19} textAnchor="middle" fill="#57d99f" fontSize="8">Dup</text>
                <rect x="466" y={y + 8} width="20" height="16" rx="3" fill="#2b1b1d" stroke="#7f1d1d" />
                <text x="476" y={y + 19} textAnchor="middle" fill="#f87171" fontSize="8">Del</text>

                {/* S M + Meter */}
                <rect x="282" y={y + 34} width="22" height="18" rx="3" fill="#60a5fa" />
                <text x="293" y={y + 46} textAnchor="middle" fill="#0d1512" fontSize="9" fontWeight="700">S</text>
                <rect x="308" y={y + 34} width="22" height="18" rx="3" fill="#1e2723" stroke="#3a4942" />
                <text x="319" y={y + 46} textAnchor="middle" fill="#9eb0a7" fontSize="9" fontWeight="700">M</text>
                <rect x="338" y={y + 37} width="136" height="12" rx="3" fill="#111715" stroke="#2c3a33" />
                <rect x="340" y={y + 39} width="98" height="8" rx="2" fill="#57d99f" />
                {/* Pan knob */}
                <circle cx="502" cy={y + 43} r="10" fill="#1a2420" stroke="#57d99f" strokeWidth="1.4" />
                <line x1="502" y1={y + 43} x2="506" y2={y + 36} stroke="#57d99f" strokeWidth="1.5" />
              </g>
            );
          })}
          {/* Master Row */}
          <rect x="272" y="204" width="264" height="58" rx="6" fill="#212d28" stroke="#57d99f" strokeWidth="1.3" />
          <text x="286" y="224" fill="#eef4f1" fontSize="10" fontWeight="700">Master Output</text>
          <rect x="434" y="211" width="46" height="16" rx="3" fill="#182a22" stroke="#57d99f" />
          <text x="457" y="222" textAnchor="middle" fill="#57d99f" fontSize="8" fontWeight="700">SPAN</text>
          <rect x="286" y="234" width="212" height="14" rx="3" fill="#111715" />
          <rect x="288" y="236" width="164" height="10" rx="2" fill="#57d99f" />
        </g>
      );

    case 'clip-edit-merge':
    case 'marquee-copy-paste':
    case 'split-render-inplace':
    case 'bounce-freeze':
      return (
        <g>
          {renderBaseDawFrame('Arrangement Clip Editing & Render in Place')}
          {/* Selection toolbar */}
          <rect x="16" y="36" width="528" height="24" rx="4" fill="#222e29" stroke="#3c4f46" />
          <rect x="24" y="40" width="96" height="16" rx="3" fill="#57d99f" />
          <text x="72" y="51" textAnchor="middle" fill="#0c1512" fontSize="8.5" fontWeight="700">Selected Range</text>
          <rect x="172" y="40" width="92" height="16" rx="3" fill="#1a2420" stroke="#57d99f" />
          <text x="218" y="51" textAnchor="middle" fill="#57d99f" fontSize="8.5" fontWeight="700">Render in Place</text>
          <rect x="272" y="40" width="54" height="16" rx="3" fill="#1a2420" stroke="#3f5349" />
          <text x="299" y="51" textAnchor="middle" fill="#dbe6e0" fontSize="8.5">Copy</text>
          <rect x="332" y="40" width="54" height="16" rx="3" fill="#1a2420" stroke="#3f5349" />
          <text x="359" y="51" textAnchor="middle" fill="#dbe6e0" fontSize="8.5">Paste</text>
          <rect x="392" y="40" width="54" height="16" rx="3" fill="#1a2420" stroke="#3f5349" />
          <text x="419" y="51" textAnchor="middle" fill="#dbe6e0" fontSize="8.5">Split</text>

          {/* Clip lanes */}
          <rect x="16" y="68" width="528" height="214" rx="5" fill="#131917" stroke="#28352e" />
          {[100, 180, 260, 340, 420].map((x) => (
            <line key={x} x1={x} y1="68" x2={x} y2="282" stroke="#222d28" strokeWidth="1" />
          ))}
          <rect x="76" y="92" width="184" height="58" rx="5" fill="#234537" stroke="#57d99f" strokeWidth="1.5" />
          <text x="86" y="108" fill="#dcf4e8" fontSize="9.5" fontWeight="700">Chorus Lead</text>
          <rect x="268" y="92" width="144" height="58" rx="5" fill="#213d32" stroke="#57d99f" strokeOpacity="0.6" />
          {/* Highlighted marquee slice */}
          <rect x="196" y="88" width="92" height="122" fill="#57d99f" fillOpacity="0.16" stroke="#57d99f" strokeDasharray="4 3" strokeWidth="1.4" />
          <rect x="116" y="166" width="232" height="58" rx="5" fill="#283630" stroke="#9be28f" />
          <path d="M 124 195 Q 152 174 180 195 T 236 195 T 292 195 T 340 195" stroke="#9be28f" fill="none" strokeWidth="1.6" />
        </g>
      );

    case 'piano-roll-notes':
    case 'freehand-sketch':
    case 'quantize-deck-transport':
    case 'live-recording':
      return (
        <g>
          {renderBaseDawFrame('Floating Piano Roll & Editor Dock')}
          {/* Dock header */}
          <rect x="16" y="36" width="528" height="24" rx="4" fill="#1c2521" stroke="#314139" />
          <text x="26" y="51" fill="#edf4f0" fontSize="9.5" fontWeight="700">Synth Keys</text>
          {/* Transport in dock */}
          <rect x="132" y="40" width="18" height="16" rx="3" fill="#57d99f" />
          <rect x="153" y="40" width="18" height="16" rx="3" fill="#27322d" stroke="#f59e0b" strokeOpacity="0.5" />
          <rect x="174" y="40" width="18" height="16" rx="3" fill="#27322d" />
          {/* Tool controls */}
          <rect x="218" y="40" width="52" height="16" rx="3" fill={kind === 'freehand-sketch' ? '#57d99f' : '#26322d'} />
          <text x="244" y="51" textAnchor="middle" fill={kind === 'freehand-sketch' ? '#0d1512' : '#d2ded8'} fontSize="8.5" fontWeight="700">Sketch</text>
          <rect x="276" y="40" width="44" height="16" rx="3" fill="#26322d" />
          <text x="298" y="51" textAnchor="middle" fill="#d2ded8" fontSize="8.5">1/16</text>
          <rect x="326" y="40" width="54" height="16" rx="3" fill="#23372e" stroke="#57d99f" strokeOpacity="0.6" />
          <text x="353" y="51" textAnchor="middle" fill="#57d99f" fontSize="8.5" fontWeight="700">Quantize</text>

          {/* Piano Keys on left */}
          <rect x="16" y="64" width="52" height="168" rx="4" fill="#171f1c" stroke="#2c3932" />
          {[0, 1, 2, 3, 4, 5, 6].map((r) => (
            <g key={r}>
              <rect x="18" y={66 + r * 23} width="48" height="21" rx="2" fill={r % 2 === 1 ? '#1c2220' : '#d5ded9'} />
            </g>
          ))}
          {/* Grid & notes */}
          <rect x="72" y="64" width="472" height="168" rx="4" fill="#131917" stroke="#2c3932" />
          {[130, 190, 250, 310, 370, 430, 490].map((x) => (
            <line key={x} x1={x} y1="64" x2={x} y2="232" stroke="#24302a" strokeWidth="1" />
          ))}
          {[
            { x: 90, y: 158, w: 68 },
            { x: 170, y: 135, w: 62 },
            { x: 245, y: 112, w: 86 },
            { x: 345, y: 135, w: 58 },
            { x: 412, y: 89, w: 94 },
          ].map((n, idx) => (
            <rect key={idx} x={n.x} y={n.y} width={n.w} height="16" rx="3" fill="#57d99f" stroke="#9be28f" />
          ))}
          {kind === 'freehand-sketch' && (
            <path d="M 100 198 Q 180 140 270 162 T 460 112" stroke="#fbbf24" strokeWidth="2.5" strokeDasharray="5 4" fill="none" />
          )}
          {/* Velocity lanes */}
          <rect x="72" y="236" width="472" height="44" rx="4" fill="#151d1a" stroke="#29352f" />
          {[96, 178, 254, 354, 422].map((x, idx) => {
            const h = [26, 18, 32, 22, 30][idx];
            return <rect key={x} x={x} y={276 - h} width="8" height={h} rx="2" fill="#57d99f" />;
          })}
        </g>
      );

    case 'drum-rack-pads':
    case 'drum-lanes':
      return (
        <g>
          {renderBaseDawFrame(kind === 'drum-rack-pads' ? '16-Pad Drum Rack' : 'Drum Lanes Sequencer')}
          <rect x="16" y="38" width="528" height="24" rx="4" fill="#1c2521" stroke="#314139" />
          <rect x="24" y="42" width="128" height="16" rx="3" fill="#23332c" stroke="#57d99f" />
          <text x="88" y="53" textAnchor="middle" fill="#57d99f" fontSize="8.5" fontWeight="700">Kit: 808 / 909 / Empty</text>
          {kind === 'drum-rack-pads' ? (
            <g>
              {Array.from({ length: 16 }).map((_, i) => {
                const col = i % 4;
                const row = Math.floor(i / 4);
                const x = 66 + col * 108;
                const y = 74 + row * 50;
                const active = i === 0 || i === 5 || i === 10;
                return (
                  <g key={i}>
                    <rect x={x} y={y} width="96" height="42" rx="7" fill={active ? '#233b30' : '#1a231f'} stroke={active ? '#57d99f' : '#32423a'} strokeWidth={active ? 1.5 : 1} />
                    <circle cx={x + 48} cy={y + 17} r="6" fill={active ? '#57d99f' : '#4a5e54'} fillOpacity="0.65" />
                    <text x={x + 48} y={y + 34} textAnchor="middle" fill="#dce7e1" fontSize="8">
                      {['Kick 808', 'Snare', 'Clap', 'Hat Cl', 'Hat Op', 'Low Tom', 'Mid Tom', 'Hi Tom', 'Crash', 'Ride', 'Shaker', 'Rim', 'Perc 1', 'Perc 2', 'Sub 808', 'Zap'][i]}
                    </text>
                  </g>
                );
              })}
            </g>
          ) : (
            <g>
              <rect x="16" y="68" width="96" height="212" rx="4" fill="#171f1c" stroke="#2c3932" />
              <rect x="116" y="68" width="428" height="212" rx="4" fill="#131917" stroke="#2c3932" />
              {['Kick 808', 'Snare Hard', 'Clap Crisp', 'Hat Closed', 'Hat Open', 'Sub 808'].map((lbl, r) => (
                <g key={lbl}>
                  <text x="24" y={92 + r * 34} fill="#dce7e1" fontSize="9">{lbl}</text>
                  <line x1="116" y1={102 + r * 34} x2="544" y2={102 + r * 34} stroke="#232f29" />
                  {[0, 1, 2, 3].map((step) =>
                    (r + step) % 2 === 0 ? (
                      <rect key={step} x={136 + step * 94} y={76 + r * 34} width="44" height="18" rx="3" fill="#57d99f" />
                    ) : null
                  )}
                </g>
              ))}
            </g>
          )}
        </g>
      );

    case 'simpler-trim':
    case 'synth-faceplate':
      return (
        <g>
          {renderBaseDawFrame(kind === 'simpler-trim' ? 'Simpler Sample Slicer' : 'Instrument Synth Faceplate')}
          <rect x="16" y="40" width="528" height="242" rx="6" fill="#161e1b" stroke="#2d3b34" />
          {kind === 'simpler-trim' ? (
            <g>
              <rect x="30" y="66" width="500" height="134" rx="5" fill="#111614" stroke="#2d3b34" />
              <rect x="130" y="66" width="250" height="134" fill="#57d99f" fillOpacity="0.08" />
              <path d="M 40 133 Q 75 95 110 133 T 180 133 T 250 133 T 320 133 T 390 133 T 460 133 T 520 133" stroke="#57d99f" strokeWidth="2" fill="none" />
              <line x1="130" y1="66" x2="130" y2="200" stroke="#57d99f" strokeWidth="2" />
              <line x1="380" y1="66" x2="380" y2="200" stroke="#9be28f" strokeWidth="2" />
              {[0, 1, 2, 3, 4].map((i) => (
                <g key={i}>
                  <circle cx={96 + i * 92} cy={238} r="15" fill="#1e2a24" stroke="#57d99f" strokeWidth="1.5" />
                  <text x={96 + i * 92} y={264} textAnchor="middle" fill="#a8bab1" fontSize="8.5">
                    {['Start', 'End', 'Pitch', 'Attack', 'Release'][i]}
                  </text>
                </g>
              ))}
            </g>
          ) : (
            <g>
              <rect x="28" y="62" width="240" height="196" rx="6" fill="#131917" stroke="#2c3a33" />
              <path d="M 44 128 C 80 78, 120 176, 156 128 C 192 80, 224 166, 254 128" stroke="#57d99f" strokeWidth="2.2" fill="none" />
              <rect x="282" y="62" width="248" height="196" rx="6" fill="#131917" stroke="#2c3a33" />
              {[0, 1, 2, 3, 4, 5].map((i) => {
                const cx = 330 + (i % 3) * 76;
                const cy = 112 + Math.floor(i / 3) * 78;
                return (
                  <g key={i}>
                    <circle cx={cx} cy={cy} r="17" fill="#1d2722" stroke="#57d99f" strokeWidth="1.5" />
                    <line x1={cx} y1={cy} x2={cx + 8} y2={cy - 10} stroke="#57d99f" strokeWidth="2" />
                  </g>
                );
              })}
            </g>
          )}
        </g>
      );

    case 'fx-device-strip':
      return (
        <g>
          {renderBaseDawFrame('Track & Master FX Chain Strip')}
          {[0, 1, 2].map((c) => {
            const x = 22 + c * 174;
            return (
              <g key={c}>
                <rect x={x} y="46" width="164" height="232" rx="6" fill="#171f1c" stroke="#314239" />
                <rect x={x + 8} y="54" width="148" height="22" rx="3" fill="#212d27" />
                <circle cx={x + 20} cy="65" r="5" fill="#57d99f" />
                <text x={x + 32} y="69" fill="#ecf4f0" fontSize="9.5" fontWeight="700">
                  {['Parametric EQ 8', 'Bus Compressor', 'Plate Reverb'][c]}
                </text>
                {c === 0 ? (
                  <path d={`M ${x + 14} 145 Q ${x + 56} 105 ${x + 92} 142 T ${x + 150} 122`} stroke="#57d99f" strokeWidth="2" fill="none" />
                ) : (
                  <g>
                    <circle cx={x + 52} cy="142" r="18" fill="#1e2a24" stroke="#57d99f" strokeWidth="1.5" />
                    <circle cx={x + 112} cy="142" r="18" fill="#1e2a24" stroke="#9be28f" strokeWidth="1.5" />
                  </g>
                )}
                <rect x={x + 14} y="232" width="136" height="24" rx="4" fill="#111715" stroke="#2c3a33" />
                <text x={x + 82} y="248" textAnchor="middle" fill="#90a59b" fontSize="8.5">A / B State Compare</text>
              </g>
            );
          })}
        </g>
      );

    case 'spectrum-modes':
    case 'spectrum-piano-phase':
    case 'spectrum-grab-placement':
      return (
        <g>
          {renderBaseDawFrame('Pro Spectrum Analyzer (SPAN)')}
          {/* Toolbar */}
          <rect x="16" y="38" width="528" height="26" rx="4" fill="#1b2320" stroke="#314239" />
          <text x="26" y="54" fill="#57d99f" fontSize="9.5" fontWeight="700">Source: Master</text>
          {['Curve', 'Waterfall', 'Hybrid'].map((m, i) => (
            <g key={m}>
              <rect x={144 + i * 54} y="43" width="50" height="16" rx="3" fill={i === 2 ? '#57d99f' : '#24302b'} />
              <text x={169 + i * 54} y="54" textAnchor="middle" fill={i === 2 ? '#0d1512' : '#cbe0d5'} fontSize="8">{m}</text>
            </g>
          ))}
          <rect x="410" y="43" width="122" height="16" rx="3" fill="#23312b" stroke="#3a4e45" />
          <text x="471" y="54" textAnchor="middle" fill="#b7cac0" fontSize="8">Side · Top · Float</text>

          {/* Spectrum Plot */}
          <rect x="16" y="70" width={kind === 'spectrum-piano-phase' ? 404 : 528} height="166" rx="5" fill="#101513" stroke="#2a3731" />
          {/* Waterfall tint */}
          <rect x="18" y="176" width={kind === 'spectrum-piano-phase' ? 400 : 524} height="58" fill="#57d99f" fillOpacity="0.08" />
          {/* Dotted Reference Balance Curve */}
          <path d="M 24 140 Q 150 112 280 128 T 410 156" stroke="#9be28f" strokeWidth="1.3" strokeDasharray="4 4" fill="none" />
          {/* Real-time FFT curve */}
          <path d="M 24 180 C 60 110, 105 94, 150 142 C 190 175, 225 104, 245 112 C 280 132, 330 144, 410 176" stroke="#57d99f" strokeWidth="2.2" fill="#57d99f" fillOpacity="0.16" />
          {kind === 'spectrum-grab-placement' && (
            <g>
              <circle cx="230" cy="145" r="7" fill="#fbbf24" fillOpacity="0.28" stroke="#fbbf24" strokeWidth="1.5" />
              <line x1="230" y1="112" x2="230" y2="165" stroke="#fbbf24" strokeWidth="1.5" strokeDasharray="3 2" />
            </g>
          )}
          {/* Phase Scope */}
          {kind === 'spectrum-piano-phase' && (
            <g>
              <rect x="426" y="70" width="118" height="166" rx="5" fill="#111715" stroke="#2c3a33" />
              <circle cx="485" cy="153" r="42" fill="#17201c" stroke="#314139" />
              <ellipse cx="485" cy="153" rx="14" ry="34" transform="rotate(24 485 153)" fill="#57d99f" fillOpacity="0.22" stroke="#57d99f" />
            </g>
          )}
          {/* C1-C8 Piano Strip */}
          <rect x="16" y="242" width="528" height="34" rx="4" fill="#18201d" stroke="#2d3c34" />
          {Array.from({ length: 22 }).map((_, i) => (
            <rect key={i} x={22 + i * 23.5} y="245" width="21" height="28" rx="2" fill={i % 3 === 1 ? '#1e2623' : '#d6e0db'} />
          ))}
        </g>
      );

    case 'first-song-blueprint':
      return (
        <g>
          {renderBaseDawFrame('First Song Setup · 94 BPM · 4-Bar Loop')}
          {/* Top transport highlight */}
          <rect x="148" y="34" width="66" height="22" rx="4" fill="#1f3128" stroke="#57d99f" />
          <text x="181" y="48" textAnchor="middle" fill="#57d99f" fontSize="9.5" fontWeight="700">94 BPM</text>
          <rect x="220" y="34" width="54" height="22" rx="4" fill="#1b2622" stroke="#9be28f" />
          <text x="247" y="48" textAnchor="middle" fill="#9be28f" fontSize="8.5" fontWeight="700">Metro ON</text>
          {/* Loop brace over Bars 1-4 */}
          <rect x="76" y="72" width="320" height="16" rx="3" fill="#57d99f" fillOpacity="0.24" stroke="#57d99f" />
          <text x="236" y="83" textAnchor="middle" fill="#d9ffad" fontSize="8.5" fontWeight="700">LOOP BRACE · BARS 1 – 4 (16 Beats)</text>
          {/* Two clean starter tracks */}
          <rect x="24" y="108" width="512" height="58" rx="5" fill="#151d1a" stroke="#2c3d34" />
          <rect x="34" y="118" width="110" height="38" rx="4" fill="#202e28" stroke="#57d99f" strokeOpacity="0.6" />
          <text x="89" y="135" textAnchor="middle" fill="#e6ece9" fontSize="9.5" fontWeight="700">1. Drum Rack</text>
          <text x="89" y="148" textAnchor="middle" fill="#8ea398" fontSize="8">808 / Lo-Fi Kit</text>
          <rect x="156" y="118" width="240" height="38" rx="4" fill="#234133" stroke="#57d99f" />
          <text x="276" y="140" textAnchor="middle" fill="#d6f7e7" fontSize="9">Kick · Snare · Hi-Hat + Rev Fill</text>

          <rect x="24" y="176" width="512" height="58" rx="5" fill="#151d1a" stroke="#2c3d34" />
          <rect x="34" y="186" width="110" height="38" rx="4" fill="#1e2938" stroke="#60a5fa" strokeOpacity="0.6" />
          <text x="89" y="203" textAnchor="middle" fill="#e6ece9" fontSize="9.5" fontWeight="700">2. Piano Keys</text>
          <text x="89" y="216" textAnchor="middle" fill="#93c5fd" fontSize="8">Grand / Rhodes</text>
          <rect x="156" y="186" width="240" height="38" rx="4" fill="#1f354d" stroke="#60a5fa" />
          <text x="276" y="208" textAnchor="middle" fill="#dbeafe" fontSize="9">Am – F – C – G Chords + Top Melody</text>

          <rect x="24" y="246" width="512" height="28" rx="4" fill="#111715" stroke="#29362f" />
          <text x="280" y="264" textAnchor="middle" fill="#a6bbb0" fontSize="9">Only 2 instruments needed for a full, musical first track</text>
        </g>
      );

    case 'first-song-drums':
      return (
        <g>
          {renderBaseDawFrame('Track 1 · Drum Rack Beat Pattern (4 Beats)')}
          {/* Drum grid */}
          <rect x="20" y="42" width="520" height="170" rx="5" fill="#111715" stroke="#2c3b33" />
          {['Kick (C1)', 'Snare (D1)', 'Closed Hat', 'Rev Accent'].map((rowLabel, rIdx) => {
            const ry = 56 + rIdx * 36;
            return (
              <g key={rowLabel}>
                <rect x="28" y={ry} width="96" height="28" rx="3" fill="#1b2420" stroke="#2e3f36" />
                <text x="76" y={ry + 17} textAnchor="middle" fill={rIdx === 3 ? '#fcd34d' : '#dbe6e0'} fontSize="8.5" fontWeight="700">{rowLabel}</text>
                {Array.from({ length: 16 }).map((_, step) => {
                  const active =
                    (rIdx === 0 && (step === 0 || step === 8 || step === 10)) ||
                    (rIdx === 1 && (step === 4 || step === 12)) ||
                    (rIdx === 2 && step % 2 === 0) ||
                    (rIdx === 3 && step === 14);
                  return (
                    <rect
                      key={step}
                      x={132 + step * 25}
                      y={ry + 3}
                      width="21"
                      height="22"
                      rx="3"
                      fill={
                        active
                          ? rIdx === 3
                            ? '#fbbf24'
                            : rIdx === 0
                            ? '#57d99f'
                            : rIdx === 1
                            ? '#38bdf8'
                            : '#9be28f'
                          : step % 4 === 0
                          ? '#1d2622'
                          : '#151b18'
                      }
                      stroke={active ? '#ffffff' : '#26332c'}
                      strokeOpacity={active ? 0.35 : 0.7}
                    />
                  );
                })}
              </g>
            );
          })}
          {/* Reversed Pad preview bar */}
          <rect x="20" y="220" width="520" height="58" rx="5" fill="#141c19" stroke="#314138" />
          <rect x="30" y="232" width="110" height="34" rx="4" fill="#57d99f" fillOpacity="0.18" stroke="#57d99f" />
          <text x="85" y="253" textAnchor="middle" fill="#57d99f" fontSize="9.5" fontWeight="700">⟲ Reverse ON</text>
          <path d="M 162 258 L 280 256 L 340 245 L 385 228 L 392 258 Z" fill="#fbbf24" fillOpacity="0.32" stroke="#fbbf24" strokeWidth="1.5" />
          <text x="456" y="253" textAnchor="middle" fill="#fde68a" fontSize="8.5">Swoosh rises into Bar 1!</text>
        </g>
      );

    case 'first-song-chords':
      return (
        <g>
          {renderBaseDawFrame('Track 2 · Piano Keys White-Key Chords (Am – F – C – G)')}
          {/* Keyboard left */}
          <rect x="20" y="42" width="66" height="232" rx="4" fill="#161d1a" stroke="#2d3b34" />
          {['E4', 'D4', 'C4', 'B3', 'A3', 'G3', 'F3', 'E3', 'C3', 'A2', 'F2'].map((noteName, i) => (
            <g key={noteName}>
              <rect x="24" y={48 + i * 20} width="58" height="17" rx="2" fill="#dce6e1" />
              <text x="76" y={60 + i * 20} textAnchor="end" fill="#18211d" fontSize="7.5" fontWeight="700">{noteName}</text>
            </g>
          ))}
          {/* 4 Bar chord grid */}
          <rect x="92" y="42" width="448" height="232" rx="4" fill="#101513" stroke="#2a3830" />
          {[
            { name: 'Bar 1: Am', x: 96, notesY: [48, 88, 128, 228] },
            { name: 'Bar 2: F', x: 206, notesY: [88, 128, 168, 248] },
            { name: 'Bar 3: C', x: 316, notesY: [68, 88, 148, 208] },
            { name: 'Bar 4: G', x: 426, notesY: [68, 108, 148, 188] },
          ].map((col) => (
            <g key={col.name}>
              <line x1={col.x} y1="42" x2={col.x} y2="274" stroke="#2b3a32" />
              <text x={col.x + 54} y="266" textAnchor="middle" fill="#9be28f" fontSize="9.5" fontWeight="700">{col.name}</text>
              {col.notesY.map((ny, idx) => (
                <rect
                  key={ny}
                  x={col.x + 6}
                  y={ny}
                  width="98"
                  height="15"
                  rx="3"
                  fill={idx === 3 ? '#38bdf8' : '#57d99f'}
                  fillOpacity={idx === 3 ? 0.85 : 0.9}
                />
              ))}
            </g>
          ))}
        </g>
      );

    case 'first-song-melody-arrange':
      return (
        <g>
          {renderBaseDawFrame('Top Melody + 16-Bar Song Structure + Export WAV')}
          {/* Timeline Arrangement Blocks */}
          <rect x="20" y="42" width="520" height="174" rx="5" fill="#111715" stroke="#2c3b33" />
          {[
            { label: 'Bars 1–4\nIntro', x: 110, w: 96, drums: false, melody: false },
            { label: 'Bars 5–8\nMain Drop A', x: 212, w: 102, drums: true, melody: true },
            { label: 'Bars 9–12\nMain Drop B', x: 320, w: 102, drums: true, melody: true },
            { label: 'Bars 13–16\nOutro', x: 428, w: 98, drums: false, melody: true },
          ].map((sec) => (
            <g key={sec.label}>
              <rect x={sec.x} y="50" width={sec.w} height="22" rx="3" fill="#1c2621" />
              <text x={sec.x + sec.w / 2} y="64" textAnchor="middle" fill="#cbe0d5" fontSize="8" fontWeight="700">
                {sec.label.replace('\n', ' · ')}
              </text>
              {sec.drums && (
                <rect x={sec.x} y="82" width={sec.w} height="34" rx="4" fill="#234837" stroke="#57d99f" />
              )}
              <rect x={sec.x} y="124" width={sec.w} height="34" rx="4" fill="#1e3650" stroke="#60a5fa" />
              {sec.melody && (
                <rect x={sec.x} y="166" width={sec.w} height="34" rx="4" fill="#312b54" stroke="#a78bfa" />
              )}
            </g>
          ))}
          <text x="32" y="102" fill="#57d99f" fontSize="9" fontWeight="700">Drums</text>
          <text x="32" y="144" fill="#60a5fa" fontSize="9" fontWeight="700">Piano Chords</text>
          <text x="32" y="186" fill="#c4b5fd" fontSize="9" fontWeight="700">Top Melody</text>
          {/* Export WAV pill */}
          <rect x="20" y="226" width="520" height="50" rx="5" fill="#15201b" stroke="#57d99f" strokeOpacity="0.55" />
          <text x="170" y="255" fill="#dbe6e0" fontSize="9.5">Ctrl+D copies your 4-bar loop across sections cleanly</text>
          <rect x="398" y="236" width="126" height="30" rx="4" fill="#57d99f" />
          <text x="461" y="255" textAnchor="middle" fill="#0d1512" fontSize="9.5" fontWeight="700">Export Studio WAV</text>
        </g>
      );
  }
}

export const DawTutorialVisuals: React.FC<DawTutorialVisualsProps> = ({
  visualKind,
  callouts,
}) => {
  return (
    <div className="w-full rounded-lg overflow-hidden border border-[var(--daw-border)] bg-[#0f1412]">
      <svg
        viewBox="0 0 560 300"
        className="w-full h-auto block select-none"
        role="img"
        aria-label="AbleMini feature schematic illustration"
      >
        <defs>
          <marker
            id="daw-tutorial-arrowhead"
            markerWidth="8"
            markerHeight="8"
            refX="6.5"
            refY="4"
            orient="auto"
          >
            <path d="M 1 1 L 7 4 L 1 7 z" fill="#fbbf24" />
          </marker>
        </defs>

        {renderScene(visualKind)}

        {/* Pointing Arrows & Concise Callout Tags */}
        {callouts.map((c) => {
          const { d, boxX, boxY, boxW } = renderCurvedArrowPath(c);
          return (
            <g key={c.id}>
              <path
                d={d}
                fill="none"
                stroke="#0a0e0c"
                strokeWidth="4.2"
                strokeLinecap="round"
                opacity="0.7"
              />
              <path
                d={d}
                fill="none"
                stroke="#fbbf24"
                strokeWidth="2"
                strokeLinecap="round"
                markerEnd="url(#daw-tutorial-arrowhead)"
              />
              <circle cx={c.targetX} cy={c.targetY} r="3.8" fill="#fbbf24" stroke="#0d1512" strokeWidth="1.2" />
              <rect
                x={boxX}
                y={boxY}
                width={boxW}
                height="20"
                rx="4"
                fill="#141a17"
                fillOpacity="0.96"
                stroke="#fbbf24"
                strokeOpacity="0.85"
                strokeWidth="1"
              />
              <text
                x={boxX + boxW / 2}
                y={boxY + 13}
                textAnchor="middle"
                fill="#fef3c7"
                fontSize="8.8"
                fontWeight="700"
                fontFamily="sans-serif"
              >
                {c.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};
