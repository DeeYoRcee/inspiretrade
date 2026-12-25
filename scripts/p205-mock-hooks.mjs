/** P205 loader hooks: shim firebase-admin + the store's side-effect modules. */
import { pathToFileURL } from "node:url";

const FAKE = pathToFileURL("/home/z/my-project/scripts/p205-fake-firebase.mjs").href;

function shim(url, names) {
  const lines = names.map((n) => `export const ${n.split(" as ")[0]} = (await import(${JSON.stringify(FAKE)})).${n.split(" as ")[0]};`);
  return { format: "module", source: lines.join("\n"), shortCircuit: true };
}

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (err) {
    // api/_src sources use extensionless relative imports (bundler-style);
    // map them to .ts so Node can load the real store under this harness.
    if ((err?.code === "ERR_MODULE_NOT_FOUND" || err?.cause?.code === "ERR_MODULE_NOT_FOUND") && specifier.startsWith(".") && context.parentURL?.includes("/api/_src/")) {
      return nextResolve(specifier + ".ts", context);
    }
    throw err;
  }
}

export async function load(url, context, nextLoad) {
  if (url.includes("/lib/firebase.")) {
    return shim(url, ["HttpError", "firestore", "rtdb", "db", "logLedger"]);
  }
  if (url.includes("firebase-admin")) {
    return {
      format: "module",
      source: `const m = await import(${JSON.stringify(FAKE)}); export default m.admin; export const admin = m.admin; export const FieldValue = m.admin.firestore.FieldValue;`,
      shortCircuit: true,
    };
  }
  if (url.includes("/trading/prices.")) {
    return shim(url, ["getQuotes", "withConversionSymbols", "quoteHealth"]);
  }
  if (url.includes("/lib/notify.")) {
    return shim(url, ["pushNotif", "pushTradeDigestNotif", "utcDayKey", "r2"]);
  }
  if (url.includes("/lib/platform.")) {
    return shim(url, ["getPlatformSettings", "writeAdminAlert"]);
  }
  if (url.includes("/lib/trade-xp.")) {
    return shim(url, ["awardTradeProfitXp"]);
  }
  if (url.includes("/lib/prestige.")) {
    return shim(url, ["syncPrestigeUnlocks"]);
  }
  if (url.includes("/lib/mail.")) {
    return shim(url, ["sendPayoutEmail", "sendMail"]);
  }
  return nextLoad(url, context);
}
