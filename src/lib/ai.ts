import { AppSettings, TaskActionPayload } from '../types';

export interface SimpleTurn {
  role: 'user' | 'assistant';
  content: string;
}

export async function callAIProvider(
  settings: AppSettings,
  turns: SimpleTurn[],
  systemPrompt: string,
  signal?: AbortSignal
): Promise<string> {
  if (settings.aiProvider === 'gemini') {
    return callGeminiRest(settings, turns, systemPrompt, signal);
  }
  return callOpenAICompatible(settings, turns, systemPrompt, signal);
}

async function callGeminiRest(
  settings: AppSettings,
  turns: SimpleTurn[],
  systemPrompt: string,
  signal?: AbortSignal
): Promise<string> {
  const apiKey = settings.geminiApiKey.trim();
  const model = settings.geminiModel.trim() || 'gemini-helium';
  if (!apiKey) {
    throw new Error("Google Gemini API kaliti kiritilmagan. Sozlamalarni ochib kalitni saqlang.");
  }

  const normalizedContents: Array<{ role: 'user' | 'model'; parts: Array<{ text: string }> }> = [];
  for (const turn of turns) {
    const geminiRole = turn.role === 'assistant' ? 'model' : 'user';
    const text = turn.content.trim();
    if (!text) continue;
    const prev = normalizedContents[normalizedContents.length - 1];
    if (prev && prev.role === geminiRole) {
      prev.parts[0].text += `\n\n${text}`;
    } else {
      normalizedContents.push({ role: geminiRole, parts: [{ text }] });
    }
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  const response = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      system_instruction: {
        parts: [{ text: systemPrompt }],
      },
      contents: normalizedContents,
    }),
  });

  const rawText = await response.text();
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string } };
      if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      if (rawText) detail = rawText.slice(0, 240);
    }
    throw new Error(`Gemini API xatoligi (${response.status}): ${detail}`);
  }

  const data = JSON.parse(rawText) as {
    candidates?: Array<{
      content?: {
        parts?: Array<{ text?: string }>;
      };
    }>;
  };

  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((p) => p.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new Error("Gemini API bo'sh javob qaytardi.");
  }
  return text;
}

async function callOpenAICompatible(
  settings: AppSettings,
  turns: SimpleTurn[],
  systemPrompt: string,
  signal?: AbortSignal
): Promise<string> {
  const apiKey = settings.openaiApiKey.trim();
  const baseUrl = settings.openaiBaseUrl.trim().replace(/\/+$/, '');
  const model = settings.openaiModel.trim();

  if (!apiKey || !baseUrl || !model) {
    throw new Error(
      "OpenAI-mos endpoint, model nomi va API kalitini Sozlamalarda to'liq kiriting."
    );
  }

  const endpoint = baseUrl.endsWith('/chat/completions') ? baseUrl : `${baseUrl}/chat/completions`;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${apiKey}`,
  };

  if (baseUrl.includes('openrouter.ai')) {
    headers['HTTP-Referer'] = window.location.origin;
    headers['X-Title'] = 'Ufq Supercomputer Bridge';
  }

  const messages = [
    { role: 'system', content: systemPrompt },
    ...turns
      .filter((t) => t.content.trim().length > 0)
      .map((t) => ({ role: t.role, content: t.content })),
  ];

  const response = await fetch(endpoint, {
    method: 'POST',
    signal,
    headers,
    body: JSON.stringify({
      model,
      messages,
    }),
  });

  const rawText = await response.text();
  if (!response.ok) {
    let detail = response.statusText;
    try {
      const parsed = JSON.parse(rawText) as { error?: { message?: string } | string };
      if (typeof parsed.error === 'string') detail = parsed.error;
      else if (parsed.error?.message) detail = parsed.error.message;
    } catch {
      if (rawText) detail = rawText.slice(0, 240);
    }
    throw new Error(`AI API xatoligi (${response.status}): ${detail}`);
  }

  const data = JSON.parse(rawText) as {
    choices?: Array<{
      message?: {
        content?: string;
      };
    }>;
  };

  const text = data.choices?.[0]?.message?.content?.trim() || '';
  if (!text) {
    throw new Error("AI provayderi bo'sh javob qaytardi.");
  }
  return text;
}

export function sanitizeTaskName(raw: string): string {
  const cleaned = (raw || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');

  const withPrefix = cleaned.startsWith('ai-task-') ? cleaned : `ai-task-${cleaned || Math.floor(Date.now() / 1000)}`;
  const sliced = withPrefix.slice(0, 40).replace(/-$/, '');
  if (sliced === 'ai-task') {
    return `ai-task-${Math.floor(Date.now() / 1000)}`;
  }
  return sliced;
}

export function sanitizeScriptFilename(raw: string): string {
  const cleaned = (raw || 'main.py').trim().replace(/^\/+/, '').replace(/\.\./g, '');
  if (!cleaned || cleaned.startsWith('.github')) return 'main.py';
  return cleaned;
}

export function ensureWorkflowTimeout(yaml: string): string {
  const trimmed = (yaml || '').trim();
  if (!trimmed) return '';
  if (/^\s*timeout-minutes\s*:/m.test(trimmed)) {
    return `${trimmed}\n`;
  }
  // Insert timeout-minutes: 30 right after each runs-on line
  const updated = trimmed.replace(
    /^(\s*)(runs-on\s*:.*)$/gm,
    '$1$2\n$1timeout-minutes: 30'
  );
  return `${updated}\n`;
}

export function extractTaskPayload(rawText: string): {
  displayText: string;
  payload: TaskActionPayload | null;
} {
  const fenceRegex = /```(?:json-task|json)\s*\n([\s\S]*?)```/gi;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(rawText)) !== null) {
    const candidate = match[1].trim();
    if (!candidate.includes('"run_task"')) continue;
    try {
      const parsed = JSON.parse(candidate) as Partial<TaskActionPayload>;
      if (
        parsed.action === 'run_task' &&
        typeof parsed.workflow_yaml === 'string' &&
        typeof parsed.script_code === 'string'
      ) {
        const displayText = (
          rawText.slice(0, match.index) + rawText.slice(match.index + match[0].length)
        ).trim();

        return {
          displayText:
            displayText ||
            parsed.summary_uz ||
            "Vazifani Ubuntu superkompyuterida bajarishga tayyorladim.",
          payload: {
            action: 'run_task',
            task_name: sanitizeTaskName(parsed.task_name || `ai-task-${Math.floor(Date.now() / 1000)}`),
            summary_uz: parsed.summary_uz || "Vazifa bajarilmoqda",
            script_filename: sanitizeScriptFilename(parsed.script_filename || 'main.py'),
            script_code: parsed.script_code,
            workflow_yaml: ensureWorkflowTimeout(parsed.workflow_yaml),
            fix_summary: typeof parsed.fix_summary === 'string' ? parsed.fix_summary : undefined,
          },
        };
      }
    } catch {
      // Keep scanning in case there is another valid block
    }
  }

  return { displayText: rawText.trim(), payload: null };
}
