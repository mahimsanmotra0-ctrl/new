import fs from 'node:fs';
import path from 'node:path';
import wabtFactory from 'wabt';

// WebAssembly Text (WAT) implementation mirroring /crates/rust-audio-dsp/src/lib.rs
// Memory layout (3 pages = 192 KB, zero runtime allocations):
//   0    - 511   : Master Left Output Buffer (128 * f32)
//   512  - 1023  : Master Right Output Buffer (128 * f32)
//   1024 - 4095  : Polyphonic Voice Pool (32 * 96 bytes)
//     0: active (i32)
//     4: voice_id (i32)
//     8: freq (f32)
//    12: velocity (f32)
//    16: waveform (i32: 0=saw, 1=square, 2=triangle, 3=sine)
//    20: attack (f32)
//    24: release (f32)
//    28: cutoff (f32)
//    32: phase (f32)
//    36: phase2 (f32)
//    40: env_val (f32)
//    44: released (i32)
//    48: rel_start (f32)
//    52: svf_ic1_l (f32)
//    56: svf_ic1_r (f32)
//    60: track_idx (i32)
//    64: age (i32)
//   4096 - 4607  : Track Mixer Buses (16 * 32 bytes)
//     0: volume (f32)
//     4: pan (f32)
//     8: mute (i32)
//    12: cutoff (f32)
//    16: resonance (f32)
//   8192 - 10239 : Lock-Free SPSC Command Ring Buffer (64 slots * 32 bytes)
//     0: cmd_kind (i32: 1=NoteOn, 2=NoteOff, 3=AllOff, 4=SetMaster, 5=SetTrack, 6=SetTransport)
//     4: id / track_idx / flag (i32)
//     8: track_idx / u_arg (i32)
//    12: f0 (f32)
//    16: f1 (f32)
//    20: f2 (f32)
//    24: f3 (f32)
//    28: f4 (f32)
//   10240        : ring_write_idx (i32)
//   10244        : ring_read_idx (i32)
const watCode = `
(module
  (memory (export "memory") 3)

  ;; Globals
  (global $sample_rate (mut f32) (f32.const 48000.0))
  (global $dt (mut f32) (f32.const 0.000020833333))
  (global $master_gain (mut f32) (f32.const 0.85))
  (global $master_cutoff (mut f32) (f32.const 16000.0))
  (global $master_res (mut f32) (f32.const 1.0))
  (global $note_age (mut i32) (i32.const 0))

  ;; Sample-accurate Transport Clock
  (global $bpm (mut f32) (f32.const 128.0))
  (global $playing (mut i32) (i32.const 0))
  (global $loop_enabled (mut i32) (i32.const 1))
  (global $sample_pos (mut f64) (f64.const 0.0))
  (global $loop_start_sample (mut f64) (f64.const 0.0))
  (global $loop_end_sample (mut f64) (f64.const 720000.0)) ;; 32 beats @ 128 BPM 48kHz

  ;; Init engine & reset 16 default track buses
  (func $init (export "init") (param $sr f32)
    (local $i i32)
    (local $tptr i32)
    (if (f32.gt (local.get $sr) (f32.const 1000.0))
      (then
        (global.set $sample_rate (local.get $sr))
        (global.set $dt (f32.div (f32.const 1.0) (local.get $sr)))
      )
    )
    ;; Zero SPSC ring indices & note counter
    (i32.store (i32.const 10240) (i32.const 0))
    (i32.store (i32.const 10244) (i32.const 0))
    (global.set $note_age (i32.const 0))
    (global.set $sample_pos (f64.const 0.0))
    ;; Initialize all 16 TrackBus slots to defaults (vol=1.0, pan=0.0, mute=0, cutoff=16000, res=1.0)
    (local.set $i (i32.const 0))
    (loop $init_tracks
      (local.set $tptr (i32.add (i32.const 4096) (i32.mul (local.get $i) (i32.const 32))))
      (f32.store (local.get $tptr) (f32.const 1.0))
      (f32.store (i32.add (local.get $tptr) (i32.const 4)) (f32.const 0.0))
      (i32.store (i32.add (local.get $tptr) (i32.const 8)) (i32.const 0))
      (f32.store (i32.add (local.get $tptr) (i32.const 12)) (f32.const 16000.0))
      (f32.store (i32.add (local.get $tptr) (i32.const 16)) (f32.const 1.0))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $init_tracks (i32.lt_u (local.get $i) (i32.const 16)))
    )
  )

  ;; Fast parabolic sine approximation over phase [0..1)
  (func $fast_sin (param $phase f32) (result f32)
    (local $x f32)
    (local $y f32)
    (local.set $x (f32.sub (local.get $phase) (f32.floor (local.get $phase))))
    (if (result f32) (f32.lt (local.get $x) (f32.const 0.5))
      (then
        (local.set $y (f32.mul (f32.const 4.0) (f32.mul (local.get $x) (f32.sub (f32.const 1.0) (f32.mul (f32.const 2.0) (local.get $x))))))
        (f32.mul (local.get $y) (f32.const 2.0))
      )
      (else
        (local.set $x (f32.sub (local.get $x) (f32.const 0.5)))
        (local.set $y (f32.mul (f32.const 4.0) (f32.mul (local.get $x) (f32.sub (f32.const 1.0) (f32.mul (f32.const 2.0) (local.get $x))))))
        (f32.mul (local.get $y) (f32.const -2.0))
      )
    )
  )

  (func $calc_saw (param $p f32) (result f32)
    (f32.mul (f32.const 2.0) (f32.sub (local.get $p) (f32.floor (f32.add (local.get $p) (f32.const 0.5)))))
  )

  (func $calc_sq (param $p f32) (result f32)
    (select (f32.const 0.7) (f32.const -0.7) (f32.lt (local.get $p) (f32.const 0.5)))
  )

  (func $calc_tri (param $p f32) (result f32)
    (local $saw f32)
    (local.set $saw (call $calc_saw (local.get $p)))
    (f32.sub (f32.mul (f32.const 2.0) (f32.abs (local.get $saw))) (f32.const 1.0))
  )

  ;; Lock-free SPSC Command Ring Push (zero allocations, fixed 64 slots)
  (func $push_command (export "push_command")
    (param $kind i32) (param $i0 i32) (param $i1 i32)
    (param $f0 f32) (param $f1 f32) (param $f2 f32) (param $f3 f32) (param $f4 f32)
    (result i32)
    (local $w i32)
    (local $r i32)
    (local $next i32)
    (local $ptr i32)
    (local.set $w (i32.load (i32.const 10240)))
    (local.set $r (i32.load (i32.const 10244)))
    (local.set $next (i32.rem_u (i32.add (local.get $w) (i32.const 1)) (i32.const 64)))
    (if (i32.eq (local.get $next) (local.get $r))
      (then (return (i32.const 0)))
    )
    (local.set $ptr (i32.add (i32.const 8192) (i32.mul (local.get $w) (i32.const 32))))
    (i32.store (local.get $ptr) (local.get $kind))
    (i32.store (i32.add (local.get $ptr) (i32.const 4)) (local.get $i0))
    (i32.store (i32.add (local.get $ptr) (i32.const 8)) (local.get $i1))
    (f32.store (i32.add (local.get $ptr) (i32.const 12)) (local.get $f0))
    (f32.store (i32.add (local.get $ptr) (i32.const 16)) (local.get $f1))
    (f32.store (i32.add (local.get $ptr) (i32.const 20)) (local.get $f2))
    (f32.store (i32.add (local.get $ptr) (i32.const 24)) (local.get $f3))
    (f32.store (i32.add (local.get $ptr) (i32.const 28)) (local.get $f4))
    (i32.store (i32.const 10240) (local.get $next))
    (i32.const 1)
  )

  ;; Internal Note On (LRU voice stealing among 32 slots)
  (func $apply_note_on
    (param $id i32)
    (param $track_idx i32)
    (param $freq f32)
    (param $velocity f32)
    (param $waveform i32)
    (param $attack f32)
    (param $release f32)
    (param $cutoff f32)
    (local $i i32)
    (local $ptr i32)
    (local $target_ptr i32)
    (local $oldest_ptr i32)
    (local $oldest_age i32)
    (local $v_age i32)

    (global.set $note_age (i32.add (global.get $note_age) (i32.const 1)))
    (local.set $target_ptr (i32.const -1))
    (local.set $oldest_ptr (i32.const 1024))
    (local.set $oldest_age (i32.const 2147483647))
    (local.set $i (i32.const 0))

    (loop $search_loop
      (local.set $ptr (i32.add (i32.const 1024) (i32.mul (local.get $i) (i32.const 96))))
      (if (i32.and (i32.load (local.get $ptr)) (i32.eq (i32.load (i32.add (local.get $ptr) (i32.const 4))) (local.get $id)))
        (then (local.set $target_ptr (local.get $ptr)))
      )
      (if (i32.and (i32.eq (local.get $target_ptr) (i32.const -1)) (i32.eq (i32.load (local.get $ptr)) (i32.const 0)))
        (then (local.set $target_ptr (local.get $ptr)))
      )
      (local.set $v_age (i32.load (i32.add (local.get $ptr) (i32.const 64))))
      (if (i32.lt_s (local.get $v_age) (local.get $oldest_age))
        (then
          (local.set $oldest_age (local.get $v_age))
          (local.set $oldest_ptr (local.get $ptr))
        )
      )
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $search_loop (i32.lt_u (local.get $i) (i32.const 32)))
    )

    (if (i32.eq (local.get $target_ptr) (i32.const -1))
      (then (local.set $target_ptr (local.get $oldest_ptr)))
    )

    (i32.store (local.get $target_ptr) (i32.const 1))
    (i32.store (i32.add (local.get $target_ptr) (i32.const 4)) (local.get $id))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 8)) (local.get $freq))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 12)) (local.get $velocity))
    (i32.store (i32.add (local.get $target_ptr) (i32.const 16)) (local.get $waveform))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 20)) (local.get $attack))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 24)) (local.get $release))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 28)) (local.get $cutoff))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 32)) (f32.const 0.0))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 36)) (f32.const 0.0))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 40)) (f32.const 0.0))
    (i32.store (i32.add (local.get $target_ptr) (i32.const 44)) (i32.const 0))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 48)) (f32.const 0.0))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 52)) (f32.const 0.0))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 56)) (f32.const 0.0))
    (i32.store (i32.add (local.get $target_ptr) (i32.const 60)) (i32.rem_u (local.get $track_idx) (i32.const 16)))
    (i32.store (i32.add (local.get $target_ptr) (i32.const 64)) (global.get $note_age))
  )

  ;; Public note_on enqueues into SPSC ring (also supports track 0 direct signature)
  (func $note_on (export "note_on")
    (param $id i32)
    (param $freq f32)
    (param $velocity f32)
    (param $waveform i32)
    (param $attack f32)
    (param $release f32)
    (param $cutoff f32)
    (drop (call $push_command
      (i32.const 1)
      (local.get $id)
      (local.get $waveform)
      (local.get $freq)
      (local.get $velocity)
      (local.get $attack)
      (local.get $release)
      (local.get $cutoff)
    ))
  )

  ;; Track-aware note_on via SPSC ring
  (func $note_on_track (export "note_on_track")
    (param $id i32)
    (param $track_idx i32)
    (param $freq f32)
    (param $velocity f32)
    (param $waveform i32)
    (param $attack f32)
    (param $release f32)
    (param $cutoff f32)
    (drop (call $push_command
      (i32.const 7)
      (local.get $id)
      (i32.or (i32.shl (local.get $track_idx) (i32.const 8)) (i32.and (local.get $waveform) (i32.const 255)))
      (local.get $freq)
      (local.get $velocity)
      (local.get $attack)
      (local.get $release)
      (local.get $cutoff)
    ))
  )

  (func $apply_note_off (param $id i32)
    (local $i i32)
    (local $ptr i32)
    (local.set $i (i32.const 0))
    (loop $off_loop
      (local.set $ptr (i32.add (i32.const 1024) (i32.mul (local.get $i) (i32.const 96))))
      (if (i32.and (i32.load (local.get $ptr)) (i32.eq (i32.load (i32.add (local.get $ptr) (i32.const 4))) (local.get $id)))
        (then
          (i32.store (i32.add (local.get $ptr) (i32.const 44)) (i32.const 1))
          (f32.store (i32.add (local.get $ptr) (i32.const 48)) (f32.load (i32.add (local.get $ptr) (i32.const 40))))
        )
      )
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $off_loop (i32.lt_u (local.get $i) (i32.const 32)))
    )
  )

  (func $note_off (export "note_off") (param $id i32)
    (drop (call $push_command
      (i32.const 2) (local.get $id) (i32.const 0)
      (f32.const 0.0) (f32.const 0.0) (f32.const 0.0) (f32.const 0.0) (f32.const 0.0)
    ))
  )

  (func $apply_all_notes_off
    (local $i i32)
    (local.set $i (i32.const 0))
    (loop $clear_loop
      (i32.store (i32.add (i32.const 1024) (i32.mul (local.get $i) (i32.const 96))) (i32.const 0))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $clear_loop (i32.lt_u (local.get $i) (i32.const 32)))
    )
  )

  (func $all_notes_off (export "all_notes_off")
    (drop (call $push_command
      (i32.const 3) (i32.const 0) (i32.const 0)
      (f32.const 0.0) (f32.const 0.0) (f32.const 0.0) (f32.const 0.0) (f32.const 0.0)
    ))
  )

  (func $set_master_params (export "set_master_params") (param $gain f32) (param $cutoff f32) (param $res f32)
    (drop (call $push_command
      (i32.const 4) (i32.const 0) (i32.const 0)
      (local.get $gain) (local.get $cutoff) (local.get $res) (f32.const 0.0) (f32.const 0.0)
    ))
  )

  (func $set_track_bus (export "set_track_bus")
    (param $track_idx i32) (param $volume f32) (param $pan f32) (param $mute i32) (param $cutoff f32) (param $res f32)
    (drop (call $push_command
      (i32.const 5) (local.get $track_idx) (local.get $mute)
      (local.get $volume) (local.get $pan) (local.get $cutoff) (local.get $res) (f32.const 0.0)
    ))
  )

  (func $set_transport (export "set_transport")
    (param $playing i32) (param $bpm f32) (param $beat_pos f32)
    (param $loop_start f32) (param $loop_end f32) (param $loop_enabled i32)
    (drop (call $push_command
      (i32.const 6) (local.get $playing) (local.get $loop_enabled)
      (local.get $bpm) (local.get $beat_pos) (local.get $loop_start) (local.get $loop_end) (f32.const 0.0)
    ))
  )

  (func $get_transport_beat (export "get_transport_beat") (result f32)
    (local $spb f64)
    (local.set $spb (f64.div (f64.mul (f64.promote_f32 (global.get $sample_rate)) (f64.const 60.0)) (f64.promote_f32 (global.get $bpm))))
    (f32.demote_f64 (f64.div (global.get $sample_pos) (local.get $spb)))
  )

  ;; Drain SPSC command ring inside real-time audio callback (lock-free, zero-alloc)
  (func $drain_commands
    (local $r i32)
    (local $w i32)
    (local $ptr i32)
    (local $kind i32)
    (local $i0 i32)
    (local $i1 i32)
    (local $f0 f32)
    (local $f1 f32)
    (local $f2 f32)
    (local $f3 f32)
    (local $f4 f32)
    (local $tptr i32)
    (local $spb f64)

    (loop $drain
      (local.set $r (i32.load (i32.const 10244)))
      (local.set $w (i32.load (i32.const 10240)))
      (if (i32.ne (local.get $r) (local.get $w))
        (then
          (local.set $ptr (i32.add (i32.const 8192) (i32.mul (local.get $r) (i32.const 32))))
          (local.set $kind (i32.load (local.get $ptr)))
          (local.set $i0 (i32.load (i32.add (local.get $ptr) (i32.const 4))))
          (local.set $i1 (i32.load (i32.add (local.get $ptr) (i32.const 8))))
          (local.set $f0 (f32.load (i32.add (local.get $ptr) (i32.const 12))))
          (local.set $f1 (f32.load (i32.add (local.get $ptr) (i32.const 16))))
          (local.set $f2 (f32.load (i32.add (local.get $ptr) (i32.const 20))))
          (local.set $f3 (f32.load (i32.add (local.get $ptr) (i32.const 24))))
          (local.set $f4 (f32.load (i32.add (local.get $ptr) (i32.const 28))))

          (if (i32.eq (local.get $kind) (i32.const 1))
            (then
              (call $apply_note_on (local.get $i0) (i32.const 0) (local.get $f0) (local.get $f1) (local.get $i1) (local.get $f2) (local.get $f3) (local.get $f4))
            )
          )
          (if (i32.eq (local.get $kind) (i32.const 7))
            (then
              (call $apply_note_on
                (local.get $i0)
                (i32.shr_u (local.get $i1) (i32.const 8))
                (local.get $f0)
                (local.get $f1)
                (i32.and (local.get $i1) (i32.const 255))
                (local.get $f2)
                (local.get $f3)
                (local.get $f4)
              )
            )
          )
          (if (i32.eq (local.get $kind) (i32.const 2))
            (then (call $apply_note_off (local.get $i0)))
          )
          (if (i32.eq (local.get $kind) (i32.const 3))
            (then (call $apply_all_notes_off))
          )
          (if (i32.eq (local.get $kind) (i32.const 4))
            (then
              (global.set $master_gain (local.get $f0))
              (global.set $master_cutoff (local.get $f1))
              (global.set $master_res (local.get $f2))
            )
          )
          (if (i32.eq (local.get $kind) (i32.const 5))
            (then
              (local.set $tptr (i32.add (i32.const 4096) (i32.mul (i32.rem_u (local.get $i0) (i32.const 16)) (i32.const 32))))
              (f32.store (local.get $tptr) (local.get $f0))
              (f32.store (i32.add (local.get $tptr) (i32.const 4)) (local.get $f1))
              (i32.store (i32.add (local.get $tptr) (i32.const 8)) (local.get $i1))
              (f32.store (i32.add (local.get $tptr) (i32.const 12)) (local.get $f2))
              (f32.store (i32.add (local.get $tptr) (i32.const 16)) (local.get $f3))
            )
          )
          (if (i32.eq (local.get $kind) (i32.const 6))
            (then
              (global.set $playing (local.get $i0))
              (global.set $loop_enabled (local.get $i1))
              (if (f32.ge (local.get $f0) (f32.const 40.0))
                (then (global.set $bpm (local.get $f0)))
              )
              (local.set $spb (f64.div (f64.mul (f64.promote_f32 (global.get $sample_rate)) (f64.const 60.0)) (f64.promote_f32 (global.get $bpm))))
              (if (f32.ge (local.get $f1) (f32.const 0.0))
                (then (global.set $sample_pos (f64.mul (f64.promote_f32 (local.get $f1)) (local.get $spb))))
              )
              (global.set $loop_start_sample (f64.mul (f64.promote_f32 (local.get $f2)) (local.get $spb)))
              (global.set $loop_end_sample (f64.mul (f64.promote_f32 (local.get $f3)) (local.get $spb)))
            )
          )

          (i32.store (i32.const 10244) (i32.rem_u (i32.add (local.get $r) (i32.const 1)) (i32.const 64)))
          (br $drain)
        )
      )
    )
  )

  ;; Process Audio Block (128 frames, stereo summing + track pan/vol/mute + filter + master limiter)
  (func $process (export "process") (param $frames i32) (result i32)
    (local $f i32)
    (local $v i32)
    (local $vptr i32)
    (local $tptr i32)
    (local $active i32)
    (local $freq f32)
    (local $phaseInc f32)
    (local $phaseInc2 f32)
    (local $waveform i32)
    (local $released i32)
    (local $env f32)
    (local $att f32)
    (local $rel f32)
    (local $rel_start f32)
    (local $p1 f32)
    (local $p2 f32)
    (local $s1 f32)
    (local $s2 f32)
    (local $svf1 f32)
    (local $svf2 f32)
    (local $g f32)
    (local $eff_cut f32)
    (local $t_vol f32)
    (local $t_pan f32)
    (local $t_mute i32)
    (local $t_cut f32)
    (local $gainL f32)
    (local $gainR f32)
    (local $sampL f32)
    (local $sampR f32)
    (local $outL_ptr i32)
    (local $outR_ptr i32)
    (local $curL f32)
    (local $curR f32)
    (local $panNorm f32)
    (local $pkL f32)
    (local $pkR f32)
    (local $absL f32)
    (local $absR f32)
    (local $loopLen f64)

    (call $drain_commands)

    ;; 1. Clear master output buffers
    (local.set $f (i32.const 0))
    (loop $clear_buf
      (f32.store (i32.mul (local.get $f) (i32.const 4)) (f32.const 0.0))
      (f32.store (i32.add (i32.const 512) (i32.mul (local.get $f) (i32.const 4))) (f32.const 0.0))
      (local.set $f (i32.add (local.get $f) (i32.const 1)))
      (br_if $clear_buf (i32.lt_u (local.get $f) (local.get $frames)))
    )

    ;; 1b. Clear per-track stereo block peak accumulators (offset +20 L, +24 R)
    (local.set $f (i32.const 0))
    (loop $clear_track_peaks
      (local.set $tptr (i32.add (i32.const 4096) (i32.mul (local.get $f) (i32.const 32))))
      (f32.store (i32.add (local.get $tptr) (i32.const 20)) (f32.const 0.0))
      (f32.store (i32.add (local.get $tptr) (i32.const 24)) (f32.const 0.0))
      (local.set $f (i32.add (local.get $f) (i32.const 1)))
      (br_if $clear_track_peaks (i32.lt_u (local.get $f) (i32.const 16)))
    )

    ;; 2. Render active voices -> voice SVF filter -> track bus pan/vol/mute -> master sum
    (local.set $v (i32.const 0))
    (loop $voice_loop
      (local.set $vptr (i32.add (i32.const 1024) (i32.mul (local.get $v) (i32.const 96))))
      (local.set $active (i32.load (local.get $vptr)))

      (if (local.get $active)
        (then
          (local.set $tptr (i32.add (i32.const 4096) (i32.mul (i32.load (i32.add (local.get $vptr) (i32.const 60))) (i32.const 32))))
          (local.set $t_vol (f32.load (local.get $tptr)))
          (local.set $t_pan (f32.load (i32.add (local.get $tptr) (i32.const 4))))
          (local.set $t_mute (i32.load (i32.add (local.get $tptr) (i32.const 8))))
          (local.set $t_cut (f32.load (i32.add (local.get $tptr) (i32.const 12))))

          (local.set $freq (f32.load (i32.add (local.get $vptr) (i32.const 8))))
          (local.set $phaseInc (f32.mul (local.get $freq) (global.get $dt)))
          (local.set $phaseInc2 (f32.mul (f32.mul (local.get $freq) (f32.const 1.002)) (global.get $dt)))
          (local.set $waveform (i32.load (i32.add (local.get $vptr) (i32.const 16))))
          (local.set $att (f32.load (i32.add (local.get $vptr) (i32.const 20))))
          (local.set $rel (f32.load (i32.add (local.get $vptr) (i32.const 24))))
          (local.set $eff_cut (f32.min (f32.load (i32.add (local.get $vptr) (i32.const 28))) (f32.min (local.get $t_cut) (global.get $master_cutoff))))
          (local.set $g (f32.min (f32.const 0.92) (f32.max (f32.const 0.01) (f32.mul (f32.const 6.2831853) (f32.mul (local.get $eff_cut) (global.get $dt))))))

          (local.set $env (f32.load (i32.add (local.get $vptr) (i32.const 40))))
          (local.set $released (i32.load (i32.add (local.get $vptr) (i32.const 44))))
          (local.set $rel_start (f32.max (f32.const 0.05) (f32.load (i32.add (local.get $vptr) (i32.const 48)))))
          (local.set $p1 (f32.load (i32.add (local.get $vptr) (i32.const 32))))
          (local.set $p2 (f32.load (i32.add (local.get $vptr) (i32.const 36))))
          (local.set $svf1 (f32.load (i32.add (local.get $vptr) (i32.const 52))))
          (local.set $svf2 (f32.load (i32.add (local.get $vptr) (i32.const 56))))

          ;; True constant-power pan + mute gain per track
          (if (local.get $t_mute)
            (then
              (local.set $gainL (f32.const 0.0))
              (local.set $gainR (f32.const 0.0))
            )
            (else
              (local.set $panNorm (f32.min (f32.const 1.0) (f32.max (f32.const 0.0) (f32.mul (f32.add (local.get $t_pan) (f32.const 1.0)) (f32.const 0.5)))))
              (local.set $gainL (f32.mul (local.get $t_vol) (f32.sqrt (f32.sub (f32.const 1.0) (local.get $panNorm)))))
              (local.set $gainR (f32.mul (local.get $t_vol) (f32.sqrt (local.get $panNorm))))
            )
          )

          (local.set $pkL (f32.load (i32.add (local.get $tptr) (i32.const 20))))
          (local.set $pkR (f32.load (i32.add (local.get $tptr) (i32.const 24))))

          (local.set $f (i32.const 0))
          (loop $frame_loop
            (if (i32.eqz (local.get $released))
              (then
                (if (f32.lt (local.get $env) (f32.const 1.0))
                  (then
                    (local.set $env (f32.add (local.get $env) (f32.div (global.get $dt) (local.get $att))))
                    (if (f32.gt (local.get $env) (f32.const 1.0))
                      (then (local.set $env (f32.const 1.0)))
                    )
                  )
                )
              )
              (else
                (local.set $env (f32.sub (local.get $env) (f32.mul (f32.div (global.get $dt) (local.get $rel)) (local.get $rel_start))))
                (if (f32.le (local.get $env) (f32.const 0.0001))
                  (then
                    (local.set $env (f32.const 0.0))
                    (local.set $active (i32.const 0))
                  )
                )
              )
            )

            (if (i32.eq (local.get $waveform) (i32.const 1))
              (then
                (local.set $s1 (call $calc_sq (local.get $p1)))
                (local.set $s2 (call $calc_sq (local.get $p2)))
              )
              (else
                (if (i32.eq (local.get $waveform) (i32.const 2))
                  (then
                    (local.set $s1 (call $calc_tri (local.get $p1)))
                    (local.set $s2 (call $calc_tri (local.get $p2)))
                  )
                  (else
                    (if (i32.eq (local.get $waveform) (i32.const 3))
                      (then
                        (local.set $s1 (call $fast_sin (local.get $p1)))
                        (local.set $s2 (call $fast_sin (local.get $p2)))
                      )
                      (else
                        (local.set $s1 (call $calc_saw (local.get $p1)))
                        (local.set $s2 (call $calc_saw (local.get $p2)))
                      )
                    )
                  )
                )
              )
            )

            ;; One-pole lowpass filter smoothing per voice/track
            (local.set $svf1 (f32.add (local.get $svf1) (f32.mul (local.get $g) (f32.sub (local.get $s1) (local.get $svf1)))))
            (local.set $svf2 (f32.add (local.get $svf2) (f32.mul (local.get $g) (f32.sub (local.get $s2) (local.get $svf2)))))

            (local.set $sampL (f32.mul (f32.mul (f32.mul (local.get $svf1) (local.get $env)) (f32.load (i32.add (local.get $vptr) (i32.const 12)))) (f32.mul (local.get $gainL) (f32.const 0.45))))
            (local.set $sampR (f32.mul (f32.mul (f32.mul (local.get $svf2) (local.get $env)) (f32.load (i32.add (local.get $vptr) (i32.const 12)))) (f32.mul (local.get $gainR) (f32.const 0.45))))

            (local.set $absL (f32.abs (local.get $sampL)))
            (local.set $absR (f32.abs (local.get $sampR)))
            (if (f32.gt (local.get $absL) (local.get $pkL)) (then (local.set $pkL (local.get $absL))))
            (if (f32.gt (local.get $absR) (local.get $pkR)) (then (local.set $pkR (local.get $absR))))

            (local.set $outL_ptr (i32.mul (local.get $f) (i32.const 4)))
            (local.set $outR_ptr (i32.add (i32.const 512) (local.get $outL_ptr)))
            (local.set $curL (f32.load (local.get $outL_ptr)))
            (local.set $curR (f32.load (local.get $outR_ptr)))
            (f32.store (local.get $outL_ptr) (f32.add (local.get $curL) (local.get $sampL)))
            (f32.store (local.get $outR_ptr) (f32.add (local.get $curR) (local.get $sampR)))

            (local.set $p1 (f32.add (local.get $p1) (local.get $phaseInc)))
            (if (f32.ge (local.get $p1) (f32.const 1.0))
              (then (local.set $p1 (f32.sub (local.get $p1) (f32.floor (local.get $p1))))))
            (local.set $p2 (f32.add (local.get $p2) (local.get $phaseInc2)))
            (if (f32.ge (local.get $p2) (f32.const 1.0))
              (then (local.set $p2 (f32.sub (local.get $p2) (f32.floor (local.get $p2))))))

            (local.set $f (i32.add (local.get $f) (i32.const 1)))
            (br_if $frame_loop (i32.and (i32.lt_u (local.get $f) (local.get $frames)) (local.get $active)))
          )

          (f32.store (i32.add (local.get $tptr) (i32.const 20)) (local.get $pkL))
          (f32.store (i32.add (local.get $tptr) (i32.const 24)) (local.get $pkR))

          (i32.store (local.get $vptr) (local.get $active))
          (f32.store (i32.add (local.get $vptr) (i32.const 32)) (local.get $p1))
          (f32.store (i32.add (local.get $vptr) (i32.const 36)) (local.get $p2))
          (f32.store (i32.add (local.get $vptr) (i32.const 40)) (local.get $env))
          (f32.store (i32.add (local.get $vptr) (i32.const 52)) (local.get $svf1))
          (f32.store (i32.add (local.get $vptr) (i32.const 56)) (local.get $svf2))
        )
      )

      (local.set $v (i32.add (local.get $v) (i32.const 1)))
      (br_if $voice_loop (i32.lt_u (local.get $v) (i32.const 32)))
    )

    ;; 3. Master Gain + Analog Soft-Knee Brickwall Limiter
    (local.set $f (i32.const 0))
    (loop $sat_loop
      (local.set $outL_ptr (i32.mul (local.get $f) (i32.const 4)))
      (local.set $outR_ptr (i32.add (i32.const 512) (local.get $outL_ptr)))

      (local.set $curL (f32.mul (f32.load (local.get $outL_ptr)) (global.get $master_gain)))
      (local.set $curR (f32.mul (f32.load (local.get $outR_ptr)) (global.get $master_gain)))

      (if (f32.gt (local.get $curL) (f32.const 1.5)) (then (local.set $curL (f32.const 1.5))))
      (if (f32.lt (local.get $curL) (f32.const -1.5)) (then (local.set $curL (f32.const -1.5))))
      (local.set $curL (f32.sub (local.get $curL) (f32.mul (f32.const 0.14) (f32.mul (local.get $curL) (f32.mul (local.get $curL) (local.get $curL))))))
      (if (f32.gt (local.get $curL) (f32.const 1.0)) (then (local.set $curL (f32.const 1.0))))
      (if (f32.lt (local.get $curL) (f32.const -1.0)) (then (local.set $curL (f32.const -1.0))))

      (if (f32.gt (local.get $curR) (f32.const 1.5)) (then (local.set $curR (f32.const 1.5))))
      (if (f32.lt (local.get $curR) (f32.const -1.5)) (then (local.set $curR (f32.const -1.5))))
      (local.set $curR (f32.sub (local.get $curR) (f32.mul (f32.const 0.14) (f32.mul (local.get $curR) (f32.mul (local.get $curR) (local.get $curR))))))
      (if (f32.gt (local.get $curR) (f32.const 1.0)) (then (local.set $curR (f32.const 1.0))))
      (if (f32.lt (local.get $curR) (f32.const -1.0)) (then (local.set $curR (f32.const -1.0))))

      (f32.store (local.get $outL_ptr) (local.get $curL))
      (f32.store (local.get $outR_ptr) (local.get $curR))

      (local.set $f (i32.add (local.get $f) (i32.const 1)))
      (br_if $sat_loop (i32.lt_u (local.get $f) (local.get $frames)))
    )

    ;; 4. Advance sample-accurate Transport Clock
    (if (global.get $playing)
      (then
        (global.set $sample_pos (f64.add (global.get $sample_pos) (f64.convert_i32_u (local.get $frames))))
        (if (i32.and (global.get $loop_enabled) (f64.gt (global.get $loop_end_sample) (global.get $loop_start_sample)))
          (then
            (if (f64.ge (global.get $sample_pos) (global.get $loop_end_sample))
              (then
                (local.set $loopLen (f64.sub (global.get $loop_end_sample) (global.get $loop_start_sample)))
                (global.set $sample_pos (f64.add (global.get $loop_start_sample) (f64.sub (global.get $sample_pos) (global.get $loop_end_sample))))
                (drop (local.get $loopLen))
              )
            )
          )
        )
      )
    )

    (i32.const 0)
  )
)
`;

