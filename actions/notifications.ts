"use server";

import { ACCOUNT_DELETED, lockActiveUser } from "@/lib/account";
import { fail, type ActionResult } from "@/lib/action-result";
import { prisma } from "@/lib/prisma";
import { isPushService, sendPush } from "@/lib/push/send";
import { reportError } from "@/lib/report-error";
import { INVALID_INPUT, parseInput, pushDeviceSchema } from "@/lib/schemas";
import { currentUserId } from "@/lib/session";

/** More than anyone uses; the oldest make room. */
const MAX_DEVICES = 10;

/**
 * Sends the signed-in person's notifications to this device from now on. A
 * device that's new gets a first one, which shows them that it works. Safe to
 * repeat.
 */
export async function addPushDevice(input: unknown): Promise<ActionResult<{ added: boolean }>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to change this.");
  const device = parseInput(pushDeviceSchema, input);
  if (!device) return fail(INVALID_INPUT);
  if (!isPushService(device.endpoint)) {
    return fail("Roam can't send notifications to this browser. Try another one.");
  }

  const { endpoint, keys } = device;
  try {
    const added = await prisma.$transaction(async (tx) => {
      if (!(await lockActiveUser(tx, userId))) return null;
      const known = await tx.pushDevice.findUnique({ where: { endpoint } });
      if (known?.userId === userId && known.p256dh === keys.p256dh && known.auth === keys.auth) {
        return false;
      }
      // Someone else's before: the browser has changed hands.
      await tx.pushDevice.deleteMany({ where: { endpoint } });
      await tx.pushDevice.create({ data: { endpoint, ...keys, userId } });
      const extra = await tx.pushDevice.findMany({
        where: { userId },
        orderBy: { createdAt: "desc" },
        skip: MAX_DEVICES,
        select: { id: true },
      });
      await tx.pushDevice.deleteMany({ where: { id: { in: extra.map(({ id }) => id) } } });
      return true;
    });
    if (added === null) return fail(ACCOUNT_DELETED);
    if (!added) return { success: true, data: { added } };

    const outcome = await sendPush(
      { endpoint, ...keys },
      {
        title: "Notifications are on",
        body: "You'll hear about your trips here.",
        path: "/trips",
        tag: "welcome",
      },
      { urgent: true },
    );
    if (outcome !== "sent") {
      await prisma.pushDevice.deleteMany({ where: { endpoint, userId } });
      return fail("Notifications didn't get through to this device. Please try again.");
    }
    return { success: true, data: { added } };
  } catch (error) {
    reportError("addPushDevice", error);
    return fail("Failed to turn notifications on. Please try again.");
  }
}

/** Stops the signed-in person's notifications on this device. */
export async function removePushDevice(endpoint: string): Promise<ActionResult<null>> {
  const userId = await currentUserId();
  if (!userId) return fail("You must be signed in to change this.");
  if (typeof endpoint !== "string") return fail(INVALID_INPUT);
  try {
    await prisma.pushDevice.deleteMany({ where: { endpoint, userId } });
    return { success: true, data: null };
  } catch (error) {
    reportError("removePushDevice", error);
    return fail("Failed to turn notifications off. Please try again.");
  }
}
