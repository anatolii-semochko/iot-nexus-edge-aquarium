#include "settings.h"
#include "config.h"

#include <EEPROM.h>
#include <string.h>

static_assert(sizeof(((Settings *)0)->maxW) / sizeof(float) == MAIN_CHANNEL_COUNT, "Settings.maxW per main channel");

// The page's layout: magic, version, the settings, a checksum.
struct Stored {
  uint32_t magic;
  uint16_t version;
  uint16_t size;
  Settings settings;
  uint32_t checksum;
};

static uint32_t checksumOf(const Stored &s) {
  // FNV-1a over everything before the checksum
  const uint8_t *p = (const uint8_t *)&s;
  uint32_t h = 2166136261UL;
  for (size_t i = 0; i < offsetof(Stored, checksum); i++) h = (h ^ p[i]) * 16777619UL;
  return h;
}

static void readStored(Stored *s) {
  eeprom_buffer_fill();
  uint8_t *p = (uint8_t *)s;
  for (size_t i = 0; i < sizeof(Stored); i++) p[i] = eeprom_buffered_read_byte(i);
}

bool settingsLoad(Settings *out) {
  memset(out, 0, sizeof(*out));
  Stored s;
  readStored(&s);
  if (s.magic != SETTINGS_MAGIC || s.version != SETTINGS_VERSION || s.size != sizeof(Settings) ||
      s.checksum != checksumOf(s))
    return false;
  *out = s.settings;
  return true;
}

bool settingsSave(const Settings &settings) {
  Stored s;
  memset(&s, 0, sizeof(s));
  s.magic = SETTINGS_MAGIC;
  s.version = SETTINGS_VERSION;
  s.size = sizeof(Settings);
  s.settings = settings;
  s.checksum = checksumOf(s);

  Stored current;
  readStored(&current);
  if (memcmp(&current, &s, sizeof(s)) == 0) return true;  // flash wears - no needless page erase

  const uint8_t *p = (const uint8_t *)&s;
  for (size_t i = 0; i < sizeof(Stored); i++) eeprom_buffered_write_byte(i, p[i]);
  eeprom_buffer_flush();  // one page erase + write for the whole record

  readStored(&current);
  return memcmp(&current, &s, sizeof(s)) == 0;
}
