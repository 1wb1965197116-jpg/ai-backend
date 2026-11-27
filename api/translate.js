export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";
  if (!text) return res.status(400).json({ error: "No text provided." });
  if (text.length > 12000) return res.status(413).json({ error: "Text must be under 12,000 characters." });
  if (!process.env.OPENAI_API_KEY) return res.status(503).json({ error: "OPENAI_API_KEY is not configured." });

  try {
    const aiResponse = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + process.env.OPENAI_API_KEY
      },
      body: JSON.stringify({
        model: process.env.OPENAI_MODEL || "gpt-4o-mini",
        max_tokens: 1800,
        messages: [
          { role: "system", content: "Translate the supplied text into English only. Preserve meaning, names, numbers, and formatting. Return only the translation." },
          { role: "user", content: text }
        ]
      })
    });
    const aiData = await aiResponse.json().catch(() => ({}));
    if (!aiResponse.ok) return res.status(502).json({ error: aiData?.error?.message || "AI provider request failed." });
    const translated = aiData?.choices?.[0]?.message?.content;
    if (typeof translated !== "string") return res.status(502).json({ error: "AI provider returned an unexpected response." });

    const supabaseUrl = process.env.SUPABASE_URL;
    const supabaseKey = process.env.SUPABASE_KEY;
    if (supabaseUrl && supabaseKey) {
      try {
        await fetch(supabaseUrl.replace(/\/$/, "") + "/rest/v1/translations", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: supabaseKey,
            Authorization: "Bearer " + supabaseKey,
            Prefer: "return=minimal"
          },
          body: JSON.stringify({ original: text, translated, source: "vercel" })
        });
      } catch (error) {
        console.error("Optional translation history save failed:", error.message);
      }
    }

    return res.status(200).json({ translated });
  } catch (error) {
    console.error("Translation request failed:", error.message);
    return res.status(502).json({ error: "Unable to complete translation." });
  }
}
