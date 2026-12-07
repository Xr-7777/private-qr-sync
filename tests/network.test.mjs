import assert from "node:assert/strict";
import test from "node:test";
import { isPrivateIpv4 } from "../src/server/network.ts";

test("accepts Tailscale CGNAT addresses as private sync addresses", () => {
  assert.equal(isPrivateIpv4("100.64.0.1"), true);
  assert.equal(isPrivateIpv4("100.127.255.254"), true);
  assert.equal(isPrivateIpv4("100.63.255.255"), false);
  assert.equal(isPrivateIpv4("100.128.0.1"), false);
});

test("keeps ordinary private LAN address boundaries", () => {
  assert.equal(isPrivateIpv4("192.168.1.20"), true);
  assert.equal(isPrivateIpv4("172.31.0.2"), true);
  assert.equal(isPrivateIpv4("172.32.0.2"), false);
  assert.equal(isPrivateIpv4("8.8.8.8"), false);
});
