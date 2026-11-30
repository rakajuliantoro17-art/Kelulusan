import { QR_PREFIX, QR_VERSION } from "./qr.constants.js";

export function validateQR(payload) {
    return Boolean(
        payload &&
        payload.prefix === QR_PREFIX &&
        payload.version === QR_VERSION &&
        typeof payload.id === "string" && payload.id.length > 0 &&
        typeof payload.code === "string" && payload.code.length > 0 &&
        typeof payload.room === "string" && payload.room.length > 0
    );
}
