import React from "react";

export default function Sidebar({
  videoUrl,
  setVideoUrl,
  onLoad,
  loading,
  canLoad,
  captionFile,
  setCaptionFile,
  pastedCaptions,
  setPastedCaptions,
  session,
  onClearMemory,
  seek,
}) {
  const [showPlayer, setShowPlayer] = React.useState(true);

  React.useEffect(() => {
    if (seek) setShowPlayer(true);
  }, [seek]);

  const playerUrl = session && "https://www.youtube-nocookie.com/embed/" + session.video_id
    + (seek ? "?start=" + Math.floor(seek.seconds) + "&autoplay=1" : "");

  return (
    <section className="bg-white tech-border p-6 rounded shadow-sm">
      {/* Header */}
      <div className="flex items-center justify-between mb-4">
        <h2 className="font-headline-md text-headline-md flex items-center gap-2 text-primary">
          <span className="material-symbols-outlined text-primary">link</span> SOURCE
        </h2>
        <span className="bg-secondary-fixed text-secondary px-2 py-0.5 font-label-technical text-[10px] rounded border border-secondary uppercase font-semibold">
          Live
        </span>
      </div>

      {/* Input & Action */}
      <div className="space-y-4">
        <div>
          <label htmlFor="video-url" className="block font-label-technical text-label-technical mb-2 text-on-surface-variant text-xs uppercase font-semibold">
            YouTube link
          </label>
          <div className="source-url-row">
            <input
              id="video-url"
              className="w-full bg-surface-container-low border border-outline px-4 py-3 font-label-technical text-xs text-primary focus:border-primary focus:ring-0 outline-none rounded"
              type="text"
              placeholder="PASTE YOUTUBE LINK..."
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
            />
            <span className="source-url-label">Direct URL</span>
          </div>
        </div>

        <details open={session?.caption_error ? true : undefined} className="text-xs text-on-surface-variant">
          <summary className="cursor-pointer">Attach captions (optional)</summary>
          <input
            className="mt-2 block w-full"
            aria-label="Caption file"
            type="file"
            accept=".vtt,.srt,.txt"
            disabled={loading}
            onChange={(event) => setCaptionFile(event.target.files[0] || null)}
          />
          <p className="mt-1">{captionFile?.name || "VTT, SRT, or TXT up to 500 KB."}</p>
          <label className="mt-2 block" htmlFor="pasted-captions">Or paste captions from YouTube’s Show transcript panel</label>
          <textarea
            id="pasted-captions"
            className="mt-1 w-full rounded border-outline bg-surface-container-low text-xs"
            rows={3}
            maxLength={500_000}
            disabled={loading || Boolean(captionFile)}
            value={pastedCaptions}
            onChange={(event) => setPastedCaptions(event.target.value)}
          />
        </details>

        <button
          className="w-full bg-primary text-on-primary font-button-text text-xs uppercase py-3 rounded border-2 border-primary hover:opacity-95 transition-all font-bold disabled:opacity-30 disabled:cursor-not-allowed"
          onClick={onLoad}
          disabled={loading || !canLoad || !videoUrl.trim()}
        >
          {loading ? "Indexing Transcript…" : "Inspect ↗"}
        </button>

        {/* Session Card Info */}
        {session && session.video_id !== "temp-chat" && (
          <div className="space-y-4 pt-2">
            <div className="aspect-video bg-black relative overflow-hidden rounded tech-border group">
              {session.video_id && session.video_id !== "temp-chat" && showPlayer ? (
                <iframe
                  id="yt-player-iframe"
                  className="w-full h-full border-0"
                  src={playerUrl}
                  key={seek?.id || session.video_id}
                  title={session.title || "YouTube Player"}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <img
                  className="w-full h-full object-cover grayscale-[0.1]"
                  src={`https://img.youtube.com/vi/${session.video_id}/mqdefault.jpg`}
                  alt="Video thumbnail"
                />
              )}
              {session.video_id !== "temp-chat" && (
                <button
                  type="button"
                  onClick={() => setShowPlayer(!showPlayer)}
                  className="absolute bottom-2 right-2 bg-black/75 hover:bg-primary text-white text-[9px] font-label-technical px-2 py-0.5 rounded transition-colors uppercase cursor-pointer"
                  title="Toggle player and thumbnail"
                >
                  {showPlayer ? "Thumbnail" : "Player"}
                </button>
              )}
            </div>

            <div className="source-details">
              <div className="source-detail-kicker">YouTube · Published stream</div>
              <h3>{session.title || "Loaded YouTube source"}</h3>
              <p>{session.caption_error ? "Add captions to start searching this video." : "Transcript context indexed and ready for analysis."}</p>
              <div className="source-detail-stats">
                <span>Transcript Embeddings <b>{session.num_chunks}</b></span>
                <span>Captions <b>{session.caption_error ? "Needed" : "Ready"}</b></span>
              </div>
              <div className="source-detail-line">
                <span>Source ID: {session.video_id}</span>
                <span>Active</span>
              </div>
            </div>
            
            <dl className="grid grid-cols-3 gap-2 text-center font-label-technical text-[9px] tracking-tighter">
              <div className="p-2 bg-surface-container-low rounded border border-outline">
                <dt className="text-secondary font-black uppercase mb-1">Video ID</dt>
                <dd className="text-primary font-bold">{session.video_id}</dd>
              </div>
              <div className="p-2 bg-surface-container-low rounded border border-outline">
                <dt className="text-primary font-black uppercase mb-1">Chunks</dt>
                <dd className="text-primary font-bold">{session.num_chunks}</dd>
              </div>
              <div className="p-2 bg-surface-container-low rounded border border-outline">
                <dt className="text-tertiary font-black uppercase mb-1">Session</dt>
                <dd className="text-primary font-bold">{session.session_id.slice(0, 6)}</dd>
              </div>
            </dl>

            <button
              onClick={onClearMemory}
              className="w-full py-2.5 border-2 border-secondary text-secondary font-bold uppercase rounded text-xs hover:bg-secondary hover:text-on-secondary transition-all"
            >
              Clear Memory
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
