export interface StudioInspirationQuote {
  text: string;
  note: string;
}

export const STUDIO_INSPIRATION_QUOTES: StudioInspirationQuote[] = [
  {
    text: 'Every track you will ever love began as an empty canvas and one curious first note.',
    note: 'Start small — a single pulse, chord, or drum hit is enough.',
  },
  {
    text: 'Music rewards playfulness long before perfection. Make noise, follow what smiles back.',
    note: 'Your ear knows the magic before the rules do.',
  },
  {
    text: 'Four honest bars with groove will always beat forty overthought ones.',
    note: 'Loop a short section and let the energy build naturally.',
  },
  {
    text: 'There are no wrong notes in a rough sketch — only surprises waiting for a beat behind them.',
    note: 'Undo is always one keystroke away, so experiment boldly.',
  },
  {
    text: 'A great mix starts with room to breathe. Leave space for your favorite sound to shine.',
    note: 'Contrast, silence, and dynamics bring rhythms to life.',
  },
  {
    text: 'Sound is paint that moves through time. Layer textures softly and let the story unfold.',
    note: 'Try pairing a warm pad underneath a crisp percussive groove.',
  },
  {
    text: 'Today is a good day to make something that never existed five minutes ago.',
    note: 'Drop a sample, tap a rhythm, or sketch a melody freehand.',
  },
  {
    text: 'Even a two-note bassline feels massive when it sits tightly inside the pocket.',
    note: 'Lock your groove with the metronome, then bend feel with Swing or off-grid placement.',
  },
  {
    text: 'Your favorite producers started right here — open session, fresh ears, zero pressure.',
    note: 'Have fun shaping sounds and trust what moves your head.',
  },
  {
    text: 'Happy accidents are studio gold. Resample, slice, pitch, and listen with fresh wonder.',
    note: 'Simpler and Render in Place turn any moment into a brand-new instrument.',
  },
];

export type TutorialVisualKind =
  | 'workspace-overview'
  | 'create-tracks'
  | 'transport-bar'
  | 'undo-autosave'
  | 'theme-glass'
  | 'instrument-library'
  | 'sample-browser'
  | 'my-library'
  | 'fx-catalog'
  | 'quick-knobs'
  | 'overview-scrubber'
  | 'ruler-zoom'
  | 'loop-brace'
  | 'grid-magnet'
  | 'track-controls-mix'
  | 'track-reorder-delete'
  | 'master-row'
  | 'clip-edit-merge'
  | 'marquee-copy-paste'
  | 'split-render-inplace'
  | 'bounce-freeze'
  | 'piano-roll-notes'
  | 'freehand-sketch'
  | 'quantize-deck-transport'
  | 'live-recording'
  | 'midi-hardware'
  | 'drum-rack-pads'
  | 'drum-lanes'
  | 'simpler-trim'
  | 'synth-faceplate'
  | 'fx-device-strip'
  | 'spectrum-modes'
  | 'spectrum-piano-phase'
  | 'spectrum-grab-placement'
  | 'audio-settings'
  | 'wav-export'
  | 'first-song-blueprint'
  | 'first-song-drums'
  | 'first-song-chords'
  | 'first-song-melody-arrange';

export interface TutorialCalloutArrow {
  id: string;
  /** Target point inside the 560x300 SVG visual canvas */
  targetX: number;
  targetY: number;
  /** Label anchor origin inside the 560x300 SVG visual canvas */
  labelX: number;
  labelY: number;
  label: string;
  align?: 'start' | 'middle' | 'end';
}

export interface DawTutorialSlide {
  id: string;
  chapterNumber: number;
  chapterTitle: string;
  title: string;
  whatItDoes: string;
  howToUse: string;
  stepByStep: string[];
  tryItCheck: string;
  proTip: string;
  shortcut?: string;
  visualKind: TutorialVisualKind;
  callouts: TutorialCalloutArrow[];
}

export const DAW_TUTORIAL_CHAPTERS: Array<{ number: number; title: string }> = [
  { number: 1, title: 'Workspace & Transport' },
  { number: 2, title: 'Browser & Quick Sound' },
  { number: 3, title: 'Arrangement & Tracks' },
  { number: 4, title: 'Clip Editing Power Moves' },
  { number: 5, title: 'Piano Roll & MIDI' },
  { number: 6, title: 'Drums, Simpler & Synths' },
  { number: 7, title: 'FX Rack & Spectrum' },
  { number: 8, title: 'Audio Engine & Export' },
];

