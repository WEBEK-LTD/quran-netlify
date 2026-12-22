#!/usr/bin/env python3
"""Writes the tiny MaxMind-DB files the smoke test serves as a stand-in for the DB-IP package
(tests/fake-upstream.php → /geo/…): a few made-up networks, same record shape as dbip-city-mmdb.
Run: python3 -I tests/fixtures/geo/make.py tests/fixtures/geo   (writes package.tgz there)"""
import io, ipaddress, os, struct, sys, tarfile, time

def enc(v):
    if isinstance(v, str):
        b = v.encode(); return ctrl(2, len(b)) + b
    if isinstance(v, dict):
        out = ctrl(7, len(v))
        for k, x in v.items(): out += enc(k) + enc(x)
        return out
    if isinstance(v, list):
        out = ctrl(11, len(v))
        for x in v: out += enc(x)
        return out
    if isinstance(v, tuple):          # (type, int): 5 uint16, 6 uint32, 9 uint64
        t, n = v; b = n.to_bytes((n.bit_length() + 7) // 8, 'big') if n else b''
        return ctrl(t, len(b)) + b
    raise TypeError(v)

def ctrl(t, size):
    assert size < 29
    return bytes([(t << 5) | size]) if t <= 7 else bytes([size, t - 7])

def build(nets, bits, version):
    data, offs = b'', []
    for _, rec in nets:
        offs.append(len(data)); data += enc(rec)
    tree = [[None, None]]                                       # node → [left, right]; int = data index, None = empty
    for i, (net, _) in enumerate(nets):
        n = ipaddress.ip_network(net)
        addr, plen = int(n.network_address), n.prefixlen
        if version == 6 and n.version == 4: addr, plen = addr, plen + 96
        node = 0
        for d in range(plen):
            bit = (addr >> (bits - 1 - d)) & 1
            if d == plen - 1:
                tree[node][bit] = ('d', i)
            else:
                if not isinstance(tree[node][bit], int) or tree[node][bit] == 0:
                    tree.append([None, None]); tree[node][bit] = len(tree) - 1
                node = tree[node][bit]
    count = len(tree)
    def val(x):
        if x is None: return count
        if isinstance(x, tuple): return count + 16 + offs[x[1]]
        return x
    out = b''.join(val(l).to_bytes(3, 'big') + val(r).to_bytes(3, 'big') for l, r in tree)
    meta = enc({'binary_format_major_version': (5, 2), 'binary_format_minor_version': (5, 0), 'build_epoch': (9, int(time.time())),
                'database_type': 'city ipv%d' % version, 'description': {}, 'ip_version': (5, version), 'languages': [],
                'node_count': (6, count), 'record_size': (5, 24)})
    return out + b'\0' * 16 + data + b'\xab\xcd\xefMaxMind.com' + meta

V4 = [('41.33.0.0/16', {'country_code': 'EG', 'state1': 'Cairo', 'city': 'Cairo'}),
      ('94.200.0.0/16', {'country_code': 'AE', 'city': 'Dubai'}),
      ('8.8.8.0/24', {'country_code': 'US', 'city': 'Mountain View'}),
      ('185.60.0.0/16', {'country_code': 'SA'})]
V6 = [('2a00:1450::/32', {'country_code': 'DE', 'city': 'Frankfurt am Main'})]
out = sys.argv[1]
buf = io.BytesIO()
with tarfile.open(fileobj=buf, mode='w:gz', format=tarfile.USTAR_FORMAT) as tar:
    for name, body in [('package/README.md', b'test stand-in\n'),
                       ('package/dbip-city-ipv4.mmdb', build(V4, 32, 4)),
                       ('package/dbip-city-ipv6.mmdb', build(V6, 128, 6))]:
        ti = tarfile.TarInfo(name); ti.size = len(body); ti.mtime = 0
        tar.addfile(ti, io.BytesIO(body))
open(os.path.join(out, 'package.tgz'), 'wb').write(buf.getvalue())
print('package.tgz', len(buf.getvalue()), 'bytes')
