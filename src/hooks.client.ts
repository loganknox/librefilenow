// Install the transport before the root layout requests settings. Desktop
// webviews and the browser demo already supply their own Tauri implementation.
export async function init() {
  if (import.meta.env.VITE_LFN_WEB === "1" && !("__TAURI_INTERNALS__" in window)) {
    const { installBridge } = await import("$lib/web/bridge");
    installBridge();
  }
}
