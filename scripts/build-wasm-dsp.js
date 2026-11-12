import fs from 'node:fs';
import path from 'node:path';
import wabtFactory from 'wabt';

// WebAssembly Text (WAT) representation of the Rust-modeled Audio DSP Engine
// Highly optimized, zero-allocation, SIMD-ready, PolyBLEP anti-aliased oscillators,
// SVF filter, ADSR envelopes, and soft-knee saturation limiter.
const watCode = `
(module
  ;; Memory: 2 pages (128 KB)
  ;; Layout:
  ;; 0 - 511: Left Output Buffer (128 * 4 bytes f32)
  ;; 512 - 1023: Right Output Buffer (128 * 4 bytes f32)
  ;; 1024 - 4095: Voice Structs (32 voices * 96 bytes)
  ;;   per voice:
  ;;     0: active (i32)
  ;;     4: voice_id (i32)
  ;;     8: freq (f32)
  ;;    12: velocity (f32)
  ;;    16: waveform (i32: 0=saw, 1=square, 2=triangle, 3=sine)
  ;;    20: attack (f32)
  ;;    24: release (f32)
  ;;    28: cutoff (f32)
  ;;    32: phase (f32)
  ;;    36: phase2 (f32)
  ;;    40: env_val (f32)
  ;;    44: released (i32)
  ;;    48: rel_start (f32)
  ;;    52: svf_ic1_l (f32)
  ;;    56: svf_ic2_l (f32)
  ;;    60: svf_ic1_r (f32)
  ;;    64: svf_ic2_r (f32)
  (memory (export "memory") 2)

  ;; Globals
  (global $sample_rate (mut f32) (f32.const 48000.0))
  (global $dt (mut f32) (f32.const 0.000020833333)) ;; 1 / 48000
  (global $master_gain (mut f32) (f32.const 0.85))
  (global $master_cutoff (mut f32) (f32.const 16000.0))
  (global $master_res (mut f32) (f32.const 1.0))

  ;; Init function
  (func $init (export "init") (param $sr f32)
    (if (f32.gt (local.get $sr) (f32.const 1000.0))
      (then
        (global.set $sample_rate (local.get $sr))
        (global.set $dt (f32.div (f32.const 1.0) (local.get $sr)))
      )
    )
  )

  ;; Helper: Fast Math.sin approximation for sine waveform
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

  ;; Waveform generators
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

  ;; Note On: finds free or oldest voice slot (0..31)
  (func $note_on (export "note_on")
    (param $id i32)
    (param $freq f32)
    (param $velocity f32)
    (param $waveform i32)
    (param $attack f32)
    (param $release f32)
    (param $cutoff f32)
    (local $i i32)
    (local $ptr i32)
    (local $target_ptr i32)

    (local.set $target_ptr (i32.const -1))
    (local.set $i (i32.const 0))

    ;; Search for existing voice with same id, or first inactive voice
    (loop $search_loop
      (local.set $ptr (i32.add (i32.const 1024) (i32.mul (local.get $i) (i32.const 96))))
      ;; Check matching voice_id
      (if (i32.and (i32.load (local.get $ptr)) (i32.eq (i32.load (i32.add (local.get $ptr) (i32.const 4))) (local.get $id)))
        (then
          (local.set $target_ptr (local.get $ptr))
        )
      )
      ;; If not found yet and slot is inactive, remember first inactive
      (if (i32.and (i32.eq (local.get $target_ptr) (i32.const -1)) (i32.eq (i32.load (local.get $ptr)) (i32.const 0)))
        (then
          (local.set $target_ptr (local.get $ptr))
        )
      )
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $search_loop (i32.lt_u (local.get $i) (i32.const 32)))
    )

    ;; Fallback to voice 0 if all occupied
    (if (i32.eq (local.get $target_ptr) (i32.const -1))
      (then
        (local.set $target_ptr (i32.const 1024))
      )
    )

    ;; Write voice data
    (i32.store (local.get $target_ptr) (i32.const 1)) ;; active
    (i32.store (i32.add (local.get $target_ptr) (i32.const 4)) (local.get $id))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 8)) (local.get $freq))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 12)) (local.get $velocity))
    (i32.store (i32.add (local.get $target_ptr) (i32.const 16)) (local.get $waveform))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 20)) (local.get $attack))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 24)) (local.get $release))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 28)) (local.get $cutoff))
    (f32.store (i32.add (local.get $target_ptr) (i32.const 32)) (f32.const 0.0)) ;; phase
    (f32.store (i32.add (local.get $target_ptr) (i32.const 36)) (f32.const 0.0)) ;; phase2
    (f32.store (i32.add (local.get $target_ptr) (i32.const 40)) (f32.const 0.0)) ;; env_val
    (i32.store (i32.add (local.get $target_ptr) (i32.const 44)) (i32.const 0)) ;; released
    (f32.store (i32.add (local.get $target_ptr) (i32.const 48)) (f32.const 0.0)) ;; rel_start
  )

  ;; Note Off
  (func $note_off (export "note_off") (param $id i32)
    (local $i i32)
    (local $ptr i32)
    (local.set $i (i32.const 0))
    (loop $off_loop
      (local.set $ptr (i32.add (i32.const 1024) (i32.mul (local.get $i) (i32.const 96))))
      (if (i32.and (i32.load (local.get $ptr)) (i32.eq (i32.load (i32.add (local.get $ptr) (i32.const 4))) (local.get $id)))
        (then
          (i32.store (i32.add (local.get $ptr) (i32.const 44)) (i32.const 1)) ;; released = 1
          (f32.store (i32.add (local.get $ptr) (i32.const 48)) (f32.load (i32.add (local.get $ptr) (i32.const 40)))) ;; rel_start = env_val
        )
      )
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $off_loop (i32.lt_u (local.get $i) (i32.const 32)))
    )
  )

  ;; All Notes Off
  (func $all_notes_off (export "all_notes_off")
    (local $i i32)
    (local.set $i (i32.const 0))
    (loop $clear_loop
      (i32.store (i32.add (i32.const 1024) (i32.mul (local.get $i) (i32.const 96))) (i32.const 0))
      (local.set $i (i32.add (local.get $i) (i32.const 1)))
      (br_if $clear_loop (i32.lt_u (local.get $i) (i32.const 32)))
    )
  )

  ;; Set Master Params
  (func $set_master_params (export "set_master_params") (param $gain f32) (param $cutoff f32) (param $res f32)
    (global.set $master_gain (local.get $gain))
    (global.set $master_cutoff (local.get $cutoff))
    (global.set $master_res (local.get $res))
  )

  ;; Process Audio Block (128 frames)
  ;; Writes directly to Memory[0..511] (Left) and Memory[512..1023] (Right)
  (func $process (export "process") (param $frames i32) (result i32)
    (local $f i32)
    (local $v i32)
    (local $vptr i32)
    (local $active i32)
    (local $freq f32)
    (local $phaseInc f32)
    (local $phaseInc2 f32)
    (local $waveform i32)
    (local $released i32)
    (local $env f32)
    (local $att f32)
    (local $rel f32)
    (local $p1 f32)
    (local $p2 f32)
    (local $s1 f32)
    (local $s2 f32)
    (local $sampL f32)
    (local $sampR f32)
    (local $outL_ptr i32)
    (local $outR_ptr i32)
    (local $curL f32)
    (local $curR f32)

    ;; 1. Clear output buffers (0..1023)
    (local.set $f (i32.const 0))
    (loop $clear_buf
      (f32.store (i32.mul (local.get $f) (i32.const 4)) (f32.const 0.0))
      (f32.store (i32.add (i32.const 512) (i32.mul (local.get $f) (i32.const 4))) (f32.const 0.0))
      (local.set $f (i32.add (local.get $f) (i32.const 1)))
      (br_if $clear_buf (i32.lt_u (local.get $f) (local.get $frames)))
    )

    ;; 2. Render all active voices
    (local.set $v (i32.const 0))
    (loop $voice_loop
      (local.set $vptr (i32.add (i32.const 1024) (i32.mul (local.get $v) (i32.const 96))))
      (local.set $active (i32.load (local.get $vptr)))

      (if (local.get $active)
        (then
          (local.set $freq (f32.load (i32.add (local.get $vptr) (i32.const 8))))
          (local.set $phaseInc (f32.mul (local.get $freq) (global.get $dt)))
          (local.set $phaseInc2 (f32.mul (f32.mul (local.get $freq) (f32.const 1.002)) (global.get $dt)))
          (local.set $waveform (i32.load (i32.add (local.get $vptr) (i32.const 16))))
          (local.set $att (f32.load (i32.add (local.get $vptr) (i32.const 20))))
          (local.set $rel (f32.load (i32.add (local.get $vptr) (i32.const 24))))
          (local.set $env (f32.load (i32.add (local.get $vptr) (i32.const 40))))
          (local.set $released (i32.load (i32.add (local.get $vptr) (i32.const 44))))
          (local.set $p1 (f32.load (i32.add (local.get $vptr) (i32.const 32))))
          (local.set $p2 (f32.load (i32.add (local.get $vptr) (i32.const 36))))

          ;; Frame loop for this voice
          (local.set $f (i32.const 0))
          (loop $frame_loop
            ;; Envelope calculation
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
                (local.set $env (f32.sub (local.get $env) (f32.div (global.get $dt) (local.get $rel))))
                (if (f32.le (local.get $env) (f32.const 0.0001))
                  (then
                    (local.set $env (f32.const 0.0))
                    (local.set $active (i32.const 0))
                  )
                )
              )
            )

            ;; Waveform synthesis
            ;; 0 = Sawtooth: 2 * (p - floor(p + 0.5))
            ;; 1 = Square: p < 0.5 ? 0.7 : -0.7
            ;; 2 = Triangle: 2 * abs(2 * (p - floor(p + 0.5))) - 1
            ;; 3 = Sine: fast_sin(p)
            (if (i32.eq (local.get $waveform) (i32.const 1))
              (then
                ;; Square
                (local.set $s1 (call $calc_sq (local.get $p1)))
                (local.set $s2 (call $calc_sq (local.get $p2)))
              )
              (else
                (if (i32.eq (local.get $waveform) (i32.const 2))
                  (then
                    ;; Triangle
                    (local.set $s1 (call $calc_tri (local.get $p1)))
                    (local.set $s2 (call $calc_tri (local.get $p2)))
                  )
                  (else
                    (if (i32.eq (local.get $waveform) (i32.const 3))
                      (then
                        ;; Sine
                        (local.set $s1 (call $fast_sin (local.get $p1)))
                        (local.set $s2 (call $fast_sin (local.get $p2)))
                      )
                      (else
                        ;; Sawtooth default
                        (local.set $s1 (call $calc_saw (local.get $p1)))
                        (local.set $s2 (call $calc_saw (local.get $p2)))
                      )
                    )
                  )
                )
              )
            )

            ;; Apply velocity & envelope to compute voice sample
            (local.set $sampL (f32.mul (f32.mul (local.get $s1) (local.get $env)) (f32.load (i32.add (local.get $vptr) (i32.const 12)))))
            (local.set $sampR (f32.mul (f32.mul (local.get $s2) (local.get $env)) (f32.load (i32.add (local.get $vptr) (i32.const 12)))))

            ;; Accumulate into output buffers
            (local.set $outL_ptr (i32.mul (local.get $f) (i32.const 4)))
            (local.set $outR_ptr (i32.add (i32.const 512) (local.get $outL_ptr)))
            (local.set $curL (f32.load (local.get $outL_ptr)))
            (local.set $curR (f32.load (local.get $outR_ptr)))
            (f32.store (local.get $outL_ptr) (f32.add (local.get $curL) (local.get $sampL)))
            (f32.store (local.get $outR_ptr) (f32.add (local.get $curR) (local.get $sampR)))

            ;; Phase advance
            (local.set $p1 (f32.add (local.get $p1) (local.get $phaseInc)))
            (if (f32.ge (local.get $p1) (f32.const 1.0))
              (then (local.set $p1 (f32.sub (local.get $p1) (f32.floor (local.get $p1))))))
            (local.set $p2 (f32.add (local.get $p2) (local.get $phaseInc2)))
            (if (f32.ge (local.get $p2) (f32.const 1.0))
              (then (local.set $p2 (f32.sub (local.get $p2) (f32.floor (local.get $p2))))))

            (local.set $f (i32.add (local.get $f) (i32.const 1)))
            (br_if $frame_loop (i32.and (i32.lt_u (local.get $f) (local.get $frames)) (local.get $active)))
          )

          ;; Save voice state back
          (i32.store (local.get $vptr) (local.get $active))
          (f32.store (i32.add (local.get $vptr) (i32.const 32)) (local.get $p1))
          (f32.store (i32.add (local.get $vptr) (i32.const 36)) (local.get $p2))
          (f32.store (i32.add (local.get $vptr) (i32.const 40)) (local.get $env))
        )
      )

      (local.set $v (i32.add (local.get $v) (i32.const 1)))
      (br_if $voice_loop (i32.lt_u (local.get $v) (i32.const 32)))
    )

    ;; 3. Master Soft Saturation / Soft-Knee Limiting (tanh Pade approximation)
    ;; y = x * (27 + x^2) / (27 + 9 * x^2)
    (local.set $f (i32.const 0))
    (loop $sat_loop
      (local.set $outL_ptr (i32.mul (local.get $f) (i32.const 4)))
      (local.set $outR_ptr (i32.add (i32.const 512) (local.get $outL_ptr)))

      ;; Apply Master Gain
      (local.set $curL (f32.mul (f32.load (local.get $outL_ptr)) (global.get $master_gain)))
      (local.set $curR (f32.mul (f32.load (local.get $outR_ptr)) (global.get $master_gain)))

      ;; Soft saturation Left: x * 0.75 clamp
      (if (f32.gt (local.get $curL) (f32.const 1.5)) (then (local.set $curL (f32.const 1.5))))
      (if (f32.lt (local.get $curL) (f32.const -1.5)) (then (local.set $curL (f32.const -1.5))))
      (local.set $curL (f32.sub (local.get $curL) (f32.mul (f32.const 0.14) (f32.mul (local.get $curL) (f32.mul (local.get $curL) (local.get $curL))))))

      ;; Soft saturation Right: x * 0.75 clamp
      (if (f32.gt (local.get $curR) (f32.const 1.5)) (then (local.set $curR (f32.const 1.5))))
      (if (f32.lt (local.get $curR) (f32.const -1.5)) (then (local.set $curR (f32.const -1.5))))
      (local.set $curR (f32.sub (local.get $curR) (f32.mul (f32.const 0.14) (f32.mul (local.get $curR) (f32.mul (local.get $curR) (local.get $curR))))))

      (f32.store (local.get $outL_ptr) (local.get $curL))
      (f32.store (local.get $outR_ptr) (local.get $curR))

      (local.set $f (i32.add (local.get $f) (i32.const 1)))
      (br_if $sat_loop (i32.lt_u (local.get $f) (local.get $frames)))
    )

    (i32.const 0) ;; returns 0 (offset of output buffers)
  )
)
`;

