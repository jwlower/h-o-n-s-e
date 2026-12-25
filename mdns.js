'use strict';
// Tiny mDNS responder: answers "honse.local" with this laptop's address, so
// phones on the same Wi-Fi can open http://honse.local instead of an IP.
// Works on iPhones and most laptops. Android support varies by phone.

const dgram = require('dgram');

const MDNS_ADDR = '224.0.0.251';
const MDNS_PORT = 5353;
const TYPE_A = 1;
const TYPE_ANY = 255;

// Read a (possibly compressed) DNS name starting at `off`.
function readName(buf, off) {
  const labels = [];
  let jumped = false;
  let end = off;
  for (let guard = 0; guard < 64; guard++) {
    const len = buf[off];
    if (len === undefined) return null;
    if (len === 0) {
      if (!jumped) end = off + 1;
      return { name: labels.join('.'), end };
    }
    if ((len & 0xc0) === 0xc0) {
      if (!jumped) end = off + 2;
      off = ((len & 0x3f) << 8) | buf[off + 1];
      jumped = true;
      continue;
    }
    labels.push(buf.toString('utf8', off + 1, off + 1 + len));
    off += len + 1;
  }
  return null;
}

function encodeName(name) {
  const parts = name.split('.').map((l) => {
    const b = Buffer.from(l, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  });
  return Buffer.concat([...parts, Buffer.from([0])]);
}

// Pick the laptop address on the same network as whoever asked.
function bestIp(ips, asker) {
  const prefix = asker.split('.').slice(0, 3).join('.');
  return ips.find((ip) => ip.startsWith(prefix + '.')) || ips[0];
}

function startMdns(hostname, getIps) {
  const name = hostname.toLowerCase();
  const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
  let running = false;

  sock.on('error', (err) => {
    if (running) console.log(`  mDNS stopped: ${err.message}`);
    else console.log(`  mDNS unavailable (${err.message}), use the IP address instead`);
    try { sock.close(); } catch {}
  });

  sock.on('message', (msg, rinfo) => {
    if (msg.length < 12) return;
    const flags = msg.readUInt16BE(2);
    if (flags & 0x8000) return; // a response, not a question
    const qdcount = msg.readUInt16BE(4);
    let off = 12;
    let asked = null;
    for (let i = 0; i < qdcount; i++) {
      const q = readName(msg, off);
      if (!q || q.end + 4 > msg.length) return;
      const qtype = msg.readUInt16BE(q.end);
      off = q.end + 4;
      if (q.name.toLowerCase() === name && (qtype === TYPE_A || qtype === TYPE_ANY)) asked = q;
    }
    if (!asked) return;

    const ips = getIps();
    if (!ips.length) return;
    const ip = bestIp(ips, rinfo.address);
    const legacy = rinfo.port !== MDNS_PORT; // one-shot query: reply directly, echo id and question

    const nameBuf = encodeName(name);
    const header = Buffer.alloc(12);
    header.writeUInt16BE(legacy ? msg.readUInt16BE(0) : 0, 0);
    header.writeUInt16BE(0x8400, 2); // response, authoritative
    header.writeUInt16BE(legacy ? 1 : 0, 4);
    header.writeUInt16BE(1, 6);
    const question = legacy ? Buffer.concat([nameBuf, Buffer.from([0, TYPE_A, 0, 1])]) : Buffer.alloc(0);
    const rr = Buffer.alloc(10);
    rr.writeUInt16BE(TYPE_A, 0);
    rr.writeUInt16BE(legacy ? 0x0001 : 0x8001, 2); // IN, cache-flush for multicast
    rr.writeUInt32BE(120, 4); // TTL seconds
    rr.writeUInt16BE(4, 8);
    const addr = Buffer.from(ip.split('.').map(Number));
    const packet = Buffer.concat([header, question, nameBuf, rr, addr]);

    if (legacy) sock.send(packet, rinfo.port, rinfo.address);
    else {
      try { sock.setMulticastInterface(ip); } catch {}
      sock.send(packet, MDNS_PORT, MDNS_ADDR);
    }
  });

  sock.bind(MDNS_PORT, () => {
    running = true;
    sock.setMulticastTTL(255);
    sock.setMulticastLoopback(true);
    for (const ip of getIps()) {
      try { sock.addMembership(MDNS_ADDR, ip); } catch {}
    }
  });

  return sock;
}

module.exports = { startMdns };
