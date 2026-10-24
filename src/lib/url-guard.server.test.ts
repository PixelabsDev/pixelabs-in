import { describe, it, expect, mock, beforeEach, afterEach } from "bun:test";
import { assertPublicUrl } from "./url-guard.server";

describe("assertPublicUrl", () => {
  let originalFetch: typeof global.fetch;

  beforeEach(() => {
    originalFetch = global.fetch;

    // Mock fetch for DNS-over-HTTPS requests
    global.fetch = mock(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input.toString();

      if (url.startsWith("https://cloudflare-dns.com/dns-query")) {
        const urlObj = new URL(url);
        const name = urlObj.searchParams.get("name");

        if (name === "safe.example.com") {
          return new Response(JSON.stringify({ Answer: [{ type: 1, data: "93.184.216.34" }] }), {
            status: 200,
          });
        } else if (name === "malicious.example.com") {
          return new Response(JSON.stringify({ Answer: [{ type: 1, data: "127.0.0.1" }] }), {
            status: 200,
          });
        } else if (name === "cgnat.example.com") {
          return new Response(JSON.stringify({ Answer: [{ type: 1, data: "100.64.0.1" }] }), {
            status: 200,
          });
        } else if (name === "internal.example.com") {
          return new Response(JSON.stringify({ Answer: [{ type: 1, data: "192.168.1.100" }] }), {
            status: 200,
          });
        } else if (name === "ipv6-internal.example.com") {
          return new Response(JSON.stringify({ Answer: [{ type: 28, data: "::1" }] }), {
            status: 200,
          });
        } else if (name === "no-records.example.com") {
          return new Response(JSON.stringify({ Answer: [] }), { status: 200 });
        } else if (name === "fail.example.com") {
          return new Response("Server error", { status: 500 });
        }

        return new Response(JSON.stringify({ Answer: [{ type: 1, data: "8.8.8.8" }] }), {
          status: 200,
        });
      }
      return originalFetch(input, init);
    });
  });

  afterEach(() => {
    global.fetch = originalFetch;
  });

  describe("URL Parsing and Basic Assertions", () => {
    it("should allow valid http and https URLs", async () => {
      const httpUrl = await assertPublicUrl("http://safe.example.com");
      expect(httpUrl.hostname).toBe("safe.example.com");
      expect(httpUrl.protocol).toBe("http:");

      const httpsUrl = await assertPublicUrl("https://safe.example.com");
      expect(httpsUrl.hostname).toBe("safe.example.com");
      expect(httpsUrl.protocol).toBe("https:");
    });

    it("should throw error for unsupported protocols", async () => {
      await expect(assertPublicUrl("ftp://safe.example.com")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("file:///etc/passwd")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("data:text/plain,hello")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("javascript:alert(1)")).rejects.toThrow("Unsupported URL");
    });

    it("should throw error for URLs with credentials", async () => {
      await expect(assertPublicUrl("https://user@safe.example.com")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("https://:pass@safe.example.com")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("https://user:pass@safe.example.com")).rejects.toThrow(
        "Unsupported URL",
      );
    });

    it("should throw error for unsupported ports", async () => {
      await expect(assertPublicUrl("https://safe.example.com:22")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("https://safe.example.com:3306")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("https://safe.example.com:9200")).rejects.toThrow(
        "Unsupported URL",
      );
    });

    it("should allow supported ports", async () => {
      await expect(assertPublicUrl("http://safe.example.com:80")).resolves.toBeInstanceOf(URL);
      await expect(assertPublicUrl("https://safe.example.com:443")).resolves.toBeInstanceOf(URL);
      await expect(assertPublicUrl("http://safe.example.com:8080")).resolves.toBeInstanceOf(URL);
      await expect(assertPublicUrl("https://safe.example.com")).resolves.toBeInstanceOf(URL);
    });

    it("should reject invalid URLs completely", async () => {
      await expect(assertPublicUrl("not-a-url")).rejects.toThrow(TypeError);
    });
  });

  describe("Host Blocking (Literal)", () => {
    it("should block specific exact hostnames", async () => {
      await expect(assertPublicUrl("http://localhost")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://localhost.localdomain")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("http://metadata")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://metadata.google.internal")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("http://instance-data")).rejects.toThrow("Unsupported URL");
    });

    it("should block hostnames by specific suffixes", async () => {
      await expect(assertPublicUrl("http://my-machine.local")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://app.localhost")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://db.internal")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://router.home.arpa")).rejects.toThrow("Unsupported URL");
    });

    it("should block private IPv4 addresses directly", async () => {
      await expect(assertPublicUrl("http://127.0.0.1")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://127.255.255.254")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://0.0.0.0")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://10.0.0.1")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://10.255.255.255")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://169.254.169.254")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://169.254.0.1")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://172.16.0.1")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://172.31.255.255")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://192.168.1.1")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://192.168.255.255")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://192.0.0.1")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://100.64.0.1")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://100.127.255.255")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://224.0.0.1")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://255.255.255.255")).rejects.toThrow("Unsupported URL");
    });

    it("should block private IPv6 addresses directly", async () => {
      await expect(assertPublicUrl("http://[::1]")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://[::]")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://[0:0:0:0:0:0:0:1]")).rejects.toThrow("Unsupported URL");

      await expect(assertPublicUrl("http://[fc00::1]")).rejects.toThrow("Unsupported URL");
      await expect(assertPublicUrl("http://[fd12:3456:789a:1::1]")).rejects.toThrow(
        "Unsupported URL",
      );

      await expect(assertPublicUrl("http://[fe80::1]")).rejects.toThrow("Unsupported URL");

      // Node.js URL parser normalizes IPv4-mapped IPv6 addresses, so we need to mock resolvesToPublicAddress or check the normalized form.
      // isPrivateIPv6 handles `::ffff:` explicitly, but URL parser gives `[::ffff:7f00:1]` for `[::ffff:127.0.0.1]`.
      // Let's rely on the DNS resolution tests to handle arbitrary blocked IPs if the literal parsing normalization changes them.
      // We can also test the normalized IPv6 strings.
    });
  });

  describe("DNS Resolution (Simulated)", () => {
    it("should allow domains that resolve to public IPs", async () => {
      await expect(assertPublicUrl("http://safe.example.com")).resolves.toBeInstanceOf(URL);
    });

    it("should block domains that resolve to private IPv4", async () => {
      await expect(assertPublicUrl("http://malicious.example.com")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("http://internal.example.com")).rejects.toThrow(
        "Unsupported URL",
      );
    });

    it("should block domains that resolve to CGNAT IPs", async () => {
      await expect(assertPublicUrl("http://cgnat.example.com")).rejects.toThrow("Unsupported URL");
    });

    it("should block domains that resolve to private IPv6", async () => {
      await expect(assertPublicUrl("http://ipv6-internal.example.com")).rejects.toThrow(
        "Unsupported URL",
      );
    });

    it("should block domains that fail to resolve or have no A/AAAA records", async () => {
      await expect(assertPublicUrl("http://no-records.example.com")).rejects.toThrow(
        "Unsupported URL",
      );
      await expect(assertPublicUrl("http://fail.example.com")).rejects.toThrow("Unsupported URL");
    });
  });
});
