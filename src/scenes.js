// -----------------------------------------------------------------------------
// Scene action handlers (manifest `scene_actions`, Gladys 5.1+).
//
// Turning a device on or off is already a core scene action on its feature;
// these add what the core cannot do:
//   - toggle: invert the output, whatever it is now (a button that flips a
//     lamp), and say whether it is on afterwards;
//   - set_button_lock: lock or unlock the device's own button (children,
//     a plug that must stay on);
//   - set_status_led: turn the status light off at night, on again in the
//     morning.
// -----------------------------------------------------------------------------

export const CHOICES = {
  LOCK: 'lock',
  UNLOCK: 'unlock',
  ON: 'on',
  OFF: 'off',
};

export const SCENE_ACTIONS = {
  async toggle(hub, { fields }) {
    return { on: await hub.toggle(fields.device) };
  },

  async set_button_lock(hub, { fields }) {
    const locked = fields.state !== CHOICES.UNLOCK;
    await hub.setDisabled(fields.device, 'disable_physical_button', locked);
    return { locked };
  },

  async set_status_led(hub, { fields }) {
    const on = fields.state !== CHOICES.OFF;
    await hub.setDisabled(fields.device, 'disable_led', !on);
    return { led_on: on };
  },
};
