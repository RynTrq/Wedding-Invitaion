"""Generate the phone frame index with PyAV after replacing any phone H.264 clip."""

import json
from pathlib import Path

import av


def index_clip(path):
    with av.open(str(path)) as container:
        stream = container.streams.video[0]
        description = stream.codec_context.extradata
        if stream.codec_context.name != "h264" or stream.average_rate != 50:
            raise ValueError(f"Expected a 50 fps H.264 clip: {path}")

        groups = []
        samples = []
        for packet in container.demux(stream):
            if not packet.size:
                continue
            if packet.is_keyframe and len(samples) >= 16:
                groups.append(samples)
                samples = []
            index = round(packet.pts * stream.time_base * 50)
            samples.append((packet.pos, packet.size, index, int(packet.is_keyframe)))

        if samples:
            groups.append(samples)

    output = []
    for group in groups:
        start = group[0][0]
        end = max(position + size for position, size, _, _ in group) - 1
        output.append([start, end, [
            [position - start, size, index, key] for position, size, index, key in group
        ]])
    codec = "avc1." + description[1:4].hex()
    return [codec, list(description), output]


assets = Path(__file__).resolve().parents[1] / "assets"
entries = {}
for label in ("entrance", "hall"):
    for file in sorted(assets.glob(f"{label}.phone.*.mp4")):
        if ".hevc." not in file.name:
            entries[file.name] = index_clip(file)
(assets / "phone-frames.json").write_text(json.dumps(entries, separators=(",", ":")) + "\n")
