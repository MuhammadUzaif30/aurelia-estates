/**
 * Runs once when the server starts. The environment check is Node-only (it may exit the
 * process), so it lives in its own module, loaded only on the Node.js runtime.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") await import("./instrumentation-node");
}
