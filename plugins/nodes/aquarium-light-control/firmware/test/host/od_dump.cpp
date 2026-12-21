// Prints the firmware's object dictionary and TPDOs (src/od.cpp) - with the
// board's functions stubbed - for od_check.py to compare with node.yaml.
#include <cstdio>

#include "canopen.h"
#include "channels.h"
#include "od.h"
#include "settings.h"

void channelsSetTarget(uint8_t, float, uint8_t) {}
bool channelsSetMax(uint8_t, float) { return true; }
float channelsMax(uint8_t) { return 0; }
void channelsClearFault(uint8_t) {}
void channelsSetExternal(uint8_t, float) {}
ChannelState channelsState(uint8_t) { return STATE_OFF; }
float channelsCurrentA(uint8_t) { return 0; }
float channelsPowerW(uint8_t) { return 0; }
uint8_t channelsFaultMask() { return 0; }
uint8_t channelsWarningMask() { return 0; }
bool settingsSave(const Settings &) { return true; }
void canBusSend(uint32_t, const uint8_t *, uint8_t) {}

int main() {
  uint16_t n;
  const CoObject *o = odObjects(&n);
  for (uint16_t i = 0; i < n; i++) std::printf("obj %04X %u %u %s\n", o[i].index, o[i].sub, o[i].size, o[i].access == CO_RW ? "rw" : "ro");
  uint8_t t;
  const CoTPDO *p = odTPDOs(&t);
  for (uint8_t i = 0; i < t; i++) {
    std::printf("tpdo %u %u", i + 1, p[i].eventMs);
    for (uint8_t m = 0; m < p[i].count; m++) std::printf(" %04X:%u", p[i].map[m].index, p[i].map[m].sub);
    std::printf("\n");
  }
  return 0;
}
