import { createEntangledField } from "./main.js";

const mount = document.querySelector(".entangled-field");
const loadError = document.querySelector("#load-error");
const settingsKey = "entangled-particle-sphere-settings-v5";
const controls = document.querySelector("#controls");
const tuneToggle = document.querySelector("#tune-toggle");
const resetField = document.querySelector("#reset-field");
const speedControl = document.querySelector("#speed-control");
const swirlControl = document.querySelector("#swirl-control");
const trailControl = document.querySelector("#trail-control");
const speedValue = document.querySelector("#speed-value");
const swirlValue = document.querySelector("#swirl-value");
const trailValue = document.querySelector("#trail-value");

let saved = {};
try { saved = JSON.parse(localStorage.getItem(settingsKey) || "{}"); } catch { saved = {}; }
const initial = {
  flowSpeed: Number.isFinite(saved.speed) ? saved.speed : 0.38,
  pointerStrength: Number.isFinite(saved.swirl) ? saved.swirl : 0.7,
  trailOpacity: Number.isFinite(saved.trail) ? saved.trail : 0.56,
};

createEntangledField(mount, {
  particleCount: 360,
  trailLength: 40,
  transparent: true,
  ...initial,
}).then((field) => {
  window.entangledField = field;
  speedControl.value = String(initial.flowSpeed);
  swirlControl.value = String(initial.pointerStrength);
  trailControl.value = String(initial.trailOpacity);
  syncLabels();

  const save = () => localStorage.setItem(settingsKey, JSON.stringify({
    speed: Number(speedControl.value),
    swirl: Number(swirlControl.value),
    trail: Number(trailControl.value),
  }));
  speedControl.addEventListener("input", () => { field.updateOptions({ flowSpeed: Number(speedControl.value) }); syncLabels(); save(); });
  swirlControl.addEventListener("input", () => { field.updateOptions({ pointerStrength: Number(swirlControl.value) }); syncLabels(); save(); });
  trailControl.addEventListener("input", () => { field.updateOptions({ trailOpacity: Number(trailControl.value) }); syncLabels(); save(); });
  resetField.addEventListener("click", () => {
    speedControl.value = "0.38";
    swirlControl.value = "0.7";
    trailControl.value = "0.56";
    field.updateOptions({ flowSpeed: 0.38, pointerStrength: 0.7, trailOpacity: 0.56 });
    field.reset();
    localStorage.removeItem(settingsKey);
    syncLabels();
  });
  window.addEventListener("keydown", (event) => {
    if (event.code === "Space" && event.target instanceof HTMLElement && event.target.tagName !== "INPUT") {
      event.preventDefault();
      resetField.click();
    }
  });
}).catch((error) => {
  console.error("Entangled field failed to initialize", error);
  loadError.textContent = `线条场初始化失败：${error.message || "请检查网络或浏览器 WebGL 支持"}`;
  loadError.hidden = false;
});

tuneToggle.addEventListener("click", () => {
  const open = controls.hidden;
  controls.hidden = !open;
  tuneToggle.setAttribute("aria-expanded", String(open));
});

function syncLabels() {
  speedValue.value = Number(speedControl.value).toFixed(2);
  swirlValue.value = Number(swirlControl.value).toFixed(2);
  trailValue.value = Number(trailControl.value).toFixed(2);
}
