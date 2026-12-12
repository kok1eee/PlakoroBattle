import "./styles.css";
import "./stage";
import "./app";

// スマホで白画面になったとき、原因が分かるようにエラーを画面へ出す
function showFatal(message: string) {
  const box = document.createElement("pre");
  box.style.cssText =
    "position:fixed;left:0;right:0;bottom:0;max-height:60vh;overflow:auto;margin:0;padding:12px;" +
    "background:#fff;color:#B00020;font:12px/1.5 monospace;z-index:99999;border-top:3px solid #B00020;white-space:pre-wrap;";
  box.textContent = "ERROR: " + message;
  document.body.appendChild(box);
}

window.addEventListener("error", (e) => {
  showFatal(`${e.message}\n${e.filename || ""}:${e.lineno || 0}`);
});
window.addEventListener("unhandledrejection", (e) => {
  showFatal(String((e as PromiseRejectionEvent).reason));
});
