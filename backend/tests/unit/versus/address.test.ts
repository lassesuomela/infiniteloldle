import { addressKey } from "../../../sockets/address";

describe("addressKey", () => {
  it("keeps an IPv4 address as it is", () => {
    expect(addressKey("203.0.113.7")).toBe("203.0.113.7");
    expect(addressKey("203.0.113.7")).not.toBe(addressKey("203.0.113.8"));
  });

  it("groups IPv6 addresses by /56", () => {
    const home = addressKey("2001:db8:1:1a::1");

    expect(addressKey("2001:db8:1:1b:ffff::9")).toBe(home);
    expect(addressKey("2001:db8:1:ff::1")).toBe(home);
    expect(addressKey("2001:db8:1:100::1")).not.toBe(home);
    expect(addressKey("2001:db8:2:1a::1")).not.toBe(home);
  });

  it("treats an IPv4-mapped IPv6 address as its IPv4 address", () => {
    expect(addressKey("::ffff:203.0.113.7")).toBe(addressKey("203.0.113.7"));
  });

  it("passes anything unparseable through", () => {
    expect(addressKey("")).toBe("");
    expect(addressKey("not-an-ip")).toBe("not-an-ip");
  });
});
