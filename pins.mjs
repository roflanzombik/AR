export const storageKey = "arduino-ar.uno.v1";
export const maxLength = 64;

// Suggest wrap points in C++ identifiers without changing the saved or copied name.
export function setMarkerLabel(button, label) {
  const text = button.querySelector("span");
  text.replaceChildren();
  const words = label.split(/(?<=[a-zа-яё])(?=[A-ZА-ЯЁ])|(?<=_)/u);
  for (const word of words) {
    if (text.childNodes.length) text.append(document.createElement("wbr"));
    text.append(word);
  }
  button.classList.toggle("multiline", label.includes(" ") || label.length > 8);
}

// Centre of each header socket in the original 1286 × 1713 target, from top left.
const digital = [
  [13, 877, "LED", "Управляет встроенным светодиодом L. В режиме SPI передаёт тактовый сигнал SCK."],
  [12, 927, "", "Принимает данные от периферийного устройства по SPI (MISO)."],
  [11, 976, "MOSI", "Передаёт данные по SPI (MOSI). Поддерживает ШИМ."],
  [10, 1026, "PWM", "Выбирает устройство на шине SPI (SS). Поддерживает ШИМ."],
  [9, 1076, "FAN", "Поддерживает ШИМ, например для регулировки яркости светодиода."],
  [8, 1126, "BTN1", "Цифровой вход или выход. В режиме INPUT_PULLUP удобно считывать нажатия кнопки."],
  [7, 1205, "BTN2", "Цифровой вход или выход. Подходит для считывания состояния переключателя."],
  [6, 1253, "", "Поддерживает ШИМ. С помощью analogWrite() можно менять длительность импульсов."],
  [5, 1302, "SRV", "Цифровой вход или выход с поддержкой ШИМ через analogWrite()."],
  [4, 1351, "", "Цифровой вход или выход. В режиме входа считывает логические уровни HIGH и LOW."],
  [3, 1400, "BUZZ", "Поддерживает ШИМ и внешнее прерывание INT1."],
  [2, 1447, "IRQ", "Поддерживает внешнее прерывание INT0 для реакции на изменение сигнала."],
  [1, 1496, "TX", "Передаёт данные по UART (TX). Используется при загрузке скетча через USB."],
  [0, 1542, "RX", "Принимает данные по UART (RX). Используется при загрузке скетча через USB."],
];
const analog = [
  [0, 1299, "SENS1"], [1, 1348, "SENS2"], [2, 1395, "POT"],
  [3, 1442, ""], [4, 1491, "SDA"], [5, 1539, "SCL"],
];

export const pins = [
  ...digital.map(([n, y, initial, description], i) => ({
    id: "D" + n, analog: false, x: 1130 - i, y, initial, description,
  })),
  ...analog.map(([n, y, initial]) => ({
    id: "A" + n, analog: true, x: 132 + n * 2, y, initial,
    description: "Считывает аналоговый сигнал через analogRead(A" + n + "). " +
      (n === 4 ? "Линия данных I²C (SDA)." : n === 5 ? "Тактовая линия I²C (SCL)." :
        "Возвращает значение от 0 до 1023."),
  })),
];

export function readNames(saved) {
  return Object.fromEntries(pins.map(({ id, initial }) => {
    const name = saved?.[id];
    return [id, typeof name === "string" && name.length <= maxLength ? name.trim() : initial];
  }));
}

export function labelFor(pin, names, project) {
  return (project && names[pin.id]) || pin.id;
}
