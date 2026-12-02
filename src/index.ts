#!/usr/bin/env node

/**
 * MCP YouTube Intelligence — MCP server for extracting structured intelligence
 * from YouTube channels and videos.
 *
 * Tools:
 *   analyze_channel  — Extract transcripts, topics, and competitive signals from a channel
 */

import { createRequire } from "module";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { analyzeChannel } from "./analyze_channel.js";
import { getCliOutput } from "./cli.js";

const require = createRequire(import.meta.url);
const { version: packageVersion } = require("../package.json") as { version: string };

const cliOutput = getCliOutput(process.argv, packageVersion);
if (cliOutput !== null) {
  console.log(cliOutput);
  process.exit(0);
}

const server = new McpServer({
  name: "mcp-youtube-intelligence",
  version: packageVersion,
});

server.registerTool(
  "analyze_channel",
  {
    title: "Analyze YouTube Channel",
    description: "Analyze a YouTube channel and return a JSON object with: channel_id, channel_title, channel_url, sample_video_ids[], videos_analyzed (count of videos fetched from playlist), transcripts_available (count with actual caption content), topics[] (top keyword frequencies across all transcripts; plain English words only, so a non-English transcript yields few or no keywords — use topics_structured for those), topics_structured[] (per-video semantic analysis — each entry has video_id/theme/entities[]/tags[]), note (which analysis mode ran — and why when Gemini was configured but failed, no video returned a transcript, or Gemini gave no result for some of the transcripts, which leaves topics_structured incomplete; an exhausted Gemini daily quota is named there with when to retry), and optional output_path (local artifact path). Requires YOUTUBE_API_KEY and APIFY_TOKEN; set GEMINI_API_KEY for topics_structured semantic analysis (falls back to keyword-only when absent). Supported channel inputs: @handle (e.g. @fireship; non-Latin handles such as @фокусхплаза work, also percent-encoded in a URL), youtube.com/@handle URL, /channel/UC... URL, bare 24-char UCxxxxxx ID, or legacy /user/ URLs (exact lookup) and /c/ URLs (found by YouTube search, which takes the first matching channel and costs 100 API quota units, so prefer the @handle when you know it).",
    inputSchema: {
      channel_url: z.string().describe("YouTube channel URL or @handle (e.g. @fireship, https://www.youtube.com/@fireship, UCxxxxxxx)"),
      max_videos: z.number().int().min(1).max(50).optional().default(5).describe("Number of recent videos to analyze (default 5, max 50)"),
    },
    annotations: {
      // Writes a local JSON artifact as a side effect, so not strictly read-only —
      // but that write is purely additive (a new timestamped file) and every run
      // hits live, rate-limited external APIs, so results are not idempotent.
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
      openWorldHint: true,
    },
  },
  async ({ channel_url, max_videos }) => {
    try {
      const result = await analyzeChannel(channel_url, max_videos);
      return {
        content: [
          {
            type: "text" as const,
            text: JSON.stringify(result, null, 2),
          },
        ],
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [
          {
            type: "text" as const,
            text: `Error analyzing channel "${channel_url}": ${message}`,
          },
        ],
        isError: true,
      };
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
