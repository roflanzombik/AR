// Arduino Uno — пример для импорта в Arduino AR.
const int lightSensor = A1;
const int motor = 9;
const int button = 8;
#define statusLed LED_BUILTIN

void setup() {
  pinMode(button, INPUT_PULLUP);
  pinMode(statusLed, OUTPUT);
  pinMode(motor, OUTPUT);
}

void loop() {
  bool enabled = digitalRead(button) == LOW;
  int level = analogRead(lightSensor);
  analogWrite(motor, enabled ? level / 4 : 0);
  digitalWrite(statusLed, enabled ? HIGH : LOW);
}
