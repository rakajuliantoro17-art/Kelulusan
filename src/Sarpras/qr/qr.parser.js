import { QR_SEPARATOR } from "./qr.constants.js";

export function parsePayload(text) {
    if (typeof text !== "string") return null;
    const parts = text.split(QR_SEPARATOR);
    if (parts.length !== 5) return null;
    const [prefix, version, id, code, room] = parts;
    return { prefix, version, id, code, room };
}
