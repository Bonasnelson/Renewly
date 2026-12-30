// The stand-in for the push tables and functions. It sends nothing.
import { randomUUID } from "node:crypto";

export function answerPush(user, method, path, body) {
  if (!user || !/push|send_test_message/.test(path)) return undefined;
  const devices = (user.devices ??= []);

  if (path === "/rest/v1/push_devices") {
    return [200, devices.map(({ id, endpoint, name, show_names }) => ({ id, endpoint, name, show_names, last_success_at: null }))];
  }
  if (path === "/rest/v1/rpc/add_push_device") {
    const found = devices.find((device) => device.endpoint === body.p_endpoint);
    if (!found && devices.length >= 10) return [400, { code: "RN009", message: "10 devices" }];
    const device = found ?? { id: randomUUID(), endpoint: body.p_endpoint };
    Object.assign(device, { name: body.p_name, show_names: body.p_show_names });
    if (!found) devices.push(device);
    return [200, device.id];
  }
  if (path === "/rest/v1/rpc/remove_push_device") {
    user.devices = devices.filter((device) => device.id !== body.p_id && device.endpoint !== body.p_endpoint);
    return [204];
  }
  if (path === "/rest/v1/rpc/send_test_message") {
    return devices.some((device) => device.id === body.p_device_id) ? [204] : [400, { code: "P0002", message: "no such device" }];
  }
  if (path === "/rest/v1/rpc/decline_push_offer") {
    user.profile.push_declined_at = new Date().toISOString();
    return [204];
  }
  return undefined;
}