export const DAW_TUTORIAL_SLIDES: DawTutorialSlide[] = [
  // Chapter 1 · Workspace & Transport (1–5)
  {
    id: 'workspace-overview',
    chapterNumber: 1,
    chapterTitle: 'Workspace & Transport',
    title: 'Your Four-Zone Studio Canvas',
    whatItDoes:
      'AbleMini keeps everything visible in one calm workspace: Top Transport controls time, Left Browser feeds sounds and quick knobs, Center Timeline arranges your song, and the Bottom Dock opens editors.',
    howToUse:
      'Pick sounds from the left browser, build clips across horizontal timeline lanes, and double-click any track or clip whenever you want Piano Roll, Pads, or FX controls.',
    stepByStep: [
      'Use Top Transport to set BPM, Play, Loop, Metronome, or Export WAV.',
      'Open Left Browser tabs (Instruments, Loops, My Library, FX) to add sounds.',
      'Double-click any timeline track or clip to slide open its Bottom Dock editor.',
    ],
    tryItCheck: 'Spot the 4 zones, then collapse and reopen the Left Browser arrow once.',
    proTip:
      'Minimize the left browser or right Track Controls anytime when you want maximum horizontal breathing room for long arrangements.',
    visualKind: 'workspace-overview',
    callouts: [
      { id: 'c1', targetX: 250, targetY: 26, labelX: 350, labelY: 56, label: 'Transport & Tempo', align: 'start' },
      { id: 'c2', targetX: 74, targetY: 135, labelX: 145, labelY: 112, label: 'Sounds & Knobs', align: 'start' },
      { id: 'c3', targetX: 325, targetY: 135, labelX: 330, labelY: 88, label: 'Timeline Lanes', align: 'middle' },
      { id: 'c4', targetX: 280, targetY: 242, labelX: 165, labelY: 205, label: 'Floating Editor Dock', align: 'end' },
    ],
  },
  {
    id: 'create-tracks',
    chapterNumber: 1,
    chapterTitle: 'Workspace & Transport',
    title: 'Starting From a Clean Empty Canvas',
    whatItDoes:
      'New sessions open completely blank so nothing clutters your focus until you decide what belongs in the song.',
    howToUse:
      'Click + Blank MIDI or + Load Audio in the left panel, use the Top Bar Create menu, or drag any instrument or audio sample straight onto the center drop zone.',
    stepByStep: [
      'Click + Blank MIDI to add a clean pattern lane, or click an instrument card.',
      'Drag any WAV/MP3 from your desktop straight into the center drop canvas.',
      'Delete tracks all the way down to zero whenever you want to restart clean.',
    ],
    tryItCheck: 'Create 1 Drum Rack track and 1 Piano Keys track from the Left Browser.',
    proTip:
      'Blank MIDI tracks stay silent until you load an instrument—great for testing melodies on Grand Piano first and swapping synths later.',
    visualKind: 'create-tracks',
    callouts: [
      { id: 'c1', targetX: 66, targetY: 62, labelX: 158, labelY: 52, label: 'One-click Track Buttons', align: 'start' },
      { id: 'c2', targetX: 310, targetY: 168, labelX: 392, labelY: 115, label: 'Drop Audio or Instruments Here', align: 'start' },
    ],
  },
  {
    id: 'transport-bar',
    chapterNumber: 1,
    chapterTitle: 'Workspace & Transport',
    title: 'Play, Pause (||), Stop (■) & Tempo',
    whatItDoes:
      'Top transport controls start, freeze, rewind, and loop playback while showing exact Bar · Beat · 16th position and studio BPM.',
    howToUse:
      'Click Play or press Space to run. Use Pause (||) to freeze right where you are listening, or Stop (■) to snap back to bar 1 or loop start.',
    stepByStep: [
      'Click or drag vertically on the BPM readout (e.g. 94 or 120) to change song speed.',
      'Press Space (or Play) to start playback and listen along your timeline.',
      'Hit Pause (||) to hold position, or Stop (■) to jump cleanly back to Loop Start.',
    ],
    tryItCheck: 'Toggle Metronome on (M) and compare Pause (||) vs Stop (■).',
    proTip:
      'Pause (||) is also mirrored inside the Piano Roll, Pads, and Drum Lanes header so you never have to move your mouse away while editing.',
    shortcut: 'Space (Play/Pause) · M (Metronome)',
    visualKind: 'transport-bar',
    callouts: [
      { id: 'c1', targetX: 98, targetY: 94, labelX: 72, labelY: 54, label: 'Drag or type BPM', align: 'start' },
      { id: 'c2', targetX: 266, targetY: 94, labelX: 215, labelY: 175, label: 'Pause (||) stops in place', align: 'middle' },
      { id: 'c3', targetX: 296, targetY: 94, labelX: 356, labelY: 175, label: 'Stop (■) rewinds', align: 'start' },
    ],
  },
  {
    id: 'undo-autosave',
    chapterNumber: 1,
    chapterTitle: 'Workspace & Transport',
    title: 'Undo History, Auto-Save & .ablemini Files',
    whatItDoes:
      'Every track move, note edit, clip slice, and deletion records an undo snapshot while Auto-Save quietly backs up your session.',
    howToUse:
      'Click Undo/Redo in the top bar or press Ctrl+Z / Ctrl+Y. Open Auto-Save to pick intervals (15s to 5m) or save a portable .ablemini project file.',
    stepByStep: [
      'Press Ctrl+Z after any edit to step backward cleanly (Ctrl+Y steps forward).',
      'Click the Auto-Save badge at top-right to set backup cadence (15s / 30s / 1m).',
      'Choose Export .ablemini Project inside File/Auto-Save to archive versions on disk.',
    ],
    tryItCheck: 'Move a clip or delete a track, then press Ctrl+Z to see instant recovery.',
    proTip:
      'Export a .ablemini snapshot before major arrangement experiments or remixes.',
    shortcut: 'Ctrl+Z (Undo) · Ctrl+Y (Redo) · Ctrl+S (Save)',
    visualKind: 'undo-autosave',
    callouts: [
      { id: 'c1', targetX: 162, targetY: 56, labelX: 112, labelY: 130, label: 'Undo & Redo anytime', align: 'start' },
      { id: 'c2', targetX: 404, targetY: 56, labelX: 352, labelY: 132, label: 'Configure Auto-Save & Backups', align: 'end' },
    ],
  },
  {
    id: 'theme-glass',
    chapterNumber: 1,
    chapterTitle: 'Workspace & Transport',
    title: 'Themes, Light/Dark Mode & Frosted Glass',
    whatItDoes:
      'Shapes the entire studio palette, frosted translucent glass blur over panels, High Contrast depth, font size, and Gridline Intensity.',
    howToUse:
      'Click the Palette icon on the top right to pick a studio theme, toggle Dark or Light mode, slide Glass Frost vs Studio Solid, or dial Grid Intensity.',
    stepByStep: [
      'Open the Palette popover near the top right corner of the Transport bar.',
      'Select Dark or Light Studio theme and adjust Glass Blend vs Solid opacity.',
      'Use Grid Intensity (90% crisp default) and UI Density to fit your screen.',
    ],
    tryItCheck: 'Try switching High Contrast or Grid Intensity while viewing Piano Roll lines.',
    proTip:
      'Light Mode uses warm mineral stone tones engineered to reduce eye strain in bright rooms.',
    visualKind: 'theme-glass',
    callouts: [
      { id: 'c1', targetX: 446, targetY: 46, labelX: 315, labelY: 42, label: 'Theme & Appearance Menu', align: 'end' },
      { id: 'c2', targetX: 332, targetY: 165, labelX: 175, labelY: 145, label: 'Frost Blur & Contrast Sliders', align: 'end' },
      { id: 'c3', targetX: 332, targetY: 224, labelX: 175, labelY: 230, label: 'Grid Intensity & Density', align: 'end' },
    ],
  },

  // Chapter 2 · Browser & Quick Sound (6–10)
  {
    id: 'instrument-library',
    chapterNumber: 2,
    chapterTitle: 'Browser & Quick Sound',
    title: 'Built-In Instruments & Sound Engines',
    whatItDoes:
      'Houses curated Grand Piano, Electric Rhodes, Orchestra Strings & Brass, Plucks, Basses, Drum Kits, and the AetherWave Poly Synth.',
    howToUse:
      'Click any instrument card to insert a ready-to-play track immediately, or drag the card directly onto an existing track to swap its sound.',
    stepByStep: [
      'Select the Instruments tab in the Left Browser and filter by Keys, Drums, or Synth.',
      'Single-click an instrument card (e.g., Grand Piano or Drum Kit 808) to add its track.',
      'Or drag any instrument onto an existing track row to replace its sound keeping its notes.',
    ],
    tryItCheck: 'Write a 4-note pattern, then drag a different Keys instrument onto the track.',
    proTip:
      'Swapping instruments preserves all your MIDI notes and FX rack, letting you audition vibes quickly.',
    visualKind: 'instrument-library',
    callouts: [
      { id: 'c1', targetX: 105, targetY: 58, labelX: 258, labelY: 58, label: 'Switch Library Categories', align: 'start' },
      { id: 'c2', targetX: 132, targetY: 145, labelX: 266, labelY: 145, label: 'Click to Add or Drag to Timeline', align: 'start' },
    ],
  },
  {
    id: 'sample-browser',
    chapterNumber: 2,
    chapterTitle: 'Browser & Quick Sound',
    title: 'Loops, One-Shots & Live Auditioning',
    whatItDoes:
      'Lets you browse categorized drum loops, basslines, kicks, snares, textures, and percussion with instant play preview before committing.',
    howToUse:
      'Open Loops & Samples, filter by category, click Play beside any sound to audition it, then drag it onto any beat on the timeline.',
    stepByStep: [
      'Switch to Loops & Samples in the Left Browser.',
      'Click the small Play button on any row to audition it immediately.',
      'Drag the sample to any bar on the timeline—it snaps cleanly to your active grid.',
    ],
    tryItCheck: 'Audition two drum loops and drag one directly onto Bar 1.',
    proTip:
      'Holding Alt while dropping lets you place audio micro-off-grid for loose human feel.',
    visualKind: 'sample-browser',
    callouts: [
      { id: 'c1', targetX: 178, targetY: 118, labelX: 266, labelY: 96, label: 'Preview before dragging', align: 'start' },
      { id: 'c2', targetX: 115, targetY: 175, labelX: 266, labelY: 185, label: 'Drag straight onto any bar', align: 'start' },
    ],
  },
  {
    id: 'my-library',
    chapterNumber: 2,
    chapterTitle: 'Browser & Quick Sound',
    title: 'My Library: Permanent Personal Samples',
    whatItDoes:
      'Stores your uploaded WAV, MP3, OGG, and AIFF audio files locally inside your browser so your personal drum stash stays ready across sessions.',
    howToUse:
      'Switch to My Library, click Upload Audio to Library, and drop personal samples onto the timeline, Simpler, or Drum Rack pads.',
    stepByStep: [
      'Open My Library in the Left Browser panel.',
      'Click Upload Audio to store WAV/MP3/OGG files inside persistent IndexedDB storage.',
      'Drag any saved personal sample onto Timeline, Simpler, or a specific Drum Pad.',
    ],
    tryItCheck: 'Upload one favorite clap or vocal chop so it stays saved permanently.',
    proTip:
      'Personal risers and reverse crashes stored here make transitions effortless in every project.',
    visualKind: 'my-library',
    callouts: [
      { id: 'c1', targetX: 120, targetY: 92, labelX: 262, labelY: 84, label: 'Save personal audio permanently', align: 'start' },
      { id: 'c2', targetX: 140, targetY: 180, labelX: 262, labelY: 182, label: 'Reuse across all projects', align: 'start' },
    ],
  },
  {
    id: 'fx-catalog',
    chapterNumber: 2,
    chapterTitle: 'Browser & Quick Sound',
    title: 'Studio FX Effects Browser',
    whatItDoes:
      'Provides drag-and-drop audio processors including Parametric EQ, Compressor, Sidechain Duck, Reverb, Tape Delay, Chorus, Saturation, and Master Limiter.',
    howToUse:
      'Open the FX tab in the left browser and click an effect to add it to the selected track, or drag it onto any Track Row or Master Track.',
    stepByStep: [
      'Click the FX tab in the Left Browser to inspect the built-in rack modules.',
      'Select your target track (or Master) and click an FX card—or drag-and-drop it onto the track.',
      'Open the FX Strip tab in the bottom dock to tweak knobs, EQ nodes, or bypass A/B.',
    ],
    tryItCheck: 'Add Reverb to a Piano track and open the FX Rack tab to dial mix depth.',
    proTip:
      'Keep EQ before Compressor to carve low rumble first, and place Limiter last on the Master Row.',
    visualKind: 'fx-catalog',
    callouts: [
      { id: 'c1', targetX: 125, targetY: 122, labelX: 270, labelY: 102, label: 'Drag FX card onto any Track', align: 'start' },
      { id: 'c2', targetX: 392, targetY: 170, labelX: 295, labelY: 225, label: 'Live FX Chain updates instantly', align: 'end' },
    ],
  },
  {
    id: 'quick-knobs',
    chapterNumber: 2,
    chapterTitle: 'Browser & Quick Sound',
    title: 'Quick Track Sound Knobs & Inspector',
    whatItDoes:
      'Gives you 10 immediate rotary knobs for the selected track—Cutoff, Resonance, Drive, Attack, Release, Pitch, Reverb, Delay, Pan, and Volume.',
    howToUse:
      'Select any track, drag vertically on any rotary knob to sweep filters, lengthen release tails, or add punch. Double-click any knob label to rename it.',
    stepByStep: [
      'Select a track on the timeline to focus it inside the Left Inspector.',
      'Drag up or down on Cutoff to warm bright keys, or turn up Release for smoother tails.',
      'Double-click a knob value or label if you want custom labels or quick reset.',
    ],
    tryItCheck: 'Play a chord loop and gently sweep Cutoff down to create a warm lo-fi tone.',
    proTip:
      'A small touch of built-in Reverb (15–25%) and softer Attack makes stock Piano Keys feel lush immediately.',
    visualKind: 'quick-knobs',
    callouts: [
      { id: 'c1', targetX: 112, targetY: 66, labelX: 258, labelY: 62, label: 'Edit track name & inspect FX', align: 'start' },
      { id: 'c2', targetX: 125, targetY: 165, labelX: 258, labelY: 162, label: 'Drag vertically to turn knobs', align: 'start' },
    ],
  },

  // Chapter 3 · Arrangement & Tracks (11–17)
  {
    id: 'overview-scrubber',
    chapterNumber: 3,
    chapterTitle: 'Arrangement & Tracks',
    title: 'Overview Mini-Map & +32 Bars Expansion',
    whatItDoes:
      'Displays a miniature bird’s-eye view of your entire song across all tracks, letting you jump anywhere and extend song length endlessly.',
    howToUse:
      'Drag the bright Viewport Lens frame left or right to pan across bars, drag its edges to zoom, or click +32 Bars whenever your song grows longer.',
    stepByStep: [
      'Watch colored mini-bars in the top Overview bar to read your whole song form.',
      'Drag inside the bright viewport box to pan fast across verses and choruses.',
      'Click +32 Bars on the right edge whenever you need more timeline length.',
    ],
    tryItCheck: 'Drag the Viewport Lens left and right while zoomed in to see instant smooth scroll.',
    proTip:
      'The Overview mini-map helps verify empty gaps or transitions (Intro → Drop → Breakdown → Outro) at a glance.',
    visualKind: 'overview-scrubber',
    callouts: [
      { id: 'c1', targetX: 220, targetY: 72, labelX: 175, labelY: 158, label: 'Drag Lens to glide across song', align: 'middle' },
      { id: 'c2', targetX: 468, targetY: 72, labelX: 432, labelY: 158, label: 'Expand timeline +32 Bars', align: 'end' },
    ],
  },
  {
    id: 'ruler-zoom',
    chapterNumber: 3,
    chapterTitle: 'Arrangement & Tracks',
    title: '2D Ruler Zoom & Sub-Millisecond Detail',
    whatItDoes:
      'Lets you scrub playback position anywhere on the timeline and smoothly zoom from full-song overview down to individual audio sample curves.',
    howToUse:
      'Click the Bar Ruler to move the playhead, or press and drag downward on the ruler to zoom right under your cursor (upward zooms back out).',
    stepByStep: [
      'Single-click anywhere along the numbered Bar Ruler to place the playhead.',
      'Press and drag straight downward on the ruler to zoom in anchored at your cursor.',
      'Use Ctrl+Scroll wheel anywhere on the timeline for silky cursor-locked zoom.',
    ],
    tryItCheck: 'Drag downward on Bar 2 in the ruler until 16th subdivisions expand clearly.',
    proTip:
      'At extreme zoom levels, audio waveforms morph smoothly into sub-sample curves for surgical edits.',
    shortcut: 'Ctrl + Scroll (Cursor-Anchored Zoom)',
    visualKind: 'ruler-zoom',
    callouts: [
      { id: 'c1', targetX: 245, targetY: 72, labelX: 185, labelY: 145, label: 'Click to scrub · Drag down to zoom in', align: 'middle' },
      { id: 'c2', targetX: 350, targetY: 180, labelX: 375, labelY: 122, label: 'Cursor stays locked on exact beat', align: 'start' },
    ],
  },
  {
    id: 'loop-brace',
    chapterNumber: 3,
    chapterTitle: 'Arrangement & Tracks',
    title: 'Arrangement Loop Brace & Focused Sections',
    whatItDoes:
      'Repeats a highlighted bar region continuously while you record, audition mixes, or tweak melodies.',
    howToUse:
      'Drag the top strip of the ruler (or Shift-drag) to set a loop range, drag the center bar to slide it, or pull its left/right brackets to resize.',
    stepByStep: [
      'Click the Loop icon in Top Transport (highlight turns active emerald).',
      'Drag across the top loop strip above Bars 1–5 to lock a crisp 4-bar cycle.',
      'Drag either green bracket handle later when expanding to 8 or 16 bars.',
    ],
    tryItCheck: 'Set a 4-bar loop from Bar 1 to Bar 5 before building your first beat.',
    proTip:
      'Even when Loop is toggled OFF, the subtle shaded brace remembers your last section markers.',
    visualKind: 'loop-brace',
    callouts: [
      { id: 'c1', targetX: 235, targetY: 64, labelX: 165, labelY: 140, label: 'Drag center bar to slide loop', align: 'end' },
      { id: 'c2', targetX: 344, targetY: 64, labelX: 382, labelY: 140, label: 'Pull brackets to resize bars', align: 'start' },
    ],
  },
  {
    id: 'grid-magnet',
    chapterNumber: 3,
    chapterTitle: 'Arrangement & Tracks',
    title: 'Adaptive Grid, Magnet Snap & Crosshair',
    whatItDoes:
      'Synchronizes your mouse hover crosshair, clip placement, resizing, and loop moves strictly to visible Bar/Beat/Subdivision gridlines.',
    howToUse:
      'Pick Auto (adapts smoothly to zoom) or fixed 1B–1/32 divisions in the top-left grid selector. Hold Alt or turn Magnet off for free micro-timing.',
    stepByStep: [
      'Keep Magnet ON for locked bar/beat alignment when arranging song sections.',
      'Choose Auto grid (or 1/4, 1/8, 1/16) from the Timeline top-left dropdown.',
      'Hold Alt temporarily while dragging a clip whenever you want unquantized pocket.',
    ],
    tryItCheck: 'Hover over the timeline and watch the vertical crosshair hug each visible gridline.',
    proTip:
      'Visual grid density follows your active Theme Grid Intensity slider—set at 90% for crisp tracking.',
    shortcut: 'Hold Alt (Temporary Free Off-Grid)',
    visualKind: 'grid-magnet',
    callouts: [
      { id: 'c1', targetX: 112, targetY: 68, labelX: 98, labelY: 140, label: 'Grid Division & Magnet Toggle', align: 'start' },
      { id: 'c2', targetX: 300, targetY: 165, labelX: 348, labelY: 118, label: 'Crosshair snaps 1:1 to gridlines', align: 'start' },
    ],
  },
  {
    id: 'track-controls-mix',
    chapterNumber: 3,
    chapterTitle: 'Arrangement & Tracks',
    title: 'Frosted Track Controls, Solo/Mute, Volume & Pan',
    whatItDoes:
      'Each track lane carries a frosted mixer strip on the right with live stereo L/R meters, draggable volume bar, Solo (S), Mute (M), and Pan knob.',
    howToUse:
      'Drag horizontally on the meter/fader bar to set gain, turn Pan left/right (L/C/R), and click S or M to isolate or silence tracks.',
    stepByStep: [
      'Click and drag horizontally across a track volume meter to balance its loudness.',
      'Click S (Solo) to hear one instrument clearly, or M (Mute) to silence a layer.',
      'Turn the Pan dial slightly L or R when layering two melodic parts for stereo space.',
    ],
    tryItCheck: 'Click the slim collapse arrow above Track Controls to toggle compact mixer mode.',
    proTip:
      'Keeping Kick, Snare, and Bass centered (C) while panning hats or second keys slightly L/R creates instant width.',
    visualKind: 'track-controls-mix',
    callouts: [
      { id: 'c1', targetX: 348, targetY: 138, labelX: 195, labelY: 96, label: 'Solo & Mute buttons', align: 'end' },
      { id: 'c2', targetX: 432, targetY: 138, labelX: 215, labelY: 175, label: 'Drag meter bar for Volume', align: 'end' },
      { id: 'c3', targetX: 392, targetY: 205, labelX: 215, labelY: 232, label: 'Turn Pan knob (L / C / R)', align: 'end' },
    ],
  },
  {
    id: 'track-reorder-delete',
    chapterNumber: 3,
    chapterTitle: 'Arrangement & Tracks',
    title: 'Move Up/Down, Color/Icon, Duplicate & Delete',
    whatItDoes:
      'Organize arrangement order cleanly, customize track color & instrument icon, duplicate whole tracks with FX, or delete any track down to empty.',
    howToUse:
      'Use Up/Down arrows in Track Controls to reorder. Double-click a track name to rename, click its icon badge for colors/symbols, or click Duplicate / Trash.',
    stepByStep: [
      'Double-click any track title (like "Grand Piano") to give it a clear role name.',
      'Click the track icon badge to open the Color & Symbol picker.',
      'Use the Up/Down arrow buttons—or Ctrl+D—to keep Drums on top and Keys below.',
    ],
    tryItCheck: 'Rename a track and assign it a fresh color so clips read cleanly at a glance.',
    proTip:
      'Pressing Ctrl+D with only a track selected duplicates the entire track—instrument, MIDI notes, clips, and FX.',
    shortcut: 'Ctrl+D (Duplicate) · Double-Click Name (Rename)',
    visualKind: 'track-reorder-delete',
    callouts: [
      { id: 'c1', targetX: 294, targetY: 92, labelX: 162, labelY: 72, label: 'Customize Color & Instrument Icon', align: 'end' },
      { id: 'c2', targetX: 406, targetY: 92, labelX: 205, labelY: 162, label: 'Move Track Up / Down arrows', align: 'end' },
      { id: 'c3', targetX: 472, targetY: 92, labelX: 382, labelY: 208, label: 'Duplicate or Delete (even last track)', align: 'end' },
    ],
  },
  {
    id: 'master-row',
    chapterNumber: 3,
    chapterTitle: 'Arrangement & Tracks',
    title: 'Master Track Row & Quick Spectrum Access',
    whatItDoes:
      'Sits pinned below your tracks to display combined stereo output levels, adjust final Master gain, and open the Master Spectrum Analyzer in one click.',
    howToUse:
      'Drag the Master volume meter fader to set output loudness, drop Master EQ/Limiter cards onto it, or click SPAN to open Spectrum.',
    stepByStep: [
      'Keep an eye on the Master L/R bars at the bottom of the arrangement during drops.',
      'Drag Master EQ or Master Limiter from the FX browser onto the Master Row.',
      'Click the Master SPAN button anytime to inspect overall mix clarity and LUFS.',
    ],
    tryItCheck: 'Click the Master Row to view Master Bus loudness inside Spectrum.',
    proTip:
      'Always keep Master peaks comfortably below 0.0 dBFS before exporting your finished WAV.',
    visualKind: 'master-row',
    callouts: [
      { id: 'c1', targetX: 446, targetY: 175, labelX: 255, labelY: 112, label: 'Inspect Master Frequency Balance', align: 'end' },
      { id: 'c2', targetX: 412, targetY: 215, labelX: 245, labelY: 230, label: 'Master Stereo Output & Fader', align: 'end' },
    ],
  },

  // Chapter 4 · Clip Editing Power Moves (18–21)
  {
    id: 'clip-edit-merge',
    chapterNumber: 4,
    chapterTitle: 'Clip Editing Power Moves',
    title: 'Moving, Trimming & Auto-Merging Clips',
    whatItDoes:
      'Arrange audio and MIDI blocks freely across time and tracks without messy overlaps—adjacent extended clips merge smoothly into one clean phrase.',
    howToUse:
      'Drag a clip header bar to move it across beats or tracks. Drag left/right clip edges to trim shorter or extend longer.',
    stepByStep: [
      'Grab the top colored title strip of any clip to drag it to a new bar or track.',
      'Hover over either vertical side edge until the resize cursor appears, then trim.',
      'Drag one clip edge right through a neighbor on the same track to auto-merge them.',
    ],
    tryItCheck: 'Drag a 4-bar MIDI clip from Bar 1 to Bar 5, then trim its right edge cleanly.',
    proTip:
      'Dropping a clip into the empty zone below the last track automatically spawns a matching new track.',
    visualKind: 'clip-edit-merge',
    callouts: [
      { id: 'c1', targetX: 196, targetY: 112, labelX: 115, labelY: 54, label: 'Drag header to move across tracks', align: 'start' },
      { id: 'c2', targetX: 274, targetY: 136, labelX: 335, labelY: 82, label: 'Pull edge to trim or extend-merge', align: 'start' },
    ],
  },
  {
    id: 'marquee-copy-paste',
    chapterNumber: 4,
    chapterTitle: 'Clip Editing Power Moves',
    title: 'Marquee Selection, Copy, Paste & New MIDI Clip',
    whatItDoes:
      'Highlights any time slice inside a clip or across multiple empty tracks to copy, extract, paste at the playhead, or spawn a fresh MIDI clip.',
    howToUse:
      'Click-drag across empty lanes or clip bodies to paint a shaded range. Use the Selection Bar or keyboard shortcuts (Ctrl+C, Ctrl+V, Ctrl+D).',
    stepByStep: [
      'Drag across Bars 1–5 on an empty lane to highlight a 4-bar span.',
      'Click + New MIDI Clip in the Selection Bar to insert an empty editable container.',
      'Use Ctrl+C and Ctrl+V (or Ctrl+D) to copy selected clips into Chorus or Drop sections.',
    ],
    tryItCheck: 'Highlight 4 empty bars on a lane and click + New MIDI Clip.',
    proTip:
      'Hold Shift while dragging or clicking clips to add non-adjacent clips into one selection.',
    shortcut: 'Ctrl+C (Copy) · Ctrl+V (Paste) · Shift+Click (Multi-Select)',
    visualKind: 'marquee-copy-paste',
    callouts: [
      { id: 'c1', targetX: 245, targetY: 160, labelX: 132, labelY: 96, label: 'Drag across lanes or clip slice', align: 'end' },
      { id: 'c2', targetX: 332, targetY: 44, labelX: 365, labelY: 98, label: 'Action bar: Create MIDI, Copy, Paste', align: 'start' },
    ],
  },
  {
    id: 'split-render-inplace',
    chapterNumber: 4,
    chapterTitle: 'Clip Editing Power Moves',
    title: 'Split in Place & Multi-Clip Keyboard Nudging',
    whatItDoes:
      'Cuts any clip cleanly along highlighted beat boundaries into independent pieces you can mute, rearrange, duplicate, or nudge.',
    howToUse:
      'Drag-select a beat portion inside a clip and press Ctrl+E (or click Split). Select clips and press Left/Right/Up/Down arrows to shift them.',
    stepByStep: [
      'Drag across the last beat (e.g. Beat 4) of a drum clip.',
      'Press Ctrl+E (Split) to isolate that 1-beat turnaround into its own clip.',
      'Delete that tiny clip for a dramatic drum break right before the chorus enters!',
    ],
    tryItCheck: 'Split the final beat of a 4-bar drum clip to create an instant turnaround pause.',
    proTip:
      'Deleting the last beat of a beat right before a drop gives listeners instant anticipation.',
    shortcut: 'Ctrl+E (Split) · Ctrl+D (Duplicate) · Arrows (Move) · Del (Remove)',
    visualKind: 'split-render-inplace',
    callouts: [
      { id: 'c1', targetX: 248, targetY: 152, labelX: 150, labelY: 82, label: 'Selected beat range splits cleanly', align: 'end' },
      { id: 'c2', targetX: 356, targetY: 152, labelX: 375, labelY: 222, label: 'Nudge or duplicate slices together', align: 'start' },
    ],
  },
  {
    id: 'bounce-freeze',
    chapterNumber: 4,
    chapterTitle: 'Clip Editing Power Moves',
    title: 'Render in Place (MIDI to Stereo Audio)',
    whatItDoes:
      'Renders any MIDI pattern or processed clip (including its synth and FX chain) directly into a crisp stereo PCM audio clip on the timeline.',
    howToUse:
      'Select a clip or beat range and click Render in Place in the selection toolbar. Undo (Ctrl+Z) restores original MIDI anytime.',
    stepByStep: [
      'Select a MIDI clip containing a chord progression or synth phrase.',
      'Click Render in Place in the timeline Selection Action Bar.',
      'Inspect the rendered waveform—or open it in Simpler to reverse and chop it!',
    ],
    tryItCheck: 'Render a 2-bar Piano chord to audio, then drag it onto a Simpler track and Reverse it.',
    proTip:
      'Bouncing a single chord to WAV and toggling Reverse builds pro swell transitions in seconds.',
    visualKind: 'bounce-freeze',
    callouts: [
      { id: 'c1', targetX: 215, targetY: 46, labelX: 118, labelY: 98, label: 'Click Render in Place', align: 'end' },
      { id: 'c2', targetX: 295, targetY: 185, labelX: 358, labelY: 235, label: 'Produces instant stereo waveform clip', align: 'start' },
    ],
  },

  // Chapter 5 · Piano Roll & MIDI (22–26)
  {
    id: 'piano-roll-notes',
    chapterNumber: 5,
    chapterTitle: 'Piano Roll & MIDI',
    title: 'Piano Roll Editor, Note Resize & Velocity',
    whatItDoes:
      'Provides a 6-octave chromatic grid (C1–C7) where you compose melodies, chords, and basslines with per-note velocity control.',
    howToUse:
      'Click any cell to draw a note, click an existing note to remove or drag it in pitch/time, drag edges to resize length, and sculpt bottom velocity bars.',
    stepByStep: [
      'Double-click your Piano Keys track to open Piano Roll Keys in the bottom dock.',
      'Click keys along the left piano strip to audition pitches (C4 = Middle C).',
      'Click grid cells to place notes; drag a note edge right to stretch chords across a full bar.',
    ],
    tryItCheck: 'Draw 3 stacked white-key notes (A3, C4, E4) stretching 4 beats to form A minor.',
    proTip:
      'Slightly lowering velocity on top melody notes vs accenting beat 1 makes Piano parts sound played by real hands.',
    visualKind: 'piano-roll-notes',
    callouts: [
      { id: 'c1', targetX: 62, targetY: 145, labelX: 138, labelY: 88, label: 'Click keys to audition pitch', align: 'start' },
      { id: 'c2', targetX: 280, targetY: 135, labelX: 348, labelY: 92, label: 'Drag body to move · Edges to resize', align: 'start' },
      { id: 'c3', targetX: 280, targetY: 256, labelX: 350, labelY: 222, label: 'Shape dynamic note velocity', align: 'start' },
    ],
  },
  {
    id: 'freehand-sketch',
    chapterNumber: 5,
    chapterTitle: 'Piano Roll & MIDI',
    title: 'Freehand Pencil Sketch Tool',
    whatItDoes:
      'Lets you sweep your pointer smoothly across keys and beats to paint fast arpeggios, hi-hat rolls, or expressive melodic runs in one motion.',
    howToUse:
      'Toggle Draw / Freehand Sketch mode in the Piano Roll toolbar, pick Scale or Chromatic mode, and hold left-click while sweeping across the grid.',
    stepByStep: [
      'Click the Freehand Sketch toggle (L) inside the Piano Roll toolbar.',
      'Choose Legato (connected notes) or Chopped (staccato hits) and optional Scale Lock.',
      'Swipe left-to-right across the grid to draw instant runs or hi-hat rolls.',
    ],
    tryItCheck: 'Press L, pick Scale Lock (C Major / A Minor), and paint a 1-bar climbing arpeggio.',
    proTip:
      'Right-click drag while sketching acts as a fast swipe eraser for instant cleanup.',
    visualKind: 'freehand-sketch',
    callouts: [
      { id: 'c1', targetX: 188, targetY: 46, labelX: 120, labelY: 98, label: 'Activate Freehand Sketch mode', align: 'end' },
      { id: 'c2', targetX: 318, targetY: 162, labelX: 365, labelY: 222, label: 'Sweep pointer to paint melodic runs', align: 'start' },
    ],
  },
  {
    id: 'quantize-deck-transport',
    chapterNumber: 5,
    chapterTitle: 'Piano Roll & MIDI',
    title: 'Quantize, Magnet Toggle & Editor Transport',
    whatItDoes:
      'Tightens timing on live-recorded notes with one-click Quantize, adapts grid resolution (1/4 to 1/32), and gives Play, Pause (||), and Stop (■) inside the dock.',
    howToUse:
      'Pick a note grid duration (1/16, 1/8, 1/4), toggle Magnet for snapped vs free placement, and click Quantize after live recording.',
    stepByStep: [
      'Choose 1/4 for whole-beat chords, 1/8 for melodies, or 1/16 for crisp hi-hat rolls.',
      'Click Quantize whenever live-recorded notes sit slightly early or late.',
      'Use Play / Pause (||) / Stop (■) right inside the dock header while editing.',
    ],
    tryItCheck: 'Switch grid between 1/4 and 1/16 to see fine step lines appear.',
    proTip:
      'Keep Magnet ON for Drum Beats and Bass, then turn Magnet OFF slightly on a top melody for human swing.',
    visualKind: 'quantize-deck-transport',
    callouts: [
      { id: 'c1', targetX: 162, targetY: 46, labelX: 98, labelY: 112, label: 'Deck Play · Pause (||) · Stop (■)', align: 'start' },
      { id: 'c2', targetX: 354, targetY: 46, labelX: 332, labelY: 112, label: 'Grid Size · Magnet · Quantize', align: 'end' },
    ],
  },
  {
    id: 'live-recording',
    chapterNumber: 5,
    chapterTitle: 'Piano Roll & MIDI',
    title: 'Live Computer Keyboard & Record Overdubbing',
    whatItDoes:
      'Captures real-time performances directly onto your selected MIDI or Drum track as you tap notes or pads during playback.',
    howToUse:
      'Arm the red Record (●) button in the Top Bar, turn on Metronome if helpful, press Play, and perform with your keyboard, mouse, or MIDI controller.',
    stepByStep: [
      'Select your Drum Rack or Piano track and enable the Loop over Bars 1–5.',
      'Click the red Record (●) arm button and toggle Metronome ON.',
      'Press Space (Play) and tap pads or keys—hit Quantize afterward if you want tight lock.',
    ],
    tryItCheck: 'Overdub a quick clap or hi-hat rhythm live on top of an existing kick loop.',
    proTip:
      'Overdubbing lets you record Kick on Pass 1, then keep looping to add Snare and Hats on Pass 2!',
    visualKind: 'live-recording',
    callouts: [
      { id: 'c1', targetX: 274, targetY: 48, labelX: 180, labelY: 108, label: 'Arm Record (●) + Metronome', align: 'end' },
      { id: 'c2', targetX: 315, targetY: 185, labelX: 345, labelY: 112, label: 'Notes record live at playhead', align: 'start' },
    ],
  },
  {
    id: 'midi-hardware',
    chapterNumber: 5,
    chapterTitle: 'Piano Roll & MIDI',
    title: 'External Hardware MIDI & 1-Click MIDI Learn',
    whatItDoes:
      'Connects USB/WebMIDI keyboards and pad controllers (Launchkey, MPK, KeyLab, etc.) and maps physical knobs to DAW parameters.',
    howToUse:
      'Click the MIDI In pill or Sliders icon on the Top Bar to pick controller presets, or click MIDI Learn and twist any physical knob.',
    stepByStep: [
      'Plug in a USB MIDI keyboard or pad controller (Chromium browsers detect WebMIDI instantly).',
      'Open MIDI Settings in the Top Bar to verify active device and ms latency.',
      'Click MIDI Learn, choose a parameter like Cutoff, and turn a hardware knob to bind it.',
    ],
    tryItCheck: 'Open MIDI Settings even without hardware to explore built-in Launchkey & MPK presets.',
    proTip:
      'Most USB pad controllers map directly to the 4x4 Drum Rack pads right out of the box.',
    visualKind: 'midi-hardware',
    callouts: [
      { id: 'c1', targetX: 378, targetY: 48, labelX: 255, labelY: 108, label: 'Hardware Device & Latency Status', align: 'end' },
      { id: 'c2', targetX: 444, targetY: 48, labelX: 432, labelY: 108, label: 'MIDI Learn & Mapping Matrix', align: 'end' },
    ],
  },

  // Chapter 6 · Drums, Simpler & Synths (27–30)
  {
    id: 'drum-rack-pads',
    chapterNumber: 6,
    chapterTitle: 'Drums, Simpler & Synths',
    title: '16-Pad Drum Rack, Kits & Sample Reverse',
    whatItDoes:
      'Turns any drum track into an expressive 4x4 beat pad machine with kits (808, 909, Acoustic, Lo-Fi, Empty), custom audio drops, trim handles, and lossless Sample Reverse.',
    howToUse:
      'Open the Pad tab on a drum track, click pads or press keys 1–4 / Q–R / A–F / Z–V, drag Start/End trim flags, and click Reverse to flip any drum hit backwards.',
    stepByStep: [
      'Switch to the Pad tab on your Drum track and pick 808, 909, Acoustic, Lo-Fi, or Empty Kit.',
      'Click any pad to audition its waveform; drop your own WAV/MP3 onto any slot if desired.',
      'Click Reverse (next to Swap Pad / Load File) to flip the waveform & audio cleanly—click again anytime to restore forward.',
    ],
    tryItCheck: 'Select a Crash or Snare pad, toggle Reverse ON (watch the REV badge), and trigger it!',
    proTip:
      'A reversed cymbal or snare hit placed right before Beat 1 creates an effortless transition swell.',
    shortcut: 'Keys 1–4 · Q–R · A–F · Z–V (Trigger Pads)',
    visualKind: 'drum-rack-pads',
    callouts: [
      { id: 'c1', targetX: 115, targetY: 50, labelX: 222, labelY: 54, label: 'Switch 808 / 909 / Acoustic / Empty', align: 'start' },
      { id: 'c2', targetX: 196, targetY: 175, labelX: 356, labelY: 162, label: 'Reverse, Trim, Pitch & Custom Drops', align: 'start' },
    ],
  },
  {
    id: 'drum-lanes',
    chapterNumber: 6,
    chapterTitle: 'Drums, Simpler & Synths',
    title: 'Drum Lanes Step Sequencer',
    whatItDoes:
      'Displays all 16 Drum Rack sounds as labeled horizontal step lanes so you can paint kick, snare, clap, and hi-hat grooves visually.',
    howToUse:
      'Click the Drum Lanes tab on any drum track, click cells along Kick/Snare/Hi-Hat rows to program beats, or turn Magnet off for human swing.',
    stepByStep: [
      'Open Drum Lanes—each row aligns directly to a named pad on your 16-Pad Drum Rack.',
      'Click the pad label column on the left anytime to audition before placing a hit.',
      'Paint Kick on beats 1 & 3, Snare on beats 2 & 4, and 8th/16th Hi-Hats across the top.',
    ],
    tryItCheck: 'Build a clean 4-beat groove across Kick, Snare, and Closed Hat rows.',
    proTip:
      'Any pad you toggle Reverse on in the Pad tab automatically plays reversed whenever triggered from Drum Lanes!',
    visualKind: 'drum-lanes',
    callouts: [
      { id: 'c1', targetX: 72, targetY: 145, labelX: 145, labelY: 85, label: 'Labeled Kit Rows (click to audition)', align: 'start' },
      { id: 'c2', targetX: 295, targetY: 152, labelX: 348, labelY: 215, label: 'Program hits with Magnet or Free feel', align: 'start' },
    ],
  },
  {
    id: 'simpler-trim',
    chapterNumber: 6,
    chapterTitle: 'Drums, Simpler & Synths',
    title: 'Simpler Sample Slicer, Zoom & Lossless Reverse',
    whatItDoes:
      'Turns any audio file into a chromatic playable instrument with zoomable waveform slicing, Start/End trim handles, instant Audition, and non-destructive Reverse.',
    howToUse:
      'Drop audio onto a Simpler track, drag Start/End flags down to milliseconds, click Reverse to flip sample & trim markers cleanly, then open Piano Roll Keys.',
    stepByStep: [
      'Open a Simpler track (or drop a sample/preset into the Simpler deck).',
      'Drag START / END flags (or sweep a region) to isolate a vocal chop, chord stab, or riser.',
      'Click Reverse to flip waveform & playback losslessly—trimmed Start/End stays mirrored to the exact slice!',
    ],
    tryItCheck: 'Click Reverse inside Simpler, click anywhere on the ruler to audition backwards, then click Reversed again to restore.',
    proTip:
      'Click Save Preset in Simpler to keep your trimmed & reversed custom instrument ready for future tracks.',
    visualKind: 'simpler-trim',
    callouts: [
      { id: 'c1', targetX: 155, targetY: 142, labelX: 105, labelY: 66, label: 'Drag precision Start & End handles', align: 'start' },
      { id: 'c2', targetX: 392, targetY: 235, labelX: 345, labelY: 74, label: 'Reverse, Audition & Save Preset', align: 'start' },
    ],
  },
  {
    id: 'synth-faceplate',
    chapterNumber: 6,
    chapterTitle: 'Drums, Simpler & Synths',
    title: 'Interactive Instrument & Synth Faceplates',
    whatItDoes:
      'Unlocks tailored sound design panels for Grand Piano, Electric Rhodes, AetherWave Synth, Orchestra Strings/Brass, and Vocal/Drum engines.',
    howToUse:
      'Open the Instrument tab on a key or synth track to tweak hammer brightness, wavetable morph, filter cutoff, ADSR envelopes, or unison width live.',
    stepByStep: [
      'Add any Keys or Synth track and click its first dock tab (e.g., Grand Piano or AetherWave).',
      'Adjust Tone / Brightness or Attack / Release knobs while your MIDI loop plays.',
      'Switch back to Piano Roll Keys anytime to edit notes—or view both alongside Side Spectrum!',
    ],
    tryItCheck: 'Add Grand Piano or Felt Piano and soften Tone/Attack slightly for a warm ballad feel.',
    proTip:
      'Every faceplate maps straight into the real-time WebAudio engine with zero audio glitches.',
    visualKind: 'synth-faceplate',
    callouts: [
      { id: 'c1', targetX: 155, targetY: 135, labelX: 120, labelY: 64, label: 'Oscillator & Filter Shaping', align: 'start' },
      { id: 'c2', targetX: 382, targetY: 155, labelX: 356, labelY: 64, label: 'Envelope, Motion & Tone Controls', align: 'start' },
    ],
  },

  // Chapter 7 · FX Rack & Spectrum (31–34)
  {
    id: 'fx-device-strip',
    chapterNumber: 7,
    chapterTitle: 'FX Rack & Spectrum',
    title: 'Modular Track & Master FX Chain Strip',
    whatItDoes:
      'Displays all effects loaded onto a track side-by-side with power bypass toggles, A/B snapshot comparison, parametric EQ band handles, and rack grouping.',
    howToUse:
      'Open the FX Rack tab in the bottom dock, drag EQ handles or turn knobs on each effect card, and toggle Power or A/B to verify improvements.',
    stepByStep: [
      'Drag an effect (like Studio EQ or Studio Reverb) onto your track or click it in FX Browser.',
      'Open the FX Rack tab in the bottom dock to view effects chained left-to-right.',
      'Roll off unnecessary sub bass (<90 Hz) on Piano tracks so your Kick Drum hits cleanest!',
    ],
    tryItCheck: 'Toggle the Power switch on an FX card on and off while playing to train your ear.',
    proTip:
      'Subtle cuts (2–4 dB) on muddy mid-lows often sound way better than big treble boosts.',
    visualKind: 'fx-device-strip',
    callouts: [
      { id: 'c1', targetX: 140, targetY: 102, labelX: 112, labelY: 56, label: 'Bypass Power & A/B Compare', align: 'start' },
      { id: 'c2', targetX: 325, targetY: 170, labelX: 355, labelY: 62, label: 'Drag EQ curves & FX knobs live', align: 'start' },
    ],
  },
  {
    id: 'spectrum-modes',
    chapterNumber: 7,
    chapterTitle: 'FX Rack & Spectrum',
    title: 'Spectrum Analyzer: Curve, Waterfall & All Spectrums',
    whatItDoes:
      'Visualizes real-time frequency energy (20 Hz–20 kHz) for Master, a single track, or All Spectrums overlaid together—across Curve, Waterfall, or Hybrid views.',
    howToUse:
      'Click SPAN in the Top Bar, switch Curve / Waterfall / Hybrid, and turn on All Specs whenever you want to compare every active track color-coded at once.',
    stepByStep: [
      'Click SPAN in Top Transport or Master Row to launch the analyzer.',
      'Use Source dropdown or click All Specs (only draws multi-track curves when ON).',
      'Watch Theme, Heat, or Frequency Zones color modes to spot bass buildup or treble sparkle.',
    ],
    tryItCheck: 'Turn on All Specs while playing Drums + Piano together to see Kick sub vs Piano mids.',
    proTip:
      'Switch back to single Track or Master anytime by clicking All Specs off again.',
    visualKind: 'spectrum-modes',
    callouts: [
      { id: 'c1', targetX: 175, targetY: 54, labelX: 110, labelY: 112, label: 'Source, All Specs & View Mode', align: 'start' },
      { id: 'c2', targetX: 342, targetY: 155, labelX: 375, labelY: 96, label: 'Live FFT Curve + Waterfall History', align: 'start' },
    ],
  },
  {
    id: 'spectrum-piano-phase',
    chapterNumber: 7,
    chapterTitle: 'FX Rack & Spectrum',
    title: 'Loudness Meters, Target Balance & Phase Scope',
    whatItDoes:
      'Monitors Sample Peak, True Peak (dBTP), RMS, Integrated LUFS, stereo Phase Scope (Goniometer), and tonal balance reference targets.',
    howToUse:
      'Expand Spectrum in Dock, Side R, Float, or resize Ceiling taller to inspect Correlation (-1 to +1), Capture Snapshots for Before/After comparison, and hover peaks for Hz + Note.',
    stepByStep: [
      'Hover across the spectrum curve to read exact Hz, dB, and musical pitch (e.g. A4 · 440 Hz).',
      'Click Snap before tweaking an EQ so you can compare live curves against your Before trace.',
      'Check True Peak (< -1.0 dBTP) and Correlation (> +0.2) before rendering your mix.',
    ],
    tryItCheck: 'Hover over your Kick’s tallest bass spike to see its exact fundamental pitch.',
    proTip:
      'Focusing frequency zoom to Sub/Bass (20–300 Hz) makes tuning low-end clarity effortless.',
    visualKind: 'spectrum-piano-phase',
    callouts: [
      { id: 'c1', targetX: 205, targetY: 115, labelX: 145, labelY: 58, label: 'Snapshot & Target Balance Guide', align: 'start' },
      { id: 'c2', targetX: 465, targetY: 158, labelX: 375, labelY: 64, label: 'Goniometer Phase Scope', align: 'end' },
      { id: 'c3', targetX: 230, targetY: 256, labelX: 155, labelY: 206, label: 'Musical Note & Hz Alignment', align: 'end' },
    ],
  },
  {
    id: 'spectrum-grab-placement',
    chapterNumber: 7,
    chapterTitle: 'FX Rack & Spectrum',
    title: 'Exclusive Top Ceiling, Side-by-Side & Float Placement',
    whatItDoes:
      'Lets you pin Spectrum exclusively at Top Ceiling (ultra-compact strip you can resize taller anytime), Bottom-Right alongside Piano Roll, Dock tab, or Free Float.',
    howToUse:
      'Click Ceiling for a compact always-on top visualizer (without duplicating anywhere else on screen), and drag its bottom handle down whenever you want full detailed meters.',
    stepByStep: [
      'Click Ceiling in the Spectrum placement buttons—it moves cleanly to the top bar only.',
      'Drag the slim resize handle under the Top Ceiling strip down or up to customize height.',
      'Switch back to Dock, Side R, or Float anytime right from the Top Spectrum bar.',
    ],
    tryItCheck: 'Switch Spectrum to Ceiling so your entire Piano Roll stays open below while watching frequencies above.',
    proTip:
      'Compact Top Ceiling height keeps arrangement & Piano Roll workspace huge while still keeping frequency balance visible.',
    visualKind: 'spectrum-grab-placement',
    callouts: [
      { id: 'c1', targetX: 230, targetY: 145, labelX: 120, labelY: 88, label: 'Minimal Top View (Resizable Downward)', align: 'start' },
      { id: 'c2', targetX: 432, targetY: 56, labelX: 325, labelY: 115, label: 'Dock · Side R · Ceiling · Float', align: 'end' },
    ],
  },

  // Chapter 8 · Audio Engine & Export (35–36)
  {
    id: 'audio-settings',
    chapterNumber: 8,
    chapterTitle: 'Audio Engine & Export',
    title: 'Low-Latency Audio Driver & Sample Rate Setup',
    whatItDoes:
      'Configures audio engine sample rate (44.1 / 48 / 96 kHz), buffer size, and driver profile for glitch-free low-latency monitoring.',
    howToUse:
      'Click the Gear icon on the far right of the Top Bar, select your preferred buffer size and sample rate, and apply.',
    stepByStep: [
      'Click the Audio Settings gear icon in Top Transport.',
      'Keep 48 kHz and 128–256 samples for crisp live pad/keyboard latency without crackling.',
      'Raise buffer size (512+) only if running heavy multi-track FX chains on older hardware.',
    ],
    tryItCheck: 'Open Audio Settings to verify your active sample rate and buffer target.',
    proTip:
      '48 kHz at 128 samples is the everyday sweet spot for tight timing and clean rendering.',
    visualKind: 'audio-settings',
    callouts: [
      { id: 'c1', targetX: 468, targetY: 48, labelX: 350, labelY: 96, label: 'Open Audio Driver Settings', align: 'end' },
      { id: 'c2', targetX: 278, targetY: 175, labelX: 168, labelY: 220, label: 'Tune Sample Rate & Buffer Latency', align: 'end' },
    ],
  },
  {
    id: 'wav-export',
    chapterNumber: 8,
    chapterTitle: 'Audio Engine & Export',
    title: 'Render Audio & Export Studio WAV',
    whatItDoes:
      'Mixes down all active tracks, drum kits (including reversed hits), synths, Simpler slices, and Master FX offline into a clean stereo WAV file.',
    howToUse:
      'Click Render Audio (WAV) in the Top Bar, verify your arrangement length and settings, and download your finished studio WAV master.',
    stepByStep: [
      'Play through your loudest song section once to check levels aren’t clipping red.',
      'Click Render WAV at the top right of the Transport bar.',
      'Confirm start/end bars and hit Export WAV to save your shareable song file!',
    ],
    tryItCheck: 'Export even a quick 4-bar or 16-bar sketch to celebrate hearing your song outside the DAW!',
    proTip:
      'Listening to your bounced WAV on phone speakers or headphones reveals mix balance clues fast.',
    visualKind: 'wav-export',
    callouts: [
      { id: 'c1', targetX: 432, targetY: 46, labelX: 300, labelY: 98, label: 'Launch WAV Mixdown Window', align: 'end' },
      { id: 'c2', targetX: 280, targetY: 215, labelX: 165, labelY: 165, label: 'Offline Studio Stereo Render', align: 'end' },
    ],
  },
];

