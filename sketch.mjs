import { pins, maxLength } from "./pins.mjs";

// A small static reader for Uno sketches. Never execute the input or expand C++ macros.
const types = new Set(["int", "byte", "uint8_t", "int8_t", "uint16_t", "int16_t",
  "uint32_t", "int32_t", "long", "short", "unsigned", "char", "auto", "word", "pin_size_t"]);
const functions = new Map([
  ["pinMode", "GPIO"], ["digitalWrite", "Выход"], ["digitalRead", "Вход"],
  ["analogRead", "АЦП"], ["analogWrite", "ШИМ"], ["tone", "Звук"], ["noTone", "Звук"],
  ["digitalPinToInterrupt", "IRQ"], ["pulseIn", "Импульс"],
]);
const identifier = /^[\p{L}_][\p{L}\d_]*$/u;
function looksLikePin(name) {
  const words = name.replace(/([a-zа-яё])([A-ZА-ЯЁ])/gu, "$1_$2").toLowerCase().split(/_+/);
  if (words.some(word => /^pin\d*$/.test(word))) return true;
  if (words.some(word => /^(?:num|count|speed|delay|state|value|size|time|level|brightness|mode|threshold)$/.test(word))) return false;
  return words.some(word => /^(?:led|button|btn|motor|sensor|relay|servo|buzzer|switch|pump|fan|trig|echo|датчик|кнопка|реле|мотор)\d*$/.test(word));
}
const explicitPin = /^(?:A[0-5]|D(?:[0-9]|1[0-3])|LED_BUILTIN)$/;

function socket(value, analogRead) {
  if (value === "LED_BUILTIN") return "D13";
  if (explicitPin.test(value)) return analogRead && value.startsWith("D") ? null : value;
  const number = value.match(/^(0[xX][a-fA-F0-9]+|0[bB][01]+|0|[1-9]\d*)[uUlL]*$/);
  if (!number) return null;
  const n = Number(number[1]);
  if (n > 19) return null;
  if (n >= 14) return "A" + (n - 14);
  if (analogRead) return n <= 5 ? "A" + n : null;
  return "D" + n;
}

function tokens(text) {
  return text.match(/[\p{L}\d_]+|\+\+|--|->|==|!=|[+\-*/%&|^<>]=|[^\s]/gu) || [];
}

// Accept a single literal or alias, optionally enclosed in parentheses.
function simpleValue(parts, start) {
  let i = start;
  while (parts[i] === "(") i++;
  const value = parts[i];
  const depth = i - start;
  if (!value || !/^[\p{L}\d_]+$/u.test(value)) return null;
  i++;
  for (let j = 0; j < depth; j++) if (parts[i++] !== ")") return null;
  return { value, end: i };
}

export function parseSketch(source) {
  const definitions = new Map();
  const invalid = new Set();
  const calls = [];
  const warnings = new Set();
  function define(name, value) {
    if (definitions.has(name)) invalid.add(name);
    definitions.set(name, value);
  }

  // Strip comments and quoted text before interpreting directives or C++ statements.
  const clean = source.replace(/\\\r?\n/g, "")
    .replace(/\/\/[^\r\n]*|\/\*[\s\S]*?(?:\*\/|$)|R"(\w{0,16})\([\s\S]*?\)\1"|"(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?/g,
      match => match.startsWith("/") ? " " : " ?");
  let conditionalDepth = 0;
  const body = [];
  for (const line of clean.split(/\r\n?|\n/)) {
    const directive = line.match(/^\s*#\s*(\w+)(.*)$/);
    if (!directive) {
      if (!conditionalDepth) body.push(line);
      continue;
    }
    const [, op, rest] = directive;
    if (["if", "ifdef", "ifndef"].includes(op)) {
      conditionalDepth++;
      warnings.add("Условные блоки препроцессора пропущены.");
    } else if (op === "endif") {
      conditionalDepth = Math.max(0, conditionalDepth - 1);
    } else if (!conditionalDepth && op === "define") {
      const parts = tokens(rest);
      const item = simpleValue(parts, 1);
      if (item?.end === parts.length && identifier.test(parts[0])) define(parts[0], item.value);
    } else if (op === "undef") {
      invalid.add(rest.trim());
    }
  }

  const parts = tokens(body.join("\n"));
  const declared = new Set();
  for (let i = 0; i < parts.length; i++) {
    const token = parts[i];
    if (types.has(token)) {
      let j = i + 1;
      while (["const", "constexpr", "volatile"].includes(parts[j])) j++;
      while (j < parts.length && identifier.test(parts[j]) && parts[j + 1] === "=") {
        const item = simpleValue(parts, j + 2);
        if (!item || ![",", ";"].includes(parts[item.end])) break;
        define(parts[j], item.value);
        declared.add(j);
        if (parts[item.end] === ";") break;
        j = item.end + 1;
      }
    }
    if (!declared.has(i) && (["=", "++", "--", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^="].includes(parts[i + 1])
      || ["++", "--"].includes(parts[i - 1]))) invalid.add(token);

    if (functions.has(token) && parts[i + 1] === "(" && ![".", "->"].includes(parts[i - 1])) {
      const arg = simpleValue(parts, i + 2);
      if (!arg || ![",", ")"].includes(parts[arg.end])) {
        warnings.add("Некоторые номера пинов вычисляются в коде и пропущены.");
        continue;
      }
      const mode = parts[arg.end + 1];
      let label = functions.get(token);
      if (token === "pinMode" && ["INPUT", "OUTPUT", "INPUT_PULLUP"].includes(mode)) label = mode;
      calls.push({ fn: token, arg: arg.value, label });
    }
  }

  const groups = new Map();
  const referenced = new Set();
  function resolve(value, analog = false) {
    for (let i = 0; definitions.has(value); i++) {
      if (i >= 32 || invalid.has(value)) return null;
      referenced.add(value);
      value = definitions.get(value);
    }
    return socket(value, analog);
  }
  function add(id, name, fallback = false) {
    if (name.length > maxLength) {
      warnings.add("Слишком длинные имена пропущены.");
      return;
    }
    if (!groups.has(id)) groups.set(id, { names: new Set(), fallback: null });
    const group = groups.get(id);
    if (fallback) group.fallback ??= name;
    else group.names.add(name);
  }
  for (const { fn, arg, label } of calls) {
    const id = resolve(arg, fn === "analogRead");
    if (!id) {
      warnings.add("Часть аргументов не удалось связать с пинами Uno.");
      continue;
    }
    if (definitions.has(arg) || arg === "LED_BUILTIN") add(id, arg);
    else add(id, label, true);
  }
  // Also support sketches containing only a wiring map. Ignore unrelated numeric constants.
  for (const [name, value] of definitions) {
    if (referenced.has(name) || invalid.has(name)) continue;
    if (!looksLikePin(name) && !explicitPin.test(value)) continue;
    const id = resolve(name);
    if (id) add(id, name);
  }
  const matches = [];
  for (const { id } of pins) {
    const group = groups.get(id);
    if (!group) continue;
    const choices = group.names.size ? [...group.names] : [group.fallback];
    matches.push({ id, choices });
  }
  return { matches, warnings: [...warnings] };
}