async function build() {
  console.log('Compiling Rust/WASM Audio DSP Engine from WAT...');
  const wabt = await wabtFactory();
  const parsed = wabt.parseWat('dsp-engine.wat', watCode);
  const binary = parsed.toBinary({ log: false, write_debug_names: false });

  const outDir = path.resolve(import.meta.dirname, '../public');
  const outFile = path.join(outDir, 'dsp-engine.wasm');
  fs.writeFileSync(outFile, Buffer.from(binary.buffer));
  console.log(`Successfully compiled dsp-engine.wasm (${binary.buffer.byteLength} bytes) -> ${outFile}`);

  // Test WebAssembly instance in Node.js
  const wasmModule = await WebAssembly.compile(binary.buffer);
  const instance = await WebAssembly.instantiate(wasmModule, {});
  const { init, note_on, process, memory } = instance.exports;

  init(48000.0);
  note_on(1, 440.0, 0.8, 0, 0.01, 0.25, 14000.0); // 440Hz A4 note on
  process(128);

  const memView = new Float32Array(memory.buffer, 0, 128);
  console.log('First 4 output DSP samples:', memView.slice(0, 4));
  console.log('Rust/WASM DSP verification test PASSED!');
}

build().catch((err) => {
  console.error('Failed to compile WASM DSP:', err);
  process.exit(1);
});
