import { pins, readNames, storageKey, maxLength, labelFor, setMarkerLabel } from "./pins.mjs";
import { setupImport } from "./import.mjs";

const $ = id => document.getElementById(id);
const input = $("name");
const viewport = $("viewport");
const diagram = $("diagram");
const dialog = $("tips").closest("dialog");
const controls = new Map();
let selected = pins[0];
let project = false;
let zoom = 100;
let frame;
let noticeTimer;
let names;
let usingExamples = false;
try {
  const saved = localStorage.getItem(storageKey);
  names = readNames(JSON.parse(saved));
  usingExamples = saved === null;
} catch {
  names = readNames();
  $("saved").textContent = "Не удалось прочитать подписи. Загружены примеры.";
}

function createPin(pin, index) {
  const x = 180 + pin.x * 480 / 1286;
  const y = pin.y * 640 / 1713;
  const end = pin.analog ? 65 : 775;
  const bend = pin.analog ? 202 : 638;
  const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
  group.classList.toggle("analog", pin.analog);
  const path = document.createElementNS(group.namespaceURI, "path");
  const dot = document.createElementNS(group.namespaceURI, "circle");
  dot.setAttribute("cx", x);
  group.append(path, dot);
  $("wires").append(group);

  const button = document.createElement("button");
  button.textContent = pin.id;
  $(pin.analog ? "analog" : "digital").append(button);
  const marker = document.createElement("button");
  marker.classList.toggle("analog", pin.analog);
  marker.style.left = 100 * end / 840 + "%";
  marker.append(document.createElement("span"));
  $("markers").append(marker);
  button.onclick = marker.onclick = () => select(pin);
  function layout(height) {
    const offset = (height - 640) / 2;
    const slot = pin.analog ? index - 14 + 8.5 : index + 0.5;
    const row = slot * height / 14;
    path.setAttribute("d", `M${x} ${y + offset} H${bend} L${pin.analog ? 132 : 708} ${row} H${end}`);
    dot.setAttribute("cy", y + offset);
    marker.style.top = 100 * row / height + "%";
  }
  controls.set(pin.id, { button, marker, group, dot, layout });
}

function syncCamera() {
  frame?.contentWindow.postMessage({ names, project, selected: selected.id }, location.origin);
}

function render() {
  $("project").setAttribute("aria-pressed", project);
  $("base").setAttribute("aria-pressed", !project);
  $("markers").classList.toggle("project", project);
  for (const pin of pins) {
    const { button, marker, group, dot } = controls.get(pin.id);
    const active = selected === pin;
    const label = labelFor(pin, names, project);
    button.setAttribute("aria-pressed", active);
    marker.setAttribute("aria-pressed", active);
    setMarkerLabel(marker, label);
    marker.title = label === pin.id ? label : pin.id + " · " + label;
    marker.setAttribute("aria-label", marker.title);
    group.classList.toggle("selected", active);
    dot.setAttribute("r", active ? 8 : 5);
  }
  syncCamera();
}

function count() {
  $("length").textContent = input.value.length + " / " + maxLength;
}

function select(pin) {
  if (selected !== pin) $("saved").textContent = "";
  selected = pin;
  $("number").textContent = pin.id;
  $("editPin").textContent = pin.id;
  $("details").classList.toggle("analog", pin.analog);
  $("kind").textContent = pin.analog ? "Аналоговый вход" : "Цифровой пин";
  $("description").textContent = pin.description;
  input.value = names[pin.id];
  count();
  render();
}

pins.forEach(createPin);
input.maxLength = maxLength;
select(selected);
$("base").onclick = () => { project = false; render(); };
$("project").onclick = () => { project = true; render(); };
$("help").onclick = () => dialog.showModal();
$("close").onclick = () => dialog.close();
input.oninput = () => {
  $("saved").textContent = "";
  count();
};
$("clear").onclick = () => {
  input.value = "";
  input.oninput();
  input.focus();
};
input.form.onsubmit = event => {
  event.preventDefault();
  input.value = input.value.trim();
  names[selected.id] = input.value;
  project = true;
  render();
  count();
  input.blur();
  saveNames(selected.id + (input.value ? " · Подпись сохранена" : " · Подпись удалена"));
};

function saveNames(message) {
  usingExamples = false;
  try {
    localStorage.setItem(storageKey, JSON.stringify(names));
    $("saved").textContent = message;
  } catch {
    $("saved").textContent = "Хранилище недоступно. Изменения действуют до перезагрузки.";
  }
}

setupImport({
  current: () => ({ names, usingExamples }),
  apply(next, ids) {
    names = next;
    project = true;
    select(pins.find(pin => pin.id === ids[0]));
    saveNames("Подписи из скетча применены · " + ids.length);
  },
});

function resize() {
  if (!viewport.clientWidth || !viewport.clientHeight) return;
  const height = Math.max(640, 840 * viewport.clientHeight / viewport.clientWidth);
  const width = Math.min(viewport.clientWidth, viewport.clientHeight * 840 / height) * zoom / 100;
  diagram.style.width = width + "px";
  diagram.style.height = width * height / 840 + "px";
  $("wires").setAttribute("viewBox", "0 0 840 " + height);
  for (const control of controls.values()) control.layout(height);
  $("minus").disabled = zoom === 75;
  $("plus").disabled = zoom === 250;
  $("scale").textContent = zoom + "%";
}

function setZoom(next) {
  const ratio = next / zoom;
  const x = viewport.scrollLeft + viewport.clientWidth / 2;
  const y = viewport.scrollTop + viewport.clientHeight / 2;
  zoom = next;
  resize();
  viewport.scrollTo(x * ratio - viewport.clientWidth / 2, y * ratio - viewport.clientHeight / 2);
}

new ResizeObserver(resize).observe(viewport);
$("plus").onclick = () => setZoom(zoom + 25);
$("minus").onclick = () => setZoom(zoom - 25);
$("scale").onclick = () => setZoom(100);

function notice(text) {
  clearTimeout(noticeTimer);
  $("status").textContent = text;
  $("status").hidden = !text;
}

function stopCamera(message = "") {
  frame?.remove();
  frame = null;
  $("live").hidden = true;
  viewport.hidden = false;
  $("camera").setAttribute("aria-pressed", false);
  $("camera").querySelector("span").textContent = "Запустить AR";
  notice(message);
  if (message) noticeTimer = setTimeout(() => notice(""), 7500);
}

$("camera").onclick = () => {
  if (frame) return stopCamera();
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    return stopCamera("Камера недоступна. Откройте сайт через HTTPS или localhost.");
  }
  viewport.hidden = true;
  $("live").hidden = false;
  $("camera").setAttribute("aria-pressed", true);
  $("camera").querySelector("span").textContent = "Закрыть AR";
  notice("Запуск камеры…");
  // Keep the AR runtime and its workers scoped to one camera session.
  frame = document.createElement("iframe");
  frame.title = "Камера с подписями пинов";
  frame.src = "camera.html";
  $("live").append(frame);
  noticeTimer = setTimeout(() => stopCamera("Запуск занял слишком много времени. Попробуйте ещё раз."), 45000);
};

window.addEventListener("message", event => {
  if (!frame || event.origin !== location.origin || event.source !== frame.contentWindow) return;
  const { error, tracking, id } = event.data;
  if (error) return stopCamera(error);
  if (controls.has(id)) return controls.get(id).button.click();
  syncCamera();
  notice(tracking ? "" : "Наведите камеру на плату USB-разъёмом вверх");
});
window.addEventListener("pagehide", () => stopCamera());
document.addEventListener("visibilitychange", () => {
  if (document.hidden && frame) stopCamera();
});
