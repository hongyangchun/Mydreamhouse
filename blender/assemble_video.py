"""
Showcase Video Assembler via FFmpeg driven by `scene_spec` video pipeline SSOT:
- Shot 1: Clay -> PBR diagonal wipe sweeping bottom-right to top-left
- Shot 2: Morning Mist Flying-Eave Red Pavilion & Waterfall
- Shot 3: 3-Stage Cutaway Dissolve (Roof ON -> 2F Master Suite -> 1F Floor Plan)
- Shot 4: Living Room Interior Push-Through to Courtyard & Far Wooded Lake
- Shot 5: Golden Sunset NE Ancient Treehouse & 2F Viewing Terrace
- Shot 6: Golden Sunset Grand Pull-Back from Wooden Bridge
"""
import os
import subprocess
from scene_spec import (
    SHOWCASE_MP4,
    VIDEO_CLIPS,
    VIDEO_CROSSFADE_SEC,
    VIDEO_CUTAWAY_DISSOLVE_FRAMES,
    VIDEO_CUTAWAY_OFFSETS_FRAMES,
    VIDEO_FPS,
    VIDEO_FRAMES_DIR,
    compute_crossfade_offsets,
    ensure_script_dir,
    frames_to_seconds,
)

ensure_script_dir()
FRAMES_ROOT = VIDEO_FRAMES_DIR
OUT_MP4 = SHOWCASE_MP4


def run(cmd: list):
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def _encode_image_seq(folder: str, out_mp4: str, crf: int = 16):
    run([
        "ffmpeg", "-y", "-framerate", str(VIDEO_FPS), "-start_number", "1",
        "-i", os.path.join(FRAMES_ROOT, folder, "frame_%04d.png"),
        "-c:v", "libx264", "-crf", str(crf), "-pix_fmt", "yuv420p", out_mp4,
    ])


def main():
    tmp_dir = os.path.join(FRAMES_ROOT, "_clips")
    os.makedirs(tmp_dir, exist_ok=True)

    clip_outputs = []
    clip_durations = []

    for clip in VIDEO_CLIPS:
        clip_mp4 = os.path.join(tmp_dir, f"{clip['id']}.mp4")
        clip_outputs.append(clip_mp4)
        clip_durations.append(frames_to_seconds(clip["frames"]))

        if clip["kind"] == "wipe":
            dur = frames_to_seconds(clip["frames"])
            wipe_expr = "clip((1.0 - X/W + 1.0 - Y/H - (2.2 - 2.4*clip((T-0.45)/1.60, 0, 1))) / 0.14, 0, 1)"
            blend_filter = (
                f"[0:v]tpad=stop_mode=clone:stop_duration=0.9,trim=duration={dur:.3f},setpts=PTS-STARTPTS[clay];"
                f"[1:v]trim=duration={dur:.3f},setpts=PTS-STARTPTS[col];"
                f"[clay][col]blend=all_expr='A*(1-{wipe_expr})+B*{wipe_expr}',format=yuv420p"
            )
            run([
                "ffmpeg", "-y",
                "-framerate", str(VIDEO_FPS), "-start_number", "1", "-i", os.path.join(FRAMES_ROOT, clip["clay_shot"], "frame_%04d.png"),
                "-framerate", str(VIDEO_FPS), "-start_number", "1", "-i", os.path.join(FRAMES_ROOT, clip["color_shot"], "frame_%04d.png"),
                "-filter_complex", blend_filter,
                "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", clip_mp4,
            ])
        elif clip["kind"] == "dissolve3":
            sub_mp4s = []
            for idx, shot_folder in enumerate(clip["shots"]):
                sub_out = os.path.join(tmp_dir, f"s3_{idx}.mp4")
                _encode_image_seq(shot_folder, sub_out)
                sub_mp4s.append(sub_out)
            dissolve_dur = frames_to_seconds(VIDEO_CUTAWAY_DISSOLVE_FRAMES)
            off0 = frames_to_seconds(VIDEO_CUTAWAY_OFFSETS_FRAMES[0])
            off1 = frames_to_seconds(VIDEO_CUTAWAY_OFFSETS_FRAMES[1])
            run([
                "ffmpeg", "-y", "-i", sub_mp4s[0], "-i", sub_mp4s[1], "-i", sub_mp4s[2],
                "-filter_complex",
                f"[0:v][1:v]xfade=transition=dissolve:duration={dissolve_dur:.2f}:offset={off0:.2f}[a];"
                f"[a][2:v]xfade=transition=dissolve:duration={dissolve_dur:.2f}:offset={off1:.2f},format=yuv420p[v]",
                "-map", "[v]", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", clip_mp4,
            ])
        else:
            _encode_image_seq(clip["shot"], clip_mp4)

    offsets = compute_crossfade_offsets(clip_durations, VIDEO_CROSSFADE_SEC)
    xf_parts = [f"[0:v][1:v]xfade=transition=fade:duration={VIDEO_CROSSFADE_SEC}:offset={offsets[0]:.3f}[v1];"]
    for i in range(1, len(offsets)):
        in_lbl = f"v{i}"
        out_lbl = "vout" if i == len(offsets) - 1 else f"v{i + 1}"
        fmt = ",format=yuv420p" if i == len(offsets) - 1 else ""
        xf_parts.append(
            f"[{in_lbl}][{i + 1}:v]xfade=transition=fade:duration={VIDEO_CROSSFADE_SEC}:offset={offsets[i]:.3f}{fmt}[{out_lbl}];"
        )
    filter_chain = "".join(xf_parts).rstrip(";")

    cmd = ["ffmpeg", "-y"]
    for cp in clip_outputs:
        cmd.extend(["-i", cp])
    cmd.extend([
        "-filter_complex", filter_chain, "-map", "[vout]",
        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", OUT_MP4,
    ])
    run(cmd)
    print(f"\nShowcase video written to: {OUT_MP4}", flush=True)


if __name__ == "__main__":
    main()
