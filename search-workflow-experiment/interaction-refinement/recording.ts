import { useEffect, useRef, useState } from 'react';
import type { GeetaRecord, GeetaRecording, GeetaRecordingAction } from './geeta-catalogue';

export function useRecording(programme: string | undefined, channel: string | undefined, request: GeetaRecord | undefined, fail: (() => void) | undefined) {
  const target = channel ?? programme;
  const [snapshot, setSnapshot] = useState<{ target: string; status: GeetaRecording }>();
  const [busy, setBusy] = useState(false);
  const session = useRef<{ revision: number; pending: boolean; programme?: string }>();

  useEffect(() => {
    setSnapshot(undefined);
    setBusy(false);
    if (!target || !request) return;
    const current: NonNullable<typeof session.current> = { revision: 0, pending: false };
    session.current = current;
    const refresh = async () => {
      if (current.pending) return;
      const revision = ++current.revision;
      try {
        const next = await request(channel ? undefined : programme, 'status', channel);
        if (session.current !== current || current.revision !== revision) return;
        current.programme = next.programme ?? programme;
        setSnapshot({ target, status: { ...next, programme: current.programme } });
      } catch {
        if (session.current === current && current.revision === revision) {
          current.programme = undefined;
          setSnapshot({ target, status: { state: 'unavailable' } });
        }
      }
    };
    void refresh();
    const timer = window.setInterval(refresh, 6000);
    return () => { session.current = undefined; window.clearInterval(timer); };
  }, [target, programme, channel, request]);

  async function update(action: Exclude<GeetaRecordingAction, 'status'>, expectedProgramme?: string) {
    const current = session.current;
    const programme = current?.programme;
    if (!target || !programme || !request || !current || current.pending || expectedProgramme && programme !== expectedProgramme) return;
    current.pending = true;
    current.revision++;
    setBusy(true);
    try {
      const next = await request(programme, action);
      if (session.current === current) setSnapshot({ target, status: { ...next, programme } });
    } catch {
      if (session.current === current) fail?.();
    } finally {
      current.pending = false;
      if (session.current === current) setBusy(false);
    }
  }
  return { status: snapshot?.target === target ? snapshot?.status : undefined, update, busy };
}