async function build() {
  console.log('Compiling Audio DSP Engine to WebAssembly...');
  const wabt = await wabtFactory();
  const parsed = wabt.parseWat('dsp-engine.wat', watCode);
  const binary = parsed.toBinary({ log: false, write_debug_names: false });

  const outDir = path.resolve(import.meta.dirname, '../public');
  const outFile = path.join(outDir, 'dsp-engine.wasm');
  fs.writeFileSync(outFile, Buffer.from(binary.buffer));
  console.log(`Compiled dsp-engine.wasm (${binary.buffer.byteLength} bytes) -> ${outFile}`);

  // Verify WebAssembly exports in Node.js (ring buffer + transport + 32-voice synth + track mixer)
  const wasmModule = await WebAssembly.compile(binary.buffer);
  const instance = await WebAssembly.instantiate(wasmModule, {});
  const {
    init,
    note_on_track,
    set_track_bus,
    set_transport,
    get_transport_beat,
    process,
    memory,
  } = instance.exports;

  init(48000.0);
  set_track_bus(0, 0.9, -1.0, 0, 12000.0, 1.0);
  set_transport(1, 120.0, 0.0, 0.0, 16.0, 1);
  note_on_track(101, 0, 440.0, 0.85, 0, 0.005, 0.25, 12000.0);
  process(128);

  const memViewL = new Float32Array(memory.buffer, 0, 128);
  const memViewR = new Float32Array(memory.buffer, 512, 128);
  const trackBusView = new Float32Array(memory.buffer, 4096, 8);
  const hasNonZeroL = memViewL.some((v) => Math.abs(v) > 0.0001);
  const rightIsSilentWhenHardLeft = memViewR.every((v) => Math.abs(v) < 1e-6);
  const beatAfterBlock = get_transport_beat();
  if (!hasNonZeroL || !rightIsSilentWhenHardLeft || trackBusView[5] <= 0.0001 || trackBusView[6] > 1e-6 || beatAfterBlock <= 0) {
    throw new Error('WASM DSP self-test failed: expected stereo panned audio, track peak L>0 & R=0, and advancing transport');
  }
  console.log('WASM DSP verification PASSED! beatAfterBlock:', beatAfterBlock.toFixed(6), 'track0PeakL:', trackBusView[5].toFixed(4));
}

build().catch((err) => {
  console.error('Failed to compile WASM DSP:', err);
  process.exit(1);
});
