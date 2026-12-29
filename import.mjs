import { parseSketch } from "./sketch.mjs";

const $ = id => document.getElementById(id);
const fileInput = $("sketch");
const dialog = $("importer");
const list = $("assignments");
const applyButton = $("applyImport");

function assignment({ id, choices }, previous) {
  const row = document.createElement("label");
  row.className = "assignment";
  const pin = document.createElement("b");
  pin.textContent = id;
  pin.classList.toggle("analog", id.startsWith("A"));

  const caption = document.createElement("span");
  caption.textContent = previous ? "Сейчас · " + previous : "Без подписи";
  const select = document.createElement("select");
  select.dataset.id = id;
  select.setAttribute("aria-label", "Подпись " + id);
  select.add(new Option("Оставить как есть", ""));
  for (const name of choices) select.add(new Option(name, name));
  if (choices.length === 1) {
    select.selectedIndex = 1;
  } else {
    row.classList.add("conflict");
    caption.textContent += " · Несколько имён";
  }
  row.append(pin, caption, select);
  return row;
}

export function setupImport({ current, apply }) {
  $("upload").onclick = () => fileInput.click();
  $("cancelImport").onclick = () => dialog.close();
  const selected = () => [...list.querySelectorAll("select")].filter(el => el.value);
  list.onchange = () => {
    const count = selected().length;
    applyButton.disabled = !count;
    applyButton.textContent = count ? "Применить · " + count : "Применить";
  };

  function showError(text) {
    $("importSummary").textContent = text;
    $("clearOthersRow").hidden = true;
    applyButton.hidden = true;
    $("cancelImport").textContent = "Закрыть";
    dialog.showModal();
  }

  fileInput.onchange = async () => {
    const file = fileInput.files[0];
    fileInput.value = "";
    if (!file) return;
    list.replaceChildren();
    $("fileName").textContent = file.name;
    if (!/\.ino$/i.test(file.name)) return showError("Выберите скетч Arduino с расширением .ino.");
    if (file.size > 1024 * 1024) return showError("Выберите скетч размером до 1 МБ.");

    $("upload").disabled = true;
    try {
      const source = await file.text();
      if (source.includes("\0")) return showError("Ожидается текстовый скетч .ino в кодировке UTF-8.");
      const { matches, warnings } = parseSketch(source);
      if (!matches.length) {
        return showError(["Пины Uno не найдены. Проверьте объявления, например const int motorPin = 9.", ...warnings].join(" "));
      }
      const { names, usingExamples } = current();
      const conflict = matches.some(match => match.choices.length > 1);
      $("importSummary").textContent = [
        "Найдено пинов · " + matches.length + ". Проверьте назначения.",
        conflict ? "Для пинов с несколькими именами выберите подпись вручную." : "",
        ...warnings,
      ].join(" ");
      for (const match of matches) list.append(assignment(match, names[match.id]));
      $("clearOthersRow").hidden = matches.length === Object.keys(names).length;
      $("clearOthers").checked = usingExamples;
      $("cancelImport").textContent = "Отмена";
      applyButton.hidden = false;
      list.onchange();
      dialog.showModal();
      list.scrollTop = 0;
    } catch {
      showError("Не удалось прочитать скетч. Проверьте файл и попробуйте ещё раз.");
    } finally {
      $("upload").disabled = false;
    }
  };

  applyButton.onclick = () => {
    const next = { ...current().names };
    const changes = selected();
    if (!changes.length) return;
    if ($("clearOthers").checked) {
      const listed = new Set([...list.querySelectorAll("select")].map(el => el.dataset.id));
      for (const id of Object.keys(next)) if (!listed.has(id)) next[id] = "";
    }
    for (const el of changes) next[el.dataset.id] = el.value;
    apply(next, changes.map(el => el.dataset.id));
    dialog.close();
  };
  dialog.onclose = () => {
    list.replaceChildren();
    $("fileName").textContent = "";
  };
}
