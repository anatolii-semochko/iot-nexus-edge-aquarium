// Thin wrapper around Adafruit_SSD1306 (see ../platformio.ini) -
//128x32 OLED, I2C. UNTESTED against real hardware (config.h's own
// header note) - and, as of writing, not yet driven by anything real
// either (see oled_display.h's own comment: no CAN reception scheme
// exists for the `display` Device's String value yet).

#include "oled_display.h"

#include <Adafruit_SSD1306.h>
#include <string.h>

#define SCREEN_WIDTH 128
#define SCREEN_HEIGHT 32

static Adafruit_SSD1306 display(SCREEN_WIDTH, SCREEN_HEIGHT, &Wire, -1);

void oledDisplayInit() {
  display.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  display.clearDisplay();
  display.setTextSize(1);
  display.setTextColor(SSD1306_WHITE);
  display.display();
}

// Splits on '\n' and draws each line on its own row - no wrapping,
// truncation, or scrolling attempted (the spec's own "бігуча стрічка"
// for Warnings/Errors is a process/UI concern to compose the text for,
// not a firmware rendering feature).
void oledDisplayShowText(const char *text) {
  display.clearDisplay();
  display.setCursor(0, 0);

  const char *lineStart = text;
  int row = 0;
  for (const char *p = text;; p++) {
    if (*p == '\n' || *p == '\0') {
      display.setCursor(0, row * 10);
      display.write((const uint8_t *)lineStart, p - lineStart);
      row++;
      lineStart = p + 1;
      if (*p == '\0') break;
    }
  }

  display.display();
}
