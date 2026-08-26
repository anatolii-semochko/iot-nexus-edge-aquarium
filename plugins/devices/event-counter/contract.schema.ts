/**
 * Event counter - atomic sensor, independent library Device type
 * (AGENTS.md section 7/30/32), added 2026-08-23 for
 * `aquarium-light-control-panel`'s own buttons (`Node Aquarium Light
 * Control Panel.txt`, AGENTS_TO_DO.md) - a free-running `Uint32`
 * counter, incremented by firmware once per discrete UI event (a button
 * press classified as short or long), same "only the CHANGE matters, not
 * the value itself" idiom as `../heartbeat`, deliberately kept as its
 * own separate device type rather than reusing `heartbeat` for this:
 * `heartbeat` specifically means "this node's own liveness signal" to a
 * reader (and to a human skimming the Devices list) - overloading it for
 * an unrelated "a button was pressed" signal on the same node would be
 * confusing, even though the underlying counter mechanic is identical.
 *
 * `aquarium-light-control-panel` uses three of these: one for Button 1's
 * presses (single function, no long-press variant), two for Button 2
 * (short-press and long-press counted separately, since they mean
 * different things - see that node's own docs for the full button state
 * machine). The consuming process watches each for a change since its
 * own last tick, not the absolute value.
 */
export const eventCounterContract = {
  deviceType: 'event-counter',
  readOnly: true,
  valueType: 'Uint32',
  units: 'count',
  description: 'Free-running counter, incremented by firmware once per discrete UI event - only change matters',
}
