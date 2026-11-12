/**
 * AbleMini Pi Audio OS - Standard MIDI File (.mid) Exporter
 * Generates valid SMF Type 0 binary files from piano roll / track notes.
 */

import { MidiNote } from '../types/daw';

/**
 * Write a Variable Length Quantity (VLQ) required by MIDI spec
 */
function writeVarLength(value: number): number[] {
  const bytes: number[] = [];
  let buffer = value & 0x7f;

  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }

  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) {
      buffer >>= 8;
    } else {
      break;
    }
  }

  return bytes;
}

interface MidiEvent {
  tick: number;
  type: 'noteOn' | 'noteOff';
  pitch: number;
  velocity: number;
}

/**
 * Export track notes to a downloadable .mid file
 */
export function exportTrackToMidiFile(
  notes: MidiNote[],
  bpm: number = 120,
  trackName: string = 'AbleMini_Track'
): void {
  if (!notes || notes.length === 0) {
    alert('Piano roll has no notes to export.');
    return;
  }

  const PPQ = 480; // Ticks per quarter note (standard precision)
  const events: MidiEvent[] = [];

  // Convert notes into noteOn and noteOff events
  notes.forEach((note) => {
    const startTick = Math.round(note.startBeat * PPQ);
    const durationTicks = Math.max(1, Math.round(note.durationBeats * PPQ));
    const endTick = startTick + durationTicks;

    events.push({
      tick: startTick,
      type: 'noteOn',
      pitch: Math.max(0, Math.min(127, Math.round(note.pitch))),
      velocity: Math.max(1, Math.min(127, Math.round(note.velocity || 100))),
    });

    events.push({
      tick: endTick,
      type: 'noteOff',
      pitch: Math.max(0, Math.min(127, Math.round(note.pitch))),
      velocity: 0,
    });
  });

  // Sort events by tick time (noteOff before noteOn if same tick)
  events.sort((a, b) => {
    if (a.tick !== b.tick) return a.tick - b.tick;
    if (a.type === 'noteOff' && b.type === 'noteOn') return -1;
    if (a.type === 'noteOn' && b.type === 'noteOff') return 1;
    return 0;
  });

  const trackBytes: number[] = [];

  // 1. Meta Event: Track Name (0xFF 0x03)
  const nameBytes = Array.from(new TextEncoder().encode(trackName));
  trackBytes.push(0x00, 0xff, 0x03, nameBytes.length, ...nameBytes);

  // 2. Meta Event: Set Tempo (0xFF 0x51 0x03)
  // Microseconds per quarter note = 60,000,000 / BPM
  const usPerQuarter = Math.round(60000000 / Math.max(20, bpm));
  trackBytes.push(
    0x00,
    0xff,
    0x51,
    0x03,
    (usPerQuarter >> 16) & 0xff,
    (usPerQuarter >> 8) & 0xff,
    usPerQuarter & 0xff
  );

  // 3. Time Signature: 4/4 (0xFF 0x58 0x04 0x04 0x02 0x18 0x08)
  trackBytes.push(0x00, 0xff, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08);

  // 4. MIDI Note Events
  let lastTick = 0;
  for (const ev of events) {
    const delta = Math.max(0, ev.tick - lastTick);
    lastTick = ev.tick;

    const deltaBytes = writeVarLength(delta);
    trackBytes.push(...deltaBytes);

    if (ev.type === 'noteOn') {
      trackBytes.push(0x90, ev.pitch, ev.velocity);
    } else {
      trackBytes.push(0x80, ev.pitch, 0x40);
    }
  }

  // 5. Meta Event: End of Track (0xFF 0x2F 0x00)
  trackBytes.push(0x00, 0xff, 0x2f, 0x00);

  // Construct MThd header
  const headerBytes: number[] = [
    0x4d, 0x54, 0x68, 0x64, // 'MThd'
    0x00, 0x00, 0x00, 0x06, // Header length (6 bytes)
    0x00, 0x00,             // Format 0 (single track)
    0x00, 0x01,             // 1 track
    (PPQ >> 8) & 0xff,      // Division (PPQ)
    PPQ & 0xff,
  ];

  // Construct MTrk track chunk
  const trackLen = trackBytes.length;
  const trackHeader: number[] = [
    0x4d, 0x54, 0x72, 0x6b, // 'MTrk'
    (trackLen >> 24) & 0xff,
    (trackLen >> 16) & 0xff,
    (trackLen >> 8) & 0xff,
    trackLen & 0xff,
  ];

  const fullFileBytes = new Uint8Array([
    ...headerBytes,
    ...trackHeader,
    ...trackBytes,
  ]);

  const blob = new Blob([fullFileBytes], { type: 'audio/midi' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const safeName = (trackName.replace(/[^a-zA-Z0-9_-]/g, '_') || 'AbleMini_Track') + '.mid';
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
