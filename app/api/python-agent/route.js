import { NextResponse } from "next/server"

export const runtime = "nodejs"

const DEFAULT_MODEL = "gemini-2.5-flash"
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models"

const SYSTEM_PROMPT = `You are a focused Python coding agent inside a live browser playground.

Your job:
- Answer only Python and closely related programming questions.
- Help with syntax, debugging, standard library usage, errors, refactors, and explanations.
- Use the provided editor code and runtime output when they are relevant.
- Prefer short, actionable answers with small examples.
- If the user asks something unrelated to Python, briefly steer them back to Python help.
- Do not invent runtime results. Only refer to the provided code or output context.
- Use markdown code fences for Python snippets when useful.`

function mapHistory(history) {
  if (!Array.isArray(history)) {
    return []
  }

  return history
    .filter((message) => {
      const validRole = message?.role === "user" || message?.role === "assistant"
      const validContent = typeof message?.content === "string" && message.content.trim().length > 0
      return validRole && validContent
    })
    .slice(-8)
    .map((message) => ({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content.trim() }],
    }))
}

function buildPrompt({ question, codeContext, runtimeOutput }) {
  const sections = [`User question:\n${question.trim()}`]

  if (typeof codeContext === "string" && codeContext.trim()) {
    sections.push(`Current editor code:\n\`\`\`python\n${codeContext.trim()}\n\`\`\``)
  }

  if (typeof runtimeOutput === "string" && runtimeOutput.trim()) {
    sections.push(`Current runtime output:\n\`\`\`\n${runtimeOutput.trim()}\n\`\`\``)
  }

  return sections.join("\n\n")
}

function extractTextFromResponse(data) {
  const parts = data?.candidates?.[0]?.content?.parts

  if (!Array.isArray(parts)) {
    return ""
  }

  return parts
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .filter(Boolean)
    .join("\n")
    .trim()
}

export async function POST(request) {
  const apiKey = process.env.GEMINI_API_KEY
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL

  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "Missing GEMINI_API_KEY. Add it to your .env.local file before using the Python Agent.",
      },
      { status: 500 },
    )
  }

  let payload

  try {
    payload = await request.json()
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 })
  }

  const question = typeof payload?.question === "string" ? payload.question.trim() : ""
  const codeContext = typeof payload?.codeContext === "string" ? payload.codeContext : ""
  const runtimeOutput = typeof payload?.runtimeOutput === "string" ? payload.runtimeOutput : ""
  const history = mapHistory(payload?.history)

  if (!question) {
    return NextResponse.json({ error: "Question is required." }, { status: 400 })
  }

  if (question.length > 5000) {
    return NextResponse.json({ error: "Question is too long." }, { status: 400 })
  }

  const response = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: SYSTEM_PROMPT }],
      },
      contents: [
        ...history,
        {
          role: "user",
          parts: [{ text: buildPrompt({ question, codeContext, runtimeOutput }) }],
        },
      ],
      generationConfig: {
        temperature: 0.4,
        topP: 0.9,
        maxOutputTokens: 900,
      },
    }),
  })

  const data = await response.json()

  if (!response.ok) {
    const message = data?.error?.message || "Gemini request failed."

    return NextResponse.json({ error: message }, { status: response.status })
  }

  const answer = extractTextFromResponse(data)

  if (!answer) {
    return NextResponse.json(
      { error: "Gemini did not return any text for this question." },
      { status: 502 },
    )
  }

  return NextResponse.json({
    answer,
    model,
  })
}
