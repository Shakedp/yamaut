#!/usr/bin/env python3
"""Build feed.xml + index.html for the yamaut podcast from episodes.json.

Usage: build_feed.py REPO_DIR
episodes.json (in REPO_DIR): list of
  {"number", "title", "summary", "file", "length", "duration", "pubDate",
   "chapters": [{"start": "0:00", "title": "..."}], "source_url"}
"""
import html, json, sys
from pathlib import Path
from xml.sax.saxutils import escape

BASE = "https://shakedp.github.io/yamaut"
TITLE = "ימאות – משיט 30"
DESC = ("פרקי פודקאסט בעברית לפי שיעורי קורס ימאות ג' (משיט 30) של עמית הרי: "
        "מבנה יאכטה ומפרשנות, חוקי דרך ביום ובלילה, חבלים ועגינה, מטאורולוגיה ותקלות. "
        "נוצר עם NotebookLM.")

repo = Path(sys.argv[1])
eps = sorted(json.loads((repo / "episodes.json").read_text()), key=lambda e: e["number"])


def notes(e):
    h = f"<p>{html.escape(e['summary'])}</p>"
    if e.get("chapters"):
        h += "<p><strong>פרקים</strong></p><ul>" + "".join(
            f"<li>{c['start']} &mdash; {html.escape(c['title'])}</li>" for c in e["chapters"]) + "</ul>"
    if e.get("source_url"):
        h += f'<p>מקור: <a href="{html.escape(e["source_url"])}">השיעור המקורי</a></p>'
    return h


items = []
for e in eps:
    n = notes(e)
    items.append(f"""    <item>
      <title>{escape(e['title'])}</title>
      <link>{BASE}/</link>
      <guid isPermaLink="false">yamaut-{e['number']:02d}</guid>
      <pubDate>{e['pubDate']}</pubDate>
      <itunes:season>{e['season']}</itunes:season>
      <itunes:episode>{e['number']}</itunes:episode>
      <itunes:episodeType>full</itunes:episodeType>
      <itunes:duration>{e['duration']}</itunes:duration>
      <itunes:summary>{escape(e['summary'])}</itunes:summary>
      <description>{escape(n)}</description>
      <content:encoded><![CDATA[{n}]]></content:encoded>
      <enclosure url="{BASE}/{e['file']}" length="{e['length']}" type="audio/mpeg"/>
    </item>""")

feed = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
     xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>{escape(TITLE)}</title>
    <link>{BASE}/</link>
    <language>he</language>
    <description>{escape(DESC)}</description>
    <itunes:author>NotebookLM</itunes:author>
    <itunes:summary>{escape(DESC)}</itunes:summary>
    <itunes:type>serial</itunes:type>
    <itunes:category text="Education"/>
    <itunes:explicit>false</itunes:explicit>
{chr(10).join(items)}
  </channel>
</rss>
"""
(repo / "feed.xml").write_text(feed)

rows = "".join(
    f'<li><h3>{html.escape(e["title"])} <small>({e["duration"]})</small></h3>{notes(e)}'
    f'<audio controls preload="none" src="{e["file"]}"></audio></li>' for e in eps)
(repo / "index.html").write_text(f"""<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>{html.escape(TITLE)}</title>
<link rel="alternate" type="application/rss+xml" href="feed.xml">
<style>body{{font-family:system-ui,sans-serif;max-width:46rem;margin:2rem auto;padding:0 1rem;line-height:1.5}}
ul{{padding-inline-start:1.2rem}} audio{{width:100%}} li h3{{margin-bottom:.2rem}}</style></head>
<body><h1>{html.escape(TITLE)}</h1><p>{html.escape(DESC)}</p>
<p>RSS: <a href="feed.xml">{BASE}/feed.xml</a></p><ol style="list-style:none;padding:0">{rows}</ol></body></html>
""")
print(f"wrote feed.xml with {len(eps)} episodes")
