"""Load YouTube or user-supplied captions as transcript documents."""
import re
import urllib.request
from html import unescape
import logging
from typing import List
from urllib.parse import parse_qs, urlparse

from langchain_core.documents import Document
from langchain_community.document_loaders.base import BaseLoader

logger = logging.getLogger(__name__)


def extract_video_id(url_or_id: str) -> str:
    """Accepts a full YouTube URL or a bare video ID and returns the video ID."""
    value = url_or_id.strip()
    if re.fullmatch(r"[0-9A-Za-z_-]{11}", value):
        return value

    # Accept links copied from watch, shorts, live, embed, mobile, and youtu.be.
    parsed = urlparse(value if "://" in value else f"https://{value}")
    hostname = (parsed.hostname or "").lower().removeprefix("www.")
    if hostname == "youtu.be":
        candidate = parsed.path.strip("/").split("/")[0]
    elif hostname == "youtube.com" or hostname.endswith(".youtube.com"):
        query_id = parse_qs(parsed.query).get("v", [""])[0]
        path_parts = [part for part in parsed.path.split("/") if part]
        candidate = query_id
        if not candidate and len(path_parts) >= 2 and path_parts[0] in {"embed", "shorts", "live", "v"}:
            candidate = path_parts[1]
    else:
        candidate = ""

    if re.fullmatch(r"[0-9A-Za-z_-]{11}", candidate):
        return candidate
    raise ValueError("Could not extract a valid YouTube video ID from input.")


CAPTION_LIMIT = 500_000

_CLOCK = r"\d{1,}:\d{2}(?::\d{2})?(?:[.,]\d{1,3})?"
_CUE = re.compile(rf"^({_CLOCK})\s+-->\s+({_CLOCK})(?:\s.*)?$")
_STAMP = re.compile(rf"^\[({_CLOCK})\]\s*(.+)$")


def _seconds(clock: str) -> float:
    total = 0.0
    for field in clock.replace(",", ".").split(":"):
        total = 60 * total + float(field)
    return total


def _caption_text(text: str) -> str:
    return unescape(re.sub(r"<[^>]*>", "", text)).strip()


def parse_captions(content: str) -> tuple[str, list[dict]]:
    """Read WebVTT, SubRip, or timestamped plain text without losing cue offsets."""
    content = content.lstrip("\ufeff").strip()
    segments = []
    lines = iter(content.splitlines())
    for line in lines:
        cue = _CUE.fullmatch(line.strip())
        stamp = _STAMP.fullmatch(line.strip())
        if cue:
            start, end = map(_seconds, cue.groups())
            cue_lines = []
            for text in lines:
                if not text.strip():
                    break
                cue_lines.append(text.strip())
            text = _caption_text(" ".join(cue_lines))
            if text:
                segments.append({"text": text, "start": start, "duration": max(0, end - start)})
        elif stamp:
            start, text = stamp.groups()
            text = _caption_text(text)
            if text:
                segments.append({"text": text, "start": _seconds(start), "duration": 0})

    if segments:
        segments.sort(key=lambda segment: segment["start"])
        return " ".join(segment["text"] for segment in segments), segments

    if not content or content.startswith("WEBVTT") or "-->" in content:
        raise ValueError("No readable captions found. Choose a valid .vtt, .srt, or .txt file.")
    return content, []


class YouTubeTranscriptLoader(BaseLoader):
    def __init__(self, video_url: str, languages: list[str] | None = None):
        self.video_id = extract_video_id(video_url)
        self.languages = languages or ["en"]

    def _fetch_youtube(self) -> tuple[str, list[dict]]:
        from requests import Session
        from youtube_transcript_api import YouTubeTranscriptApi
        from youtube_transcript_api._errors import NoTranscriptFound

        class TranscriptSession(Session):
            def request(self, method, url, **kwargs):
                kwargs.setdefault("timeout", 8)
                return super().request(method, url, **kwargs)

        with TranscriptSession() as client:
            api = YouTubeTranscriptApi(http_client=client)
            transcripts = api.list(self.video_id)
            try:
                selected = transcripts.find_transcript(self.languages)
            except NoTranscriptFound:
                selected = next(iter(transcripts))
            transcript = selected.fetch()
        segments = [
            {"text": line.text.strip(), "start": line.start, "duration": line.duration}
            for line in transcript
            if line.text.strip()
        ]
        text = " ".join(segment["text"] for segment in segments)
        if not text:
            raise ValueError("YouTube returned an empty transcript.")
        return text, segments

    def _fetch_fallback(self) -> tuple[str, list[dict]]:
        url = f"https://youtube-transcript.ai/transcript/{self.video_id}.txt"
        request = urllib.request.Request(url, headers={"Accept": "text/plain", "User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(request, timeout=10) as response:
            if response.headers.get_content_type() != "text/plain":
                raise ValueError("Unexpected transcript response format.")
            content = response.read(CAPTION_LIMIT + 1)
        if len(content) > CAPTION_LIMIT:
            raise ValueError("Transcript exceeds the maximum supported size.")
        text, segments = parse_captions(content.decode("utf-8-sig"))
        if not segments:
            raise ValueError("Fallback response did not contain caption cues.")
        return text, segments

    def load(self, captions: str | None = None) -> List[Document]:
        if captions is not None:
            text, segments = parse_captions(captions)
        else:
            try:
                text, segments = self._fetch_youtube()
            except Exception as error:
                logger.warning("YouTube caption request failed for %s: %s", self.video_id, type(error).__name__)
                try:
                    text, segments = self._fetch_fallback()
                except Exception as fallback_error:
                    logger.warning("Fallback captions unavailable for %s: %s", self.video_id, type(fallback_error).__name__)
                    raise ValueError(
                        "Captions could not be fetched for this video. Try another video or attach a .vtt, .srt, or .txt transcript."
                    ) from fallback_error
        if len(text) > CAPTION_LIMIT:
            raise ValueError("Transcript exceeds the maximum supported size.")
        return [Document(
            page_content=text,
            metadata={
                "source": f"https://www.youtube.com/watch?v={self.video_id}",
                "video_id": self.video_id,
                "num_transcript_segments": len(segments),
                "segments": segments,
            },
        )]
