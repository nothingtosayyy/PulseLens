import { HttpAgent } from '@ag-ui/client';
import {
  EventType,
  type BaseEvent,
  type RunErrorEvent,
  type StateSnapshotEvent,
  type StepFinishedEvent,
  type StepStartedEvent,
  type TextMessageContentEvent,
  type ToolCallArgsEvent,
  type ToolCallResultEvent,
  type ToolCallStartEvent,
} from '@ag-ui/core';

export interface AgUiStepTrace {
  stepName: string;
  status: 'running' | 'done';
  toolCall?: {
    name: string;
    args: string;
    result?: string;
  };
}

export interface AgUiRunCallbacks {
  onStep?: (trace: AgUiStepTrace) => void;
  onTextDelta?: (delta: string, accumulated: string) => void;
  onStateSnapshot?: (snapshot: Record<string, unknown>) => void;
  onError?: (message: string) => void;
}

export interface AgUiRunOutcome {
  text: string;
  snapshot: Record<string, unknown> | null;
  steps: AgUiStepTrace[];
  error: string | null;
}

/**
 * Runs an AG-UI Protocol v1 session against /api/ag-ui using @ag-ui/client HttpAgent.
 */
export async function runPulseAgUiAction(params: {
  action: 'handshake_test' | 'wake_catchup' | 'deep_dive' | 'followup_qa' | 'social_take';
  userPrompt?: string;
  forwardedProps?: Record<string, unknown>;
  callbacks?: AgUiRunCallbacks;
  signal?: AbortSignal;
}): Promise<AgUiRunOutcome> {
  const threadId = `pulselens_${params.action}_${Date.now()}`;
  const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const agent = new HttpAgent({
    url: '/api/ag-ui',
    threadId,
    initialMessages: params.userPrompt
      ? [
          {
            id: `u_${Date.now()}`,
            role: 'user',
            content: params.userPrompt,
          },
        ]
      : [],
  });

  if (params.signal) {
    const onAbort = () => {
      try {
        agent.abortRun();
      } catch {
        // Ignore if run already settled
      }
    };
    if (params.signal.aborted) {
      onAbort();
    } else {
      params.signal.addEventListener('abort', onAbort, { once: true });
    }
  }

  let accumulatedText = '';
  let latestSnapshot: Record<string, unknown> | null = null;
  let errorMessage: string | null = null;
  const stepsMap = new Map<string, AgUiStepTrace>();
  let activeStepName: string | null = null;
  const toolToStep = new Map<string, string>();

  const handleEvent = (event: BaseEvent) => {
    switch (event.type) {
      case EventType.STEP_STARTED: {
        const { stepName } = event as unknown as StepStartedEvent;
        activeStepName = stepName;
        const trace: AgUiStepTrace = { stepName, status: 'running' };
        stepsMap.set(stepName, trace);
        params.callbacks?.onStep?.(trace);
        break;
      }
      case EventType.STEP_FINISHED: {
        const { stepName } = event as unknown as StepFinishedEvent;
        const existing = stepsMap.get(stepName) ?? { stepName, status: 'done' };
        const updated: AgUiStepTrace = { ...existing, status: 'done' };
        stepsMap.set(stepName, updated);
        params.callbacks?.onStep?.(updated);
        break;
      }
      case EventType.TOOL_CALL_START: {
        const ev = event as unknown as ToolCallStartEvent;
        const stepKey = activeStepName || ev.toolCallName;
        toolToStep.set(ev.toolCallId, stepKey);
        const existing = stepsMap.get(stepKey) ?? { stepName: stepKey, status: 'running' };
        const updated: AgUiStepTrace = {
          ...existing,
          toolCall: { name: ev.toolCallName, args: '' },
        };
        stepsMap.set(stepKey, updated);
        params.callbacks?.onStep?.(updated);
        break;
      }
      case EventType.TOOL_CALL_ARGS: {
        const ev = event as unknown as ToolCallArgsEvent;
        const stepKey = toolToStep.get(ev.toolCallId);
        if (stepKey) {
          const existing = stepsMap.get(stepKey);
          if (existing?.toolCall) {
            const updated: AgUiStepTrace = {
              ...existing,
              toolCall: { ...existing.toolCall, args: existing.toolCall.args + ev.delta },
            };
            stepsMap.set(stepKey, updated);
            params.callbacks?.onStep?.(updated);
          }
        }
        break;
      }
      case EventType.TOOL_CALL_RESULT: {
        const ev = event as unknown as ToolCallResultEvent;
        const stepKey = toolToStep.get(ev.toolCallId);
        if (stepKey) {
          const existing = stepsMap.get(stepKey);
          if (existing?.toolCall) {
            const updated: AgUiStepTrace = {
              ...existing,
              toolCall: {
                ...existing.toolCall,
                result: typeof ev.content === 'string' ? ev.content : JSON.stringify(ev.content),
              },
            };
            stepsMap.set(stepKey, updated);
            params.callbacks?.onStep?.(updated);
          }
        }
        break;
      }
      case EventType.TEXT_MESSAGE_CONTENT: {
        const ev = event as unknown as TextMessageContentEvent;
        accumulatedText += ev.delta;
        params.callbacks?.onTextDelta?.(ev.delta, accumulatedText);
        break;
      }
      case EventType.STATE_SNAPSHOT: {
        const ev = event as unknown as StateSnapshotEvent;
        latestSnapshot = ev.snapshot as Record<string, unknown>;
        params.callbacks?.onStateSnapshot?.(latestSnapshot);
        break;
      }
      case EventType.RUN_ERROR: {
        const ev = event as unknown as RunErrorEvent;
        errorMessage = ev.message;
        params.callbacks?.onError?.(ev.message);
        break;
      }
      default:
        break;
    }
  };

  try {
    await agent.runAgent(
      {
        runId,
        forwardedProps: {
          action: params.action,
          ...(params.forwardedProps ?? {}),
        },
      },
      {
        onEvent: ({ event }) => {
          handleEvent(event);
        },
      }
    );
  } catch (err) {
    if (!errorMessage) {
      errorMessage = err instanceof Error ? err.message : 'AG-UI 通信异常';
      params.callbacks?.onError?.(errorMessage);
    }
  }

  return {
    text: accumulatedText,
    snapshot: latestSnapshot,
    steps: Array.from(stepsMap.values()),
    error: errorMessage,
  };
}
