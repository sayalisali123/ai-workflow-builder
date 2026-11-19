import { NextRequest, NextResponse } from "next/server"
import Groq from "groq-sdk"

const groq = new Groq({
  apiKey: process.env.GROQ_API_KEY,
})

export async function POST(request: NextRequest) {
  try {
    const body = await request.json()

    const {
      model,
      systemPrompt,
      input,
      temperature,
      outputFormat,
    } = body

    if (!systemPrompt) {
      return NextResponse.json(
        { error: "System prompt is required." },
        { status: 400 }
      )
    }

    if (!input) {
      return NextResponse.json(
        { error: "Input is required." },
        { status: 400 }
      )
    }

    const selectedModel = model || "llama-3.3-70b-versatile"

    const completion = await groq.chat.completions.create({
      model: selectedModel,
      temperature:
        typeof temperature === "number" ? temperature : 0.3,
      messages: [
        {
          role: "system",
          content: systemPrompt,
        },
        {
          role: "user",
          content: input,
        },
      ],
      ...(outputFormat === "json"
        ? {
            response_format: {
              type: "json_object",
            },
          }
        : {}),
    })

    const output =
      completion.choices[0]?.message?.content || ""

    return NextResponse.json({
      success: true,
      output,
      model: selectedModel,
    })
  } catch (error) {
    console.error("Groq execution error:", error)

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to execute AI agent.",
      },
      { status: 500 }
    )
  }
}