// =============================================================================
// Dedicated Beginner Track-Building Blueprint: 1st Song Using ONLY Drum Rack + Piano Keys
// =============================================================================

export const FIRST_SONG_GUIDE_CHAPTERS: Array<{ number: number; title: string }> = [
  { number: 1, title: 'Setup & Drum Groove' },
  { number: 2, title: 'Piano Chords & Melody' },
  { number: 3, title: 'Arrange, Polish & Export' },
];

export const FIRST_SONG_GUIDE_SLIDES: DawTutorialSlide[] = [
  {
    id: 'first-song-step-1-tempo-loop',
    chapterNumber: 1,
    chapterTitle: 'Setup & Drum Groove',
    title: '1. Pick Tempo (94 BPM) & Lock a 4-Bar Loop',
    whatItDoes:
      'Great first songs don’t need 20 tracks—just a steady tempo and a tight 4-bar playground. 94 BPM feels relaxed, modern, and effortless for pop, lo-fi, or hip-hop.',
    howToUse:
      'Start from a clean canvas, dial BPM to 94, switch Metronome ON, and set your Arrangement Loop Brace from Bar 1 to Bar 5 (4 full bars).',
    stepByStep: [
      'Click or drag the BPM display in the Top Bar down to 94 BPM.',
      'Click the circular Metronome icon (or press M) and turn the green Loop button ON.',
      'Make sure the green Loop Brace above the timeline spans Bars 1–5.',
    ],
    tryItCheck: 'Press Space to hear 4 steady clicks per bar repeat seamlessly at Bar 5.',
    proTip:
      'Writing inside a 4-bar loop lets you focus 100% on groove before worrying about a whole 3-minute arrangement.',
    shortcut: 'M (Metronome) · Space (Play / Pause)',
    visualKind: 'first-song-blueprint',
    callouts: [
      { id: 'fs1a', targetX: 274, targetY: 45, labelX: 312, labelY: 44, label: 'Set 94 BPM + Metro ON', align: 'start' },
      { id: 'fs1b', targetX: 396, targetY: 80, labelX: 416, labelY: 80, label: '4-Bar Loop (1–5)', align: 'start' },
    ],
  },
  {
    id: 'first-song-step-2-drum-track',
    chapterNumber: 1,
    chapterTitle: 'Setup & Drum Groove',
    title: '2. Track 1: Add Your Drum Rack (808 or Lo-Fi Kit)',
    whatItDoes:
      'Creates your rhythm foundation on Track 1. Stick to just ONE Drum Rack track using Kick, Snare/Clap, Closed Hi-Hat, and one accent pad.',
    howToUse:
      'Open Instruments in the Left Browser, choose Drums & Kits, add Drum Kit (808) or Lo-Fi Kit, then open Drum Lanes in the bottom dock.',
    stepByStep: [
      'In Left Browser → Instruments → Drums, click Drum Kit (808) to create Track 1.',
      'Double-click the timeline area on Bar 1 to create/open your clip inside Drum Lanes.',
      'Click Kick, Snare, and Hat names on the left column to hear their punch.',
    ],
    tryItCheck: 'Confirm Drum Lanes is open with Kick (C1), Snare (D1), and Closed Hat visible.',
    proTip:
      'Lo-Fi Kit gives warm, dusty character out of the box; 808 gives crisp modern punch. Either works wonderfully here!',
    visualKind: 'first-song-drums',
    callouts: [
      { id: 'fs2a', targetX: 76, targetY: 70, labelX: 158, labelY: 28, label: 'Labeled Kit Rows', align: 'start' },
      { id: 'fs2b', targetX: 132, targetY: 108, labelX: 350, labelY: 28, label: 'Tap Grid to Build Beats', align: 'start' },
    ],
  },
  {
    id: 'first-song-step-3-groove-and-reverse',
    chapterNumber: 1,
    chapterTitle: 'Setup & Drum Groove',
    title: '3. Program Kick, Snare, Hats + a Reversed Fill',
    whatItDoes:
      'Builds an instant head-nodding groove with just 3 core drums—plus a subtle reversed accent right before Bar 5 loops back around.',
    howToUse:
      'In Drum Lanes (1/16 or 1/8 grid): put Snare firmly on Beats 2 & 4 of every bar, Kick on Beat 1 & Beat 3 (plus a soft bounce before Beat 4), and steady 8th-note Hats.',
    stepByStep: [
      'Place Snare/Clap on Beat 2 and Beat 4 of each bar (the timeless backbeat anchor).',
      'Place Kick on Beat 1, Beat 3, and an extra syncopated hit at Beat 3.5 (the "and" of 3).',
      'Add Closed Hi-Hat on every half-beat, then open Pad tab → pick Crash or Open Hat → click Reverse → place 1 hit at Beat 4.5 of Bar 4!',
    ],
    tryItCheck: 'Hit Play—your 4-bar beat should feel complete and pull smoothly back into Bar 1.',
    proTip:
      'Lower Hi-Hat velocity slightly (dragging bottom bars down) so it shimmers gently instead of overpowering the Snare.',
    visualKind: 'first-song-drums',
    callouts: [
      { id: 'fs3a', targetX: 256, targetY: 112, labelX: 215, labelY: 28, label: 'Backbeat Snare on 2 & 4', align: 'middle' },
      { id: 'fs3b', targetX: 85, targetY: 248, labelX: 255, labelY: 212, label: 'Reverse 1 Pad for Swoosh Fill!', align: 'start' },
    ],
  },
  {
    id: 'first-song-step-4-piano-track',
    chapterNumber: 2,
    chapterTitle: 'Piano Chords & Melody',
    title: '4. Track 2: Add Piano Keys (Grand or Rhodes)',
    whatItDoes:
      'Adds harmony and emotion with zero music-theory guesswork by staying strictly on white keys (the C Major / A Minor key).',
    howToUse:
      'Open Instruments → Keys in the Left Browser, add Grand Piano (or Warm Rhodes), insert a 4-bar MIDI clip on Track 2, and open Piano Roll Keys.',
    stepByStep: [
      'Click Grand Piano (or Rhodes) in the Left Browser to add Track 2 below your Drums.',
      'Drag across Bars 1–5 on Track 2 and click + New MIDI Clip (or double-click its clip).',
      'Switch the bottom dock to the Piano Roll Keys tab and scroll around C3–C5.',
    ],
    tryItCheck: 'Turn Track 2 Volume down slightly (~78%) so Drums stay crisp underneath Piano.',
    proTip:
      'Sticky rule for beginners: use ONLY WHITE KEYS on your Piano Roll—every note will automatically belong in tune together!',
    visualKind: 'first-song-blueprint',
    callouts: [
      { id: 'fs4a', targetX: 89, targetY: 205, labelX: 165, labelY: 170, label: 'Track 2: Piano Keys', align: 'start' },
      { id: 'fs4b', targetX: 276, targetY: 205, labelX: 412, labelY: 196, label: '4-Bar Piano Clip (Bars 1–5)', align: 'start' },
    ],
  },
  {
    id: 'first-song-step-5-chords',
    chapterNumber: 2,
    chapterTitle: 'Piano Chords & Melody',
    title: '5. Draw the 4 Hit White-Key Chords (Am – F – C – G)',
    whatItDoes:
      'Places the most reliable emotional chord progression in modern music—using 100% white keys and simple 1-bar chord shapes plus warm bass roots.',
    howToUse:
      'Set Piano Roll grid to 1/1 (or drag note edges to 4 beats long). Stack 3 white notes per bar, plus 1 lower bass root note:',
    stepByStep: [
      'Bar 1 (Am): Draw A3 + C4 + E4 (held 4 beats), plus low bass root A2 underneath.',
      'Bar 2 (F): Draw F3 + A3 + C4 (held 4 beats), plus low bass root F2.',
      'Bar 3 (C): Draw C4 + E4 + G4 (plus C3); Bar 4 (G): Draw G3 + B3 + D4 (plus G2).',
    ],
    tryItCheck: 'Press Space—instantly warm, musical, bittersweet chords locking onto your Drum beat!',
    proTip:
      'Want extra bounce? Slice each chord on Beat 3 or nudge its velocity down to ~85 so it sounds gentle rather than robotic.',
    visualKind: 'first-song-chords',
    callouts: [
      { id: 'fs5a', targetX: 150, targetY: 96, labelX: 160, labelY: 28, label: '3 Stacked White Notes per Bar', align: 'start' },
      { id: 'fs5b', targetX: 150, targetY: 228, labelX: 280, labelY: 222, label: 'Low Root Note Adds Full Warmth', align: 'start' },
    ],
  },
  {
    id: 'first-song-step-6-melody',
    chapterNumber: 2,
    chapterTitle: 'Piano Chords & Melody',
    title: '6. Add a Simple, Catchy 3-to-5 Note Top Melody',
    whatItDoes:
      'Turns chords into a memorable song hook by singing or tapping a tiny rhythmic phrase in the upper octave (C5–G5) using ONLY white keys.',
    howToUse:
      'On the same Piano track (or a 2nd Piano Keys track panned slightly right), draw short 0.5–1 beat notes above C5—and leave clear empty space after each phrase.',
    stepByStep: [
      'Move up to octave 5 (C5–A5) and set Piano Roll grid to 1/8.',
      'In Bar 1, paint a simple 3-note hook: E5 (beat 1.5) → G5 (beat 2.0) → E5 (beat 3.0), then leave Beat 4 empty!',
      'Repeat a slight answer in Bar 2 (C5 → D5 → C5), Bar 3 (G5 → E5 → D5), Bar 4 (rest & let chords breathe).',
    ],
    tryItCheck: 'Hum along—if you can hum it easily after one listen, your melody is sticky!',
    proTip:
      'Silence between phrases is the secret weapon of catchy melodies. Don’t fill every beat!',
    visualKind: 'first-song-melody-arrange',
    callouts: [
      { id: 'fs6a', targetX: 263, targetY: 183, labelX: 135, labelY: 215, label: 'Simple Top Melody Over Chords', align: 'start' },
    ],
  },
  {
    id: 'first-song-step-7-arrange',
    chapterNumber: 3,
    chapterTitle: 'Arrange, Polish & Export',
    title: '7. Turn Your 4-Bar Loop into a Full 16-Bar Song',
    whatItDoes:
      'Takes the 4-bar loop you already love and copies it out across 16 bars with simple subtraction so the song tells a story (Intro → Drop → Outro).',
    howToUse:
      'Turn Loop OFF (or extend it to Bars 1–17), select both your Drum & Piano clips, and press Ctrl+D three times to fill Bars 1–17.',
    stepByStep: [
      'Bars 1–4 (Intro): Keep Piano Chords alone (mute or delete Drums in Bars 1–4; maybe keep your reversed fill on Bar 4!).',
      'Bars 5–12 (Main Song): Keep FULL Drums + Piano Chords + Top Melody running together.',
      'Bars 13–16 (Outro): Remove Kick/Snare so the song winds down softly back on Piano Chords.',
    ],
    tryItCheck: 'Check the Overview Mini-Map at top—you should see clear Intro, Drop, and Outro blocks.',
    proTip:
      'Great arrangements are often subtraction, not addition: build one strong loop, duplicate it, then mute layers in the Intro and Outro.',
    shortcut: 'Ctrl+D (Duplicate Clips) · Ctrl+E (Split Beat)',
    visualKind: 'first-song-melody-arrange',
    callouts: [
      { id: 'fs7a', targetX: 158, targetY: 140, labelX: 98, labelY: 32, label: 'Bars 1–4: Chords Intro', align: 'start' },
      { id: 'fs7b', targetX: 263, targetY: 100, labelX: 280, labelY: 32, label: 'Bars 5–12: Full Drums + Keys', align: 'start' },
    ],
  },
  {
    id: 'first-song-step-8-polish-export',
    chapterNumber: 3,
    chapterTitle: 'Arrange, Polish & Export',
    title: '8. Quick Mix Polish & Export Your Finished WAV',
    whatItDoes:
      'Balances Drums and Piano cleanly in 60 seconds, adds gentle stereo depth, verifies headroom, and exports your finished song as a real WAV audio file.',
    howToUse:
      'Drop Studio Reverb + Studio EQ onto your Piano track, check Master levels, then click Render WAV in the Top Bar.',
    stepByStep: [
      'On Track 2 (Piano), nudge Left Inspector Reverb to ~20% and trim low muddy bass (<90 Hz) in EQ if needed.',
      'Balance Track Controls: Drum Rack around 88% volume, Piano Keys around 75–80% so Drums punch cleanly.',
      'Click Render WAV in the Top Bar, set range Bars 1–17, and click Export Studio WAV!',
    ],
    tryItCheck: 'Play your exported WAV file—you just made a complete, musical song with only Drum Rack + Piano Keys!',
    proTip:
      'Save your `.ablemini` project too so you can come back anytime and add bass, vocals, or synths later.',
    visualKind: 'first-song-melody-arrange',
    callouts: [
      { id: 'fs8a', targetX: 461, targetY: 251, labelX: 332, labelY: 212, label: 'Render Complete 16-Bar WAV!', align: 'end' },
    ],
  },
];
