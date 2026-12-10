import { NextRequest, NextResponse } from 'next/server';
import { ThinkingLevel, type Content } from '@google/genai';
import { AGENT_BACKENDS, getAgentBackend } from '@/lib/agent-commands';
import {
  ai,
  buildJarvisSystemInstruction,
  buildJarvisTools,
  callWithRetry,
  formatGeminiError,
} from '@/lib/gemini';
import { taskStore } from '@/lib/task-store';
import { executeJarvisToolCall } from '@/lib/tool-executor';
import type { AgentBackendId, BackgroundTask } from '@/lib/types';

interface ChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      message?: string;
      history?: ChatHistoryItem[];
      hostId?: string;
      agentId?: AgentBackendId;
    };

    const userMessage = (body.message || '').trim();
    if (!userMessage) {
      return NextResponse.json(
        { error: 'Message cannot be empty.' },
        { status: 400 }
      );
    }

    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json(
        {
          error:
            'GEMINI_API_KEY is not configured. Open Settings > Secrets to attach an API key.',
        },
        { status: 503 }
      );
    }

    const hostId = body.hostId || taskStore.activeHostId;
    const agentId = body.agentId || taskStore.activeAgentId;
    const hosts = taskStore.listHosts();
    const activeHost = taskStore.getHost(hostId) || hosts[0];
    const activeAgent = getAgentBackend(agentId) || AGENT_BACKENDS[0];

    const systemInstruction = buildJarvisSystemInstruction({
      activeHost,
      activeAgent,
      hosts,
      recentTasks: taskStore.listTasks(),
    });

    const contents: Content[] = [];
    for (const item of (body.history || []).slice(-12)) {
      if (!item?.text?.trim()) continue;
      contents.push({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: item.text }],
      });
    }
    contents.push({
      role: 'user',
      parts: [{ text: userMessage }],
    });

    const tools = [{ functionDeclarations: buildJarvisTools(false) }];
    const dispatchedTasks: BackgroundTask[] = [];

    let finalReply = '';

    for (let step = 0; step < 4; step++) {
      const response = await callWithRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction,
            tools,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          },
        })
      );

      const candidateContent = response.candidates?.[0]?.content;
      if (candidateContent) {
        contents.push(candidateContent);
      }

      const calls = response.functionCalls;
      if (!calls || calls.length === 0) {
        finalReply =
          response.text?.trim() ||
          'Understood. Let me know what you would like to work on next.';
        break;
      }

      const responseParts: Array<{
        functionResponse: {
          id?: string;
          name: string;
          response: Record<string, unknown>;
        };
      }> = [];

      for (const call of calls) {
        const outcome = await executeJarvisToolCall(
          call.name || '',
          (call.args || {}) as Record<string, unknown>,
          { hostId: activeHost.id, agentId: activeAgent.id }
        );
        if (outcome.dispatchedTask) {
          dispatchedTasks.push(outcome.dispatchedTask);
        }
        responseParts.push({
          functionResponse: {
            id: call.id,
            name: call.name || '',
            response: outcome.response,
          },
        });
      }

      contents.push({
        role: 'user',
        parts: responseParts,
      });
    }

    if (!finalReply) {
      finalReply =
        dispatchedTasks.length > 0
          ? `Dispatched ${dispatchedTasks[0].title} in the background on ${dispatchedTasks[0].hostName}.`
          : 'Done.';
    }

    return NextResponse.json({
      reply: finalReply,
      dispatchedTasks,
    });
  } catch (err) {
    return NextResponse.json(
      { error: formatGeminiError(err) },
      { status: 500 }
    );
  }
}
