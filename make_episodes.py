#!/usr/bin/env python3
"""Build MP3s (with ID3 chapters) + episodes.json in the repo from /home/shaked/bs/lesson-N.

Episode list: EPISODES below maps (lesson, part) -> m4a filename in lesson dir.
Metadata from lesson-N/episodes-meta.json[part]. Existing MP3s are rebuilt only with --force or if missing.
"""
import json, subprocess, sys, tempfile
from datetime import datetime, timedelta, timezone
from email.utils import format_datetime
from pathlib import Path

BS = Path("/home/shaked/bs")
REPO = Path(sys.argv[1]).expanduser()
FORCE = "--force" in sys.argv
HEB = {"a": "א'", "b": "ב'"}
EPISODES = [  # (lesson, part, audio file in lesson dir)
    (1, "a", "podcast-part-a.m4a"), (1, "b", "podcast-part-b.m4a"),
    (2, "a", "podcast-part-a.m4a"), (2, "b", "podcast-part-b.m4a"),
    (3, "a", "podcast-part-a.m4a"), (3, "b", "podcast-part-b.m4a"),
    (4, "a", "podcast-part-a.m4a"), (4, "b", "podcast-part-b.m4a"),
    (5, "a", "podcast-part-a.m4a"), (5, "b", "podcast-part-b.m4a"),
    (6, "a", "podcast.m4a"),
]
SOURCES = {2: "https://www.youtube.com/watch?v=zJ-4tj1t9Xo", 3: "https://www.youtube.com/watch?v=ldzLv4Ivc-M",
           4: "https://www.youtube.com/watch?v=L43s3alM5Vw", 6: "https://www.youtube.com/watch?v=Gz6Xli1lnko"}
BASE_DATE = datetime(2026, 12, 2, 12, 0, tzinfo=timezone.utc)  # all in the past; lesson 1 newest so it tops newest-first lists


def secs(stamp):
    s = 0
    for p in stamp.split(":"):
        s = s * 60 + int(p)
    return s


def dur(path):
    out = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                         capture_output=True, text=True, check=True).stdout
    return float(out)


def fmt(seconds):
    m, s = divmod(round(seconds), 60)
    h, m = divmod(m, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


eps = []
for n, (lesson, part, fname) in enumerate(EPISODES, 1):
    meta = json.loads((BS / f"lesson-{lesson}/episodes-meta.json").read_text())[part]
    src = BS / f"lesson-{lesson}" / fname
    single = lesson == 6
    label = f"שיעור {lesson}" if single else f"שיעור {lesson} חלק {HEB[part]}"
    topic = meta["title"].split(":", 1)[-1].strip() if meta["title"].startswith("שיעור") else meta["title"]
    title = f"{label}: {topic}"
    out = REPO / f"{n:02d}-lesson{lesson}{'' if single else part}.mp3"
    total = dur(src)
    if FORCE or not out.exists():
        lines = [";FFMETADATA1", f"title={title}", "artist=NotebookLM", "album=ימאות – משיט 30",
                 f"track={n}", "genre=Podcast"]
        ch = meta["chapters"]
        for i, c in enumerate(ch):
            end = secs(ch[i + 1]["start"]) if i + 1 < len(ch) else total
            t = c["title"].replace("=", "\\=").replace(";", "\\;").replace("#", "\\#")
            lines += ["[CHAPTER]", "TIMEBASE=1/1000", f"START={secs(c['start'])*1000}", f"END={int(end*1000)}", f"title={t}"]
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as f:
            f.write("\n".join(lines) + "\n")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(src), "-i", f.name, "-map_metadata", "1",
                        "-map_chapters", "1", "-vn", "-c:a", "libmp3lame", "-b:a", "96k", "-id3v2_version", "3",
                        str(out)], check=True)
    eps.append({"number": n, "title": title, "summary": meta["summary"], "file": out.name,
                "length": out.stat().st_size, "duration": fmt(dur(out)), "chapters": meta["chapters"],
                "pubDate": format_datetime(BASE_DATE - timedelta(hours=n)), "season": lesson,
                **({"source_url": SOURCES[lesson]} if lesson in SOURCES else {})})
    print(f"{n:02d} {title} {eps[-1]['duration']}")
(REPO / "episodes.json").write_text(json.dumps(eps, ensure_ascii=False, indent=1))
