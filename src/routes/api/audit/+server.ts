import { json } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import OpenAI from 'openai';
import { OPENAI_API_KEY } from '$env/static/private';

const openai = new OpenAI({
  apiKey: OPENAI_API_KEY || ''
});

const SYSTEM_PROMPT = `
You are a meticulous Senior UI/UX Designer and Frontend Engineer.
Your task is to review the provided web interface screenshot and identify genuine areas for visual polish, focusing on alignment, spacing inconsistencies, visual hierarchy, and contrast.

CALIBRATION RULES:
1. Be observant, but pragmatic. We want to catch UI friction (e.g., a button not perfectly aligned with an input, text contrast that is slightly too low, padding that is inconsistent between sibling cards, or poor typographic hierarchy).
2. Do NOT flag intentional negative space or subjective brand choices as errors.
3. Aim to find 1 to 4 valid, actionable improvements on standard web pages. Only return an empty array if the page is a flawless, pixel-perfect masterpiece.
4. Provide precise bounding box percentages (0-100%).

Return your response strictly matching the following JSON schema:
{
  "auditResults": [
    {
      "id": "string",
      "category": "Alignment" | "Contrast" | "Typography" | "Spacing",
      "description": "A brief description of the visual friction.",
      "severity": "low" | "medium" | "high",
      "boundingBox": {
        "ymin": number,
        "xmin": number,
        "ymax": number,
        "xmax": number
      },
      "suggestedFix": "A one-sentence practical fix.",
      "proposedCode": "The specific CSS or utility classes to apply."
    }
  ]
}
`;

export async function POST({ request }: RequestEvent) {
  if (!OPENAI_API_KEY) {
    return json({ error: 'OpenAI API key is missing from your .env file.' }, { status: 500 });
  }

  try {
    const data = await request.formData();
    const imageFile = data.get('image');

    if (!imageFile || !(imageFile instanceof Blob)) {
      return json({ error: 'No valid image provided' }, { status: 400 });
    }

    const buffer = await imageFile.arrayBuffer();
    const base64Image = Buffer.from(buffer).toString('base64');
    const mimeType = imageFile.type;
    const dataUrl = `data:${mimeType};base64,${base64Image}`;

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content: SYSTEM_PROMPT
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Audit this UI and return the structured JSON.' },
            {
              type: 'image_url',
              image_url: {
                url: dataUrl
              }
            }
          ]
        }
      ]
    });

    const rawContent = response.choices[0].message.content;
    if (!rawContent) {
      return json({ error: 'Empty response returned from OpenAI models.' }, { status: 500 });
    }
    
    const result = JSON.parse(rawContent);
    return json(result);

  } catch (error: unknown) {
    console.error('Audit processing error:', error);
    const readableError = error instanceof Error ? error.message : 'Failed to process the image audit';
    return json({ error: readableError }, { status: 500 });
  }
}