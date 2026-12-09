// -----------------------------------------------------------------------------
// Scene triggers: a device stops answering, or answers again.
//
// Gladys does not know whether a device is reachable: a plug unplugged keeps
// its last state forever. The hub watches the live connection of every added
// device (and the HTTP fallback): no contact for OFFLINE_GRACE_MS makes it
// unreachable, the first contact after that makes it reachable again. Nothing
// fires on the first verdict after a start: a device already unplugged when
// the integration starts is a state, not a change.
// -----------------------------------------------------------------------------

export const TRIGGERS = {
  OFFLINE: 'device_offline',
  ONLINE: 'device_online',
};
