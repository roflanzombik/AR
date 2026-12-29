import { pins, labelFor, setMarkerLabel } from "./pins.mjs";

const video = document.querySelector("video");
const canvas = document.querySelector("canvas");
const ctx = canvas.getContext("2d");
const labels = document.getElementById("labels");
const hint = document.getElementById("hint");
const report = data => parent.postMessage(data, location.origin);
let selected;
let controller;
let projection;
let targetHeight;
let stream;

const markers = pins.map((pin, index) => {
  const button = document.createElement("button");
  button.classList.toggle("analog", pin.analog);
  button.style.top = (pin.analog ? (index - 14 + 8.5) : index + 0.5) * 100 / 14 + "%";
  button.append(document.createElement("span"));
  setMarkerLabel(button, pin.id);
  button.onclick = () => report({ id: pin.id });
  labels.append(button);
  return button;
});

window.addEventListener("message", event => {
  if (event.source !== parent || event.origin !== location.origin) return;
  const { names, project } = event.data;
  selected = event.data.selected;
  pins.forEach((pin, index) => {
    const button = markers[index];
    const label = labelFor(pin, names, project);
    setMarkerLabel(button, label);
    button.title = pin.id;
    button.setAttribute("aria-label", label);
    button.setAttribute("aria-pressed", pin.id === selected);
  });
});

// MindAR's matrix maps the marker plane (origin at bottom left) to camera space.
// Compensate for the same centre crop as object-fit: cover on the video.
function draw(matrix) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const scale = Math.max(w / video.videoWidth, h / video.videoHeight);
  const fx = projection[0] * video.videoWidth * scale / 2;
  const fy = projection[5] * video.videoHeight * scale / 2;
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  ctx.clearRect(0, 0, w, h);
  let overlap = false;
  const margin = markers[0].offsetWidth + 8;
  pins.forEach((pin, index) => {
    const x = pin.x;
    const y = targetHeight - pin.y;
    const depth = -(matrix[2] * x + matrix[6] * y + matrix[14]);
    if (depth <= 0) return;
    const px = w / 2 + fx * (matrix[0] * x + matrix[4] * y + matrix[12]) / depth;
    const py = h / 2 - fy * (matrix[1] * x + matrix[5] * y + matrix[13]) / depth;
    if (px < margin || px > w - margin || py < 0 || py > h) overlap = true;
    const marker = markers[index];
    const active = selected === pin.id;
    ctx.strokeStyle = ctx.fillStyle = pin.analog ? "#ffba54" : "#35e8dd";
    ctx.lineWidth = active ? 3 : 1.4;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(marker.offsetLeft + (pin.analog ? marker.offsetWidth : 0), marker.offsetTop);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, active ? 5 : 3, 0, Math.PI * 2);
    ctx.fill();
  });
  if (hint.hidden === overlap) hint.hidden = !overlap;
}

function update({ type, worldMatrix }) {
  if (type !== "updateMatrix") return;
  const tracking = Boolean(worldMatrix);
  const wasTracking = !labels.hidden;
  if (tracking !== wasTracking) {
    labels.hidden = !tracking;
    report({ tracking });
  }
  if (tracking) draw(worldMatrix);
  else {
    hint.hidden = true;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
}

function release() {
  stream?.getTracks().forEach(track => track.stop());
  controller?.dispose();
  controller = null;
}

async function start() {
  if (!window.MINDAR?.IMAGE) throw new Error("MindAR");
  stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: "environment" }, audio: false,
  });
  stream.getVideoTracks()[0].onended = () => report({ error: "Камера отключена." });
  video.srcObject = stream;
  await video.play();
  controller = new window.MINDAR.IMAGE.Controller({
    inputWidth: video.videoWidth, inputHeight: video.videoHeight,
    maxTrack: 1, onUpdate: update,
  });
  const response = await fetch("./targets.mind");
  if (!response.ok) throw new Error("Target");
  const { dimensions } = controller.addImageTargetsFromBuffer(await response.arrayBuffer());
  targetHeight = dimensions[0][1];
  projection = controller.getProjectionMatrix();
  await controller.dummyRun(video);
  report({ tracking: false });
  controller.processVideo(video);
}

window.addEventListener("pagehide", release);
window.addEventListener("unhandledrejection", () => report({ error: "Не удалось запустить распознавание. Проверьте поддержку WebGL." }));
start().catch(error => {
  console.warn("Arduino AR", error.name, error.message);
  release();
  const messages = {
    NotAllowedError: "Доступ к камере запрещён. Разрешите его в настройках сайта.",
    NotSupportedError: "Камера недоступна. Проверьте разрешения сайта или попробуйте другой браузер.",
    NotFoundError: "Камера не найдена. Подключите её и попробуйте снова.",
    NotReadableError: "Камера недоступна. Закройте другие приложения, которые её используют.",
  };
  report({ error: messages[error.name] || "Не удалось запустить AR. Проверьте загрузку файлов и поддержку WebGL." });
});
