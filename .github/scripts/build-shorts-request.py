#!/usr/bin/env python3
"""Build the Shorts preview request used by production E2E."""
import json
import sys

output_path, source_url, end_value = sys.argv[1:4]
end = float(end_value)
subtitle_text = sys.argv[4] if len(sys.argv) > 4 else "नमस्कार! आपल्या चॅनेलमध्ये स्वागत आहे."
if end <= 1.0:
    raise SystemExit(f"Synthetic render is too short for a Shorts preview: {end}")
total_ms = int(round(end * 1000))
seconds, millis = divmod(total_ms, 1000)
payload = {
    "sourceVideoUrl": source_url,
    "startSeconds": 0,
    "endSeconds": end,
    "subtitlesSrt": f"1\n00:00:00,000 --> 00:00:{seconds:02d},{millis:03d}\nनमस्कार! आपल्या चॅनेलमध्ये स्वागत आहे.\n",
}
with open(output_path, "w", encoding="utf-8") as output:
    json.dump(payload, output, ensure_ascii=False)
