import {
  InteractionStatus,
  Modality,
  ThinkingLevel,
  type LiveServerMessage,
  type Session,
} from '@google/genai';
import type { WebSocket } from 'ws';
import { AGENT_BACKENDS, getAgentBackend } from './agent-commands.ts';
import {
  buildJarvisSystemInstruction,
  buildJarvisTools,
  liveAi,
} from './gemini.ts';
import { taskStore, type TaskStoreEvent } from './task-store.ts';
import { executeJarvisToolCall } from './tool-executor.ts';
import type { AgentBackendId } from './types.ts';

interface ClientToServerMessage {
  type: 'start' | 'audio' | 'text' | 'context' | 'stop';
  audio?: string;
  text?: string;
  voiceName?: string;
  hostId?: string;
  agentId?: AgentBackendId;
}

function sendJson(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === ws.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export function attachJarvisLiveSession(clientWs: WebSocket): void {
  let session: Session | null = null;
  let activeHostId = taskStore.activeHostId;
  let activeAgentId: AgentBackendId = taskStore.activeAgentId;
  let closed = false;

  const buildInstruction = () => {
    const hosts = taskStore.listHosts();
    const activeHost =
      taskStore.getHost(activeHostId) ||
      hosts[0];
    const activeAgent =
      getAgentBackend(activeAgentId) || AGENT_BACKENDS[0];
    return buildJarvisSystemInstruction({
      activeHost,
      activeAgent,
      hosts,
      recentTasks: taskStore.listTasks(),
    });
  };

  // Forward background task completion updates directly to the live voice session
  const onStoreUpdate = (event: TaskStoreEvent) => {
    if (closed || !session) return;
    if (event.type === 'task:completed') {
      const t = event.task;
      sendJson(clientWs, {
        type: 'task_event',
        taskId: t.id,
        status: t.status,
        title: t.title,
        summary: t.summary,
      });
      try {
        session.sendRealtimeInput({
          text: `[Background task update] Task "${t.title}" (${t.id}) on ${t.hostName} finished with status ${t.status}. Summary: ${t.summary || 'No summary'}. Briefly let the user know at a natural moment.`,
        });
      } catch {
        // Session may have just closed
      }
    }
  };

  taskStore.events.on('update', onStoreUpdate);

  const cleanup = () => {
    if (closed) return;
    closed = true;
    taskStore.events.off('update', onStoreUpdate);
    if (session) {
      try {
        session.close();
      } catch {
        // ignore
      }
      session = null;
    }
  };

  async function startLiveSession(voiceName: string) {
    if (!process.env.GEMINI_API_KEY) {
      sendJson(clientWs, {
        type: 'error',
        message:
          'GEMINI_API_KEY is not configured. Check Settings > Secrets to enable Gemini Live voice.',
      });
      return;
    }

    if (session) {
      try {
        session.close();
      } catch {
        // ignore
      }
      session = null;
    }

    try {
      const liveSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.MEDIUM,
          },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: {
                voiceName: voiceName || 'Fenrir',
              },
            },
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [{ functionDeclarations: buildJarvisTools(true) }],
          systemInstruction: buildInstruction(),
        },
        callbacks: {
          onopen: () => {
            sendJson(clientWs, {
              type: 'ready',
              voiceName: voiceName || 'Fenrir',
            });
          },
          onmessage: (message: LiveServerMessage) => {
            if (closed) return;

            const serverContent = message.serverContent;
            if (serverContent?.inputTranscription?.text) {
              sendJson(clientWs, {
                type: 'input_transcript',
                text: serverContent.inputTranscription.text,
              });
            }

            if (serverContent?.outputTranscription?.text) {
              sendJson(clientWs, {
                type: 'output_transcript',
                text: serverContent.outputTranscription.text,
              });
            }

            for (const part of serverContent?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                sendJson(clientWs, {
                  type: 'audio',
                  data: part.inlineData.data,
                });
              }
            }

            if (serverContent?.interrupted) {
              sendJson(clientWs, { type: 'interrupted' });
            }

            const status = serverContent?.interactionStatus;
            if (status === InteractionStatus.IN_PROGRESS) {
              sendJson(clientWs, { type: 'status', status: 'in_progress' });
            } else if (status === InteractionStatus.IDLE) {
              sendJson(clientWs, { type: 'status', status: 'idle' });
            }

            const calls = message.toolCall?.functionCalls ?? [];
            for (const call of calls) {
              void (async () => {
                const outcome = await executeJarvisToolCall(
                  call.name || '',
                  (call.args || {}) as Record<string, unknown>,
                  { hostId: activeHostId, agentId: activeAgentId }
                );

                if (outcome.dispatchedTask) {
                  sendJson(clientWs, {
                    type: 'task_dispatched',
                    task: outcome.dispatchedTask,
                  });
                }

                if (!closed && session) {
                  try {
                    session.sendToolResponse({
                      functionResponses: [
                        {
                          id: call.id,
                          name: call.name,
                          response: outcome.response,
                        },
                      ],
                    });
                  } catch {
                    // ignore if closing
                  }
                }
              })();
            }
          },
          onerror: (event) => {
            const msg =
              event?.message || 'Gemini Live voice session encountered an error.';
            sendJson(clientWs, { type: 'error', message: msg });
          },
          onclose: (event) => {
            sendJson(clientWs, {
              type: 'closed',
              reason: event?.reason || 'Live voice session closed.',
            });
            session = null;
          },
        },
      });

      if (closed) {
        liveSession.close();
        return;
      }
      session = liveSession;
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Failed to connect to Gemini Live voice API.';
      sendJson(clientWs, { type: 'error', message: msg });
    }
  }

  clientWs.on('message', (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as ClientToServerMessage;
      if (msg.type === 'start') {
        if (msg.hostId) {
          activeHostId = msg.hostId;
          taskStore.activeHostId = msg.hostId;
        }
        if (msg.agentId) {
          activeAgentId = msg.agentId;
          taskStore.activeAgentId = msg.agentId;
        }
        void startLiveSession(msg.voiceName || 'Fenrir');
      } else if (msg.type === 'audio' && msg.audio && session) {
        session.sendRealtimeInput({
          audio: {
            data: msg.audio,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } else if (msg.type === 'text' && msg.text && session) {
        session.sendRealtimeInput({ text: msg.text });
      } else if (msg.type === 'context') {
        if (msg.hostId) {
          activeHostId = msg.hostId;
          taskStore.activeHostId = msg.hostId;
        }
        if (msg.agentId) {
          activeAgentId = msg.agentId;
          taskStore.activeAgentId = msg.agentId;
        }
        if (session) {
          try {
            session.sendContextUpdate({
              systemInstruction: buildInstruction(),
            });
          } catch {
            // ignore if SDK doesn't support mid-session update in edge state
          }
        }
      } else if (msg.type === 'stop') {
        if (session) {
          try {
            session.close();
          } catch {
            // ignore
          }
          session = null;
        }
        sendJson(clientWs, { type: 'closed', reason: 'Stopped by user.' });
      }
    } catch {
      sendJson(clientWs, { type: 'error', message: 'Malformed WebSocket payload.' });
    }
  });

  clientWs.on('close', cleanup);
  clientWs.on('error', cleanup);
}
