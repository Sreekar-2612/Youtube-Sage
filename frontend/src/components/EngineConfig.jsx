import React from "react";
import { providerModels } from "../api.js";

export default function EngineConfig({
  config,
  connection,
  onRetry,
  provider,
  setProvider,
  modelName,
  setModelName,
  useAgent,
  setUseAgent,
  lastLatency = 0,
  lastThroughput = 0,
}) {
  const modelOptions = providerModels(config, provider);
  const providers = config?.enabled_providers || ["groq", "huggingface"];
  const providerLabels = { gateway: "Vercel AI Gateway", groq: "Groq LPU", huggingface: "Hugging Face" };

  return (
    <section className="bg-white tech-border p-6 rounded shadow-sm border-l-4 border-l-primary">
      <h2 className="font-headline-md text-headline-md mb-4 flex items-center gap-2 text-primary">
        <span className="material-symbols-outlined">memory</span> ENGINE
      </h2>

      {connection !== "ready" && (
        <div className="mb-4 rounded border border-outline bg-surface-container-low p-3 text-sm" role="status">
          <p>
            {connection === "connecting" ? "Connecting to the video API…"
              : connection === "unconfigured" ? "The API is online. An inference provider needs to be configured."
              : "The video API is unavailable. Your YouTube link will stay here when you retry."}
          </p>
          {connection !== "connecting" && (
            <button type="button" onClick={onRetry} className="mt-2 rounded bg-primary px-3 py-2 text-white">
              Retry connection
            </button>
          )}
        </div>
      )}

      <div className="space-y-4">
        {providers.length > 1 && (
          <div className="flex gap-2" aria-label="Model provider">
            {providers.map(id => (
              <button
                key={id}
                type="button"
                aria-pressed={id === provider}
                onClick={() => setProvider(id)}
                disabled={connection !== "ready"}
                className={id === provider
                  ? "rounded bg-primary px-3 py-2 text-white"
                  : "rounded border border-outline px-3 py-2 text-on-surface"}
              >
                {providerLabels[id]}
              </button>
            ))}
          </div>
        )}

        {/* Model Dropdown */}
        <div>
          <label htmlFor="inference-model" className="block font-label-technical text-label-technical mb-2 text-on-surface-variant uppercase text-xs">
            Model Selection
          </label>
          <select
            id="inference-model"
            className="w-full bg-surface-container-low border border-outline px-4 py-3 font-label-technical text-xs text-primary focus:border-primary focus:ring-0 outline-none rounded"
            value={modelName}
            onChange={(e) => setModelName(e.target.value)}
            disabled={connection !== "ready"}
          >
            {!modelName && <option value="">Models unavailable</option>}
            {modelOptions &&
              Object.entries(modelOptions).map(([label, value]) => (
                <option key={value} value={value} className="bg-white text-primary">
                  {label}
                </option>
              ))}
          </select>
        </div>

        {/* Agent Toggle Switch */}
        <div className="flex items-center justify-between pt-2">
          <span className="font-label-technical text-xs text-on-surface-variant uppercase font-semibold">
            Agent Mode (Tool Calling)
          </span>
          <button
            type="button"
            aria-label="Agent mode"
            aria-pressed={useAgent}
            disabled={connection !== "ready" || modelName === "caption-search"}
            className={`w-12 h-6 border-2 relative cursor-pointer bg-surface-container-lowest rounded-full transition-colors duration-300 ${
              useAgent ? "border-primary" : "border-secondary"
            }`}
            onClick={() => setUseAgent(!useAgent)}
          >
            <div
              className={`absolute top-0.5 left-0.5 w-[16px] h-[16px] rounded-full transition-all duration-300 ${
                useAgent ? "translate-x-6 bg-primary" : "translate-x-0 bg-secondary"
              }`}
            ></div>
          </button>
        </div>

        <div className="engine-stats">
          <div>
            <span>Inference Latency</span>
            <strong>{lastLatency || "--"}<small>{lastLatency ? " ms" : ""}</small></strong>
            <em>Optimized TTFT</em>
          </div>
          <div>
            <span>Throughput</span>
            <strong>{lastThroughput || "--"}<small>{lastThroughput ? " tok/s" : ""}</small></strong>
            <em>Live Cluster</em>
          </div>
        </div>
      </div>
    </section>
  );
}
