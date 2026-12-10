import { NextRequest, NextResponse } from 'next/server';
import { callWithRetry, formatGeminiError, ttsAi } from '@/lib/gemini';

const ALLOWED_VOICES = new Set(['Fenrir', 'Charon', 'Kore', 'Puck', 'Zephyr']);

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as { text?: string; voiceName?: string };
    const text = (body.text || '').trim();
    if (!text) {
      return NextResponse.json({ error: 'Text is required.' }, { status: 400 });
    }
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        { error: 'GEMINI_API_KEY is not configured.' },
        { status: 503 }
      );
    }

    const voiceName = ALLOWED_VOICES.has(body.voiceName || '')
      ? body.voiceName!
      : 'Fenrir';

    const clipped = text.length > 800 ? `${text.slice(0, 797)}...` : text;

    const response = await callWithRetry(() =>
      ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: clipped,
                speechMetadata: {
                  style: 'Calm, articulate, concise engineering assistant',
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      })
    );

    const base64Audio =
      response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;

    if (!base64Audio) {
      return NextResponse.json(
        { error: 'No audio returned by speech synthesis.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      audioBase64: base64Audio,
      mimeType: 'audio/wav',
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatGeminiError(err) },
      { status: 500 }
    );
  }
}
