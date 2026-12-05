"""
Generate a clean 150.0-second pure-instrumental Zen background music track
(/tmp/promo_audio_master.m4a) for the 5-Act architectural viewing tour:
- Zero voiceover narration
- Gentle D-major pentatonic guzheng/ambient pad + soft breeze/rain shimmer
- 44.1 kHz stereo AAC (160 kbps)
"""
import array
import math
import os
import random
import subprocess
import wave

SAMPLE_RATE = 44100
DURATION_SEC = 150.0
OUT_DIR = "/tmp/promo_audio"
MUSIC_WAV = os.path.join(OUT_DIR, "music_zen_150s.wav")
MASTER_M4A = "/tmp/promo_audio_master.m4a"


def _probe_duration(path: str) -> float:
    out = subprocess.check_output(
        ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
        text=True,
    ).strip()
    return float(out)


def _synth_zen_music() -> None:
    total_samples = int(DURATION_SEC * SAMPLE_RATE)
    left = [0.0] * total_samples
    right = [0.0] * total_samples

    notes = {
        "D3": 146.83, "E3": 164.81, "F#3": 185.00, "G3": 196.00, "A3": 220.00, "B3": 246.94,
        "D4": 293.66, "E4": 329.63, "F#4": 369.99, "A4": 440.00, "B4": 493.88,
        "D5": 587.33, "E5": 659.25, "F#5": 739.99, "A5": 880.00,
    }
    pad_chords = [
        (notes["D3"], notes["A3"], notes["F#4"]),
        (notes["G3"], notes["D4"], notes["B4"]),
        (notes["B3"], notes["F#4"], notes["D5"]),
        (notes["A3"], notes["E4"], notes["A4"]),
    ]
    phrases = [
        ["D4", "E4", "F#4", "A4", "B4", "A4", "F#4", "E4"],
        ["A4", "B4", "D5", "F#5", "E5", "D5", "B4", "A4"],
        ["F#4", "A4", "B4", "E5", "D5", "B4", "A4", "F#4"],
        ["D4", "F#4", "A4", "B4", "D5", "B4", "A4", "E4"],
    ]

    def add_pluck(t_start: float, freq: float, amp: float, pan: float, dur: float = 3.6):
        s0 = int(t_start * SAMPLE_RATE)
        n = min(int(dur * SAMPLE_RATE), total_samples - s0)
        if n <= 0:
            return
        g_l = math.sqrt(max(0.0, 1.0 - pan))
        g_r = math.sqrt(max(0.0, pan))
        w1 = 2.0 * math.pi * freq / SAMPLE_RATE
        w2 = 2.0 * w1
        w3 = 3.0 * w1
        for k in range(n):
            t = k / SAMPLE_RATE
            atk = 1.0 - math.exp(-t / 0.015)
            env = atk * math.exp(-t / 1.25)
            sig = (math.sin(w1 * k) + 0.30 * math.sin(w2 * k) + 0.10 * math.sin(w3 * k)) * env * amp
            left[s0 + k] += sig * g_l
            right[s0 + k] += sig * g_r

    rng = random.Random(42)
    step = 0.0
    idx = 0
    while step < DURATION_SEC - 3.5:
        bar = int(step // 8.0) % len(phrases)
        note_name = phrases[bar][idx % len(phrases[bar])]
        pan = 0.34 + 0.32 * math.sin(idx * 0.7)
        add_pluck(step, notes[note_name], 0.12, pan, dur=3.6)
        if idx % 4 == 0:
            root = ["D3", "G3", "B3", "A3"][bar]
            add_pluck(step + 0.03, notes[root], 0.095, 0.5, dur=4.5)
        step += 0.85 if idx % 3 != 2 else 1.35
        idx += 1

    lp_l = 0.0
    lp_r = 0.0
    for i in range(total_samples):
        t = i / SAMPLE_RATE
        chord_f = t / 8.0
        c_idx = int(chord_f) % len(pad_chords)
        frac = chord_f - int(chord_f)
        c_next = (c_idx + 1) % len(pad_chords)
        blend = 0.5 - 0.5 * math.cos(math.pi * min(1.0, max(0.0, (frac - 0.75) / 0.25))) if frac > 0.75 else 0.0

        pad_val = 0.0
        for f0, f1 in zip(pad_chords[c_idx], pad_chords[c_next]):
            pad_val += (1.0 - blend) * math.sin(2.0 * math.pi * f0 * t) + blend * math.sin(2.0 * math.pi * f1 * t)
        pad_val *= 0.028

        lp_l = 0.96 * lp_l + 0.04 * rng.uniform(-1.0, 1.0)
        lp_r = 0.96 * lp_r + 0.04 * rng.uniform(-1.0, 1.0)
        rain_env = math.sin(math.pi * (t - 140.5) / 5.0) if 140.5 <= t <= 145.5 else 0.0
        amb_gain = 0.022 + 0.036 * max(0.0, rain_env)

        fade_in = min(1.0, t / 2.2)
        fade_out = min(1.0, (DURATION_SEC - t) / 4.0)
        master_env = fade_in * fade_out

        left[i] = (left[i] + pad_val + lp_l * amb_gain) * master_env
        right[i] = (right[i] + pad_val + lp_r * amb_gain) * master_env

    peak = max(1e-6, max(max(abs(v) for v in left), max(abs(v) for v in right)))
    scale = min(1.0, 0.35 / peak) * 32767.0
    pcm = array.array("h")
    for l_val, r_val in zip(left, right):
        pcm.append(max(-32767, min(32767, int(l_val * scale))))
        pcm.append(max(-32767, min(32767, int(r_val * scale))))

    with wave.open(MUSIC_WAV, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        wf.writeframes(pcm.tobytes())


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    _synth_zen_music()
    subprocess.run([
        "ffmpeg", "-y", "-i", MUSIC_WAV,
        "-filter_complex", f"[0:a]alimiter=limit=0.88,atrim=0:{DURATION_SEC:.1f}[aout]",
        "-map", "[aout]",
        "-c:a", "aac", "-b:a", "160k", "-ar", str(SAMPLE_RATE), "-ac", "2",
        MASTER_M4A,
    ], check=True)
    dur = _probe_duration(MASTER_M4A)
    print(f"Clean instrumental audio generated: {MASTER_M4A} ({dur:.2f}s)", flush=True)


if __name__ == "__main__":
    main()
