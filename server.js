import express from "express";
import Anthropic from "@anthropic-ai/sdk";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
});

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

app.post("/api/boating-report", async (req, res) => {
  const { zipCode } = req.body;

  if (!zipCode || !/^\d{5}$/.test(zipCode)) {
    return res.status(400).json({ error: "Please provide a valid 5-digit zip code." });
  }

  // Set up SSE for streaming
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders();

  const today = new Date();
  const days = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + i);
    days.push(d.toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" }));
  }

  const prompt = `You are an enthusiastic, fun-loving boating and fishing guide who writes amazing boating reports.
A user is planning to go boating near zip code ${zipCode}.

Write a boating report for the NEXT THREE DAYS (${days[0]}, ${days[1]}, and ${days[2]}) that is:
- Written in a fun, upbeat, and engaging tone
- 800 words or less total
- Formatted with clear sections using markdown headers

The report MUST include ALL of the following sections:

## 🌊 3-Day Marine Weather Forecast
Cover all three days (${days[0]}, ${days[1]}, ${days[2]}) with realistic weather conditions for the region near zip code ${zipCode}. Include wind speed/direction, wave heights, visibility, and any weather advisories. Make it feel real and location-specific.

## 🎣 Local Fishing Report
Name exactly 3 fish that are currently in season for this region and time of year. For EACH fish include:
- Species name (common and scientific)
- Why they're biting right now
- Slot limit (minimum and/or maximum size that can be kept)
- Bag limit (number you can keep per day)

## 🍽️ On-the-Water Restaurant Pick
Recommend ONE waterfront or marina restaurant near zip code ${zipCode}. Include:
- Restaurant name (make it sound real and plausible for the area)
- Brief description of the vibe
- ONE fan-favorite entree with a mouthwatering description

## 🎵 Boating Playlist Song of the Day
Suggest ONE perfect song to add to their boating playlist. Include:
- Song title and artist
- Why it's the perfect track for this boating adventure
- A fun "vibe rating" out of 10 anchors (⚓)

Keep it upbeat, fun, and make the reader excited to get out on the water! Use emojis generously throughout.`;

  try {
    const stream = client.messages.stream({
      model: "claude-opus-4-6",
      max_tokens: 1500,
      messages: [{ role: "user", content: prompt }],
    });

    for await (const event of stream) {
      if (
        event.type === "content_block_delta" &&
        event.delta.type === "text_delta"
      ) {
        res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
      }
    }

    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (error) {
    console.error("Claude API error:", error);
    const errMsg =
      error instanceof Anthropic.AuthenticationError
        ? "Invalid API key. Please check your ANTHROPIC_API_KEY environment variable."
        : error instanceof Anthropic.RateLimitError
        ? "Rate limit reached. Please try again in a moment."
        : "Unable to generate report. Please try again.";
    res.write(`data: ${JSON.stringify({ error: errMsg })}\n\n`);
    res.end();
  }
});

app.listen(PORT, () => {
  console.log(`⚓ Boating Report Generator running at http://localhost:${PORT}`);
});
