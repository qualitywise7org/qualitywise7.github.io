// ============================================================
// Calls the recommendWorkProfiles Cloud Function (asia-south1).
//
// The Firebase Functions SDK is loaded only when the first full report asks
// for work profiles, from the same CDN version as dbconfig.js (10.1.0) so it
// shares the page's Firebase app and sends the logged-in user's ID token.
//
// Local testing against the Functions emulator: on localhost only, run
//   localStorage.setItem("fm_functions_emulator", "127.0.0.1:5001")
// and reload. Remove the key to use the deployed function again.
// ============================================================

const SDK = "https://www.gstatic.com/firebasejs/10.1.0/firebase-functions.js";
const REGION = "asia-south1";
const NAME = "recommendWorkProfiles";
export const TIMEOUT_MS = 15000;

let callable = null;

function emulatorHost() {
  try {
    if (!["localhost", "127.0.0.1"].includes(location.hostname)) return null;
    const v = localStorage.getItem("fm_functions_emulator");
    const m = v && /^([\w.-]+):(\d{2,5})$/.exec(v.trim());
    return m ? { host: m[1], port: Number(m[2]) } : null;
  } catch (_) {
    return null;
  }
}

async function getCallable() {
  if (!callable) {
    callable = (async () => {
      if (!window.app) throw Object.assign(new Error("Firebase is not ready"), { code: "unavailable" });
      const { getFunctions, httpsCallable, connectFunctionsEmulator } = await import(SDK);
      const functions = getFunctions(window.app, REGION);
      const emu = emulatorHost();
      if (emu) connectFunctionsEmulator(functions, emu.host, emu.port);
      return httpsCallable(functions, NAME, { timeout: TIMEOUT_MS });
    })();
    // a failed SDK load can be retried
    callable.catch(() => { callable = null; });
  }
  return callable;
}

// request: from workProfileRequest(report). Resolves to { version, profiles }.
// Rejects with the SDK error; err.code is like "functions/unauthenticated".
export async function fetchWorkProfiles(request) {
  const call = await getCallable();
  const res = await call(request);
  const data = res && res.data;
  if (!data || !Array.isArray(data.profiles)) throw Object.assign(new Error("Unexpected response"), { code: "bad-response" });
  return data;
}
