"""
v2 Showcase Video Assembler via FFmpeg:
- Shot 1 (3.00s, 72f): Clay -> PBR diagonal wipe sweeping bottom-right to top-left (T=0.45s..2.05s)
- Shot 2 (2.33s, 56f): Morning Mist Flying-Eave Red Pavilion & Waterfall
- Shot 3 (3.67s, 88f): 3-Stage Cutaway Dissolve (Roof ON -> 2F Master Suite -> 1F 4-Bed/4-Bath Floor Plan!)
- Shot 4 (2.33s, 56f): Living Room Interior Push-Through to Courtyard & Far Wooded Lake
- Shot 5 (2.33s, 56f): Golden Sunset NE Ancient Treehouse & 2F Viewing Terrace
- Shot 6 (2.67s, 64f): Golden Sunset Grand Pull-Back from Wooden Bridge
"""
import os
import subprocess

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROJECT_DIR = os.path.dirname(SCRIPT_DIR)
FRAMES_ROOT = os.path.join(PROJECT_DIR, "renders", "video_frames")
OUT_MP4 = os.path.join(PROJECT_DIR, "renders", "dream_house_showcase.mp4")


def run(cmd: list):
    print("+", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def main():
    tmp_dir = os.path.join(FRAMES_ROOT, "_clips")
    os.makedirs(tmp_dir, exist_ok=True)

    # 1. Shot 1 (3.00s = 72f): Diagonal Clay -> Color wipe (0.45s -> 2.05s)
    shot1_mp4 = os.path.join(tmp_dir, "shot1.mp4")
    wipe_expr = "clip((1.0 - X/W + 1.0 - Y/H - (2.2 - 2.4*clip((T-0.45)/1.60, 0, 1))) / 0.14, 0, 1)"
    blend_filter = (
        f"[0:v]tpad=stop_mode=clone:stop_duration=0.9,trim=duration=3.0,setpts=PTS-STARTPTS[clay];"
        f"[1:v]trim=duration=3.0,setpts=PTS-STARTPTS[col];"
        f"[clay][col]blend=all_expr='A*(1-{wipe_expr})+B*{wipe_expr}',format=yuv420p"
    )
    run([
        "ffmpeg", "-y",
        "-framerate", "24", "-start_number", "1", "-i", os.path.join(FRAMES_ROOT, "shot1_clay", "frame_%04d.png"),
        "-framerate", "24", "-start_number", "1", "-i", os.path.join(FRAMES_ROOT, "shot1_color", "frame_%04d.png"),
        "-filter_complex", blend_filter,
        "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", shot1_mp4,
    ])

    # 2. Shot 2 (56f = 2.3333s)
    shot2_mp4 = os.path.join(tmp_dir, "shot2.mp4")
    run([
        "ffmpeg", "-y", "-framerate", "24", "-start_number", "1",
        "-i", os.path.join(FRAMES_ROOT, "shot2_pavilion", "frame_%04d.png"),
        "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", shot2_mp4,
    ])

    # 3. Shot 3: 3-Stage Cutaway Dissolve (30f = 1.25s -> 42f = 1.75s -> 40f = 1.6667s, 0.50s overlaps -> 3.6667s total!)
    s3_on = os.path.join(tmp_dir, "s3_on.mp4")
    s3_2f = os.path.join(tmp_dir, "s3_2f.mp4")
    s3_1f = os.path.join(tmp_dir, "s3_1f.mp4")
    shot3_mp4 = os.path.join(tmp_dir, "shot3.mp4")
    for folder, outp in (("shot3_cutaway_on", s3_on), ("shot3_cutaway_2f", s3_2f), ("shot3_cutaway_1f", s3_1f)):
        run([
            "ffmpeg", "-y", "-framerate", "24", "-start_number", "1",
            "-i", os.path.join(FRAMES_ROOT, folder, "frame_%04d.png"),
            "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", outp,
        ])
    # Dissolve 1 at offset 0.75s (frame 18), Dissolve 2 at offset 2.00s (frame 48)
    run([
        "ffmpeg", "-y", "-i", s3_on, "-i", s3_2f, "-i", s3_1f,
        "-filter_complex",
        "[0:v][1:v]xfade=transition=dissolve:duration=0.50:offset=0.75[a];"
        "[a][2:v]xfade=transition=dissolve:duration=0.50:offset=2.00,format=yuv420p[v]",
        "-map", "[v]", "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", shot3_mp4,
    ])

    # 4. Shots 4, 5, 6
    for folder, out_name in (
        ("shot4_interior", "shot4.mp4"),
        ("shot5_treehouse", "shot5.mp4"),
        ("shot6_finale", "shot6.mp4"),
    ):
        run([
            "ffmpeg", "-y", "-framerate", "24", "-start_number", "1",
            "-i", os.path.join(FRAMES_ROOT, folder, "frame_%04d.png"),
            "-c:v", "libx264", "-crf", "16", "-pix_fmt", "yuv420p", os.path.join(tmp_dir, out_name),
        ])

    # 5. Chain all 6 clips with 0.35s crossfades
    # Durations: 3.00, 2.333, 3.667, 2.333, 2.333, 2.667 -> ~14.58s total
    d1, d2, d3, d4, d5 = 3.00, 2.333, 3.667, 2.333, 2.333
    xf = 0.35
    o1 = d1 - xf
    o2 = o1 + d2 - xf
    o3 = o2 + d3 - xf
    o4 = o3 + d4 - xf
    o5 = o4 + d5 - xf

    filter_chain = (
        f"[0:v][1:v]xfade=transition=fade:duration={xf}:offset={o1:.3f}[v1];"
        f"[v1][2:v]xfade=transition=fade:duration={xf}:offset={o2:.3f}[v2];"
        f"[v2][3:v]xfade=transition=fade:duration={xf}:offset={o3:.3f}[v3];"
        f"[v3][4:v]xfade=transition=fade:duration={xf}:offset={o4:.3f}[v4];"
        f"[v4][5:v]xfade=transition=fade:duration={xf}:offset={o5:.3f},format=yuv420p[vout]"
    )
    run([
        "ffmpeg", "-y",
        "-i", shot1_mp4,
        "-i", shot2_mp4,
        "-i", shot3_mp4,
        "-i", os.path.join(tmp_dir, "shot4.mp4"),
        "-i", os.path.join(tmp_dir, "shot5.mp4"),
        "-i", os.path.join(tmp_dir, "shot6.mp4"),
        "-filter_complex", filter_chain, "-map", "[vout]",
        "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
        "-movflags", "+faststart", OUT_MP4,
    ])
    print(f"\nv2 Showcase video written to: {OUT_MP4}", flush=True)


if __name__ == "__main__":
    main()
