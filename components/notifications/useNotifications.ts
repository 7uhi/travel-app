"use client";

import { useEffect, useState, useTransition } from "react";

import { addPushDevice, removePushDevice } from "@/actions/notifications";
import type { ActionResult } from "@/lib/action-result";
import {
  currentDevice,
  forgetNotifications,
  pushSupport,
  signUpDevice,
  type PushSupport,
} from "@/lib/push/device";

const FAILED = "Something went wrong. Check your internet and try again.";

/** Whether this device gets notifications, and a way to change it. */
export function useNotifications(publicKey: string) {
  /** Null until the browser has been asked. */
  const [state, setState] = useState<{ support: PushSupport; on: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    let stale = false;
    const show = (on: boolean) => {
      if (!stale) setState({ support: pushSupport(), on });
    };
    const look = async () => {
      const device = await currentDevice(publicKey);
      // Saved again, in case the server lost track of it.
      show(device !== null && (await addPushDevice(device)).success);
    };
    look().catch(() => show(false));
    return () => {
      stale = true;
    };
  }, [publicKey]);

  function change(on: boolean) {
    setError(null);
    startTransition(async () => {
      const result = await (on ? turnOn(publicKey) : turnOff(publicKey)).catch(
        (): ActionResult<boolean> => ({ success: false, error: FAILED }),
      );
      if (!result.success) setError(result.error);
      setState({ support: pushSupport(), on: result.success ? result.data : !on });
    });
  }

  return { ...state, pending, error, change };
}

/** Whether they ended up on: the person can still say no to the browser. */
async function turnOn(publicKey: string): Promise<ActionResult<boolean>> {
  const device = await signUpDevice(publicKey);
  if (!device) return { success: true, data: false };
  const saved = await addPushDevice(device);
  if (saved.success) return { success: true, data: true };
  await forgetNotifications();
  return saved;
}

async function turnOff(publicKey: string): Promise<ActionResult<boolean>> {
  const device = await currentDevice(publicKey);
  const removed = device?.endpoint ? await removePushDevice(device.endpoint) : null;
  if (removed && !removed.success) return removed;
  await forgetNotifications();
  return { success: true, data: false };
}
