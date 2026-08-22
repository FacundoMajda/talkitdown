/**
 * useAiHealth — health check hook using Vercel AI SDK IPC layer.
 *
 * Replaces the Python `check_llm_health` command with a fast,
 * typed health probe that runs in the Electron main process.
 */
import { useCallback, useState } from "react";

export interface AiHealthState {
  available: boolean | null;
  statusCode: number | null;
  hint: string | null;
  checking: boolean;
}

export function useAiHealth() {
  const [state, setState] = useState<AiHealthState>({
    available: null,
    statusCode: null,
    hint: null,
    checking: false,
  });

  const check = useCallback(async () => {
    setState((prev) => ({ ...prev, checking: true }));
    try {
      const result = await window.talkitdown.aiCheckHealth();
      setState({
        available: result.available,
        statusCode: result.status_code,
        hint: result.hint,
        checking: false,
      });
      return result;
    } catch (err) {
      setState({
        available: false,
        statusCode: null,
        hint: err instanceof Error ? err.message : String(err),
        checking: false,
      });
      return { available: false, status_code: null, hint: String(err) };
    }
  }, []);

  return { ...state, check };
}
