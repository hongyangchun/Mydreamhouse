"""
Generate a 150.0s pure-instrumental Zen background music track (/tmp/promo_audio_master.m4a)
for the 5-Act architectural viewing tour: D-major pentatonic guzheng pad + breeze/rain shimmer (44.1 kHz AAC).
"""
import array
import math
import os
import random
import subprocess
import wave

SAMPLE_RATE, DURATION_SEC = 44100, 150.0
OUT_DIR = "/tmp/promo_audio"
MUSIC_WAV = os.path.join(OUT_DIR, "music_zen_150s.wav")
MASTER_M4A = "/tmp/promo_audio_master.m4a"

NOTES = {
    "D3": 146.83, "E3": 164.81, "F#3": 185.00, "G3": 196.00, "A3": 220.00, "B3": 246.94,
    "D4": 293.66, "E4": 329.63, "F#4": 369.99, "A4": 440.00, "B4": 493.88,
    "D5": 587.33, "E5": 659.25, "F#5": 739.99, "A5": 880.00,
}
PAD_CHORDS = tuple(tuple(NOTES[n] for n in ch) for ch in (("D3", "A3", "F#4"), ("G3", "D4", "B4"), ("B3", "F#4", "D5"), ("A3", "E4", "A4")))
PHRASES = (
    ("D4", "E4", "F#4", "A4", "B4", "A4", "F#4", "E4"), ("A4", "B4", "D5", "F#5", "E5", "D5", "B4", "A4"),
    ("F#4", "A4", "B4", "E5", "D5", "B4", "A4", "F#4"), ("D4", "F#4", "A4", "B4", "D5", "B4", "A4", "E4"),
)
ROOTS = ("D3", "G3", "B3", "A3")


def _synth_zen_music() -> None:
    total_samples = int(DURATION_SEC * SAMPLE_RATE)
    left, right = [0.0] * total_samples, [0.0] * total_samples

    def add_pluck(t_start: float, freq: float, amp: float, pan: float, dur: float = 3.6):
        s0 = int(t_start * SAMPLE_RATE)
        n = min(int(dur * SAMPLE_RATE), total_samples - s0)
        if n <= 0:
            return
        g_l, g_r, w1 = math.sqrt(max(0.0, 1.0 - pan)), math.sqrt(max(0.0, pan)), 2.0 * math.pi * freq / SAMPLE_RATE
        for k in range(n):
            t = k / SAMPLE_RATE
            sig = (math.sin(w1 * k) + 0.30 * math.sin(2.0 * w1 * k) + 0.10 * math.sin(3.0 * w1 * k)) * (1.0 - math.exp(-t / 0.015)) * math.exp(-t / 1.25) * amp
            left[s0 + k] += sig * g_l
            right[s0 + k] += sig * g_r

    rng, step, idx = random.Random(42), 0.0, 0
    while step < DURATION_SEC - 3.5:
        bar = int(step // 8.0) % len(PHRASES)
        add_pluck(step, NOTES[PHRASES[bar][idx % len(PHRASES[bar])]], 0.12, 0.34 + 0.32 * math.sin(idx * 0.7), dur=3.6)
        if idx % 4 == 0:
            add_pluck(step + 0.03, NOTES[ROOTS[bar]], 0.095, 0.5, dur=4.5)
        step += 0.85 if idx % 3 != 2 else 1.35
        idx += 1

    lp_l = lp_r = 0.0
    for i in range(total_samples):
        t = i / SAMPLE_RATE
        chord_f = t / 8.0
        c_idx, frac = int(chord_f) % len(PAD_CHORDS), chord_f - int(chord_f)
        c_next = (c_idx + 1) % len(PAD_CHORDS)
        blend = 0.5 - 0.5 * math.cos(math.pi * min(1.0, max(0.0, (frac - 0.75) / 0.25))) if frac > 0.75 else 0.0
        pad_val = 0.028 * sum((1.0 - blend) * math.sin(2.0 * math.pi * f0 * t) + blend * math.sin(2.0 * math.pi * f1 * t) for f0, f1 in zip(PAD_CHORDS[c_idx], PAD_CHORDS[c_next]))
        lp_l, lp_r = 0.96 * lp_l + 0.04 * rng.uniform(-1.0, 1.0), 0.96 * lp_r + 0.04 * rng.uniform(-1.0, 1.0)
        rain_env = math.sin(math.pi * (t - 140.5) / 5.0) if 140.5 <= t <= 145.5 else 0.0
        amb_gain = 0.022 + 0.036 * max(0.0, rain_env)
        master_env = min(1.0, t / 2.2) * min(1.0, (DURATION_SEC - t) / 4.0)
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
        "ffmpeg", "-y", "-i", MUSIC_WAV, "-filter_complex", f"[0:a]alimiter=limit=0.88,atrim=0:{DURATION_SEC:.1f}[aout]",
        "-map", "[aout]", "-c:a", "aac", "-b:a", "160k", "-ar", str(SAMPLE_RATE), "-ac", "2", MASTER_M4A,
    ], check=True)
    dur = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", MASTER_M4A], text=True).strip())
    print(f"Clean instrumental audio generated: {MASTER_M4A} ({dur:.2f}s)", flush=True)


if __name__ == "__main__":
    main()
