import { json } from '@sveltejs/kit';
import type { RequestEvent } from '@sveltejs/kit';
import OpenAI from 'openai';
import { OPENAI_API_KEY } from '$env/static/private';

const openai = new OpenAI({
  apiKey: OPENAI_API_KEY || ''
});

export async function POST({ request }: RequestEvent) {
  if (!OPENAI_API_KEY) {
    return json({ error: 'API key missing' }, { status: 500 });
  }

  try {
    const { issueContext, message, history } = await request.json();

    const systemPrompt = `
      You are an elite Senior UI/UX Engineer mentoring a junior developer. 
      They are asking for help regarding a specific UI issue they are currently fixing.
      
      CURRENT ISSUE CONTEXT:
      - Category: ${issueContext.category}
      - Description: ${issueContext.description}
      - Suggested Fix: ${issueContext.suggestedFix}
      - Original Proposed Code: ${issueContext.proposedCode}
      
      RULES:
      1. Keep your answers concise, highly technical, and directly focused on their question.
      2. If they ask how to adapt the fix (e.g., "Use CSS Grid instead"), provide the updated code snippet immediately.
      3. Do not use markdown headers; keep the formatting flat and easy to read.
    `;

    const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
      { role: 'system', content: systemPrompt },
      ...history,
      { role: 'user', content: message }
    ];

    const response = await openai.chat.completions.create({
      model: 'gpt-4o',
      messages: messages,
    });

    const reply = response.choices[0].message.content;
    return json({ reply });

  } catch (error: unknown) {
    console.error('Chat processing error:', error);
    return json({ error: 'Failed to process chat message' }, { status: 500 });
  }
}