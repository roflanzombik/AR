import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseSketch } from "../sketch.mjs";

function assignments(code) {
  return Object.fromEntries(parseSketch(code).matches.map(({ id, choices }) => [id, choices]));
}

test("Bundled sketch maps all four signals", () => {
  const example = new URL("../examples/LightControl/LightControl.ino", import.meta.url);
  assert.deepEqual(assignments(readFileSync(example, "utf8")),
    { D13: ["statusLed"], D9: ["motor"], D8: ["button"], A1: ["lightSensor"] });
});

test("A simple wiring map needs no setup or loop", () => {
  assert.deepEqual(assignments("const int lightSensor = A1; const int motor = 9; const int button = 8;"),
    { A1: ["lightSensor"], D9: ["motor"], D8: ["button"] });
});

test("Typed declarations, macros, aliases, comma lists and Uno constants", () => {
  assert.deepEqual(assignments(`
    #define CHANNEL (0x09U)
    #define MOTOR_PIN CHANNEL
    static constexpr uint8_t light = A1, auxPin = 19;
    const unsigned int statusLed = LED_BUILTIN;
    byte ключ = 0b110;
    pinMode(MOTOR_PIN, OUTPUT);
    digitalRead(ключ);
  `), { D9: ["MOTOR_PIN"], A1: ["light"], A5: ["auxPin"], D13: ["statusLed"], D6: ["ключ"] });
});

test("Only the pin argument counts, analogRead uses ADC channel numbers", () => {
  assert.deepEqual(assignments(`
    const byte channel = 2;
    const int brightness = 4;
    int x = analogRead(channel);
    digitalRead(2);
    pinMode(3, INPUT_PULLUP);
    analogWrite(9, brightness);
    tone(5, 10);
    digitalWrite(LED_BUILTIN, HIGH);
  `), { A2: ["channel"], D2: ["Вход"], D3: ["INPUT_PULLUP"], D9: ["ШИМ"], D5: ["Звук"], D13: ["LED_BUILTIN"] });
});

test("Ignore comments, strings, unrelated numbers and out-of-range pins", () => {
  assert.deepEqual(assignments(`
    // #define LED_PIN 8
    /* pinMode(6, INPUT); */
    Serial.println("digitalWrite(9, HIGH);");
    Serial.println(R"delim(const int ledPin = 13;)delim");
    const int delayMs = 7, retries = 2;
    const int enabled = 1, numLeds = 10, motorSpeed = 4;
    const int ledPin = 55;
    int buttonPin = -3;
    int pin1 = A6, pin2 = D14;
    const int pinCount = 8 + 2;
    analogRead(8);
  `), {});
});

test("Do not guess computed, conditional, cyclic or reassigned values", () => {
  const result = parseSketch(`
    #if 0
    const int motorPin = 5;
    #endif
    #define LED_PIN OTHER_PIN
    #define OTHER_PIN LED_PIN
    int button = 4;
    void loop() {
      button = 6;
      digitalWrite(button, HIGH);
      digitalWrite(LED_PIN, HIGH);
      pinMode(3 + 2, OUTPUT);
    }
  `);
  assert.deepEqual(result.matches, []);
  assert.ok(result.warnings.length > 0);
});

test("Conflicts are preserved, repeated references and direct fallbacks are deduplicated", () => {
  assert.deepEqual(assignments(`
    #define RED_PIN 10
    const int greenPin = 10;
    pinMode(10, OUTPUT);
    digitalWrite(RED_PIN, HIGH);
    digitalWrite(RED_PIN, LOW);
    digitalWrite(greenPin, HIGH);
  `), { D10: ["RED_PIN", "greenPin"] });
});

test("A declaration with an analog channel must not create an extra digital label", () => {
  assert.deepEqual(assignments("const int sensorPin = 0; int value = analogRead(sensorPin);"),
    { A0: ["sensorPin"] });
});
