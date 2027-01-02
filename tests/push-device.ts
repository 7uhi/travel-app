import { createDecipheriv, createECDH, hkdfSync, randomBytes } from "node:crypto";

/** A browser signed up for notifications: what it tells the server, and a way to read its messages. */
export function fakeDevice(name = randomBytes(6).toString("hex")) {
  const key = createECDH("prime256v1");
  const ours = key.generateKeys();
  const auth = randomBytes(16);
  return {
    subscription: {
      endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
      keys: { p256dh: ours.toString("base64url"), auth: auth.toString("base64url") },
    },
    /** Decrypts a message the way a browser does (RFC 8291 and RFC 8188). */
    read(body: Uint8Array) {
      const bytes = Buffer.from(body);
      const salt = bytes.subarray(0, 16);
      const theirs = bytes.subarray(21, 21 + bytes[20]);
      const sealed = bytes.subarray(21 + bytes[20]);
      const derive = (secret: Buffer, by: Buffer, info: Buffer | string, length: number) =>
        Buffer.from(hkdfSync("sha256", secret, by, info, length));
      const secret = derive(
        key.computeSecret(theirs),
        auth,
        Buffer.concat([Buffer.from("WebPush: info\0"), ours, theirs]),
        32,
      );
      const decipher = createDecipheriv(
        "aes-128-gcm",
        derive(secret, salt, "Content-Encoding: aes128gcm\0", 16),
        derive(secret, salt, "Content-Encoding: nonce\0", 12),
      );
      decipher.setAuthTag(sealed.subarray(-16));
      const text = Buffer.concat([decipher.update(sealed.subarray(0, -16)), decipher.final()]);
      // A single byte marks the end, with optional padding after it.
      return JSON.parse(text.subarray(0, text.lastIndexOf(2)).toString());
    },
  };
}
