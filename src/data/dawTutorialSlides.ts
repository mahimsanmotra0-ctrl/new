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
  | 'wav-export';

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
      'Pick sounds from the left browser, drop or build clips across horizontal timeline lanes, and double-click any track or clip whenever you want the detailed Piano Roll, Pads, or FX dock.',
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
    proTip:
      'You can also delete every track down to zero tracks whenever you want to wipe the slate and start fresh.',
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
      'Click Play or press Space to run. Use the two-line Pause (||) button to freeze the playhead right where you are listening, or Stop (■) to snap back to bar 1 or loop start.',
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
      'Click Undo/Redo in the top bar or press Ctrl+Z / Ctrl+Y. Open the Auto-Save indicator to choose intervals (15s to 5m) or export a standalone .ablemini project file.',
    proTip:
      'Export a .ablemini file anytime to archive snapshots of different arrangement versions before big remixes.',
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
      'Shapes the entire studio palette, frosted translucent glass blur over Track Controls and Dock, High Contrast depth, font size, and Gridline Intensity.',
    howToUse:
      'Click the Palette icon on the top right to pick a studio theme, toggle Dark or Light mode, slide Glass Frost vs Studio Solid, or dial Grid Intensity (defaults to crisp 90%).',
    proTip:
      'Switching to Light Mode uses warm mineral stone tones engineered to avoid eye glare during daytime sessions.',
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
      'Click any instrument card to insert a ready-to-play track immediately, or drag the card directly onto an existing track or empty lane at a chosen bar.',
    proTip:
      'Blank MIDI tracks stay silent until you load an instrument or sound—great for sketching MIDI patterns first and auditioning synths later.',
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
      'Open Loops & Samples, filter by category, click the Play icon beside any sound to audition it, then drag it onto any beat on the timeline.',
    proTip:
      'Audio drops snap smoothly to your current Magnet grid so loops line up cleanly on Bar 1, Bar 5, or any beat.',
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
      'Stores your uploaded WAV, MP3, OGG, and AIFF audio files locally inside your browser so your personal drum stash stays ready across every project.',
    howToUse:
      'Switch to My Library, click Upload Audio to Library, and drop personal samples onto the timeline or straight onto any Drum Rack pad.',
    proTip:
      'Keep your favorite go-to risers, vocal tags, and kicks here for instant drag-and-drop access in new sessions.',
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
      'Open the FX tab in the left browser and either click an effect to add it to the selected track or drag it onto any Track Row or Master Track.',
    proTip:
      'Each track shows an FX count badge in its Track Controls—click any FX card in the inspector to open its full parameter strip below.',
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
      'Gives you 10 immediate rotary knobs for the selected track—Cutoff, Resonance, Drive, Attack, Release, Pitch, Reverb, Delay, Pan, and Volume—without opening menus.',
    howToUse:
      'Select any track, then drag vertically on any rotary knob to sweep filters, lengthen release tails, or add punch. Double-click any knob label to rename it.',
    proTip:
      'Use Quick Knobs during playback to sculpt balance fast before dialing fine automation or deep FX racks.',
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
      'Displays a miniature bird’s-eye view of your entire song across all tracks, letting you jump to any section in one click and extend song length endlessly.',
    howToUse:
      'Drag the bright Viewport Lens frame left or right to pan across bars, drag its edges to zoom, or click +32 Bars whenever your arrangement grows longer.',
    proTip:
      'Look at the mini-clips inside the overview to verify song structure (Intro, Verse, Drop, Outro) at a glance.',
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
      'Lets you scrub playback position anywhere on the timeline and smoothly zoom from full-song overview all the way down to individual audio sample curves.',
    howToUse:
      'Click the Bar Ruler to move the playhead, or press and drag downward on the ruler to zoom in right under your cursor (upward zooms back out). Ctrl+Wheel zooms too.',
    proTip:
      'When zoomed in ultra-tight, waveforms transition smoothly into continuous sub-sample lines for surgical timing.',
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
      'Drag the top strip of the ruler (or Shift-drag) to draw a new loop range, drag the green loop bar center to slide it, or pull its left/right brackets to resize.',
    proTip:
      'Toggle Loop on/off anytime from the Top Bar repeat button—the loop guide shading stays subtly visible so you never lose your markers.',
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
      'Synchronizes your mouse hover crosshair, clip placement, resizing, and loop moves strictly to visible Bar/Beat/Subdivision gridlines at every zoom level.',
    howToUse:
      'Pick Auto (adapts smoothly to zoom) or fixed 1B–1/32 divisions in the top-left grid control. Toggle the Magnet button off—or hold Alt—whenever you want free off-grid placement.',
    proTip:
      'Notice the vertical Magnet crosshair follows only visible lines, so even when zoomed all the way out you snap cleanly to bars.',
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
      'Each track lane carries a frosted glass mixer card on the right with live stereo L/R meters, clickable/draggable volume bar, Solo (S), Mute (M), and stereo Pan knob.',
    howToUse:
      'Drag horizontally on the volume meter bar to set track gain, turn the Pan knob left or right (watching the L/C/R routing badge update), and click S or M to isolate or silence tracks.',
    proTip:
      'Click the tiny collapse arrow at the top right of Track Controls to switch to ultra-slim icon & meter strips for wide timeline visibility.',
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
      'Organize your arrangement order cleanly, customize each track’s color & instrument badge, duplicate full tracks with their FX, or delete tracks down to empty.',
    howToUse:
      'Use the Up/Down arrow buttons in Track Controls to move tracks up or down. Double-click a track name to rename, click its icon badge to pick color/symbol, or click Duplicate / Trash.',
    proTip:
      'Press Ctrl+D with a track selected (and no clip selected) to duplicate the entire track—instrument, notes, clips, and FX chain intact.',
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
      'Drag the Master volume meter fader to control overall loudness, or click the Master SPAN button to inspect total mix frequencies and phase.',
    proTip:
      'You can also drag FX cards like Master EQ, Limiter, or Sidechain straight onto the Master Track row.',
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
      'Arrange audio and MIDI blocks freely across time and tracks without messy overlaps—touching clips trim cleanly, and extending one clip into its neighbor merges them seamlessly.',
    howToUse:
      'Drag a clip header to move it across beats or onto another track (or drop into the bottom zone to spawn a new track). Drag left/right clip edges to trim or extend.',
    proTip:
      'Holding Alt while dragging or resizing a clip temporarily unlocks smooth micro-timing off the grid.',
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
      'Lets you highlight a specific time slice inside a clip or across multiple empty tracks to copy, extract, paste at the playhead, or create a blank MIDI clip.',
    howToUse:
      'Click-drag anywhere across empty lanes or clip bodies to paint a selection. The top Selection Bar lights up with Copy, Paste, Duplicate, and + New MIDI Clip actions.',
    proTip:
      'Hold Shift while marquee-dragging to add extra clips to your multi-selection.',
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
      'Cuts any clip cleanly along your highlighted beat boundaries into independent pieces you can delete, reverse, duplicate, or nudge.',
    howToUse:
      'Drag a portion on a clip and press Ctrl+E (or click Split) to slice it in place. Select multiple clips and use Left/Right/Up/Down arrows to shift them together.',
    proTip:
      'Slicing drum loops into 1-beat or 2-beat chunks lets you quickly rearrange fills and build turnaround drops.',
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
      'Select a clip or beat range and click Render in Place in the selection toolbar. Undo (Ctrl+Z) restores the original MIDI anytime.',
    proTip:
      'Bouncing synth phrases to audio unlocks visual waveform slicing, chopping, and resampling in Simpler!',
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
      'Click any cell to add a note, click an existing note to remove or drag it in pitch/time, drag either edge to resize length, and drag bottom velocity bars for human feel.',
    proTip:
      'Scroll with Ctrl+Wheel to zoom horizontally or Alt+Wheel to zoom key row height—your cursor position stays pinned.',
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
      'Lets you sweep your pointer smoothly across keys and beats to paint fast arpeggios, hi-hat rolls, or expressive melodic phrases in one motion.',
    howToUse:
      'Toggle Draw / Freehand mode in the Piano Roll toolbar, then hold left-click and sweep across the grid while watching the live note preview.',
    proTip:
      'Combine Freehand Sketch with Magnet OFF to draw fluid expressive glissandos and micro-timed percussive rolls.',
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
      'Tightens timing on live-recorded notes with one-click Quantize, adapts grid resolution (`1/4` to `1/32`), and gives you Play, Pause (`||`), and Stop (`■`) right inside the dock.',
    howToUse:
      'Pick a note grid duration (1/16, 1/8, etc.), toggle Magnet for snapped vs free note edits, click Quantize to tighten off-grid notes, and use the dock Play/Pause/Stop buttons while editing.',
    proTip:
      'Press the Pause (||) button right beside the track title when inspecting a tricky chord so playback freezes directly on that note.',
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
      'Captures real-time performances directly onto your selected MIDI or Drum track as you play notes during playback.',
    howToUse:
      'Arm the red Record (●) button in the Top Bar, press Play, and play notes via your Piano Roll keys, Drum Pads, computer keys, or connected MIDI controller.',
    proTip:
      'Turn on the Metronome circle button beside BPM so you hear a crisp pulse while laying down beats.',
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
      'Connects USB/WebMIDI keyboards and pad controllers (Launchkey, MPK, KeyLab, etc.) and maps physical knobs and faders to DAW controls.',
    howToUse:
      'Click the MIDI In status or Sliders icon on the Top Bar to view devices and presets, or click the purple MIDI Learn button and move any physical knob to assign it.',
    proTip:
      'Notice the real-time latency readout in milliseconds on the MIDI status button whenever hardware notes arrive.',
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
    title: '16-Pad Drum Rack & Custom Sound Kits',
    whatItDoes:
      'Turns any drum track into an expressive 4x4 beat pad machine with instant keyboard shortcuts, per-pad icons, kit presets (808, 909, Acoustic, Lo-Fi, Empty), and custom sample loading.',
    howToUse:
      'Switch to the Drum Rack tab to play pads by clicking or pressing keys 1–4, Q–R, A–F, Z–V. Drop audio files from your library or desktop onto any pad to customize your kit.',
    proTip:
      'Select Empty Kit when you want a blank 16-pad slate ready for your own personal one-shots.',
    shortcut: 'Keys 1–4 · Q–R · A–F · Z–V (Trigger Pads)',
    visualKind: 'drum-rack-pads',
    callouts: [
      { id: 'c1', targetX: 115, targetY: 50, labelX: 222, labelY: 54, label: 'Switch 808 / 909 / Acoustic / Empty', align: 'start' },
      { id: 'c2', targetX: 196, targetY: 175, labelX: 356, labelY: 162, label: 'Tap or drop samples onto any pad', align: 'start' },
    ],
  },
  {
    id: 'drum-lanes',
    chapterNumber: 6,
    chapterTitle: 'Drums, Simpler & Synths',
    title: 'Drum Lanes Step Sequencer',
    whatItDoes:
      'Displays all 16 Drum Rack sounds as labeled horizontal step lanes so you can program intricate kick, snare, and hi-hat grooves visually.',
    howToUse:
      'Click the Drum Lanes tab on any drum track, tap cells on the grid to place or remove hits, drag note widths, or switch Magnet off for swinging human pocket beats.',
    proTip:
      'Click any drum pad name on the sticky left column to audition that sound while sketching patterns.',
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
    title: 'Simpler Sample Slicer & Precision Trim',
    whatItDoes:
      'Turns any audio file into a playable instrument with interactive waveform start/end trim handles, pitch transpose, loop toggles, and ADSR envelope shaping.',
    howToUse:
      'Drag any sample into a Simpler track (or switch to the Simpler tab), drag the green Start and End trim flags down to millisecond accuracy, and play the sound across the keyboard.',
    proTip:
      'Zoom deep into transients inside Simpler to isolate a clean single vocal syllable or crisp snare transient.',
    visualKind: 'simpler-trim',
    callouts: [
      { id: 'c1', targetX: 155, targetY: 142, labelX: 105, labelY: 66, label: 'Drag precision Start & End trim handles', align: 'start' },
      { id: 'c2', targetX: 392, targetY: 235, labelX: 345, labelY: 74, label: 'Tune Pitch, Loop & Envelope', align: 'start' },
    ],
  },
  {
    id: 'synth-faceplate',
    chapterNumber: 6,
    chapterTitle: 'Drums, Simpler & Synths',
    title: 'Interactive Instrument & Synth Faceplates',
    whatItDoes:
      'Unlocks tailored sound design panels for AetherWave Wavetable Synth, Poly Keys, Acoustic Orchestra, and Vocal/Drum engines.',
    howToUse:
      'Open the Instrument tab on a synth or key track to sculpt oscillators, wavetable morph, filter envelopes, unison width, and expressive tone controls.',
    proTip:
      'Changes update the live WebAudio synth engine smoothly without interrupting playback.',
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
      'Open the FX Strip tab in the bottom dock, dial knobs on each effect card, toggle A/B states to compare settings, or reorder/bypass devices during mixing.',
    proTip:
      'Keep an EQ before your Compressor to clean low rumble first, or place Sidechain after pads to create rhythmic pumping.',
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
    title: 'Spectrum Analyzer: Curve, Waterfall & Hybrid',
    whatItDoes:
      'Visualizes real-time frequency energy from 20 Hz to 20 kHz for any individual track or the Master bus, with three distinct visual views.',
    howToUse:
      'Click SPAN in the Top Bar (or drag it onto a track), then switch between Curve (live FFT), Waterfall (scrolling heat spectrogram over time), or Split Hybrid view.',
    proTip:
      'Toggle between Mixing Range (-90 to 0 dB) for deep noise-floor checks and Mastering Zoom (-36 to 0 dB) for gentle final tonal polish.',
    visualKind: 'spectrum-modes',
    callouts: [
      { id: 'c1', targetX: 175, targetY: 54, labelX: 110, labelY: 112, label: 'Switch Track/Master & View Mode', align: 'start' },
      { id: 'c2', targetX: 342, targetY: 155, labelX: 375, labelY: 96, label: 'Live FFT Curve + Waterfall History', align: 'start' },
    ],
  },
  {
    id: 'spectrum-piano-phase',
    chapterNumber: 7,
    chapterTitle: 'FX Rack & Spectrum',
    title: 'Musical Piano Strip, Balance Guides & Phase Scope',
    whatItDoes:
      'Aligns a C1–C8 piano keyboard beneath frequencies, overlays target tonal balance guides or captured snapshots, and plots stereo width via a phase goniometer.',
    howToUse:
      'Hover over peaks to read both Hz and exact musical pitch, click Snapshot to compare before/after curves, and watch the Phase Scope to verify mono compatibility.',
    proTip:
      'Focus the frequency zoom on 20–300 Hz when tuning how your Kick fundamental and Sub Bass share the low end.',
    visualKind: 'spectrum-piano-phase',
    callouts: [
      { id: 'c1', targetX: 205, targetY: 115, labelX: 145, labelY: 58, label: 'Snapshot & Target Balance Guide', align: 'start' },
      { id: 'c2', targetX: 465, targetY: 158, labelX: 375, labelY: 64, label: 'Goniometer Phase Scope', align: 'end' },
      { id: 'c3', targetX: 230, targetY: 256, labelX: 155, labelY: 206, label: 'C1–C8 Musical Note Alignment', align: 'end' },
    ],
  },
  {
    id: 'spectrum-grab-placement',
    chapterNumber: 7,
    chapterTitle: 'FX Rack & Spectrum',
    title: 'Spectrum Grab & Flexible Live Placement',
    whatItDoes:
      'Lets you grab harsh resonant peaks right inside the spectrum graph and drag downward to carve an automatic EQ cut—and dock Spectrum anywhere.',
    howToUse:
      'Pull any sharp spike downward on a Track Spectrum to notch it in one gesture. Use placement buttons to dock Bottom-Right (side-by-side live while writing notes), Top Ceiling, or Float freely.',
    proTip:
      'Side-by-side Bottom-Right mode keeps your Piano Roll or Synth controls wide open on the left while the Spectrum reacts live on the right!',
    visualKind: 'spectrum-grab-placement',
    callouts: [
      { id: 'c1', targetX: 230, targetY: 145, labelX: 120, labelY: 88, label: 'Grab & pull peaks down to auto-EQ', align: 'start' },
      { id: 'c2', targetX: 432, targetY: 56, labelX: 325, labelY: 115, label: 'Dock Side · Top Ceiling · Float', align: 'end' },
    ],
  },

  // Chapter 8 · Audio Engine & Export (35–36)
  {
    id: 'audio-settings',
    chapterNumber: 8,
    chapterTitle: 'Audio Engine & Export',
    title: 'Low-Latency Audio Driver & Sample Rate Setup',
    whatItDoes:
      'Configures your audio engine sample rate (44.1 / 48 / 96 kHz), buffer size, and input/output driver profile for glitch-free monitoring.',
    howToUse:
      'Click the Gear icon at the far right of the Top Bar, select your preferred buffer size (smaller for live keyboard recording, larger for heavy mixes) and sample rate, then apply.',
    proTip:
      'Keep 48 kHz and 128–256 samples as a balanced everyday studio sweet spot.',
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
      'Mixes down all active tracks, automation, drum kits, synths, and Master FX offline into a clean stereo WAV file you can play or share anywhere.',
    howToUse:
      'Click Render Audio (WAV) in the Top Bar (or inside File), review your arrangement range and master settings, and click Export WAV.',
    proTip:
      'Always play through your loudest chorus once while watching the Master meter and Spectrum Limiter before bouncing your final WAV.',
    visualKind: 'wav-export',
    callouts: [
      { id: 'c1', targetX: 432, targetY: 46, labelX: 300, labelY: 98, label: 'Launch WAV Mixdown Window', align: 'end' },
      { id: 'c2', targetX: 280, targetY: 215, labelX: 165, labelY: 165, label: 'Offline Studio Stereo Render', align: 'end' },
    ],
  },
];
